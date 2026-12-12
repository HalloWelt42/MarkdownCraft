/**
 * Vorgemerkte Umbauten der Ablage "zentral" als reine Regeln, ohne Netz und ohne Speicher:
 *
 * - Projektion: wie der Bereich aussieht, wenn alles im Ausgang beim Dienst angekommen ist. Sie spielt die Einträge in
 *   ihrer Reihenfolge auf dem zuletzt bekannten Baum des Dienstes ab und merkt je Datei, woher ihr Inhalt kommt (Pfad
 *   beim Dienst oder ein Eintrag des Ausgangs). So zeigen Baum und Lesen sofort den neuen Stand, und nichts im Ausgang
 *   muss beim Vormerken umziehen.
 * - Reihenfolge: Ein Eintrag wartet auf jeden früheren, der denselben Pfad berührt (Pfad, Ordner darüber oder darunter),
 *   Umbauten derselben Handlung warten aufeinander. Alles andere geht unabhängig hinaus.
 * - Offen: Ein Schreibvorgang nimmt Neueres nur auf, solange kein späterer Umbau seinen Pfad berührt; sonst ginge das
 *   Neuere vor dem Umbau hinaus (in den Papierkorb, in eine Kopie).
 * - Umschreiben, freie Namen und die Wahl, die ein Zusammenstoß bietet.
 * - Gehaltenes: Ein Text, den der Speicher endgültig abgelehnt hat, hält nichts auf. Geht ein Umbau hinaus,
 *   der ihn berührt, folgt er ihm (`nachzugVon`): Umbenennen und Verschieben nehmen ihn an den neuen Ort mit, mit dem
 *   Papierkorb seiner Seite geht er in den Papierkorb des Bereichs. Verworfen wird er nur, wenn ein späterer Eintrag
 *   derselben Kette Neueres trägt (`ueberholt`). So geht nichts verloren, und nichts bleibt hängen.
 * - Spiegel der Seiten (Kommentare, `begleitdateien.ts`): Der Dienst nimmt ihn mit jedem Umbau mit. Bis dahin führt
 *   `spiegelHerkunft` mit derselben Regel zum Ort, an dem sein Inhalt liegt, und ein Pfad im Spiegel berührt die Seite,
 *   zu der er gehört: Was ihn schreibt, geht erst nach dem Umbau ihrer Seite hinaus.
 */
import type { RelPfad, Vorgang, VorgangsArt } from './schnittstelle';
import type { DienstEintrag } from './zentral-dienst';
import type { AusgangEintrag, Erwartet, Umbau, Zusammenstoss } from './zentral-zwischenspeicher';
import { seiteImSpiegel } from './begleitdateien';
import { dateiName, elternPfad, endung, istHandschrift, istMarkdown, istReinText, istSeitenDatei, liegtIn, ohneEndung, praefixTauschen, verbinden } from '../kern/pfade';
import { kuenftigeSeite } from '../kern/seitenpfade';

// ---- Projektion ----

export type Inhalt = { art: 'speicher'; pfad: RelPfad } | { art: 'eintrag'; eintrag: AusgangEintrag };

export interface ProjEintrag {
  pfad: RelPfad;
  name: string;
  art: 'datei' | 'ordner';
  /** Eintrag beim Dienst, aus dem er stammt (an seinem Ort dort): Größe, Zeit, Fassung. */
  speicher?: DienstEintrag;
  /** Woher der Inhalt einer Datei kommt. */
  inhalt?: Inhalt;
  /** Entsteht erst durch Vorgemerktes oder kam durch einen vorgemerkten Umbau hierher (Wurzel des Umbaus). */
  vorgemerkt: boolean;
  /** Entsteht durch eine vorgemerkte Kopie. */
  kopie: boolean;
}

export type Projektion = ReadonlyMap<RelPfad, ProjEintrag>;

/** Spielt die Einträge eines Bereichs (in ihrer Reihenfolge) auf dem Baum des Dienstes ab. */
export function projizieren(baum: readonly DienstEintrag[], ausgang: readonly AusgangEintrag[]): Map<RelPfad, ProjEintrag> {
  const m = new Map<RelPfad, ProjEintrag>();
  for (const e of baum) {
    m.set(e.pfad, {
      pfad: e.pfad,
      name: e.name,
      art: e.art,
      speicher: e,
      inhalt: e.art === 'datei' ? { art: 'speicher', pfad: e.pfad } : undefined,
      vorgemerkt: false,
      kopie: false,
    });
  }
  for (const e of ausgang) anwenden(m, e);
  return m;
}

