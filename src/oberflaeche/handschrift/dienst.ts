/**
 * Handlungen des Bereichs Handschrift (Stufe 3), gemeinsam für Übersicht und Schreibseite: Blatt und Stapel
 * anlegen, öffnen, auf einen Stapel legen und lösen, umordnen, umbenennen und wegwischen (auch ein Heft; seine eigenen
 * Handlungen stehen in `heft.ts`). Alles läuft über den
 * Arbeitsbereich (Seitenbaum, Reihenfolge, Papierkorb) und damit über jeden Speicher.
 *
 * Wegwischen (Nutzer): Ein Blatt geht sofort in den Papierkorb, mit Rückgängig in der Meldung; Stapel und Heft erst nach
 * Bestätigung mit Folgenvorschau (betroffene Blätter und Pfade). Den Papierkorb vollzieht der Aufschub
 * (`kern/aufschub.svelte.ts`), wenn die Meldung verschwindet; Rückgängig nimmt den Auftrag vorher zurück.
 */
import type { RelPfad } from '../../ablage/schnittstelle';
import { VORGABEN } from '../../handschrift/vorgaben';
import { arbeitsbereich, type PapierkorbStand } from '../../kern/arbeitsbereich.svelte';
import { papierkorbAufschub } from '../../kern/aufschub.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { bereichEintraege, handschriftWurzel, heftImOrdner, stapelImOrdner, stapelVonBlatt, type BereichEintrag, type BlattEintrag, type HeftEintrag, type StapelEintrag } from '../../kern/handschrift';
import { HANDSCHRIFT_ORDNER, HEFT_DATEI, liegtIn } from '../../kern/pfade';
import { T } from '../../texte/huelle';
import * as aktion from '../dienste/aktionen';
import { handschriftAusDatei } from '../logik/adresse';
import { fehlerText } from '../logik/fehler';
import { freigeben } from '../dienste/verlassen';
import { bestaetigen } from '../zustand/dialoge.svelte';
import { melden } from '../zustand/meldungen.svelte';
import { seitenzielSetzen, seitenzielVerwerfen } from '../schreibseite/seitenziel';

const B = VORGABEN.bereich;

/** Ist der Eintrag (oder der Ordner, in dem er liegt) gerade weggewischt und wartet auf den Papierkorb? */
export function ausgeblendet(id: string): boolean {
  for (const weg of papierkorbAufschub.ausgeblendet) if (liegtIn(id, weg)) return true;
  return false;
}

function ohneWeggewischtes(s: StapelEintrag): StapelEintrag {
  return { ...s, blaetter: s.blaetter.filter((b) => !ausgeblendet(b.id)) };
}

/** Lose Blätter und Stapel, wie die Übersicht sie zeigt (ohne Weggewischtes). */
export function sichtbareEintraege(): BereichEintrag[] {
  return bereichEintraege(arbeitsbereich.zustand.baum)
    .filter((e) => !ausgeblendet(e.id))
    .map((e) => (e.art === 'stapel' ? ohneWeggewischtes(e) : e));
}

/** Der Stapel im Ordner `ordner`, wie die Übersicht ihn zeigt. */
export function sichtbarerStapel(ordner: RelPfad): StapelEintrag | undefined {
  const s = stapelImOrdner(arbeitsbereich.zustand.baum, ordner);
  return s && !ausgeblendet(s.id) ? ohneWeggewischtes(s) : undefined;
}

/** Das Heft im Ordner `ordner`, wie die Übersicht es zeigt (nicht, solange es weggewischt auf den Papierkorb wartet). */
export function sichtbaresHeft(ordner: RelPfad): HeftEintrag | undefined {
  const h = heftImOrdner(arbeitsbereich.zustand.baum, ordner);
  return h && !ausgeblendet(h.id) ? h : undefined;
}

/** Stapel und Stelle der offenen Datei, wie die Schreibseite blättert (ohne Weggewischtes). */
export function stapelUmgebung(datei: RelPfad): { stapel: StapelEintrag; index: number } | undefined {
  const fund = stapelVonBlatt(arbeitsbereich.zustand.baum, datei);
  if (!fund) return undefined;
  const stapel = ohneWeggewischtes(fund.stapel);
  const index = stapel.blaetter.findIndex((b) => b.datei === datei);
  return index < 0 ? undefined : { stapel, index };
}

// ---------- Öffnen und Anlegen ----------

