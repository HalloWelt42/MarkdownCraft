/**
 * Handschrift-Notizen (`.handschrift.svg`) in der App für den Rechner. Die Endungen der Rust-Seite und der
 * Oberfläche stimmen überein, eine Handschrift-Notiz öffnet als Einzeldokument und speichert zurück in ihre Datei,
 * "Speichern unter" nennt den Filter nach der Art, und ein Bild im SVG-Format öffnet nicht.
 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { TauriAblage, type AufrufOptionen, type TauriAufrufe } from '../src/ablage/tauri';
import type { Arbeitsbereich, Fassung } from '../src/ablage/schnittstelle';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { neuesBlatt } from '../src/handschrift/modell';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { DokumentKern } from '../src/kern/dokument.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { SEITEN_ENDUNGEN } from '../src/kern/pfade';
import { TAURI_TEXTE } from '../src/texte/tauri';
import { adressenAttrappe } from './ablage-attrappe';
import { papierAusDatei } from '../src/handschrift/papier/papier';

const konfiguration = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf-8')) as {
  bundle: { fileAssociations: { ext: string[] }[] };
};
const uebergabeRs = readFileSync('src-tauri/src/uebergabe.rs', 'utf-8');

/** Die mehrteiligen Endungen aus `uebergabe.rs` (`MEHRTEILIGE_ENDUNGEN`). */
function mehrteiligeEndungen(): string[] {
  const liste = /pub const MEHRTEILIGE_ENDUNGEN: &\[&str\] = &\[([^\]]*)\];/.exec(uebergabeRs)?.[1] ?? '';
  return [...liste.matchAll(/"([^"]+)"/g)].map((t) => t[1]);
}

describe('Endungen der App', () => {
  const zugeordnet = konfiguration.bundle.fileAssociations.flatMap((z) => z.ext);

  it('die Rust-Seite öffnet genau die Seitendateien der Oberfläche', () => {
    const rust = [...zugeordnet, ...mehrteiligeEndungen()].map((e) => `.${e}`);
    expect(rust).toEqual([...SEITEN_ENDUNGEN]);
  });

  it('die Dateizuordnung trägt nur einteilige Endungen, kein .svg', () => {
    expect(mehrteiligeEndungen()).toEqual(['handschrift.svg']);
    expect(zugeordnet.filter((e) => e.includes('.'))).toEqual([]);
    expect(zugeordnet).not.toContain('svg');
  });

  it('der Hinweis beim Ablegen nennt jede Endung, die öffnet', () => {
    for (const endung of SEITEN_ENDUNGEN) expect(TAURI_TEXTE.ablegen.nichtOeffenbar).toContain(endung);
  });
});

/** Rahmen wie `rahmen` in `befehle.rs`: Fassung und Daten in einem Stück. */
function rahmen(daten: Uint8Array, fassung: Fassung): ArrayBuffer {
  const aus = new Uint8Array(16 + daten.length);
  const sicht = new DataView(aus.buffer);
  sicht.setBigUint64(0, BigInt(fassung.geaendert), true);
  sicht.setBigUint64(8, BigInt(fassung.groesse), true);
  aus.set(daten, 16);
  return aus.buffer;
}

/** Rust-Seite mit einer Freigabe auf eine einzelne Datei, die beim Schreiben wirklich ihren Inhalt ändert. */
class EinzeldateiAttrappe implements TauriAufrufe {
  aufrufe: { befehl: string; argumente?: Record<string, unknown> | Uint8Array; optionen?: AufrufOptionen }[] = [];
  antworten: Record<string, (argumente: Record<string, unknown>) => unknown> = {};
  inhalt: Uint8Array;
  fassung: Fassung;

  constructor(
    readonly datei: string,
    text: string,
  ) {
    this.inhalt = new TextEncoder().encode(text);
    this.fassung = { geaendert: 1000, groesse: this.inhalt.length };
  }

  freigabe() {
    return { id: 'h1', name: this.datei, wurzel: '/Nutzer/Notizen', einzeldatei: this.datei, speicher: false, zuletzt: 1 };
  }

  async aufrufen<T>(befehl: string, argumente?: Record<string, unknown> | Uint8Array, optionen?: AufrufOptionen): Promise<T> {
    this.aufrufe.push({ befehl, argumente, optionen });
    const a = (argumente ?? {}) as Record<string, unknown>;
    if (this.antworten[befehl]) return this.antworten[befehl](a) as T;
    const eintrag = { pfad: this.datei, name: this.datei, art: 'datei', fassung: this.fassung };
    switch (befehl) {
      case 'ablage_oeffnen':
        return { ...this.freigabe(), sitzung: 's1' } as T;
      case 'bereich_auflisten':
        return [eintrag] as T;
      case 'bereich_info':
        return eintrag as T;
      case 'bereich_lesen':
        return rahmen(this.inhalt, this.fassung) as T;
      case 'bereich_lesen_stueck':
        return rahmen(this.inhalt.slice(Number(a.von), Number(a.von) + Number(a.laenge)), this.fassung) as T;
      case 'bereich_schreiben': {
        const kopf = optionen?.headers ?? {};
        if (decodeURIComponent(kopf['kt-pfad'] ?? '') !== this.datei) throw { art: 'keine_berechtigung' };
        if (kopf['kt-erwartet'] && kopf['kt-erwartet'] !== `${this.fassung.geaendert}:${this.fassung.groesse}`) throw { art: 'konflikt' };
        this.inhalt = argumente as Uint8Array;
        this.fassung = { geaendert: this.fassung.geaendert + 1, groesse: this.inhalt.length };
        return this.fassung as T;
      }
      default:
        return null as T;
    }
  }