/** Wirkung eines Eintrags auf die Projektion; was nicht passt (Quelle fehlt, Ziel belegt), lässt sie, wie sie ist. */
export function anwenden(m: Map<RelPfad, ProjEintrag>, e: AusgangEintrag): void {
  if (e.art !== 'umbau') {
    const da = m.get(e.pfad);
    if (da?.art === 'ordner') return;
    if (!da) elternSicherstellen(m, e.pfad);
    m.set(e.pfad, { ...(da ?? leer(e.pfad, 'datei')), inhalt: { art: 'eintrag', eintrag: e }, vorgemerkt: !da || da.vorgemerkt });
    return;
  }
  const u = e.umbau;
  if (!u) return;
  switch (u.aktion) {
    case 'ordner':
      if (m.has(e.pfad)) return;
      elternSicherstellen(m, e.pfad);
      m.set(e.pfad, { ...leer(e.pfad, 'ordner'), vorgemerkt: true });
      return;
    case 'verschieben':
    case 'kopieren':
      // Solange ein belegtes Ziel auf eine Wahl wartet, steht dort, was dieses Gerät dorthin gelegt hat: Seite und
      // Dokument tragen schon den neuen Namen, die Seite des anderen Geräts zeigt der Baum erst nach der Wahl.
      if (e.zusammenstoss?.art === 'ziel_belegt' && e.zusammenstoss.pfad === u.ziel) for (const p of [...m.keys()]) if (liegtIn(p, u.ziel)) m.delete(p);
      umziehen(m, e.pfad, u.ziel, u.aktion === 'kopieren');
      return;
    case 'papierkorb':
      for (const p of [...m.keys()]) if (liegtIn(p, e.pfad)) m.delete(p);
      return;
  }
}

function leer(pfad: RelPfad, art: 'datei' | 'ordner'): ProjEintrag {
  return { pfad, name: dateiName(pfad), art, vorgemerkt: false, kopie: false };
}

function elternSicherstellen(m: Map<RelPfad, ProjEintrag>, pfad: RelPfad): void {
  for (let o = elternPfad(pfad); o !== '' && !m.has(o); o = elternPfad(o)) m.set(o, { ...leer(o, 'ordner'), vorgemerkt: true });
}

function umziehen(m: Map<RelPfad, ProjEintrag>, von: RelPfad, nach: RelPfad, kopie: boolean): void {
  const teil = [...m.values()].filter((x) => liegtIn(x.pfad, von));
  if (teil.length === 0 || liegtIn(nach, von) || m.has(nach)) return;
  if (!kopie) for (const x of teil) m.delete(x.pfad);
  elternSicherstellen(m, nach);
  for (const x of teil) {
    const p = praefixTauschen(x.pfad, von, nach) ?? x.pfad;
    m.set(p, { ...x, pfad: p, name: dateiName(p), vorgemerkt: x.vorgemerkt || p === nach, kopie: x.kopie || kopie });
  }
}

/** Liegt `pfad` in der Projektion (Groß und Klein gleich, wie die Oberfläche Namen vergleicht)? */
export function belegtIn(m: Projektion, pfad: RelPfad): boolean {
  if (m.has(pfad)) return true;
  const klein = pfad.toLowerCase();
  for (const p of m.keys()) if (p.toLowerCase() === klein) return true;
  return false;
}

// ---- Reihenfolge ----

/**
 * Pfade, die ein Eintrag berührt: Datei oder Ordner, bei Verschieben und Kopieren dazu das Ziel, bei einer Seite auch
 * die Ordner für ihre Unterseiten an beiden Orten. Eine Unterseite, die erst nach dem Umbenennen entsteht, wartet so auf
 * das Umbenennen und landet nach jeder Wahl bei ihrer Seite. Ein Pfad im Spiegel berührt seine Seite wie sie.
 */
export function pfadeVon(e: AusgangEintrag): RelPfad[] {
  const u = e.umbau;
  if (!u || !('ziel' in u)) return orteVon(e.pfad);
  return [e.pfad, u.ziel, ...unterseitenOrdnerVon(e.pfad), ...unterseitenOrdnerVon(u.ziel)];
}

/**
 * Ein Pfad und, liegt er im Spiegel, die Seite, zu der er gehört, samt dem Ordner ihrer Unterseiten: Ist sie die Seite
 * ohne Text eines Ordners (`Ordner.md`), zieht ihr Spiegel mit diesem Ordner um.
 */