export function blattOeffnen(b: BlattEintrag): Promise<boolean> {
  return aktion.seiteOeffnen(b.datei);
}

/** Ein Stapel öffnet mit seinem obersten Blatt (wie im Entwurf); ohne Blätter zeigt er seine leere Übersicht. */
export async function stapelOeffnen(s: StapelEintrag): Promise<void> {
  const erstes = s.blaetter[0];
  if (erstes) await blattOeffnen(erstes);
  else await stapelUebersicht(s);
}

/** Übersicht der Blätter eines Stapels (`~handschrift/<Stapel>`). */
export function stapelUebersicht(s: Pick<StapelEintrag, 'ordner'>): Promise<boolean> {
  return aktion.handschriftOeffnen(handschriftAusDatei(s.ordner));
}

/** Neues Blatt mit einem Tipp: lose im Bereich oder auf dem Stapel; es öffnet gleich auf der Schreibseite. */
export function neuesBlatt(stapel?: StapelEintrag): Promise<void> {
  return aktion.neueHandschrift(stapel?.id ?? null);
}

/** Kennung des Ordners `Handschrift/`; legt ihn an, wo es ihn noch nicht gibt. */
export async function wurzelId(): Promise<string | null> {
  const da = handschriftWurzel(arbeitsbereich.zustand.baum);
  if (da) return da.id;
  const erg = await arbeitsbereich.ordnerAnlegen(null, HANDSCHRIFT_ORDNER);
  if (!erg.ok) {
    melden(fehlerText(erg.fehler, 'anlegen'), 'fehler');
    return null;
  }
  return handschriftWurzel(arbeitsbereich.zustand.baum)?.id ?? null;
}

/** Neuer, leerer Stapel (ein Ordner in `Handschrift/`); liefert seine Kennung zum gleich Umbenennen. */
export async function neuerStapel(): Promise<string | null> {
  const wurzel = await wurzelId();
  if (!wurzel) return null;
  const erg = await arbeitsbereich.ordnerAnlegen(wurzel, T.handschrift.stapelName, 'stapel');
  if (!erg.ok) {
    melden(fehlerText(erg.fehler, 'anlegen'), 'fehler');
    return null;
  }
  return erg.wert;
}

export function umbenennen(e: BereichEintrag, titel: string): Promise<boolean> {
  return aktion.umbenennen(e.id, titel);
}

// ---------- Stapel und Reihenfolge ----------

/** Stelle eines Knotens unter seinen Geschwistern (ohne ihn selbst gezählt, wie `verschieben` sie nimmt). */
function stelleVon(id: string): { eltern: string | null; index: number } {
  const eltern = aktion.elternVon(id);
  const kinder = eltern ? (arbeitsbereich.knoten(eltern)?.kinder ?? []) : arbeitsbereich.zustand.baum;
  return { eltern, index: Math.max(0, kinder.findIndex((k) => k.id === id)) };
}

/**
 * Verschiebt still und meldet mit Rückgängig, das an die alte Stelle und unter den alten Namen zurücklegt: War der Name
 * im Ziel belegt, bekam das Blatt dort einen freien ("Skizze 2"); zurück heißt es wieder wie vorher.
 */
async function umlegen(id: string, zielEltern: string, index: number | undefined, text: (neu: RelPfad) => string): Promise<RelPfad | null> {
  const vorher = stelleVon(id);
  const titel = arbeitsbereich.knoten(id)?.titel;
  const neu = await aktion.verschieben(id, zielEltern, index, false, true);
  if (!neu) return null;
  melden(text(neu), 'info', { titel: T.handschrift.rueckgaengig, ausfuehren: () => void zuruecklegen(neu, vorher, titel) });
  return neu;
}

/** Rückgängig eines Umlegens: an die alte Stelle, dann (falls nötig) wieder der alte Name. */
export async function zuruecklegen(id: string, vorher: { eltern: string | null; index: number }, titel: string | undefined): Promise<RelPfad | null> {
  const zurueck = await aktion.verschieben(id, vorher.eltern, vorher.index, true, true);
  if (!zurueck || !titel || arbeitsbereich.knoten(zurueck)?.titel === titel) return zurueck;
  const erg = await arbeitsbereich.umbenennen(zurueck, titel);
  if (!erg.ok) {
    melden(fehlerText(erg.fehler, 'umbenennen'), 'fehler');
    return zurueck;
  }
  return erg.wert;
}

