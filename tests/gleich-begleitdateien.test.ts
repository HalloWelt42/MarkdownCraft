/**
 * Gemeinsame Probe für den Spiegel der Seiten (Kommentare unter `.klartext/kommentare/`) mit dem Sync-Dienst.
 * Die Fälle stehen in dienst/tests/gleich_begleitdateien.json, die auch pytest durchspielt (tests/test_begleitdateien.py,
 * beide Speicher des Dienstes). Hier laufen sie durch Ordner im Browser (mit und ohne Unterschied von Groß und Klein),
 * durch die App gegen eine Attrappe ihrer Rust-Befehle und durch die Projektion ohne Netz (`spiegelHerkunftIm`): Was das
 * Gerät vor dem Senden an jeder Seite zeigt, ist das, was der Dienst nach dem Senden dort hat.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { seiteImSpiegel } from '../src/ablage/begleitdateien';
import type { Arbeitsbereich, Fassung, RelPfad } from '../src/ablage/schnittstelle';
import { TauriAblage, type AufrufOptionen, type TauriAufrufe } from '../src/ablage/tauri';
import type { DienstEintrag } from '../src/ablage/zentral-dienst';
import { spiegelHerkunftIm } from '../src/ablage/zentral-umbau';
import type { AusgangEintrag } from '../src/ablage/zentral-zwischenspeicher';
import { neuerVorgang } from '../src/kern/vorgang';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

interface Handlung {
  art: 'verschieben' | 'kopieren' | 'neue_seite' | 'schreiben' | 'papierkorb' | 'ordner_anlegen';
  von?: RelPfad;
  nach?: RelPfad;
  pfad?: RelPfad;
  text?: string;
}

interface Fall {
  name: string;
  vorher: Record<RelPfad, string>;
  handlungen: Handlung[];
  nachher: Record<RelPfad, string>;
  beiseite: Record<RelPfad, string>;
}

const probe = JSON.parse(readFileSync('dienst/tests/gleich_begleitdateien.json', 'utf-8')) as { faelle: Fall[] };
const faelle = probe.faelle.map((f) => [f.name, f] as const);
const SPIEGEL = '.klartext/kommentare/';
const KORB = '.klartext/papierkorb/';

/** Alle Dateien danach, aufgeteilt wie in der Probe: außerhalb des Papierkorbs und was davon beiseitegelegt wurde. */
function ergebnis(alle: Record<RelPfad, string>): Pick<Fall, 'nachher' | 'beiseite'> {
  const nachher: Record<RelPfad, string> = {};
  const beiseite: Record<RelPfad, string> = {};
  for (const [pfad, text] of Object.entries(alle)) {
    if (pfad.startsWith(KORB)) {
      const rest = pfad.slice(KORB.length).split('/').slice(1).join('/');
      if (rest.startsWith(SPIEGEL)) beiseite[rest] = text;
    } else if (!pfad.startsWith('.klartext/') || pfad.startsWith(SPIEGEL)) nachher[pfad] = text;
  }
  return { nachher, beiseite };
}

async function handeln(b: Arbeitsbereich, h: Handlung): Promise<void> {
  const r =
    h.art === 'verschieben'
      ? await b.verschieben(h.von!, h.nach!)
      : h.art === 'kopieren'
        ? await b.kopieren(h.von!, h.nach!)
        : h.art === 'neue_seite'
          ? await b.schreibeText(h.pfad!, h.text!, { neu: true, vorgang: neuerVorgang('seite', 'Neu') })
          : h.art === 'schreiben'
            ? await b.schreibeText(h.pfad!, h.text!)
            : h.art === 'ordner_anlegen'
              ? await b.ordnerAnlegen(h.pfad!, { vorgang: neuerVorgang('ordner', 'Neu') })
              : await b.inPapierkorb(h.pfad!);
  if (!r.ok) throw new Error(`${h.art}: ${r.fehler.art} ${r.fehler.pfad ?? ''}`);
}

describe.each([false, true])('Ordner im Browser (Groß und Klein egal: %s)', (grossKleinEgal) => {
  it.each(faelle)('%s', async (_, fall) => {
    const fs = await attrappe(fall.vorher, { grossKleinEgal }).bereit();
    const bereich = new OrdnerArbeitsbereich({
      id: 'probe',
      name: 'Probe',
      art: 'browser-speicher',
      wurzel: fs.wurzel,
      faehigkeiten: FAEHIGKEITEN_ORDNER,
      beobachter: null,
      uhr: fs.uhr.tick,
      adressen: adressenAttrappe(),
    });
    for (const h of fall.handlungen) await handeln(bereich, h);
    const alle = Object.fromEntries(fs.pfade().filter((p) => !p.endsWith('/')).map((p) => [p, fs.lesen(p) ?? '']));
    expect(ergebnis(alle)).toEqual({ nachher: fall.nachher, beiseite: fall.beiseite });
  });
});