function orteVon(pfad: RelPfad): RelPfad[] {
  const im = seiteImSpiegel(pfad);
  return im ? [pfad, im.seite, ...unterseitenOrdnerVon(im.seite)] : [pfad];
}

/** Ordner für die Unterseiten einer Seite (`Notiz.md`: `Notiz`); andere Dateien und Ordner haben keinen. */
function unterseitenOrdnerVon(pfad: RelPfad): RelPfad[] {
  return istSeitenDatei(pfad) && !istHandschrift(pfad) ? [verbinden(elternPfad(pfad), ohneEndung(pfad))] : [];
}

/** Berühren sich zwei Einträge (ein Pfad liegt im anderen)? */
export function beruehrt(a: AusgangEintrag, b: AusgangEintrag): boolean {
  if (a.bereich !== b.bereich) return false;
  const pb = pfadeVon(b);
  return pfadeVon(a).some((x) => pb.some((y) => liegtIn(x, y) || liegtIn(y, x)));
}

/** Muss `spaeter` auf `frueher` warten? Gleicher Pfad oder Umbauten derselben Handlung; auf Gehaltenes nie. */
export function wartetAuf(spaeter: AusgangEintrag, frueher: AusgangEintrag): boolean {
  if (spaeter.bereich !== frueher.bereich || gehalten(frueher)) return false;
  if (spaeter.art === 'umbau' && frueher.art === 'umbau' && spaeter.vorgang && spaeter.vorgang.id === frueher.vorgang?.id) return true;
  return beruehrt(spaeter, frueher);
}

/**
 * Der Schreibvorgang, der Neueres für `pfad` aufnimmt: der letzte für diesen Pfad, solange kein späterer Umbau den Pfad
 * berührt. `eintraege` sind die eines Bereichs in ihrer Reihenfolge.
 */
export function offenerEintrag(eintraege: readonly AusgangEintrag[], pfad: RelPfad): AusgangEintrag | undefined {
  const orte = orteVon(pfad);
  for (let i = eintraege.length - 1; i >= 0; i--) {
    const e = eintraege[i];
    if (e.art === 'umbau') {
      if (pfadeVon(e).some((p) => orte.some((o) => liegtIn(o, p) || liegtIn(p, o)))) return undefined;
      continue;
    }
    if (e.pfad === pfad) return e;
  }
  return undefined;
}

// ---- Gehaltenes ----

/**
 * Ein Text oder eine Datei, die der Speicher endgültig abgelehnt hat (Zusammenstoß "abgelehnt"): Der Inhalt
 * liegt nur im Gerät, geht nicht von selbst noch einmal hinaus (außer bei vollem Speicher, `zentral-ausgang.ts`) und
 * hält nichts auf.
 */
export function gehalten(e: AusgangEintrag): boolean {
  return e.art !== 'umbau' && e.zusammenstoss?.art === 'abgelehnt';
}

/** Was mit einem gehaltenen Eintrag geschieht, wenn ein Umbau hinausgegangen ist, der ihn berührt. */
export type Nachzug =
  /** Er folgt ihm an den neuen Ort; `eintrag` trägt den Pfad danach. */
  | { art: 'folgen'; eintrag: AusgangEintrag }
  /** Seine Seite (oder ein Ordner darüber) ist in den Papierkorb gegangen; er geht mit, `eintrag` am Pfad davor. */
  | { art: 'papierkorb'; eintrag: AusgangEintrag }
  /** Ein späterer Eintrag derselben Kette trägt Neueres (`ueberholt`): Der gehaltene entfällt. */
  | { art: 'ueberholt' };

/**
 * Wie der gehaltene Eintrag `h` dem Umbau `u` folgt, der eben hinausging (`eintraege` eines Bereichs in ihrer
 * Reihenfolge, `u` noch darunter); null, wenn `u` ihn nicht berührt. Kopieren und neue Ordner lassen ihn, wo er ist.
 * Umbauten, die noch ausstehen, zählen nicht: Er zieht erst mit, wenn sie wirklich hinausgehen.
 */
export function nachzugVon(eintraege: readonly AusgangEintrag[], h: AusgangEintrag, u: AusgangEintrag): Nachzug | null {
  if (!beruehrt(u, h)) return null;
  if (ueberholt(eintraege, h, u)) return { art: 'ueberholt' };
  const umbau = u.umbau;
  if (umbau?.aktion === 'papierkorb' && liegtIn(h.pfad, u.pfad)) return { art: 'papierkorb', eintrag: h };
  if (umbau?.aktion === 'verschieben') return { art: 'folgen', eintrag: eintragAbbilden(h, [{ alt: u.pfad, neu: umbau.ziel }]) };
  return null;
}

