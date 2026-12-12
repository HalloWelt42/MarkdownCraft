/**
 * Schreibzeilen des Schreibfelds: In welcher Zeile Striche und Vorschauwörter stehen, wann das Feld voll ist
 * und wie es nachrückt. Ist das Feld voll und geht das Schreiben in der letzten Zeile weiter, wandert die oberste Zeile
 * in den Text, alles davor Geschriebene rückt samt Strichen eine Zeile hoch, und in der letzten Zeile ist wieder Platz.
 * Was ab dem auslösenden Abschnitt geschrieben wird, bleibt stehen (der Stift sieht seine Striche nie springen). Ein
 * Rücksprung an den Zeilenanfang ohne Pause beginnt einen neuen Abschnitt (`ruecksprung`). Ob ein Abschnitt in einer
 * neuen Zeile beginnt (`neueZeile`), entscheidet, ob ein Trennstrich davor wegfällt.
 *
 * Reine Funktionen über unveränderlichen Abschnitten; Koordinaten in CSS-Pixeln des Felds, Zeilen wie gezeichnet
 * (`SCHREIBFELD.zeile`). Zugeordnet wird nach der Mitte eines Strichs oder Worts.
 */
import { rahmenVon } from '../modell';
import type { Abschnitt, FeldStrich } from './feld.svelte';
import { SCHREIBFELD, ZEILENHOEHE } from './vorgaben';
import { abschnittText, anfuegen, zeileAbtrennen, type VorschauWort } from './woerter';

/** Zeile (ab 0) an der Höhe `y`; darüber und darunter zählt die erste und die letzte Zeile. */
export function zeileBei(y: number, zeilen: number): number {
  const zeile = Math.floor((y - SCHREIBFELD.zeile.polster) / ZEILENHOEHE);
  return Math.max(0, Math.min(zeilen - 1, zeile));
}

export function strichZeile(s: FeldStrich, zeilen: number): number {
  const r = rahmenVon(s);
  return zeileBei((r.y0 + r.y1) / 2, zeilen);
}

export function wortZeile(w: VorschauWort, zeilen: number): number {
  return zeileBei(w.rahmen.y + w.rahmen.hoehe / 2, zeilen);
}

/** Zeilen, in denen ein Abschnitt sichtbar etwas trägt: erkannt seine Wörter, sonst seine Striche. */
export function inhaltZeilen(a: Abschnitt, zeilen: number): Set<number> {
  if (a.art === 'absatz') return new Set();
  if (a.stand === 'erkannt') return new Set(a.woerter.map((w) => wortZeile(w, zeilen)));
  return new Set(a.striche.map((s) => strichZeile(s, zeilen)));
}

/** Voll: Jede Zeile trägt Vorschau oder Striche. */
export function feldVoll(abschnitte: readonly Abschnitt[], zeilen: number): boolean {
  const belegt = new Set(abschnitte.flatMap((a) => [...inhaltZeilen(a, zeilen)]));
  return belegt.size >= zeilen;
}

/** Wo Geschriebenes aufhört: die Zeile seines letzten Strichs und der rechte Rand aller Striche darin. */
interface SchreibEnde {
  zeile: number;
  x: number;
}

function schreibEnde(striche: readonly FeldStrich[], zeilen: number): SchreibEnde | null {
  const letzter = striche.at(-1);
  if (!letzter) return null;
  const zeile = strichZeile(letzter, zeilen);
  return { zeile, x: Math.max(...striche.filter((s) => strichZeile(s, zeilen) === zeile).map((s) => rahmenVon(s).x1)) };
}

/** Setzt `strich` weit links vom Ende an, zurück an den Anfang der Zeile? */
function weitLinks(ende: SchreibEnde, strich: FeldStrich): boolean {
  return strich.punkte[0].x < ende.x - SCHREIBFELD.ruecksprung.abstand;
}

/**
 * Rücksprung: Setzt ein Strich in der Zeile, in der der offene Abschnitt zuletzt geschrieben wurde, weit links vom Ende
 * des darin Geschriebenen an (zurück an den Zeilenanfang, etwa in der letzten Zeile des vollen Felds), beginnt er neuen
 * Text. Am offenen Abschnitt läse die Erkennung ihn nach der Lage vor dem früher Geschriebenen. Kleine Striche (i-Punkt,
 * t-Strich) gehören zum Wort davor, auch weit links; ein Strich in einer anderen Zeile ist ein Zeilenwechsel.
 */
export function ruecksprung(offen: Abschnitt, strich: FeldStrich, zeilen: number): boolean {
  const ende = schreibEnde(offen.striche, zeilen);
  if (!ende || strich.punkte.length === 0) return false;
  if (strichZeile(strich, zeilen) !== ende.zeile) return false;
  const r = rahmenVon(strich);
  if (r.y1 - r.y0 < SCHREIBFELD.ruecksprung.zeichenAb) return false;
  return weitLinks(ende, strich);
}

/**
 * Beginnt ein neuer Abschnitt mit `strich` in einer neuen Zeile nach dem zuvor Geschriebenen (`davor`, dessen Striche
 * in derselben Lage)? Ja in einer anderen Zeile und nach einem Rücksprung an den Zeilenanfang: Dann stand das Wort davor
 * am Ende seiner Zeile. Setzt er in derselben Zeile dahinter an, geht die Zeile weiter. Ohne Striche davor
 * ist nichts über die Lage bekannt: nein.
 */
export function neueZeile(davor: readonly FeldStrich[], strich: FeldStrich, zeilen: number): boolean {
  const ende = schreibEnde(davor, zeilen);
  if (!ende || strich.punkte.length === 0) return false;
  return strichZeile(strich, zeilen) !== ende.zeile || weitLinks(ende, strich);
}

