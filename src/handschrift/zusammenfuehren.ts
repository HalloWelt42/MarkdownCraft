/**
 * Drei-Wege-Zusammenführung zweier Stände einer Handschrift-Notiz über die Kennungen der Striche: Auf zwei
 * Geräten (Ordner mit einem Sync-Programm, zweiter Tab) entstehen gleichzeitig Striche. Ein Konfliktdialog ließe nur die
 * Wahl, die Striche einer Seite zu verlieren; Striche sind aber unabhängig, darum geht hier nichts verloren:
 *
 * - Striche der Datei bleiben in ihrer Reihenfolge, außer sie wurden hier seit der Basis entfernt (Radierer).
 * - Striche, die hier seit der Basis dazukamen, kommen dahinter, in ihrer Reihenfolge.
 * - Dort entfernte Striche bleiben entfernt.
 * - Ein geänderter Strich (verschoben, umgefärbt, andere Stärke) behält seine Kennung und trägt einen Stand (*   `stand.ts`). Haben ihn beide Seiten geändert, gilt die jüngere Änderung als Ganzes (Entscheidung des Nutzers vom
 *   04.12.2026); er steht genau einmal da, an seiner Stelle in der Datei. Radieren gewinnt immer gegen Ändern, egal
 *   was jünger ist.
 * - Formen genauso über ihre Kennungen.
 * - Kacheln und Zettel einer Buchseite über ihre Kennungen (`buchZusammengefuehrt`).
 * - Papier: das eigene, wenn es hier geändert wurde, sonst das der Datei. Breite und Höhe: die größeren. Fremde Elemente: die der
 *   Datei (MarkdownCraft ändert sie nie).
 *
 * Reine Textarbeit über `format/svg.ts`; null, wenn ein Stand sich nicht lesen lässt (dann bleibt der Konfliktdialog).
 */
import { buchZusammengefuehrt } from './buchseite';
import { formInhalt } from './format/formen';
import { blattLesen, blattSchreiben, strichInhalt } from './format/svg';
import type { Form } from './formen/modell';
import type { Blatt, Strich } from './modell';
import { gleichesPapier } from './papier/papier';
import { gleicheFassung, juengere, type MitStand } from './stand';
import { noetigeBreite, noetigeHoehe } from './seiten';

function gelesen(text: string): Blatt | null {
  const r = blattLesen(text);
  return r.ok ? r.blatt : null;
}

function gleichesBlattPapier(a: Blatt, b: Blatt): boolean {
  return gleichesPapier(a.papier, b.papier);
}

/** Was das Zusammenführen je Art von Dingen (Striche, Formen) braucht. */
interface Art<T extends MitStand> {
  /** Das Ding ohne Kennung und Stand als Text: entscheidet einen Gleichstand (`juengere`). */
  inhalt(x: T): string;
  /** Was keine Änderung je ändert: erkennt Änderungen älterer Fassungen (`alteAenderungen`). */
  herkunft(x: T): string;
}

const STRICHE: Art<Strich> = {
  inhalt: strichInhalt,
  // Verschieben, Färben und Stärke lassen Art, Beginn, Zeiten, Druck und Winkel je Punkt, wie sie sind.
  herkunft: (s) => [s.unbekannteArt ?? s.werkzeug, Math.round(s.beginn), s.ohneDruck, ...s.punkte.map((p) => `${p.t},${p.druck},${p.azimut},${p.hoehe}`)].join(';'),
};

const FORMEN: Art<Form> = {
  inhalt: formInhalt,
  // Griffe, Menü und Lasso lassen Art und Entstehung, wie sie sind.
  herkunft: (f) => `${f.art};${Math.round(f.beginn)}`,
};

const nachKennung = <T extends MitStand>(dinge: readonly T[]): Map<string, T> => new Map(dinge.map((x) => [x.id, x]));

/**
 * Änderungen älterer Fassungen (vor) auf einer Seite: Sie gaben einem geänderten Ding eine neue Kennung. Auf der
 * Seite fehlt dann ein Ding der Basis, und ein neues ohne Stand mit derselben Herkunft steht da. Mehrere mit derselben
 * Herkunft werden der Reihe nach zugeordnet. Liefert je Kennung der Basis das neue Ding.
 */
function alteAenderungen<T extends MitStand>(basis: readonly T[], seite: readonly T[], art: Art<T>): Map<string, T> {
  const nachfolger = new Map<string, T>();
  const da = new Set(seite.map((x) => x.id));
  const fehlend = new Map<string, T[]>();
  for (const x of basis) {
    if (da.has(x.id)) continue;
    const h = art.herkunft(x);
    fehlend.set(h, [...(fehlend.get(h) ?? []), x]);
  }
  if (!fehlend.size) return nachfolger;
  const inBasis = new Set(basis.map((x) => x.id));
  for (const x of seite) {
    if (inBasis.has(x.id) || x.stand !== undefined) continue;
    const vorgaenger = fehlend.get(art.herkunft(x))?.shift();
    if (vorgaenger) nachfolger.set(vorgaenger.id, x);
  }
  return nachfolger;
}