/**
 * Ist der gehaltene Eintrag `h` überholt? Nur, wenn ein späterer Eintrag derselben Kette Neueres desselben Inhalts trägt
 * und kein Umbau, der noch aussteht, dazwischen den Inhalt berührt (sonst erst, wenn der hinausgeht). `ausgefuehrt`
 * ist ein Umbau, der eben hinausging: Ihm folgt der Inhalt. Ohne Kette ist nichts überholt; ein gehaltener Text wird
 * nie über Pfad oder Text verworfen.
 */
export function ueberholt(eintraege: readonly AusgangEintrag[], h: AusgangEintrag, ausgefuehrt?: AusgangEintrag): boolean {
  if (!h.kette) return false;
  let jetzt = h;
  for (const x of eintraege.slice(eintraege.indexOf(h) + 1)) {
    if (x.art !== 'umbau') {
      if (x.kette === h.kette) return true;
      continue;
    }
    if (!beruehrt(x, jetzt)) continue;
    if (x !== ausgefuehrt) return false;
    if (x.umbau?.aktion !== 'verschieben') return false;
    jetzt = eintragAbbilden(jetzt, [{ alt: x.pfad, neu: x.umbau.ziel }]);
  }
  return false;
}

/**
 * Der Eintrag, dessen Inhalt ein Tab weiterschreibt, wenn er für `pfad` einen neuen Eintrag beginnt (`eintraege` eines
 * Bereichs in ihrer Reihenfolge): rückwärts durch Umzüge zum Schreibvorgang davor. Ein Papierkorb, eine Kopie an diese
 * Stelle oder ein Umzug weg von ihr beginnt Neues; dann keiner.
 */
export function kettenVorgaenger(eintraege: readonly AusgangEintrag[], pfad: RelPfad): AusgangEintrag | undefined {
  return vorgaenger(eintraege, pfad, false);
}

/**
 * Der Schreibvorgang, dessen Ausgang über die Basis eines neuen Eintrags für `pfad` entscheidet: wie
 * `kettenVorgaenger`, aber auch durch eine Kopie hindurch zu ihrer Quelle. Eine Kopie ist ein eigener Inhalt (eine
 * eigene Kette), beim Dienst entsteht sie aber aus dem Stand, den der Schreibvorgang der Quelle hinterlässt.
 */
export function basisVorgaenger(eintraege: readonly AusgangEintrag[], pfad: RelPfad): AusgangEintrag | undefined {
  return vorgaenger(eintraege, pfad, true);
}

/**
 * Wohin der Inhalt von `e` beim Dienst gelangt: an seinen Pfad und, durch die Umbauten, die nach ihm noch
 * ausstehen, an den neuen Ort und in Kopien (die Gegenrichtung von `basisVorgaenger`). Was schon hinausging, zählt
 * nicht mehr: Eine Kopie, die vor `e` beim Dienst entstand, hat seinen Inhalt nicht.
 */
export function zielpfade(eintraege: readonly AusgangEintrag[], e: AusgangEintrag): RelPfad[] {
  let pfade = [e.pfad];
  for (const u of eintraege.slice(eintraege.indexOf(e) + 1)) {
    const a = u.umbau;
    if (u.art !== 'umbau' || !a || a.aktion === 'ordner') continue;
    if (a.aktion === 'papierkorb') {
      pfade = pfade.filter((p) => !liegtIn(p, u.pfad));
      continue;
    }
    const dorthin = pfade.flatMap((p) => praefixTauschen(p, u.pfad, a.ziel) ?? []);
    pfade = a.aktion === 'kopieren' ? [...pfade, ...dorthin] : [...pfade.filter((p) => !liegtIn(p, u.pfad)), ...dorthin];
  }
  return pfade;
}

function vorgaenger(eintraege: readonly AusgangEintrag[], pfad: RelPfad, durchKopien: boolean): AusgangEintrag | undefined {
  let ort = pfad;
  for (let i = eintraege.length - 1; i >= 0; i--) {
    const e = eintraege[i];
    const u = e.umbau;
    if (e.art !== 'umbau') {
      if (e.pfad === ort) return e;
      continue;
    }
    if (!u || u.aktion === 'ordner') continue;
    if (u.aktion === 'papierkorb') {
      if (liegtIn(ort, e.pfad)) return undefined;
      continue;
    }
    if (liegtIn(ort, u.ziel)) {
      if (u.aktion === 'kopieren' && !durchKopien) return undefined;
      ort = praefixTauschen(ort, u.ziel, e.pfad) ?? ort;
      continue;
    }
    if (u.aktion === 'verschieben' && liegtIn(ort, e.pfad)) return undefined;
  }
  return undefined;
}