/** Legt ein Blatt oben auf einen Stapel (Ziehen oder Menü). */
export function aufStapelLegen(blatt: BlattEintrag, stapel: StapelEintrag): Promise<RelPfad | null> {
  return umlegen(blatt.id, stapel.id, 0, () => T.handschrift.aufStapelGelegt(blatt.titel, stapel.titel));
}

/** Nimmt ein Blatt vom Stapel; es liegt danach lose gleich hinter dem Stapel. */
export async function vomStapelLoesen(blatt: BlattEintrag): Promise<RelPfad | null> {
  const fund = stapelVonBlatt(arbeitsbereich.zustand.baum, blatt.datei);
  const wurzel = handschriftWurzel(arbeitsbereich.zustand.baum);
  if (!fund || !wurzel) return null;
  const index = wurzel.kinder.findIndex((k) => k.id === fund.stapel.id) + 1;
  return umlegen(blatt.id, wurzel.id, index, () => T.handschrift.vomStapelGeloest(blatt.titel));
}

/** Eigene Reihenfolge: `e` vor oder nach `ziel` (beide im selben Ordner), gemerkt in `.klartext/reihenfolge.json`. */
export async function umordnen(e: BereichEintrag, ziel: BereichEintrag, davor: boolean): Promise<void> {
  if (e.id === ziel.id) return;
  const eltern = aktion.elternVon(ziel.id);
  if (!eltern) return;
  const geschwister = (arbeitsbereich.knoten(eltern)?.kinder ?? []).filter((k) => k.id !== e.id);
  const index = geschwister.findIndex((k) => k.id === ziel.id) + (davor ? 0 : 1);
  await aktion.verschieben(e.id, eltern, index, true, true);
}

// ---------- Wegwischen ----------

/**
 * Vor dem Wegwischen: Liegt die offene Seite darin, wird sie freigegeben (der Strich unter dem Stift kommt noch dazu,
 *) und gesichert (ohne automatisches Speichern fragt die Nachfrage wie beim Papierkorb einer Seite). Danach
 * steht fest, was der Papierkorb nimmt (`papierkorbStand`). null: abgebrochen.
 */
async function vorbereiten(e: BereichEintrag): Promise<PapierkorbStand | null> {
  const offen = dokumente.zustand.aktuell?.pfad;
  if (offen && liegtIn(offen, e.id)) {
    if (!(await freigeben('loeschen'))) return null;
    await dokumente.sichernWennAutomatisch();
  }
  const stand = await arbeitsbereich.papierkorbStand(e.id);
  if (!stand.ok) {
    melden(fehlerText(stand.fehler, 'papierkorb'), 'fehler');
    return null;
  }
  return stand.wert;
}

/**
 * Merkt den Papierkorb im Stand `stand` vor und meldet mit Rückgängig; `zurueck` läuft nach Rückgängig (etwa Blatt
 * wieder öffnen). Hat sich in der Frist etwas geändert (anderes Gerät, Umbenennen, neue Datei im Stapel, anderer
 * Bereich), bleibt alles, wo es ist. Liefert, ob vorgemerkt wurde (nicht, wenn es schon wartet).
 */
function vormerken(e: BereichEintrag, stand: PapierkorbStand, text: string, zurueck?: () => void): boolean {
  const vorgemerkt = papierkorbAufschub.vormerken(e.id, async () => {
    const r = await arbeitsbereich.inPapierkorbImStand(e.id, stand);
    if (r.ok) return;
    if (r.fehler.art === 'konflikt' || r.fehler.art === 'nicht_gefunden') melden(T.handschrift.geblieben(e.titel), 'fehler');
    else melden(fehlerText(r.fehler, 'papierkorb'), 'fehler');
  });
  if (!vorgemerkt) return false;
  melden(text, 'info', {
    titel: T.handschrift.rueckgaengig,
    ausfuehren: () => {
      if (papierkorbAufschub.zuruecknehmen(e.id)) zurueck?.();
    },
  }, { dauer: B.rueckgaengigMs, geschlossen: () => void papierkorbAufschub.ausfuehren(e.id) });
  return true;
}

/**
 * Folgenvorschau eines Stapels oder Hefts aus dem Stand, den der Papierkorb nimmt: der Ordner mit allem darin (auch
 * fremde Dateien, `heft.json` und Unterordner) und die Seiten, deren Links danach ins Leere zeigen.
 */
