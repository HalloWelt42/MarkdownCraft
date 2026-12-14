/**
 * Texterkennung der Scanmappe (Stufe E): Seiten lesen, Korrekturen speichern, Text in ein Dokument
 * übernehmen. Regeln in `scan/text.ts`, Abruf über den Sync-Dienst (`anbindungen.textLesen`), gespeichert in
 * `mappe.json` (Angabe `texte`) über `mappeAendern`.
 *
 * Neu lesen überschreibt keine Korrektur ohne Nachfrage. Übernehmen legt ein neues Dokument neben der Mappe an oder
 * hängt an ein zuletzt geöffnetes an; geschrieben wird dabei mit dem gelesenen Stand (`erwartet`), so geht keine
 * Änderung eines anderen Geräts verloren.
 */
import { AUSGABE } from '$ausgabe';
import type { RelPfad } from '../../ablage/schnittstelle';
import { anbindungen, AnbindungsFehler, TEXTERKENNUNG } from '../../kern/anbindungen.svelte';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dateiName, elternPfad, istMarkdown } from '../../kern/pfade';
import { seitenTextSetzen } from '../../scan/mappe';
import { ausgabeText, rahmenPassen, seitenTextAus, textImBereich, TEXTERKENNUNG as REGELN, type Ausgabe, type SeitenText, type TextRahmen, type Zusammenfuegen } from '../../scan/text';
import { T } from '../../texte/huelle';
import * as aktion from '../dienste/aktionen';
import { fehlerText } from '../logik/fehler';
import { bestaetigen } from '../zustand/dialoge.svelte';
import { melden } from '../zustand/meldungen.svelte';
import { arbeit, arbeitBeginnen, arbeitEnde, mappeAendern } from './mappe.svelte';
import { mappen, type ScanSeite } from './mappen.svelte';
import { lesen } from './lesen.svelte';

const L = T.scan.lesen;

/**
 * Kann jetzt gelesen werden? Sonst der Satz, warum nicht (für einen gesperrten Knopf). Eine Ausgabe ohne Anbindungen
 * (Basic im Browser) nennt keinen Grund: Lesen gibt es dort nicht.
 */
export function lesenMoeglich(): { ja: true } | { ja: false; warum: string | null } {
  if (!AUSGABE.faehigkeiten.anbindungen) return { ja: false, warum: null };
  if (anbindungen.kannTexterkennung()) return { ja: true };
  if (anbindungen.dienst !== 'verbunden') return { ja: false, warum: L.ohneDienst };
  return { ja: false, warum: L.nichtBereit(anbindungen.nach(TEXTERKENNUNG)?.meldung ?? '') };
}

/** Gespeicherter Text einer Seite (reaktiv). */
export function seitenText(ordner: RelPfad, name: string): SeitenText | undefined {
  return mappen.stand(ordner)?.angaben?.texte[name];
}

type Lesung = { ok: true; text: SeitenText } | { ok: false; meldung: string; /** Der Dienst ist weg: weitere Seiten gar nicht erst versuchen. */ abbrechen: boolean };

/** Liest eine Seite, ohne zu speichern und ohne zu melden (das tut der Aufrufer). */
async function lesenOhneSpeichern(seite: ScanSeite, wahl: Zusammenfuegen): Promise<Lesung> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return { ok: false, meldung: L.fehler.keineVerbindung, abbrechen: true };
  const r = await bereich.leseBinaer(seite.datei);
  if (!r.ok) return { ok: false, meldung: fehlerText(r.fehler, 'lesen'), abbrechen: false };
  try {
    const bild = new Blob([r.wert.daten as Uint8Array<ArrayBuffer>], { type: bildArt(seite.name) });
    return { ok: true, text: seitenTextAus(await anbindungen.textLesen(bild, REGELN.sprachen, L.fehler), wahl) };
  } catch (f) {
    if (!(f instanceof AnbindungsFehler)) return { ok: false, meldung: L.fehler.keineVerbindung, abbrechen: true };
    return { ok: false, meldung: f.message, abbrechen: f.status === null || f.status === 403 || f.status === 404 || f.status === 503 };
  }
}