// ---- Spiegel der Seiten ----

/** Woher der Inhalt eines Pfads im Spiegel kommt; `ohne`: Er beginnt leer (neue Seite, Kopie), beim Dienst liegt nichts. */
export type SpiegelHerkunft = Inhalt | { art: 'ohne' };

/**
 * Woher der Inhalt von `pfad` im Spiegel kommt, solange Umbauten vorgemerkt sind: rückwärts durch die Einträge eines
 * Bereichs, mit derselben Regel wie beim Dienst (`begleitdateien.ts`). Ein Schreibvorgang für den Pfad liefert ihn, ein
 * Umzug der Seite führt zum alten Ort, eine neue Seite, ein neuer Ordner oder eine Kopie dorthin beginnt ohne; sonst
 * liegt er beim Dienst an dem Pfad, zu dem es zurückführt. `seiteOhneText(i)` sagt für einen Ordner, ob der Eintrag
 * `eintraege[i]` dessen Seite ohne Text betrifft: beim Umzug, ob sie mitzieht, beim neuen Ordner und bei der Kopie, ob
 * es am Ziel keine Seite mit Text gibt; gefragt wird nur, wenn es darauf ankommt.
 */
export function spiegelHerkunft(eintraege: readonly AusgangEintrag[], pfad: RelPfad, seiteOhneText: (i: number) => boolean): SpiegelHerkunft {
  let ort = pfad;
  for (let i = eintraege.length - 1; i >= 0; i--) {
    const e = eintraege[i];
    const im = seiteImSpiegel(ort);
    if (!im) break;
    if (e.art !== 'umbau') {
      if (e.pfad === ort) return { art: 'eintrag', eintrag: e };
      if (im.datei && e.nurAnlegen && e.vorgang && e.pfad === im.seite) return { art: 'ohne' };
      continue;
    }
    const u = e.umbau;
    if (!u || u.aktion === 'papierkorb') continue; // Der Papierkorb lässt den Spiegel liegen.
    if (u.aktion === 'ordner' || u.aktion === 'kopieren') {
      const ziel = u.aktion === 'ordner' ? e.pfad : u.ziel;
      if (u.aktion === 'kopieren' && liegtIn(im.seite, ziel)) return { art: 'ohne' };
      if (im.datei && im.seite === kuenftigeSeite(ziel) && seiteOhneText(i)) return { art: 'ohne' };
      continue;
    }
    const vorher = praefixTauschen(im.seite, u.ziel, e.pfad);
    if (vorher !== null) ort = im.zurueck(vorher);
    else if (im.datei && im.seite === kuenftigeSeite(u.ziel) && seiteOhneText(i)) ort = im.zurueck(kuenftigeSeite(e.pfad));
  }
  return { art: 'speicher', pfad: ort };
}

/**
 * Zieht mit dem Umzug eines Ordners von `von` nach `nach` seine Seite ohne Text mit? So, wie der Dienst es nach dem
 * Umzug sieht: `nach` ist ein Ordner, und an keinem der beiden Orte liegt eine Seite mit Text.
 */
export function seiteOhneTextZiehtMit(nachher: Projektion, von: RelPfad, nach: RelPfad): boolean {
  return nachher.get(nach)?.art === 'ordner' && !belegtIn(nachher, kuenftigeSeite(von)) && !belegtIn(nachher, kuenftigeSeite(nach));
}

/** Ist `ordner` ein Ordner ohne Seite mit Text, wie der Dienst es nach dem Anlegen oder Kopieren sieht? */
function hatSeiteOhneText(nachher: Projektion, ordner: RelPfad): boolean {
  return nachher.get(ordner)?.art === 'ordner' && !belegtIn(nachher, kuenftigeSeite(ordner));
}

/**
 * `spiegelHerkunft` über dem Baum beim Dienst: Was ein Umbau mit der Seite ohne Text eines Ordners tut, sagt die
 * Projektion gleich nach diesem Umbau, wie beim Dienst.
 */