/**
 * Die Rust-Befehle der App, wie `src-tauri/src/bereiche.rs` sie ausführt, im Arbeitsspeicher: Verschieben legt
 * fehlende Ordner an und lehnt ein belegtes Ziel ab, Schreiben mit `kt-neu` ebenso, der Papierkorb ist der des Systems.
 */
class AppAttrappe implements TauriAufrufe {
  readonly dateien = new Map<RelPfad, string>();
  private readonly ordner = new Set<RelPfad>();
  private zeit = 1;

  constructor(vorher: Record<RelPfad, string>) {
    for (const [pfad, text] of Object.entries(vorher)) this.schreiben(pfad, text);
  }

  async aufrufen<T>(befehl: string, argumente?: Record<string, unknown> | Uint8Array, optionen?: AufrufOptionen): Promise<T> {
    const a = (argumente ?? {}) as Record<string, string>;
    switch (befehl) {
      case 'ablage_oeffnen':
        return { id: a.id, name: 'Probe', wurzel: '/Probe', speicher: false, sitzung: 's1' } as T;
      case 'bereich_info':
        if (this.dateien.has(a.pfad)) return { pfad: a.pfad, name: a.pfad, art: 'datei', fassung: this.fassung(a.pfad) } as T;
        if (this.ordner.has(a.pfad)) return { pfad: a.pfad, name: a.pfad, art: 'ordner' } as T;
        throw { art: 'nicht_gefunden', pfad: a.pfad };
      case 'bereich_verschieben':
        this.umziehen(a.pfad, a.ziel, false);
        return a.ziel as T;
      case 'bereich_kopieren':
        this.umziehen(a.pfad, a.ziel, true);
        return a.ziel as T;
      case 'bereich_ordner_anlegen':
        this.elternAnlegen(`${a.pfad}/`);
        return undefined as T;
      case 'bereich_schreiben': {
        const kopf = (optionen?.headers ?? {}) as Record<string, string>;
        const pfad = decodeURIComponent(kopf['kt-pfad']);
        if (kopf['kt-neu'] && this.belegt(pfad)) throw { art: 'existiert_schon', pfad };
        this.schreiben(pfad, new TextDecoder().decode(argumente as Uint8Array));
        return this.fassung(pfad) as T;
      }
      case 'bereich_papierkorb':
        if (!this.belegt(a.pfad)) throw { art: 'nicht_gefunden', pfad: a.pfad };
        this.entfernen(a.pfad);
        return undefined as T;
      default:
        return null as T;
    }
  }

  async hoeren<T>(_ereignis: string, _rueckruf: (nutzlast: T) => void): Promise<() => void> {
    return () => undefined;
  }

  dateiAdresse(pfad: string): string {
    return pfad;
  }

  private belegt(pfad: RelPfad): boolean {
    return this.dateien.has(pfad) || this.ordner.has(pfad);
  }

  private fassung(pfad: RelPfad): Fassung {
    return { geaendert: this.zeit, groesse: (this.dateien.get(pfad) ?? '').length };
  }

  private elternAnlegen(pfad: RelPfad): void {
    const teile = pfad.split('/');
    for (let i = 1; i < teile.length; i++) this.ordner.add(teile.slice(0, i).join('/'));
  }

  private schreiben(pfad: RelPfad, text: string): void {
    this.elternAnlegen(pfad);
    this.dateien.set(pfad, text);
    this.zeit++;
  }

  private unter(pfad: RelPfad): { dateien: RelPfad[]; ordner: RelPfad[] } {
    const darin = (p: RelPfad) => p === pfad || p.startsWith(`${pfad}/`);
    return { dateien: [...this.dateien.keys()].filter(darin), ordner: [...this.ordner].filter(darin) };
  }

  private umziehen(von: RelPfad, nach: RelPfad, kopie: boolean): void {
    if (!this.belegt(von)) throw { art: 'nicht_gefunden', pfad: von };
    if (this.belegt(nach)) throw { art: 'existiert_schon', pfad: nach };
    const { dateien, ordner } = this.unter(von);
    this.elternAnlegen(nach);
    for (const o of ordner) this.ordner.add(nach + o.slice(von.length));
    for (const d of dateien) this.dateien.set(nach + d.slice(von.length), this.dateien.get(d)!);
    if (!kopie) this.entfernen(von);
    else this.zeit++;
  }