  async hoeren(): Promise<() => void> {
    return () => undefined;
  }

  dateiAdresse(pfad: string): string {
    return `asset://localhost/${encodeURIComponent(pfad)}`;
  }

  text(): string {
    return new TextDecoder().decode(this.inhalt);
  }
}

async function kernMit(bereich: Arbeitsbereich) {
  const bus = new EreignisBus<KernEreignisse>();
  const ab = new ArbeitsbereichKern(bus);
  await ab.oeffnen(bereich);
  return { ab, dok: new DokumentKern({ arbeitsbereich: ab, bus, adressen: adressenAttrappe() }) };
}

describe('Handschrift-Notiz in der App', () => {
  beforeEach(() => {
    zuruecksetzen();
  });

  it('öffnet als Einzeldokument der Schreibseite und speichert zurück in ihre Datei', async () => {
    const t = new EinzeldateiAttrappe('Einkauf.handschrift.svg', blattSchreiben(neuesBlatt()));
    const bereich = await new TauriAblage(t).wiederOeffnen('h1');
    expect(bereich.ok && bereich.wert.einzeldatei).toBe('Einkauf.handschrift.svg');
    if (!bereich.ok) return;
    expect(bereich.wert.faehigkeiten.ordner).toBe(false);
    const { dok } = await kernMit(bereich.wert);
    const r = await dok.oeffnen('Einkauf.handschrift.svg');
    expect(r.ok && r.wert).toMatchObject({ art: 'handschrift', nurQuelltext: false, pfad: 'Einkauf.handschrift.svg' });
    const neu = blattSchreiben({ ...neuesBlatt(), papier: papierAusDatei({ art: 'kariert', zeilenhoehe: 60 }) });
    dok.geaendert(() => neu);
    await dok.jetztSpeichern();
    expect(t.text()).toBe(neu);
    expect(blattLesen(t.text()).ok).toBe(true);
    const schreiben = t.aufrufe.filter((a) => a.befehl === 'bereich_schreiben');
    expect(schreiben).toHaveLength(1);
    expect(schreiben[0].optionen?.headers).toMatchObject({ 'kt-pfad': encodeURIComponent('Einkauf.handschrift.svg'), 'kt-erwartet': '1000:' + new TextEncoder().encode(blattSchreiben(neuesBlatt())).length });
    expect(dok.hatUngespeichertes()).toBe(false);
  });

  it('"Speichern unter" nennt den Filter nach der Art, den Namen setzt die Rust-Seite', async () => {
    const t = new EinzeldateiAttrappe('Einkauf.handschrift.svg', '');
    // Der Dialog gab "Einkauf.svg" zurück, die Rust-Seite hat die Endung der Handschrift ergänzt.
    t.antworten.ablage_neue_datei = () => t.freigabe();
    const ziele = new TauriAblage(t).einzeldateiZiele();
    const r = await ziele.neueDateiWaehlen?.('Notiz.handschrift.svg');
    expect(r?.ok && r.wert.einzeldatei).toBe('Einkauf.handschrift.svg');
    await ziele.neueDateiWaehlen?.('Brief.md');
    const filter = t.aufrufe.filter((a) => a.befehl === 'ablage_neue_datei').map((a) => a.argumente);
    expect(filter).toEqual([
      { titel: TAURI_TEXTE.dialog.speichernUnter, filter: TAURI_TEXTE.dialog.handschrift, vorschlag: 'Notiz.handschrift.svg' },
      { titel: TAURI_TEXTE.dialog.speichernUnter, filter: TAURI_TEXTE.dialog.textdokumente, vorschlag: 'Brief.md' },
    ]);
  });

  it('"Datei öffnen" bietet Handschrift an, ein Bild im SVG-Format lehnt die Rust-Seite ab', async () => {
    const t = new EinzeldateiAttrappe('Logo.svg', '<svg/>');
    t.antworten.ablage_waehlen = () => {
      throw { art: 'ungueltiger_name' };
    };
    const r = await new TauriAblage(t).dateiWaehlen();
    expect(r.ok ? null : r.fehler.art).toBe('ungueltiger_name');
    expect(t.aufrufe.map((a) => a.befehl)).toEqual(['ablage_waehlen']);
    expect(t.aufrufe[0].argumente).toMatchObject({ art: 'datei', filter: TAURI_TEXTE.dialog.dokumente });
  });
});