export function spiegelHerkunftIm(baum: readonly DienstEintrag[], eintraege: readonly AusgangEintrag[], pfad: RelPfad): SpiegelHerkunft {
  return spiegelHerkunft(eintraege, pfad, (i) => {
    const e = eintraege[i];
    const u = e.umbau;
    const nachher = projizieren(baum, eintraege.slice(0, i + 1));
    if (u?.aktion === 'verschieben') return seiteOhneTextZiehtMit(nachher, e.pfad, u.ziel);
    if (u?.aktion === 'kopieren') return hatSeiteOhneText(nachher, u.ziel);
    return u?.aktion === 'ordner' && !belegtIn(projizieren(baum, eintraege.slice(0, i)), e.pfad) && hatSeiteOhneText(nachher, e.pfad);
  });
}

// ---- Umschreiben ----

export interface Umzug {
  alt: RelPfad;
  neu: RelPfad;
}

/** Pfad nach den Umzügen; ein Pfad im Spiegel folgt seiner Seite. */
export function abbilden(pfad: RelPfad, umzuege: readonly Umzug[]): RelPfad {
  const im = seiteImSpiegel(pfad);
  return im ? im.zurueck(seitenpfadAbbilden(im.seite, umzuege)) : seitenpfadAbbilden(pfad, umzuege);
}

function seitenpfadAbbilden(pfad: RelPfad, umzuege: readonly Umzug[]): RelPfad {
  for (const u of umzuege) {
    const neu = praefixTauschen(pfad, u.alt, u.neu);
    if (neu !== null) return neu;
  }
  return pfad;
}

/** Eintrag mit umgeschriebenen Pfaden (Datei, Quelle, Ziel und was ein Papierkorb erwartet). */
export function eintragAbbilden(e: AusgangEintrag, umzuege: readonly Umzug[]): AusgangEintrag {
  const pfad = abbilden(e.pfad, umzuege);
  const u = e.umbau;
  let umbau: Umbau | undefined = u;
  if (u && 'ziel' in u) umbau = { ...u, ziel: abbilden(u.ziel, umzuege) };
  else if (u?.aktion === 'papierkorb' && u.erwartet) {
    umbau = { ...u, erwartet: Object.fromEntries(Object.entries(u.erwartet).map(([p, w]) => [abbilden(p, umzuege), w])) };
  }
  return { ...e, pfad, ...(umbau ? { umbau } : {}) };
}

// ---- Papierkorb nur im bekannten Stand ----

/**
 * Was ein vorgemerkter Papierkorb von `pfad` beim Dienst vorfinden darf: je Datei der Projektion darunter die Fassung
 * beim Dienst (Verschieben behält sie), bei einer Kopie jede, bei einem Schreibvorgang aus dem Ausgang die Fassung, die
 * sein Senden liefert. Was das Gerät nicht kannte, legt der Dienst nicht weg.
 */
export function erwartetUnter(m: Projektion, pfad: RelPfad): Record<RelPfad, Erwartet> {
  const erwartet: Record<RelPfad, Erwartet> = {};
  for (const e of m.values()) {
    if (e.art !== 'datei' || !liegtIn(e.pfad, pfad)) continue;
    if (e.inhalt?.art === 'eintrag' && e.inhalt.eintrag.folge !== undefined) {
      erwartet[e.pfad] = e.kopie ? { jede: true } : { eintrag: e.inhalt.eintrag.folge };
    } else if (e.kopie) erwartet[e.pfad] = { jede: true };
    else if (e.speicher?.fassung) erwartet[e.pfad] = { fassung: e.speicher.fassung };
  }
  return erwartet;
}

/** Erwartung so, wie der Dienst sie liest; was noch auf ein Senden wartet, gilt als unbekannt (`?`). */
export function erwartetFuerDienst(erwartet: Record<RelPfad, Erwartet>): Record<RelPfad, string> {
  return Object.fromEntries(
    Object.entries(erwartet).map(([p, w]) => [p, 'jede' in w ? '*' : (w.fassung ?? '?')]),
  );
}

// ---- Freie Namen ----

/** "Einkauf.md" mit 2 wird "Einkauf 2.md", "Reise" (Ordner) "Reise 2", "Skizze.handschrift.svg" "Skizze 2.handschrift.svg". */
export function mitZusatz(pfad: RelPfad, n: number, ordner: boolean): RelPfad {
  const name = dateiName(pfad);
  const e = ordner ? '' : endung(name);
  const stamm = ordner ? name : ohneEndung(name);
  return verbinden(elternPfad(pfad), `${stamm} ${n}${e ? name.slice(name.length - e.length) : ''}`);
}

/** Kleinste Zahl ab 2, mit der alle Ziele frei sind. */
export function freierZusatz(ziele: readonly { pfad: RelPfad; ordner: boolean }[], belegt: (pfad: RelPfad) => boolean): number {
  for (let n = 2; ; n++) if (ziele.every((z) => !belegt(mitZusatz(z.pfad, n, z.ordner)))) return n;
}