/**
 * Die oberste Zeile vor dem auslösenden Abschnitt:
 * - `warten`: Darin wird noch geschrieben, erkannt oder ein Wort neu geschrieben, oder ein Wort, das mitrückt, wird
 *   gerade neu geschrieben (seine Striche sprängen unter dem Stift weg).
 * - `wieBisher`: Sie lässt sich nicht in der Reihenfolge des Schreibens abtrennen (nicht lesbare Striche, ein Absatz
 *   davor, Späteres oben neben Früherem); dann geht alles davor in den Text wie beim Weiterschreiben sonst.
 * - `bereit`: Ihr Text (leer, wenn oben nichts mehr steht) geht als ein Schritt an die Schreibmarke, dann `nachOben`;
 *   `neueZeile` vom Abschnitt, mit dem sie beginnt. Teile mehrerer Abschnitte schließen aneinander an wie an der
 *   Schreibmarke, nach `neueZeile` des späteren.
 */
export type ObersteZeile = { art: 'warten' } | { art: 'wieBisher' } | { art: 'bereit'; text: string; neueZeile: boolean };

export function obersteZeile(abschnitte: readonly Abschnitt[], ausloeser: string, zeilen: number): ObersteZeile {
  const grenze = abschnitte.findIndex((a) => a.id === ausloeser);
  const davor = abschnitte.slice(0, grenze < 0 ? abschnitte.length : grenze).filter((a) => !a.ziel);
  const korrekturen = abschnitte.filter((a) => a.ziel);
  const rueckt = new Set(davor.map((a) => a.id));
  if (korrekturen.some((k) => k.stand === 'offen' && !!k.ziel && rueckt.has(k.ziel.abschnitt))) return { art: 'warten' };
  const teile: { text: string; neueZeile: boolean }[] = [];
  let dahinter = false;
  for (const a of davor) {
    if (!inhaltZeilen(a, zeilen).has(0)) {
      dahinter = true;
      continue;
    }
    if (dahinter || a.stand === 'fehler') return { art: 'wieBisher' };
    if (a.stand !== 'erkannt') return { art: 'warten' };
    const obenKorrigiert = korrekturen.some((k) => {
      const wort = k.ziel?.abschnitt === a.id ? a.woerter.find((w) => w.id === k.ziel?.wort) : undefined;
      return !!wort && wortZeile(wort, zeilen) === 0;
    });
    if (obenKorrigiert) return { art: 'warten' };
    const { oben, rest } = zeileAbtrennen(a.woerter, (w) => wortZeile(w, zeilen) === 0);
    if (oben.length) teile.push({ text: abschnittText(oben), neueZeile: !!a.neueZeile });
    if (rest.length) dahinter = true;
  }
  const text = teile.reduce((bisher, teil) => anfuegen(bisher, teil.text, teil.neueZeile), '');
  return { art: 'bereit', text, neueZeile: teile[0]?.neueZeile ?? false };
}

function strichHoch(s: FeldStrich): FeldStrich {
  return { ...s, punkte: s.punkte.map((p) => ({ ...p, y: p.y - ZEILENHOEHE })) };
}

function wortHoch(w: VorschauWort): VorschauWort {
  return { ...w, rahmen: { ...w.rahmen, y: w.rahmen.y - ZEILENHOEHE } };
}

/**
 * Nachrücken: Vor dem auslösenden Abschnitt fällt alles in der obersten Zeile weg (es steht im Text), der Rest rückt
 * eine Zeile hoch, Korrekturen mit ihrem Wort. Der Auslöser und alles danach bleibt stehen. Was gerade erkannt wird,
 * geht danach erneut raus (die Antwort hätte die alte Lage). Gilt ebenso für frühere Stände von Rückgängig: Fehlt dort
 * der Auslöser, rückt alles. Ging von einem Abschnitt die oberste Zeile in den Text, beginnt sein Rest in einer neuen
 * Zeile (`neueZeile`).
 */
export function nachOben(abschnitte: readonly Abschnitt[], ausloeser: string, zeilen: number): Abschnitt[] {
  const grenze = abschnitte.findIndex((a) => a.id === ausloeser);
  const rueckt = new Set(abschnitte.slice(0, grenze < 0 ? abschnitte.length : grenze).filter((a) => !a.ziel).map((a) => a.id));
  const wortOben = (abschnitt: string, wort: string) => {
    const w = abschnitte.find((a) => a.id === abschnitt)?.woerter.find((x) => x.id === wort);
    return !!w && wortZeile(w, zeilen) === 0;
  };
  return abschnitte.flatMap((a): Abschnitt[] => {
    if (a.id === ausloeser) return [{ ...a, nachruecken: false }];
    if (a.ziel) {
      if (!rueckt.has(a.ziel.abschnitt)) return [a];
      return wortOben(a.ziel.abschnitt, a.ziel.wort) ? [] : [neuSenden({ ...a, striche: a.striche.map(strichHoch) })];
    }
    if (!rueckt.has(a.id) || a.art === 'absatz') return [a];
    const striche = a.striche.filter((s) => strichZeile(s, zeilen) > 0).map(strichHoch);
    if (a.stand === 'erkannt') {
      const { oben, rest } = zeileAbtrennen(a.woerter, (w) => wortZeile(w, zeilen) === 0);
      return rest.length ? [{ ...a, woerter: rest.map(wortHoch), striche, neueZeile: oben.length > 0 || !!a.neueZeile }] : [];
    }
    return striche.length ? [neuSenden({ ...a, striche, neueZeile: striche.length < a.striche.length || !!a.neueZeile })] : [];
  });
}

function neuSenden(a: Abschnitt): Abschnitt {
  return a.stand === 'erkennt' ? { ...a, stand: 'wartet', fassung: a.fassung + 1 } : a;
}