  private entfernen(pfad: RelPfad): void {
    const { dateien, ordner } = this.unter(pfad);
    for (const d of dateien) this.dateien.delete(d);
    for (const o of ordner) this.ordner.delete(o);
    this.zeit++;
  }
}

describe('App (Rust-Befehle als Attrappe)', () => {
  it.each(faelle)('%s', async (_, fall) => {
    const app = new AppAttrappe(fall.vorher);
    const r = await new TauriAblage(app).wiederOeffnen('probe');
    if (!r.ok) throw new Error(r.fehler.art);
    for (const h of fall.handlungen) await handeln(r.wert, h);
    expect(ergebnis(Object.fromEntries(app.dateien))).toEqual({ nachher: fall.nachher, beiseite: fall.beiseite });
  });
});

describe('ohne Netz im Gerät: die Projektion zeigt an jeder Seite, was der Dienst nach dem Senden dort hat', () => {
  /** Baum beim Dienst vor den Handlungen (ohne `.klartext/`, den er nicht zeigt). */
  function baumAus(vorher: Record<RelPfad, string>): DienstEintrag[] {
    const dateien = Object.keys(vorher).filter((p) => !p.startsWith('.klartext/'));
    const ordner = new Set(dateien.flatMap((p) => p.split('/').slice(0, -1).map((_, i, t) => t.slice(0, i + 1).join('/'))));
    return [
      ...[...ordner].map((pfad): DienstEintrag => ({ pfad, name: pfad.split('/').pop()!, art: 'ordner', groesse: 0, geaendert: 1 })),
      ...dateien.map((pfad): DienstEintrag => ({ pfad, name: pfad.split('/').pop()!, art: 'datei', groesse: 1, geaendert: 1, fassung: `f-${pfad}` })),
    ];
  }

  function eintragAus(h: Handlung, folge: number): AusgangEintrag {
    const grund = { bereich: 'nas:probe', geraet: 'g', nummer: 0, folge, seit: 0, zeit: 0 };
    if (h.art === 'neue_seite') return { ...grund, pfad: h.pfad!, art: 'text', text: h.text, nurAnlegen: true, vorgang: neuerVorgang('seite', 'Neu') };
    if (h.art === 'schreiben') return { ...grund, pfad: h.pfad!, art: 'text', text: h.text };
    if (h.art === 'papierkorb') return { ...grund, pfad: h.pfad!, art: 'umbau', umbau: { aktion: 'papierkorb' } };
    if (h.art === 'ordner_anlegen') return { ...grund, pfad: h.pfad!, art: 'umbau', umbau: { aktion: 'ordner' } };
    return { ...grund, pfad: h.von!, art: 'umbau', umbau: { aktion: h.art, ziel: h.nach! } };
  }

  /** Spiegeldateien der Seiten, die es danach gibt: als Datei oder als Seite ohne Text eines Ordners (auch eines neuen). */
  function spiegelDerSeiten(fall: Fall): RelPfad[] {
    const dateien = Object.keys(fall.nachher).filter((p) => !p.startsWith('.klartext/'));
    const angelegt = fall.handlungen.filter((h) => h.art === 'ordner_anlegen').map((h) => h.pfad!);
    const ordner = new Set([...angelegt, ...dateien.flatMap((p) => p.split('/').slice(0, -1).map((_, i, t) => t.slice(0, i + 1).join('/')))]);
    const seiten = new Set([...dateien, ...[...ordner].map((o) => `${o}.md`)]);
    const kandidaten = new Set([...Object.keys(fall.vorher), ...Object.keys(fall.nachher), ...[...seiten].map((s) => `${SPIEGEL}${s}.json`)]);
    return [...kandidaten].filter((p) => {
      const im = seiteImSpiegel(p);
      return !!im && im.datei && seiten.has(im.seite);
    });
  }

  it.each(faelle)('%s', (_, fall) => {
    const baum = baumAus(fall.vorher);
    const eintraege = fall.handlungen.map(eintragAus);
    const gezeigt = (pfad: RelPfad): string | null => {
      const h = spiegelHerkunftIm(baum, eintraege, pfad);
      if (h.art === 'ohne') return null;
      if (h.art === 'eintrag') return h.eintrag.text ?? null;
      return fall.vorher[h.pfad] ?? null;
    };
    const pfade = spiegelDerSeiten(fall);
    expect(pfade.length).toBeGreaterThan(0);
    expect(Object.fromEntries(pfade.map((p) => [p, gezeigt(p)]))).toEqual(Object.fromEntries(pfade.map((p) => [p, fall.nachher[p] ?? null])));
  });
});