// ---- Handlungen und Wahl ----

export type Wahl = 'neuer_name' | 'zusammenfuehren' | 'trotzdem' | 'behalten' | 'verwerfen' | 'wiederholen';

/** Einträge einer Handlung im Ausgang: ihre Umbauten und, beim Anlegen einer Seite oder Notiz, deren erste Datei. */
export interface Gruppe {
  vorgang: Vorgang;
  eintraege: AusgangEintrag[];
  zusammenstoss?: Zusammenstoss;
}

/** Was zu einer Handlung gehört: Umbauten, und Texte nur, wenn sie neu angelegt sind. */
export const gehoertZurHandlung = (e: AusgangEintrag): boolean => e.art === 'umbau' || (!!e.nurAnlegen && !!e.vorgang);

/** Handlung eines Umbaus, der ohne Angabe vorgemerkt wurde (etwa ein leer gewordener Unterseiten-Ordner). */
export function vorgangVon(e: AusgangEintrag): Vorgang {
  if (e.vorgang) return e.vorgang;
  const titel = ohneEndung(dateiName(e.pfad));
  const art: Record<Umbau['aktion'], VorgangsArt> = { ordner: 'ordner', verschieben: 'verschieben', kopieren: 'kopieren', papierkorb: 'papierkorb' };
  const v: Vorgang = { id: `eintrag:${e.folge ?? 0}`, art: e.umbau ? art[e.umbau.aktion] : 'seite', titel };
  if (e.umbau?.aktion === 'verschieben') {
    if (elternPfad(e.umbau.ziel) === elternPfad(e.pfad)) return { ...v, art: 'umbenennen', ziel: ohneEndung(dateiName(e.umbau.ziel)) };
    return { ...v, ziel: dateiName(elternPfad(e.umbau.ziel)) };
  }
  return v;
}

/** Handlungen eines Bereichs in der Reihenfolge ihres ersten Eintrags. */
export function gruppen(eintraege: readonly AusgangEintrag[]): Gruppe[] {
  const nachId = new Map<string, Gruppe>();
  for (const e of eintraege) {
    if (!gehoertZurHandlung(e)) continue;
    const v = vorgangVon(e);
    let g = nachId.get(v.id);
    if (!g) nachId.set(v.id, (g = { vorgang: v, eintraege: [] }));
    g.eintraege.push(e);
    g.zusammenstoss ??= e.zusammenstoss;
  }
  return [...nachId.values()];
}

const ANLEGEN: readonly VorgangsArt[] = ['seite', 'notiz', 'ordner', 'stapel', 'heft'];

/** Legt die Handlung etwas Neues an (Seite, Notiz, Ordner, Stapel, Heft)? */
export const istAnlegen = (art: VorgangsArt): boolean => ANLEGEN.includes(art);

/**
 * Lässt sich die Handlung zurücknehmen, ohne dass etwas verloren geht oder zusammenstößt? Nie bei neuen Seiten und
 * Notizen (das wäre Löschen; dafür gibt es den Papierkorb). Sonst nur, wenn nichts Späteres den Platz braucht: nach
 * einem Verschieben nichts Neues am alten Ort, in einer Kopie, einem neuen Ordner oder dem, was in den Papierkorb
 * sollte, nichts Späteres.
 */
export function zuruecknehmbar(g: Gruppe, alle: readonly AusgangEintrag[]): boolean {
  if (g.eintraege.some((e) => e.art !== 'umbau')) return false;
  const eigene = new Set(g.eintraege);
  const erste = Math.min(...g.eintraege.map((e) => e.folge ?? 0));
  const spaeter = alle.filter((e) => !eigene.has(e) && (e.folge ?? 0) > erste && e.bereich === g.eintraege[0]?.bereich);
  const trifft = (ort: RelPfad, ausser?: RelPfad) =>
    spaeter.some((e) => pfadeVon(e).some((p) => liegtIn(p, ort) && (ausser === undefined || !liegtIn(p, ausser))));
  return g.eintraege.every((e) => {
    const u = e.umbau;
    if (!u) return false;
    if (u.aktion === 'verschieben') return !trifft(e.pfad, u.ziel);
    if (u.aktion === 'kopieren') return !trifft(u.ziel);
    return !trifft(e.pfad);
  });
}

/** Lassen sich zwei Stände einer neuen Seite aneinanderhängen (Markdown und reiner Text, keine Handschrift)? */
const zusammenfuehrbar = (pfad: RelPfad): boolean => !istHandschrift(pfad) && (istMarkdown(pfad) || istReinText(pfad));