function bildArt(name: string): string {
  const klein = name.toLowerCase();
  if (klein.endsWith('.png')) return 'image/png';
  if (klein.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

/** Liest eine Seite und speichert ihren Text. Eine korrigierte Seite wird erst nach Nachfrage neu gelesen. */
export async function seiteLesen(ordner: RelPfad, seite: ScanSeite, wahl: Zusammenfuegen): Promise<SeitenText | null> {
  const alt = seitenText(ordner, seite.name);
  if (alt?.verbessert) {
    const ja = await bestaetigen({
      titel: L.neuFrage(seite.nummer),
      text: L.neuText,
      knopf: L.neuKnopf,
      gefahr: true,
      angaben: [{ name: L.seiteAngabe, wert: String(seite.nummer) }],
    });
    if (!ja) return null;
  }
  const l = await lesenOhneSpeichern(seite, wahl);
  if (!l.ok) {
    melden(l.meldung, 'fehler');
    return null;
  }
  const m = await mappeAendern(ordner, (m) => seitenTextSetzen(m, seite.name, l.text));
  return m ? l.text : null;
}

/** Text einer Seite nach deiner Korrektur speichern. */
export async function textSpeichern(ordner: RelPfad, name: string, text: SeitenText): Promise<boolean> {
  return !!(await mappeAendern(ordner, (m) => seitenTextSetzen(m, name, text)));
}

/**
 * Liest mehrere Seiten nacheinander (Fortschritt in der Mappe); Seiten mit Korrekturen bleiben, wie sie sind. Gibt die
 * Texte der gelesenen und schon vorhandenen Seiten in ihrer Reihenfolge zurück.
 */
export async function seitenLesen(ordner: RelPfad, seiten: readonly ScanSeite[], wahl: Zusammenfuegen & { nurOhneText: boolean }): Promise<{ nummer: number; text: string }[]> {
  const aus: { nummer: number; text: string }[] = [];
  const zuLesen = seiten.filter((s) => {
    const t = seitenText(ordner, s.name);
    return !t || (!wahl.nurOhneText && !t.verbessert);
  });
  arbeitBeginnen(ordner, L.liest, zuLesen.length);
  let gelesen = 0;
  let letzterFehler = '';
  /** Der Dienst ist weg: keine weitere Seite versuchen, vorhandene Texte aber noch mitnehmen. */
  let dienstWeg = false;
  try {
    for (const s of seiten) {
      if (zuLesen.includes(s) && !dienstWeg) {
        const l = await lesenOhneSpeichern(s, wahl);
        arbeit.fertig++;
        if (!l.ok) {
          letzterFehler = l.meldung;
          dienstWeg = l.abbrechen;
          continue;
        }
        if (await mappeAendern(ordner, (m) => seitenTextSetzen(m, s.name, l.text))) gelesen++;
      }
      const t = seitenText(ordner, s.name);
      if (t) aus.push({ nummer: s.nummer, text: t.text });
    }
  } finally {
    arbeitEnde();
  }
  if (letzterFehler) melden(`${L.teilweise(gelesen, zuLesen.length)} ${letzterFehler}`, 'fehler');
  else melden(L.fertig(gelesen), 'info');
  return aus;
}

/**
 * Neuer Bereich auf einer Seite: Ist die Seite gelesen und passt ihr Text noch zum Bild, steht der Text gleich da; sonst
 * wird die Seite zuerst gelesen. Misslingt das, fällt der Bereich wieder weg.
 */
export async function bereichLesen(ordner: RelPfad, seite: ScanSeite, rahmen: TextRahmen, wahl: Zusammenfuegen, masse: { b: number; h: number } | null): Promise<void> {
  const da = seitenText(ordner, seite.name);
  const passt = da && (!masse || rahmenPassen(da, masse.b, masse.h));
  const b = lesen.hinzufuegen(seite.name, rahmen, passt ? textImBereich(da.zeilen, rahmen, wahl) : null);
  if (passt) return;
  const t = await seiteLesen(ordner, seite, wahl);
  if (!t) lesen.entfernen(b.id);
  else lesen.textSetzen(b.id, textImBereich(t.zeilen, rahmen, wahl));
}

// ---------- Übernehmen ----------

/** Markdown aus Teilen mehrerer Seiten oder Bereiche. */
export function ausgabe(teile: readonly { nummer: number; text: string }[], wahl: Ausgabe): string {
  return ausgabeText(teile, wahl, (n) => L.seiteUeberschrift(n));
}

export async function kopieren(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    melden(L.kopiert, 'info');
  } catch {
    melden(L.nichtKopiert, 'fehler');
  }
}

/** Neues Dokument "<Mappe>, Text" neben der Mappe; danach lässt es sich öffnen. */
export async function inNeuesDokument(ordner: RelPfad, titel: string, text: string): Promise<boolean> {
  const eltern = elternPfad(ordner);
  const knoten = eltern ? arbeitsbereich.knoten(eltern) : undefined;
  const r = await arbeitsbereich.seiteAnlegen(knoten?.id ?? null, L.dokumentTitel(titel), `${text}\n`);
  if (!r.ok) {
    melden(fehlerText(r.fehler, 'anlegen'), 'fehler');
    return false;
  }
  const pfad = r.wert;
  melden(L.angelegt(dateiName(pfad)), 'info', { titel: L.oeffnen, ausfuehren: () => void aktion.seiteOeffnen(pfad) });
  return true;
}

/** Zuletzt geöffnete Dokumente (Markdown) als Ziel zum Anhängen. */
export function anhaengZiele(hoechstens = 3): { pfad: RelPfad; titel: string }[] {
  return arbeitsbereich.zustand.zuletzt
    .filter((p) => istMarkdown(p))
    .slice(0, hoechstens)
    .map((p) => ({ pfad: p, titel: arbeitsbereich.knoten(p)?.titel ?? dateiName(p) }));
}

/** Hängt den Text an ein Dokument an (mit dem gelesenen Stand geschrieben). */
export async function anDokumentAnhaengen(pfad: RelPfad, text: string): Promise<boolean> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return false;
  for (let versuch = 0; versuch < 2; versuch++) {
    const r = await bereich.leseText(pfad);
    if (!r.ok) {
      melden(fehlerText(r.fehler, 'oeffnen'), 'fehler');
      return false;
    }
    const davor = r.wert.text.replace(/\s+$/, '');
    const neu = `${davor ? `${davor}\n\n` : ''}${text}\n`;
    const w = await bereich.schreibeText(pfad, neu, { erwartet: r.wert.fassung, basisText: r.wert.text });
    if (w.ok) {
      await arbeitsbereich.neuLaden();
      const titel = arbeitsbereich.knoten(pfad)?.titel ?? dateiName(pfad);
      melden(L.angehaengt(titel), 'info', { titel: L.oeffnen, ausfuehren: () => void aktion.seiteOeffnen(pfad) });
      return true;
    }
    if (w.fehler.art !== 'konflikt') {
      melden(fehlerText(w.fehler, 'speichern'), 'fehler');
      return false;
    }
  }
  melden(L.anhaengenKonflikt, 'fehler');
  return false;
}