async function ordnerBestaetigen(e: StapelEintrag | HeftEintrag, stand: PapierkorbStand): Promise<boolean> {
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return false;
  const ort = bereich.faehigkeiten.papierkorb === 'system' ? T.papierkorb.textSystem : T.papierkorb.textEigen;
  const dateien = stand.eintraege.map((x) => (x.art === 'ordner' ? `${x.pfad}/` : x.pfad));
  const blaetter = e.art === 'stapel' ? e.blaetter : e.seiten;
  const eigene = new Set(blaetter.map((b) => b.datei));
  if (e.art === 'heft') eigene.add(`${e.ordner}/${HEFT_DATEI}`);
  const andere = stand.eintraege.filter((x) => x.art === 'datei' && !eigene.has(x.pfad)).length;
  const h = T.handschrift;
  return bestaetigen({
    titel: e.art === 'stapel' ? h.stapelFrage(e.titel) : h.heftFrage(e.titel),
    text: `${e.art === 'stapel' ? h.stapelText(blaetter.length, andere) : h.heftText(blaetter.length, andere)} ${ort}`,
    knopf: T.papierkorb.knopf,
    gefahr: true,
    angaben: [
      { name: e.art === 'stapel' ? h.stapelAngabe : h.heftAngabe, wert: e.titel },
      { name: h.ordnerAngabe, wert: `${e.ordner}/` },
      e.art === 'stapel' ? { name: h.blaetterAngabe, wert: h.anzahl(blaetter.length) } : { name: h.seitenAngabe, wert: h.seiten(blaetter.length) },
    ],
    folgen: { dateien, verweise: arbeitsbereich.folgenPapierkorb(e.id).verweise },
    verweisArt: 'leer',
  });
}

/**
 * Wegwischen in der Übersicht: ein Blatt sofort (Rückgängig), Stapel und Heft nach Bestätigung mit Folgenvorschau.
 * Liefert, ob es weg ist.
 */
export async function wegwerfen(e: BereichEintrag): Promise<boolean> {
  const stand = await vorbereiten(e);
  if (!stand) return false;
  if (e.art !== 'blatt' && !(await ordnerBestaetigen(e, stand))) return false;
  return vormerken(e, stand, T.handschrift.imPapierkorb(e.titel));
}

/**
 * Wegwischen des offenen Blatts eines Stapels (Schreibseite): Es geht in den Papierkorb, das nächste Blatt (am Ende das
 * vorige) öffnet; war es das letzte, zeigt sich die leere Übersicht des Stapels. Rückgängig öffnet es wieder.
 */
export async function offenesBlattWegwischen(datei: RelPfad): Promise<void> {
  const fund = stapelUmgebung(datei);
  if (!fund) return;
  const { stapel, index } = fund;
  const blatt = stapel.blaetter[index];
  const danach = stapel.blaetter[index + 1] ?? stapel.blaetter[index - 1];
  const stand = await vorbereiten(blatt);
  if (!stand) return;
  const text = danach ? T.handschrift.imPapierkorb(blatt.titel) : T.handschrift.imPapierkorbLeer(blatt.titel);
  if (!vormerken(blatt, stand, text, () => void blattOeffnen(blatt))) return;
  if (danach) await blattOeffnen(danach);
  else await stapelUebersicht(stapel);
}

/**
 * Blättern im Stapel der offenen Datei: nächstes (1) oder voriges (-1) Blatt, dort auf der ersten oder letzten Seite
 * (`handschrift/blaettern.ts`).
 */
export async function blaettern(datei: RelPfad, richtung: 1 | -1, ankunft: 'erste' | 'letzte' = 'erste'): Promise<void> {
  const fund = stapelUmgebung(datei);
  const ziel = fund?.stapel.blaetter[fund.index + richtung];
  if (!ziel) return;
  if (ankunft === 'letzte') seitenzielSetzen(ziel.datei, 'letzte');
  let offen = false;
  try {
    offen = await blattOeffnen(ziel);
  } finally {
    // Öffnet es nicht (Nachfrage abgebrochen, Fehler), gilt das Ziel nicht für ein späteres Öffnen.
    if (!offen) seitenzielVerwerfen(ziel.datei);
  }
}

// Wer die Seite verlässt, ohne die Frist abzuwarten: Der Auftrag läuft noch an. Klappt es nicht mehr, bleibt das Blatt.
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => void papierkorbAufschub.alleAusfuehren());