/** Was Nutzer bei einer Handlung wählen können: bei einem Zusammenstoß die Lösungen, sonst Wiederholen und Zurücknehmen. */
export function wahlen(g: Gruppe, alle: readonly AusgangEintrag[]): Wahl[] {
  const z = g.zusammenstoss;
  const zurueck = zuruecknehmbar(g, alle);
  const verwerfen: Wahl[] = zurueck ? ['verwerfen'] : [];
  if (!z) return ['wiederholen', ...verwerfen];
  switch (z.art) {
    case 'ziel_belegt': {
      const text = g.eintraege.find((e) => e.art !== 'umbau');
      return ['neuer_name', ...(text && zusammenfuehrbar(text.pfad) ? (['zusammenfuehren'] as Wahl[]) : []), ...verwerfen];
    }
    case 'name_ungueltig':
      return ['neuer_name', ...verwerfen];
    case 'quelle_weg':
      return z.verbleib?.art === 'verschoben' ? ['trotzdem', 'verwerfen'] : ['verwerfen'];
    case 'geaendert':
      return ['behalten', 'trotzdem'];
    case 'abgelehnt':
      return ['wiederholen', ...verwerfen];
  }
}

/**
 * Ziele einer Handlung, die einen neuen Namen bekommen: Ziel jedes Verschiebens und Kopierens, neue Ordner und
 * Dateien; bei einer Seite (neu, verschoben, kopiert) auch ihr Ordner für Unterseiten, auch wenn es ihn noch nicht gibt:
 * Eine Unterseite, die erst danach dort entstand, gehört zu ihr. `istOrdner` sagt, ob eine Quelle ein Ordner ist.
 */
export function zieleVon(g: Gruppe, istOrdner: (quelle: RelPfad) => boolean): { pfad: RelPfad; ordner: boolean }[] {
  const ziele: { pfad: RelPfad; ordner: boolean }[] = [];
  for (const e of g.eintraege) {
    const u = e.umbau;
    if (u && 'ziel' in u) {
      const ordner = istOrdner(e.pfad);
      ziele.push({ pfad: u.ziel, ordner });
      if (!ordner && istSeitenDatei(u.ziel) && !istHandschrift(u.ziel)) ziele.push({ pfad: verbinden(elternPfad(u.ziel), ohneEndung(u.ziel)), ordner: true });
    } else if (u?.aktion === 'ordner') ziele.push({ pfad: e.pfad, ordner: true });
    else if (!u) {
      ziele.push({ pfad: e.pfad, ordner: false });
      if (istSeitenDatei(e.pfad) && !istHandschrift(e.pfad)) ziele.push({ pfad: verbinden(elternPfad(e.pfad), ohneEndung(e.pfad)), ordner: true });
    }
  }
  return ziele;
}

// ---- Baum im Gerät nachführen ----

/** Baum beim Dienst, wie er nach einem gesendeten Umbau oder einer gesendeten Datei aussieht (Zwischenspeicher). */
export function baumNach(baum: readonly DienstEintrag[], e: AusgangEintrag, fassung?: string): DienstEintrag[] {
  const m = projizieren(baum, [e]);
  return [...m.values()].map((x) => {
    const s = x.speicher;
    const jetzt = Date.now();
    if (x.art === 'ordner') return { pfad: x.pfad, name: x.name, art: 'ordner', groesse: 0, geaendert: s?.geaendert ?? jetzt };
    if (x.inhalt?.art === 'eintrag') {
      const groesse = x.inhalt.eintrag.art === 'text' ? new TextEncoder().encode(x.inhalt.eintrag.text ?? '').length : (x.inhalt.eintrag.daten?.length ?? 0);
      return { pfad: x.pfad, name: x.name, art: 'datei', groesse, geaendert: jetzt, ...(fassung ? { fassung } : {}) };
    }
    return { ...(s ?? { groesse: 0, geaendert: jetzt }), pfad: x.pfad, name: x.name, art: 'datei' };
  });
}

/** Sind alle Einträge unter `pfad` nur im Gerät entstanden (nichts davon gibt es beim Dienst, nichts ist eine Kopie)? */
export function nurImGeraet(m: Projektion, pfad: RelPfad): boolean {
  let da = false;
  for (const e of m.values()) {
    if (!liegtIn(e.pfad, pfad)) continue;
    da = true;
    if (e.speicher || e.kopie) return false;
  }
  return da;
}