/**
 * Haben beide Seiten dasselbe Ding mit einer älteren Fassung geändert (`alteAenderungen`), stünde es sonst doppelt da:
 * Je neuem Ding der Datei das Gegenstück von hier; von beiden bleibt eines (`juengere`). Eine solche Änderung nur auf
 * einer Seite bleibt ein neues Ding, wie es die ältere Fassung geschrieben hat: Sie lässt sich von neu Gezeichnetem oder
 * Eingefügtem nicht sicher unterscheiden, und so geht nichts verloren.
 */
function doppelteAlteAenderungen<T extends MitStand>(basis: readonly T[], eigen: readonly T[], datei: readonly T[], art: Art<T>): Map<string, T> {
  const paare = new Map<string, T>();
  const hier = alteAenderungen(basis, eigen, art);
  if (!hier.size) return paare;
  for (const [vorgaenger, dort] of alteAenderungen(basis, datei, art)) {
    const gegenstueck = hier.get(vorgaenger);
    if (gegenstueck) paare.set(dort.id, gegenstueck);
  }
  return paare;
}

/**
 * Die Fassung eines Dings der Basis, das auf beiden Seiten steht: Hat nur eine Seite es geändert, deren; haben beide
 * es geändert, die jüngere (`juengere`, Gleichstand über den Inhalt).
 */
function geltend<T extends MitStand>(basis: T, eigen: T, datei: T, art: Art<T>): T {
  if (gleicheFassung(eigen, basis)) return datei;
  if (gleicheFassung(datei, basis)) return eigen;
  return juengere(datei, eigen, art.inhalt);
}

/**
 * Dinge mit Kennung aus drei Ständen: die der Datei in ihrer Reihenfolge, außer hier seit der Basis entfernt, je in der
 * geltenden Fassung; dahinter die hier neuen. Was eine Seite entfernt hat, bleibt weg, auch wenn die andere es geändert hat.
 */
function vereint<T extends MitStand>(basis: readonly T[], eigen: readonly T[], datei: readonly T[], art: Art<T>): T[] {
  const inBasis = nachKennung(basis);
  const hier = nachKennung(eigen);
  const inDatei = nachKennung(datei);
  const gegenstuecke = doppelteAlteAenderungen(basis, eigen, datei, art);
  const ersetztHier = new Set([...gegenstuecke.values()].map((x) => x.id));
  const geblieben: T[] = [];
  for (const x of datei) {
    const b = inBasis.get(x.id);
    const e = hier.get(x.id) ?? gegenstuecke.get(x.id);
    if (b) {
      if (e) geblieben.push(geltend(b, e, x, art));
    } else geblieben.push(e ? juengere(x, e, art.inhalt) : x);
  }
  return [...geblieben, ...eigen.filter((x) => !inBasis.has(x.id) && !inDatei.has(x.id) && !ersetztHier.has(x.id))];
}

/** Zusammengeführter Text aus `basis` (zuletzt gemeinsam), `eigen` (hier) und `fremd` (jetzt in der Datei). */
export function handschriftZusammenfuehren(basis: string, eigen: string, fremd: string): string | null {
  const b = gelesen(basis);
  const e = gelesen(eigen);
  const f = gelesen(fremd);
  if (!b || !e || !f) return null;
  // Papier und Symbol: hier geändert gilt das eigene, sonst das der Datei.
  const symbol = e.symbol === b.symbol ? f.symbol : e.symbol;
  const { symbol: _symbol, ...ohneSymbol } = f;
  const ergebnis: Blatt = {
    ...ohneSymbol,
    ...(symbol ? { symbol } : {}),
    papier: gleichesBlattPapier(e, b) ? f.papier : e.papier,
    breite: Math.max(e.breite, f.breite),
    hoehe: Math.max(e.hoehe, f.hoehe),
    striche: vereint(b.striche, e.striche, f.striche, STRICHE),
    formen: vereint(b.formen, e.formen, f.formen, FORMEN),
  };
  if (b.buch && e.buch && f.buch) ergebnis.buch = buchZusammengefuehrt(b.buch, e.buch, f.buch, ergebnis);
  ergebnis.hoehe = noetigeHoehe(ergebnis, ergebnis.striche, ergebnis.formen);
  ergebnis.breite = noetigeBreite(ergebnis, ergebnis.striche, ergebnis.formen);
  return blattSchreiben(ergebnis);
}
