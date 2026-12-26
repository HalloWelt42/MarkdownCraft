/**
 * Handlungen der Hülle: Bereiche öffnen und schließen, Seiten öffnen, anlegen, umbenennen, verschieben,
 * in den Papierkorb legen. Jede Handlung mit Folgen fragt vorher mit Folgenvorschau nach.
 */
import type { Arbeitsbereich, Ergebnis, RelPfad, ZuletztEintrag } from '../../ablage/schnittstelle';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { einstellungen } from '../../kern/einstellungen.svelte';
import type { Begriff, BegriffKennung, Knoten, LinkZiel } from '../../kern/vertrag';
import { begriffeSicht } from '../zustand/begriffeSicht.svelte';
import { begriffSchluessel, gleicherBegriff } from '../../kern/begriffe/tabelle';
import { HANDSCHRIFT_ORDNER, KALENDER_ORDNER, MALEREI_ORDNER, SCAN_ORDNER, dateiName, dokumentArt, istReinText } from '../../kern/pfade';
import { sicherAnzeigbar } from '../../kern/extern';
import { herunterladen } from '../../editor/erweiterungen/medien/bedienung/dateiwahl';
import { ereignisse } from '../../kern/ereignisse';
import { kuenftigeSeite } from '../../kern/seitenpfade';
import { istHandschriftBereich, istHandschriftOrdner, istHeftKnoten, istStapelKnoten } from '../../kern/handschrift';
import { hefte } from '../handschrift/hefte.svelte';
import { kalenderOeffnen } from '../kalender/kalender.svelte';
import { papierkorbAufschub } from '../../kern/aufschub.svelte';
import { abwarten } from '../../kern/frist';
import { alleJetztAblegen } from '../../kern/verzoegert-ablegen';
import { handschriftAusDatei, handschriftDatei } from '../logik/adresse';
import { seiteAusAnker } from '../../handschrift/heft';
import { seitenAnker } from '../../kern/links';
import { schreibzustand } from '../schreibseite/zustand.svelte';
import { seiteAusZiel } from '../schreibseite/seitenziel';
import { blattSchreiben } from '../../handschrift/format/svg';
import type { Papier } from '../../handschrift/papier/papier';
import { neuesBlatt } from '../../handschrift/modell';
import { T } from '../../texte/huelle';
import { ersteSeite, kette, startZiel, unterseitenAnzahl } from '../logik/baum';
import { fehlerStufe, fehlerText, istAbbruch, type Vorgang } from '../logik/fehler';
import { betrifft, pfadNachVerschiebung } from '../logik/pfade';
import { rumpf } from '../logik/vorspann';
import { ueberschriftenAusMarkdown } from '../logik/text';
import { begriffUmzugFragen, bestaetigen, dialogOeffnen, rueckfrageBisErledigt } from '../zustand/dialoge.svelte';
import { melden, type MeldungsAktion } from '../zustand/meldungen.svelte';
import { ueberlagerteLeisteSchliessen } from '../zustand/flaechen';
import * as schreibansicht from '../zustand/schreibansicht';
import { sitzung, type Ansicht, type Sonderansicht } from '../zustand/sitzung.svelte';
import { ablage, ablageVon, LOKAL } from './ablage';
import { begriffeDienst } from './begriffe.svelte';
import { aktuellerText, quelltextUebernehmen, textErsetzen } from './text';
import { symbolDatei, symbolInTextSetzen, symbolSperre } from '../../kern/seitensymbol';
import { symbolSperreText, titelSperreText } from '../logik/eigenschaften';
import { naechsteAnsicht, wirksameAnsicht } from '../kopf/ansichten';
import * as adresse from './adresse.svelte';
import { freigeben, umzuegeVerfolgen, verwerfenKnopf } from './verlassen';
import { anzeigeOeffnen, externOeffnen } from './extern';
import { entwuerfeMerken, entwuerfeVergessen } from './entwuerfe';
import { alleKalenderIn } from '../kalender/kalender.svelte';
import { geschuetzt } from '../kalender/schutz';

function fehlerMelden(erg: { ok: false; fehler: Parameters<typeof fehlerText>[0] }, vorgang: Vorgang, aktion?: MeldungsAktion): void {
  if (!istAbbruch(erg.fehler)) melden(fehlerText(erg.fehler, vorgang), fehlerStufe(erg.fehler), aktion);
}

/** Ein Entwurf im Seitenkopf, den seine Meldung verwerfen lässt (`verwerfenKnopf`). */
interface Verwerfbar {
  verwerfen(): void;
}

// ---------- Bereiche ----------

export interface BereichOptionen {
  /** Speicher aus dem Register; ohne Angabe der lokale. */
  speicher?: string;
  /** Zuletzt offene Seite dieses Bereichs. */
  seite?: RelPfad;
  /** Keine Seite öffnen (die Adresse nennt gleich eine). */
  ohneSeite?: boolean;
}

/**
 * Öffnet einen Bereich; ein offener schließt vorher (mit Nachfrage). True, wenn der neue Bereich jetzt offen ist; lehnt
 * der bisherige ab, bleibt er und der neue wird geschlossen.
 */
export function bereichOeffnen(bereich: Arbeitsbereich, optionen: BereichOptionen = {}): Promise<boolean> {
  return adresse.gebuendelt(async () => {
    if (arbeitsbereich.zustand.bereich && !(await bereichSchliessen())) {
      bereich.schliessen();
      return false;
    }
    sitzung.speicher = optionen.speicher ?? LOKAL;
    sitzung.sonderansicht = null;
    await arbeitsbereich.oeffnen(bereich);
    await ablageVon(sitzung.speicher)?.geoeffnet?.(bereich).catch(() => undefined);
    sitzung.aufgeklappt.clear();
    if (optionen.ohneSeite) return true;
    // Zuerst die zuletzt offene Seite, sonst die erste Textseite; gibt es nur Handschrift, deren Übersicht.
    const seite = optionen.seite;
    const ziel = (seite && arbeitsbereich.knoten(seite) ? seite : undefined) ?? bereich.einzeldatei;
    if (ziel) {
      await seiteOeffnen(ziel);
      return true;
    }
    const start = startZiel(arbeitsbereich.zustand.baum);
    if (start?.art === 'seite') await seiteOeffnen(start.pfad);
    else if (start?.art === 'handschrift') await handschriftOeffnen();
    return true;
  });
}

/** Öffnet, was eine Auswahl oder ein Anlegen geliefert hat; true nur, wenn der Bereich jetzt offen ist. */
async function ergebnisOeffnen(erg: Ergebnis<Arbeitsbereich>, optionen: BereichOptionen = {}): Promise<boolean> {
  if (!erg.ok) {
    fehlerMelden(erg, 'oeffnen');
    return false;
  }
  return bereichOeffnen(erg.wert, optionen);
}

/**
 * Vor einem Weg zu einem anderen Bereich: erst freigeben, dann handeln. Laufende Eingaben der offenen Seite
 * schließen ab, bevor eine Auswahl des Systems kommt oder etwas geschrieben wird; geht ein Entwurf nicht, unterbleibt
 * der Weg. Nach Ungespeichertem fragt erst das Öffnen (`bereichSchliessen`): Bricht man die Auswahl ab, ist nichts
 * verworfen. Ohne Dialog bleibt die Nutzergeste des Klicks für die Auswahl erhalten.
 */
export async function wechselFreigeben(): Promise<boolean> {
  return (await freigeben('wechseln', { nachfragen: false })) !== null;
}

// Die Auswahl der Ablage vor jedem Dialog aufrufen: Sie braucht die Nutzergeste des Klicks.
export async function ordnerOeffnen(): Promise<boolean> {
  if (!(await wechselFreigeben())) return false;
  return ergebnisOeffnen(await ablage.ordnerWaehlen());
}

export async function dateiOeffnen(): Promise<boolean> {
  if (!(await wechselFreigeben())) return false;
  return ergebnisOeffnen(await ablage.dateiWaehlen());
}

/** Bereich eines Speichers öffnen, mit seiner zuletzt offenen Seite (Startseite, Wechsler). */
export async function zuletztFortsetzen(e: Pick<ZuletztEintrag, 'id' | 'seite'>, speicher: string = LOKAL): Promise<boolean> {
  const quelle = ablageVon(speicher);
  if (!quelle) return false;
  if (!(await wechselFreigeben())) return false;
  return ergebnisOeffnen(await quelle.wiederOeffnen(e.id), { speicher, seite: e.seite });
}

/** Legt einen Bereich im Speicher an und öffnet ihn; angelegt wird erst, wenn der offene Bereich schließen darf. */
export async function speicherbereichBeginnen(name: string, speicher: string = LOKAL): Promise<boolean> {
  const quelle = ablageVon(speicher);
  if (!quelle) return false;
  if (!(await schliessenFreigeben())) return false;
  return ergebnisOeffnen(await quelle.speicherbereichAnlegen(name), { speicher });
}

/**
 * Klärt alles, was das Schließen des offenen Bereichs aufhalten kann: Eingaben, Ungespeichertes, ein Entwurf ohne Ort.
 * Vor Wegen, die vorher etwas anlegen; ohne offenen Bereich gibt es nichts zu klären. Mit `fristMs` wartet ein Speichern
 * höchstens so lange (Beenden der Desktop-App); was dann noch ungesichert ist, klärt dieselbe Rückfrage, und wird es
 * fertig, solange sie steht, geht sie von selbst zu.
 */
export async function schliessenFreigeben(fristMs?: number): Promise<boolean> {
  if (!arbeitsbereich.zustand.bereich) return true;
  if (!(await freigeben('wechseln', { fristMs }))) return false;
  const sichern = vorDemSchliessenSichern();
  const rechtzeitig = fristMs === undefined ? (await sichern, true) : await abwarten(fristMs, sichern);
  if (dokumente.hatUngespeichertes()) {
    const entwurf = dokumente.zustand.aktuell?.pfad === undefined;
    // Ist die Frist um, läuft das Speichern noch: dann sagt die Frage das, statt einen Fehler zu behaupten.
    const laeuft = !entwurf && !rechtzeitig;
    const fragen = () => bestaetigen({
      titel: entwurf ? T.schliessen.entwurfFrage : laeuft ? T.schliessen.laeuftFrage : T.schliessen.frage,
      text: entwurf ? T.schliessen.entwurfText : laeuft ? T.schliessen.laeuftText : T.schliessen.text,
      knopf: laeuft ? T.schliessen.laeuftKnopf : T.schliessen.knopf, gefahr: true,
    });
    const gesichert = sichern.then(() => !dokumente.hatUngespeichertes(), () => false);
    const ja = rechtzeitig ? await fragen() : await rueckfrageBisErledigt(fragen, gesichert, true);
    if (!ja) return false;
    dokumente.verwerfen();
  }
  return true;
}

/** Weggewischtes in der Frist für Rückgängig geht in den Papierkorb, solange der Bereich noch offen ist, dann sichern. */
async function vorDemSchliessenSichern(): Promise<void> {
  await papierkorbAufschub.alleAusfuehren();
  await dokumente.sichernWennAutomatisch();
}

/**
 * Vor dem Beenden der Desktop-App: wie vor dem Schließen des Bereichs, dazu jeder Stand, der sonst erst nach
 * einer Pause abgelegt würde (Einstellungen). Sichern und Ablegen warten je höchstens `fristMs`, eine Rückfrage an den
 * Nutzer nicht. False, wenn die App offen bleibt (ein Entwurf geht so nicht, Abbrechen in einer Rückfrage).
 */
export async function beendenFreigeben(fristMs: number): Promise<boolean> {
  if (!(await schliessenFreigeben(fristMs))) return false;
  await abwarten(fristMs, alleJetztAblegen());
  // Alle Eingaben sind übernommen: Gemerkte Entwürfe gelten nicht mehr (in der App liegen sie über das Beenden hinaus).
  entwuerfeMerken();
  return true;
}

/**
 * Schließt den Bereich; bleibt etwas ungespeichert, fragt sie vorher nach. Bei einem Entwurf ohne Ort (Neues Dokument,
 * "Ausprobieren" in der Hilfe) nennt die Frage den fehlenden Ort.
 */
export async function bereichSchliessen(): Promise<boolean> {
  if (!(await schliessenFreigeben())) return false;
  await bereichAbbauen();
  return true;
}

/**
 * Schließt den Bereich ohne Rückfrage, wenn sein Sync-Dienst nicht mehr gilt: Ungespeichertes geht vorher in
 * seinen Ausgang, auch wenn automatisches Speichern aus ist; gesendet wird es, sobald seine Adresse wieder gilt. Lässt
 * sich etwas nicht speichern (Konflikt, Fehler) oder ein Entwurf im Seitenkopf nicht übernehmen, bleibt der Bereich
 * offen und nichts wird verworfen; der Fokus bleibt, wo er ist, denn der Anlass kam nicht vom Nutzer. Liefert, ob er zu
 * ist.
 */
export async function bereichSichernUndSchliessen(): Promise<boolean> {
  if (!(await freigeben('wechseln', { nachfragen: false, zeigen: false }))) return false;
  await papierkorbAufschub.alleAusfuehren();
  if (dokumente.hatUngespeichertes()) await dokumente.jetztSpeichern();
  if (dokumente.hatUngespeichertes()) return false;
  await bereichAbbauen();
  return true;
}

/**
 * Schließt Dokument und Bereich und räumt die Sitzung auf; was offen war, ist gespeichert oder verworfen. Gemerkte
 * Entwürfe gelten dann nicht mehr.
 */
async function bereichAbbauen(): Promise<void> {
  sitzung.suchenOffen = false;
  await dokumente.schliessen();
  arbeitsbereich.schliessen();
  entwuerfeVergessen();
  sitzung.aufgeklappt.clear();
  sitzung.gliederung = [];
  sitzung.sonderansicht = null;
  sitzung.adresseAnker = undefined;
  sitzung.speicher = undefined;
  sitzung.speichernUnterOffen = false;
}

// ---------- Seiten öffnen und springen ----------

export function vorfahrenAufklappen(pfad: RelPfad): void {
  const weg = kette(arbeitsbereich.zustand.baum, (k) => istSeiteVon(k, pfad));
  weg?.slice(0, -1).forEach((k) => sitzung.aufgeklappt.add(k.id));
}

/** Gehört der offene Pfad zu diesem Knoten (Datei, Knoten selbst oder Ordnerseite `Ordner.md`)? */
export function istSeiteVon(k: Knoten, pfad: RelPfad | undefined): boolean {
  if (!pfad) return false;
  return k.datei === pfad || k.id === pfad || (!!k.ordner && !k.datei && pfad === kuenftigeSeite(k.ordner));
}

/**
 * Pfad der Seite, die gerade zu sehen ist: In Begriffen und Handschrift ist keine Seite offen, auch wenn das
 * Dokument der zuletzt offenen Seite im Hintergrund bleibt. Einzige Quelle für "aktiv" in Baum und Favoriten.
 */
export function sichtbareSeite(): RelPfad | undefined {
  if (sitzung.sonderansicht?.art === 'grosseDatei') return sitzung.sonderansicht.pfad;
  return sitzung.sonderansicht ? undefined : dokumente.zustand.aktuell?.pfad;
}

/**
 * Öffnet eine Seite (verlässt dabei Begriffe und Handschrift); jeder Wechsel ist ein Eintrag im Verlauf des Browsers.
 * Vorher gibt `freigeben` die offene Seite frei: Eingaben im Seitenkopf schließen ab, und ist automatisches Speichern
 * aus, fragt sie nach ungespeicherten Änderungen. Ein Entwurf im Titel benennt die offene Seite dabei erst um
 *; liegt das Ziel unter ihr (Unterseite), zieht es mit. Ein Heft, Stapel oder der Bereich Handschrift (etwa
 * als Favorit) öffnet seine eigene Ansicht.
 */
export async function seiteOeffnen(pfad: RelPfad, anker?: string, { ganz = false }: { ganz?: boolean } = {}): Promise<boolean> {
  const k = arbeitsbereich.knoten(pfad);
  if (k && istHandschriftOrdner(k)) return handschriftOrdnerOeffnen(k, anker);
  if (k?.mappe) return scanmappeOeffnen(k.id);
  if (k?.malerei) return malereiOeffnen(k.id);
  if (k?.kalender && k.ordner) return kalenderOeffnen(k.ordner);
  return adresse.gebuendelt(async () => {
    const aktuell = dokumente.zustand.aktuell;
    if (aktuell?.pfad === pfad) {
      sitzung.sonderansicht = null;
      sitzung.adresseAnker = anker;
      if (anker) springen(anker);
      ueberlagerteLeisteSchliessen();
      return true;
    }
    const freigabe = await freigeben();
    if (!freigabe) return false;
    const ziel = freigabe.nach(pfad);
    if (!ganz && sehrGross(ziel)) return grosseDateiZeigen(ziel);
    if (!(await dokumentWechseln(ziel))) return false;
    const dok = dokumente.zustand.aktuell;
    // Der Rückweg eines Handschrift-Blocks gilt nur für seine Notiz.
    if (sitzung.rueckkehr && sitzung.rueckkehr.zu !== ziel) sitzung.rueckkehr = null;
    sitzung.sonderansicht = null;
    sitzung.anker = anker;
    sitzung.adresseAnker = anker;
    sitzung.ansicht = wirksameAnsicht(dok, einstellungen.startModus) ?? 'quelltext';
    vorfahrenAufklappen(ziel);
    const bereich = arbeitsbereich.zustand.bereich;
    if (bereich) void ablageVon(sitzung.speicher)?.merkeSeite(bereich.id, ziel);
    ueberlagerteLeisteSchliessen();
    return true;
  });
}

/** Mehr passt nicht verlässlich in einen Text des Browsers; darüber bleibt es beim Lesen in Ausschnitten. */
export const GANZ_LADEN_HOECHSTENS = 400 * 1024 * 1024;

/** Lädt MarkdownCraft diese Datei nur ausschnittweise? Die Grenze steht in den Einstellungen, 0 heißt nie. */
function sehrGross(pfad: RelPfad): boolean {
  const datei = arbeitsbereich.knoten(pfad)?.datei ?? pfad;
  const groesse = arbeitsbereich.fassungVon(datei)?.groesse ?? 0;
  if (dokumentArt(datei) === 'handschrift') return false;
  return groesse > GANZ_LADEN_HOECHSTENS || (einstellungen.ausschnittAbBytes > 0 && groesse > einstellungen.ausschnittAbBytes);
}

/**
 * Zeigt eine sehr große Datei in Ausschnitten. Die bisherige Seite schließt dabei: Kein Befehl (Export, Speichern unter)
 * trifft dann ein Dokument, das nicht zu sehen ist, und der Ausschnitt selbst ist keins.
 */
async function grosseDateiZeigen(pfad: RelPfad): Promise<boolean> {
  sitzung.suchenOffen = false;
  await dokumente.schliessen();
  if (dokumente.zustand.aktuell) return false;
  sitzung.gliederung = [];
  sitzung.rueckkehr = null;
  sitzung.adresseAnker = undefined;
  sitzung.sonderansicht = { art: 'grosseDatei', pfad: arbeitsbereich.knoten(pfad)?.datei ?? pfad };
  vorfahrenAufklappen(pfad);
  ueberlagerteLeisteSchliessen();
  return true;
}

/** Öffnet eine sehr große Datei ganz, als Dokument zum Bearbeiten. */
export function ganzLaden(pfad: RelPfad): Promise<boolean> {
  return seiteOeffnen(pfad, undefined, { ganz: true });
}

/** Sonderansichten einer Datei oder eines Ordners, die ihrem Pfad folgen: Ausschnitt einer großen Datei und Malfläche. */
const folgt = (s: Sonderansicht | null): s is Extract<Sonderansicht, { art: 'grosseDatei' | 'malerei' }> => s?.art === 'grosseDatei' || s?.art === 'malerei';

/** Sie folgen ihrer Datei: umbenannt oder verschoben zieht sie mit, im Papierkorb schließt sie. */
ereignisse.an('verschoben', ({ umzuege }) => {
  const sonder = sitzung.sonderansicht;
  if (!folgt(sonder)) return;
  const umzug = umzuege.find((u) => betrifft(sonder.pfad, u.alt));
  if (umzug) sitzung.sonderansicht = { ...sonder, pfad: pfadNachVerschiebung(sonder.pfad, umzug.alt, umzug.neu) };
});
ereignisse.an('entfernt', ({ pfade }) => {
  const sonder = sitzung.sonderansicht;
  if (folgt(sonder) && pfade.some((p) => betrifft(sonder.pfad, p))) sitzung.sonderansicht = null;
});

/**
 * Begriffe oder Handschrift statt der Seite. Editor und Quelltext der Seite bauen dabei ab; ihr ungespeicherter
 * Stand wird vorher festgehalten und gesichert, sonst ginge, was in der Tipp-Pause steht, verloren. Ebenso gehen
 * laufende Eingaben im Seitenkopf (Titel, Schlagwort, Eigenschaften) vorher in die Seite.
 */
export async function sonderansichtZeigen(ansicht: Sonderansicht): Promise<boolean> {
  if (!arbeitsbereich.zustand.bereich) return false;
  if (!(await freigeben('wechseln', { nachfragen: false }))) return false;
  if (dokumente.hatUngespeichertes()) {
    const text = aktuellerText();
    dokumente.geaendert(() => text);
    // Ohne automatisches Speichern entscheidet die Nachfrage; Abbrechen bleibt auf der Seite.
    if (!dokumente.automatisch() && !(await freigeben())) return false;
    await dokumente.sichernWennAutomatisch();
  }
  sitzung.sonderansicht = ansicht;
  sitzung.rueckkehr = null;
  ueberlagerteLeisteSchliessen();
  return true;
}

/** Scanmappe im Ordner `ordner`: ihre Seiten als Raster, eigene Adresse `~scan/<Ordner>`. */
export function scanmappeOeffnen(ordner: RelPfad): Promise<boolean> {
  return sonderansichtZeigen({ art: 'scan', pfad: ordner });
}

let malereiNr = 0;
/** Gemaltes Bild im Ordner `ordner`, eigene Adresse `~malerei/<Ordner>`. */
export function malereiOeffnen(ordner: RelPfad): Promise<boolean> {
  const offen = sitzung.sonderansicht;
  // Dasselbe Bild noch einmal: Die Leinwand bleibt, wie sie ist.
  const nr = offen?.art === 'malerei' && offen.pfad === ordner ? offen.nr : ++malereiNr;
  return sonderansichtZeigen({ art: 'malerei', pfad: ordner, nr });
}

/** Tonnotizen: die Liste, mit `ordner` nur dessen, mit `id` eine Notiz. */
export function tonnotizenOeffnen(wohin: { id?: string; ordner?: string } = {}): Promise<boolean> {
  return sonderansichtZeigen({ art: 'tonnotizen', ...(wohin.id ? { id: wohin.id } : {}), ...(wohin.ordner !== undefined ? { ordner: wohin.ordner } : {}) });
}

/** Übersicht aller Dokumente und Mappen des Bereichs; mit `mappe` deren Inhalt. */
export function uebersichtOeffnen(mappe?: RelPfad): Promise<boolean> {
  return sonderansichtZeigen({ art: 'uebersicht', ...(mappe ? { mappe } : {}) });
}

/**
 * Eine Ebene höher: aus einer Mappe in die Übersicht, aus der Übersicht zur Startseite, aus einem Dokument
 * oder einer anderen Ansicht in die Mappe, in der es liegt (sonst in die Übersicht).
 */
export async function ebeneHoeher(): Promise<boolean> {
  const sonder = sitzung.sonderansicht;
  if (sonder?.art === 'uebersicht') {
    if (sonder.mappe) return uebersichtOeffnen();
    await bereichSchliessen();
    return true;
  }
  const pfad = sonder?.art === 'scan' || folgt(sonder) ? sonder.pfad : dokumente.zustand.aktuell?.pfad;
  const mappe = pfad ? mappeVon(pfad) : undefined;
  return uebersichtOeffnen(mappe);
}

const SAMMELORDNER: readonly string[] = [HANDSCHRIFT_ORDNER, SCAN_ORDNER, KALENDER_ORDNER, MALEREI_ORDNER];

/** Ordner der Mappe, in der ein Pfad liegt: der oberste Ordner, außer den Sammelordnern. */
function mappeVon(pfad: RelPfad): RelPfad | undefined {
  const oben = pfad.split('/')[0];
  if (!oben || oben === pfad || SAMMELORDNER.includes(oben)) return undefined;
  const k = arbeitsbereich.knoten(oben);
  return k?.ordner && !k.heft && !k.mappe && !k.kalender && !k.malerei ? oben : undefined;
}

/** Ansicht "Begriffe" des Bereichs. */
export function begriffeOeffnen(): Promise<boolean> {
  return sonderansichtZeigen({ art: 'begriffe' });
}

/** "In Begriffe zeigen": die Seite Begriffe, eingegrenzt auf die Mappe des Begriffs, sein Name in der Suche. */
export function begriffZeigen(b: BegriffKennung): Promise<boolean> {
  begriffeSicht.wunsch = { name: b.name, mappe: b.mappe };
  return begriffeOeffnen();
}

/** Öffnet eine Seite: gewöhnlich `seiteOeffnen`, für einen neuen Tab dessen Weg. */
export type SeitenOeffner = (pfad: RelPfad, anker?: string) => Promise<boolean>;

/** Öffnet ein aufgelöstes Linkziel (Seite, Handschrift, Adresse); false, wenn das Ziel fehlt. */
export function linkZielOeffnen(ziel: LinkZiel, seiteZeigen: SeitenOeffner = seiteOeffnen): boolean {
  if (ziel.art === 'extern') externOeffnen(ziel.adresse);
  else if (ziel.art === 'handschrift') void handschriftOeffnen(handschriftAusDatei(ziel.pfad), ziel.seite);
  else if (ziel.art === 'seite') void seiteZeigen(ziel.pfad, ziel.anker);
  else return false;
  return true;
}

/**
 * Ansicht "Handschrift" des Bereichs; mit `pfad` (unter `Handschrift/`, ohne Endung) öffnet die Notiz auf der
 * Schreibseite, mit `seite` (ab 1) auf dieser Seite des Blatts. Ein Heft zeigt ohne `seite` seine
 * Seitenübersicht, mit `seite` diese Seite (`[[~handschrift/Heft#Seite 3]]`). Fehlt die Datei, nennt die Ansicht das.
 */
export async function handschriftOeffnen(pfad?: string, seite?: number): Promise<boolean> {
  const datei = pfad ? handschriftDatei(pfad) : undefined;
  if (datei && arbeitsbereich.knoten(datei)) return seiteOeffnen(datei, seite !== undefined ? seitenAnker(seite) : undefined);
  const ordner = pfad ? `${HANDSCHRIFT_ORDNER}/${pfad}` : undefined;
  if (ordner && seite !== undefined && istHeftKnoten(arbeitsbereich.knoten(ordner))) {
    const seitenDatei = await hefte.seitenDatei(ordner, seite);
    if (seitenDatei) return seiteOeffnen(seitenDatei);
  }
  return sonderansichtZeigen({ art: 'handschrift', ...(pfad ? { pfad } : {}) });
}

/**
 * Neue Handschrift-Notiz: unter `eltern` wie eine Unterseite, sonst im Ordner `Handschrift/`; sie öffnet
 * sofort auf der Schreibseite, die Zeile im Baum leuchtet kurz.
 */
export async function neueHandschrift(eltern: string | null = null, papier: Papier = einstellungen.papierwahl.neue): Promise<void> {
  const ort = await anlegenFreigeben(eltern);
  if (ort === undefined) return;
  const erg = await arbeitsbereich.handschriftAnlegen(ort, T.schreibseite.ohneTitel, blattSchreiben(neuesBlatt(papier)));
  if (!erg.ok) return fehlerMelden(erg, 'anlegen');
  vorfahrenAufklappen(erg.wert);
  if (ort) sitzung.aufgeklappt.add(ort);
  hervorheben(arbeitsbereich.knoten(erg.wert)?.id ?? erg.wert);
  await seiteOeffnen(erg.wert);
}

/**
 * Heft im Ordner `ordner` (überall im Bereich): mit `seite` (ab 1) diese Seite, sonst die Seitenübersicht
 * (`~handschrift/<Heft>`); ein Heft außerhalb von `Handschrift/` öffnet mit seiner ersten Seite.
 */
export async function heftOeffnen(ordner: RelPfad, seite?: number): Promise<boolean> {
  const imBereich = ordner.startsWith(`${HANDSCHRIFT_ORDNER}/`) && !ordner.slice(HANDSCHRIFT_ORDNER.length + 1).includes('/');
  if (seite === undefined && imBereich) return handschriftOeffnen(handschriftAusDatei(ordner));
  const datei = await hefte.seitenDatei(ordner, seite);
  if (datei) return seiteOeffnen(datei);
  if (imBereich) return handschriftOeffnen(handschriftAusDatei(ordner));
  return false;
}

/** Öffnen speichert die bisherige Seite; bleibt dort etwas ungespeichert, wird nicht gewechselt. */
async function dokumentWechseln(pfad: RelPfad): Promise<boolean> {
  sitzung.suchenOffen = false;
  const erg = await dokumente.oeffnen(pfad);
  if (!erg.ok) {
    fehlerMelden(erg, 'oeffnen');
    return false;
  }
  return true;
}

/**
 * Pfad, unter dem eine Seite geöffnet, verlinkt und als Favorit gemerkt wird. Eine Seite ohne Text
 * (nur Ordner) hat ihn schon vor dem ersten Tippen: die künftige Datei `Ordner.md`.
 */
export function seitenPfadVon(k: Knoten): RelPfad {
  return k.datei ?? (k.ordner ? kuenftigeSeite(k.ordner) : k.id);
}

export function aufklappenUmschalten(id: string): void {
  if (sitzung.aufgeklappt.has(id)) sitzung.aufgeklappt.delete(id);
  else sitzung.aufgeklappt.add(id);
}

/** Öffnet der Knoten als Dokument? Seiten immer, sonst reine Textdateien (`.json`, `.log` und andere) wie `.txt`. */
export function oeffnetAlsDokument(knoten: Knoten): boolean {
  return knoten.art === 'seite' || (knoten.art === 'datei' && istReinText(knoten.id));
}

/** Öffnet der Knoten als Seite (Text oder Schreibseite)? Nur so ein Knoten kann in einem neuen Tab öffnen. */
export function oeffnetAlsSeite(knoten: Knoten): boolean {
  return !istHandschriftOrdner(knoten) && !knoten.mappe && !knoten.malerei && oeffnetAlsDokument(knoten);
}

function handschriftOrdnerOeffnen(knoten: Knoten, anker?: string): Promise<boolean> {
  if (istHandschriftBereich(knoten)) return handschriftOeffnen();
  if (istStapelKnoten(knoten)) return handschriftOeffnen(handschriftAusDatei(knoten.id));
  return heftOeffnen(knoten.id, seiteAusAnker(anker));
}

/**
 * Öffnet einen Knoten des Baums. `anker` gilt bei Seiten als Sprungziel, bei einem Heft als Seitenzahl ("3" oder
 * "Seite 3"); ein Heft ohne Seitenzahl zeigt seine Seitenübersicht.
 */
export async function knotenOeffnen(knoten: Knoten, anker?: string): Promise<void> {
  if (istHandschriftOrdner(knoten)) {
    await handschriftOrdnerOeffnen(knoten, anker);
    return;
  }
  if (knoten.mappe) {
    await scanmappeOeffnen(knoten.id);
    return;
  }
  if (knoten.malerei) {
    await malereiOeffnen(knoten.id);
    return;
  }
  if (oeffnetAlsDokument(knoten)) {
    await seiteOeffnen(seitenPfadVon(knoten));
    return;
  }
  if (knoten.art === 'ordner') {
    // Anhang-Ordner (nur mit "Alle Dateien zeigen") sind keine Seiten: Klick klappt auf und zu.
    aufklappenUmschalten(knoten.id);
    return;
  }
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) return;
  const url = await bereich.anzeigeUrl(knoten.id);
  if (!url.ok) return void fehlerMelden(url, 'oeffnen');
  // HTML, SVG und Unbekanntes liefen in einem neuen Fenster im Ursprung der App: herunterladen.
  if (sicherAnzeigbar(knoten.id)) anzeigeOeffnen(url.wert);
  else herunterladen(url.wert, dateiName(knoten.id));
}

export function springen(anker: string): void {
  // Handschrift: "#Seite 3" blättert das offene Blatt auf diese Seite, über die letzte hinaus auf die letzte.
  if (dokumente.zustand.aktuell?.art === 'handschrift') {
    const f = schreibzustand.flaeche;
    // Noch keine Fläche (das Blatt war offen, aber eine andere Ansicht lag darüber, etwa die Liste der Begriffe): Die
    // Schreibseite nimmt den Anker beim Aufbau genau einmal, wie beim Öffnen über einen Link.
    if (!f) {
      sitzung.anker = anker;
      return;
    }
    const seite = seiteAusAnker(anker);
    if (seite !== undefined) f.seiteZeigen(seiteAusZiel(seite, f.seiten));
    return;
  }
  const view = sitzung.quelltext;
  if (sitzung.ansicht === 'quelltext' && view) {
    const treffer = ueberschriftenAusMarkdown(view.state.doc.toString()).find((u) => u.anker === anker);
    if (treffer) zeileZeigen(treffer.zeile);
    return;
  }
  sitzung.editor?.springeZu(anker);
}

/**
 * Springt auf der offenen Seite zu einem Abschnitt und schreibt ihn hinten in die Adresse (`#anker`), wie das
 * Öffnen einer Seite mit Sprungziel; so lässt sich die Stelle teilen. Für Gliederung und Links im Text.
 */
export function abschnittZeigen(anker: string): void {
  springen(anker);
  sitzung.adresseAnker = anker;
}

export function zeileZeigen(zeile: number): void {
  const view = sitzung.quelltext;
  if (!view) return;
  const z = view.state.doc.line(Math.min(Math.max(1, zeile), view.state.doc.lines));
  view.dispatch({ selection: { anchor: z.from }, scrollIntoView: true });
  view.focus();
}

/** Zurück und Vor des Browsers: eine Wahrheit für Knöpfe, Kürzel und Browser. */
export const zurueck = (): void => adresse.zurueck();
export const vor = (): void => adresse.vor();

// ---------- Ansicht ----------

/**
 * Wie ein Wechsel der Ansicht ausging: Sie gilt; die Pforte hat abgelehnt (ein Entwurf geht nicht, die Ansicht
 * bleibt); oder die gewünschte Ansicht geht für diese Seite nicht (etwa nur Quelltext ab einer Größe).
 */
export type AnsichtAusgang = 'gilt' | 'abgelehnt' | 'geht_nicht';

/**
 * Wählt eine Ansicht der offenen Seite; bei Text übersetzt `kopf/ansichten.ts` (Bearbeiten ist dort der Texteditor).
 * Der Wechsel baut den Seitenkopf um, also schließen Eingaben dort vorher ab; geht ein Entwurf nicht, bleibt die
 * Ansicht.
 */
export async function ansichtWaehlen(gewuenscht: Ansicht): Promise<AnsichtAusgang> {
  const vorher = wirksameAnsicht(dokumente.zustand.aktuell, gewuenscht);
  if (!vorher) return 'geht_nicht';
  if (vorher === sitzung.ansicht) return 'gilt';
  if (!(await freigeben('ansicht', { nachfragen: false }))) return 'abgelehnt';
  // Ein Entwurf im Titel kann die Seite eben umbenannt haben: Die Ansicht gilt der Seite, wie sie jetzt ist.
  const dok = dokumente.zustand.aktuell;
  const neu = wirksameAnsicht(dok, gewuenscht);
  if (!neu) return 'geht_nicht';
  // Der Texteditor bleibt in beiden Ansichten erhalten; nur der Markdown-Quelltext gibt seinen Stand an den Editor.
  if (dok?.art !== 'text' && sitzung.ansicht === 'quelltext' && neu !== 'quelltext') quelltextUebernehmen();
  // Den Modus des Editors gleicht `EditorFlaeche` nach `sitzung.ansicht` ab.
  sitzung.ansicht = neu;
  return 'gilt';
}

/** Wie `ansichtWaehlen`; liefert, ob die gewünschte Ansicht gilt. */
export async function ansichtSetzen(gewuenscht: Ansicht): Promise<boolean> {
  return (await ansichtWaehlen(gewuenscht)) === 'gilt';
}

/** Laufender Wechsel der Ansicht (Mod+Shift+M); ein weiterer Druck baut auf seinem Ergebnis auf. */
let ansichtLauf: Promise<boolean> | null = null;

/**
 * Nächste Ansicht der offenen Seite. Kommt der Druck, während ein Wechsel noch auf die Freigabe wartet, gilt die
 * nächste Ansicht nach dessen Ergebnis; scheitert er, unterbleibt auch dieser Schritt (der Entwurf hat schon gesagt,
 * warum).
 */
export function ansichtWechseln(): Promise<boolean> {
  const vorher = ansichtLauf;
  const lauf = (async () => {
    if (vorher && !(await vorher)) return false;
    return ansichtSetzen(naechsteAnsicht(dokumente.zustand.aktuell));
  })();
  ansichtLauf = lauf;
  void lauf.finally(() => {
    if (ansichtLauf === lauf) ansichtLauf = null;
  });
  return lauf;
}

/**
 * Fokus an oder aus. An blendet Schlagwörter und Eigenschaften aus; deren Eingaben schließen vorher ab, und
 * geht ein Entwurf nicht, bleibt der Fokus aus.
 */
export async function fokusUmschalten(): Promise<void> {
  if (!einstellungen.fokus && !(await freigeben('ansicht', { nachfragen: false }))) return;
  schreibansicht.fokusUmschalten();
}

// ---------- Anlegen, Umbenennen, Verschieben, Papierkorb ----------

/** Pfad, den ein Knoten auf der Platte belegt (Datei, sonst Ordner). */
function belegterPfad(k: Knoten): RelPfad {
  return k.datei ?? k.ordner ?? k.id;
}

/** Dauer der Hervorhebung einer neu angelegten Zeile im Baum. */
const HERVORHEBEN_MS = 1600;
let hervorhebenZeit: ReturnType<typeof setTimeout> | undefined;

function hervorheben(id: string): void {
  clearTimeout(hervorhebenZeit);
  sitzung.hervorgehoben = id;
  hervorhebenZeit = setTimeout(() => {
    if (sitzung.hervorgehoben === id) sitzung.hervorgehoben = null;
  }, HERVORHEBEN_MS);
}

/**
 * Vor dem Anlegen einer Seite, die gleich öffnet: erst die offene freigeben, dann den Ort bestimmen. Sonst entstünde
 * bei jedem Druck eine neue Seite, die dann nicht öffnet, und ein Entwurf im Titel kann `eltern` umbenannt haben
 *. Liefert den Ort (null ist die Wurzel), undefined, wenn die offene Seite bleibt.
 */
async function anlegenFreigeben(eltern: string | null): Promise<string | null | undefined> {
  const freigabe = await freigeben();
  if (!freigabe) return undefined;
  return eltern === null ? null : freigabe.nach(eltern);
}

/**
 * Legt die Übersetzung einer Seite als neue Seite neben ihr an und öffnet sie. Liefert, ob es geklappt hat.
 */
export async function uebersetzungAnlegen(quelle: RelPfad, titel: string, inhalt: string): Promise<boolean> {
  const id = arbeitsbereich.knoten(quelle)?.id;
  const ort = await anlegenFreigeben(id ? elternVon(id) : null);
  if (ort === undefined) return false;
  const erg = await arbeitsbereich.seiteAnlegen(ort, titel, inhalt);
  if (!erg.ok) {
    fehlerMelden(erg, 'anlegen');
    return false;
  }
  if (ort) {
    vorfahrenAufklappen(ort);
    sitzung.aufgeklappt.add(ort);
  }
  hervorheben(arbeitsbereich.knoten(erg.wert)?.id ?? erg.wert);
  return seiteOeffnen(erg.wert);
}

/** Neue Seite mit Inhalt oben im Bereich (Tonnotiz als Seite); öffnet sie. */
export async function seiteMitInhalt(titel: string, inhalt: string): Promise<boolean> {
  const ort = await anlegenFreigeben(null);
  if (ort === undefined) return false;
  const erg = await arbeitsbereich.seiteAnlegen(ort, titel, inhalt);
  if (!erg.ok) {
    fehlerMelden(erg, 'anlegen');
    return false;
  }
  hervorheben(arbeitsbereich.knoten(erg.wert)?.id ?? erg.wert);
  return seiteOeffnen(erg.wert);
}

/** Legt eine Seite genau dort an (unter `eltern` oder in der Wurzel): Eltern klappen auf, die Zeile leuchtet kurz, der Titel hat den Fokus. */
export async function neueSeite(eltern: string | null = null): Promise<void> {
  const ort = await anlegenFreigeben(eltern);
  if (ort === undefined) return;
  const erg = await arbeitsbereich.seiteAnlegen(ort);
  if (!erg.ok) return fehlerMelden(erg, 'anlegen');
  if (ort) {
    vorfahrenAufklappen(ort);
    sitzung.aufgeklappt.add(ort);
  }
  hervorheben(arbeitsbereich.knoten(erg.wert)?.id ?? erg.wert);
  if (!(await seiteOeffnen(erg.wert))) return;
  if (sitzung.ansicht !== 'bearbeiten' && !(await ansichtSetzen('bearbeiten'))) return;
  sitzung.titelFokus = true;
}

/** Speichert die offene Seite, wenn sie von einer Handlung an `basis` betroffen ist. */
async function offeneSeiteSichern(basis: RelPfad): Promise<void> {
  const pfad = dokumente.zustand.aktuell?.pfad;
  if (pfad && betrifft(pfad, basis)) await dokumente.sichernWennAutomatisch();
}

/** Nach Umbenennen oder Verschieben: Aufklappzustand und offene Seite nachziehen (alte Adressen löst der Router über die Umzüge). */
function nachVerschiebung(alt: RelPfad, neu: RelPfad): Promise<void> {
  return adresse.ersetzend(() => offeneSeiteNachziehen(alt, neu));
}

async function offeneSeiteNachziehen(alt: RelPfad, neu: RelPfad): Promise<void> {
  if (alt === neu) return;
  for (const id of [...sitzung.aufgeklappt]) {
    const ziel = pfadNachVerschiebung(id, alt, neu);
    if (ziel !== id) {
      sitzung.aufgeklappt.delete(id);
      sitzung.aufgeklappt.add(ziel);
    }
  }
  const aktuell = dokumente.zustand.aktuell?.pfad;
  if (!aktuell || !betrifft(aktuell, alt)) return;
  const ziel = pfadNachVerschiebung(aktuell, alt, neu);
  if (ziel === aktuell) return;
  const ansicht = sitzung.ansicht;
  if (await dokumentWechseln(ziel)) {
    sitzung.ansicht = wirksameAnsicht(dokumente.zustand.aktuell, ansicht) ?? 'quelltext';
    vorfahrenAufklappen(ziel);
  }
}

/**
 * Benennt eine Seite um, mit Folgenvorschau, wenn Links betroffen sind. Kommt der Name aus einem Entwurf im Titel
 * (`entwurf`), bekommt die Meldung bei einem Fehler den Knopf "Verwerfen", und eine abgebrochene Folgenvorschau sagt,
 * dass der Titel noch nicht gilt.
 */
export async function umbenennen(id: string, neuerTitel: string, entwurf?: Verwerfbar): Promise<boolean> {
  const k = arbeitsbereich.knoten(id);
  const titel = neuerTitel.trim();
  if (!k || !titel || titel === k.titel) return false;
  const folgen = arbeitsbereich.folgenUmbenennen(id, titel);
  if (folgen.verweise.length > 0) {
    const ja = await bestaetigen({
      titel: T.umbenennen.frage(k.titel, titel), text: T.umbenennen.text, knopf: T.umbenennen.knopf, folgen, verweisArt: 'anpassen',
    });
    if (!ja) {
      if (entwurf) melden(T.seite.titelOffen, 'info', verwerfenKnopf(entwurf));
      return false;
    }
  }
  const alt = belegterPfad(k);
  const altTitel = k.titel;
  const begriffVorher = begriffMitNamen(altTitel) !== undefined;
  await offeneSeiteSichern(alt);
  // Bleibt der alte Titel im Vorspann stehen, sagt das die Meldung, statt dass er still wiederkommt.
  const titelSperre = arbeitsbereich.titelSperre(id);
  // Dieselbe Seite unter neuem Pfad: Die Adresse wird ersetzt, nicht angehängt.
  const erg = await adresse.ersetzend(() => arbeitsbereich.umbenennen(id, titel));
  if (!erg.ok) {
    fehlerMelden(erg, 'umbenennen', entwurf && verwerfenKnopf(entwurf));
    return false;
  }
  if (titelSperre) melden(titelSperreText(titelSperre, titel), 'fehler');
  await nachVerschiebung(alt, erg.wert);
  if (k.art === 'seite' && !begriffVorher) weiterleitungAnbieten(altTitel, titel);
  return true;
}

/**
 * Neuer Titel der offenen Seite aus dem Seitenkopf. Liefert, ob der Entwurf erledigt ist: umbenannt, oder
 * verworfen, weil es die Seite hier nicht mehr gibt (anderswo gelöscht oder verschoben); das sagt eine Meldung, und der
 * Wechsel geht weiter. False: Der Name geht so nicht, die Meldung nennt den Grund und bietet "Verwerfen".
 */
export async function titelUebernehmen(neuerTitel: string, entwurf: Verwerfbar): Promise<boolean> {
  const pfad = dokumente.zustand.aktuell?.pfad;
  const k = pfad === undefined ? undefined : arbeitsbereich.knoten(pfad);
  if (!k) {
    if (!arbeitsbereich.zustand.baumGelesen) {
      melden(T.seite.titelOffen, 'info', verwerfenKnopf(entwurf));
      return false;
    }
    entwurf.verwerfen();
    melden(T.seite.titelSeiteFehlt, 'info');
    return true;
  }
  return umbenennen(k.id, neuerTitel, entwurf);
}

/** Weiterleitung vom alten Titel: Sie gilt im ganzen Bereich wie der Titel selbst. */
function begriffMitNamen(name: string): Begriff | undefined {
  return begriffSchluessel(name) ? begriffeDienst.liste().find((b) => gleicherBegriff(b, { name, mappe: '' })) : undefined;
}

/**
 * Hat der Kern beim Umbenennen eine Weiterleitung vom alten Titel angelegt (nur wenn Links über den Titel auf die
 * Seite zeigen), nennt die Meldung sie und bietet an, die Links gleich umzuschreiben (mit Vorschau).
 */
function weiterleitungAnbieten(altTitel: string, neuTitel: string): void {
  if (!begriffMitNamen(altTitel)) return;
  const stellen = begriffeDienst.folgenUmbenennen({ name: altTitel, mappe: '' }, neuTitel);
  melden(
    T.weiterleitung.angelegt(altTitel),
    'info',
    stellen.length > 0 ? { titel: T.weiterleitung.umschreiben, ausfuehren: () => void linksUmschreiben(altTitel, neuTitel) } : undefined,
  );
}

/** Schreibt `[[Alt]]` in allen Seiten zu `[[Neu]]` um, nach Vorschau der Stellen je Seite. */
export async function linksUmschreiben(altTitel: string, neuTitel: string): Promise<void> {
  const dienst = begriffeDienst;
  const ja = await bestaetigen({
    titel: T.weiterleitung.frage(altTitel, neuTitel), text: T.weiterleitung.text, knopf: T.weiterleitung.knopf,
    fundstellen: dienst.folgenUmbenennen({ name: altTitel, mappe: '' }, neuTitel),
  });
  if (!ja) return;
  await dokumente.jetztSpeichern();
  const erg = await dienst.umbenennen({ name: altTitel, mappe: '' }, neuTitel);
  if (!erg.ok) return fehlerMelden(erg, 'umbenennen');
  melden(T.weiterleitung.erledigt, 'erfolg');
}

export function elternVon(id: string): string | null {
  return arbeitsbereich.eltern(id).at(-1)?.id ?? null;
}

/**
 * `bestaetigt`: Die Folgen hat der Dialog "Verschieben nach" schon gezeigt. `still`: ohne Meldung (die aufrufende Stelle
 * meldet selbst, etwa mit Rückgängig). Liefert den neuen Pfad oder null.
 */
export async function verschieben(id: string, zielEltern: string | null, index?: number, bestaetigt = false, still = false): Promise<RelPfad | null> {
  const k = arbeitsbereich.knoten(id);
  if (!k) return null;
  const neuerOrt = zielEltern !== elternVon(id);
  // Finden Links danach andere Begriffe, fragt der eigene Dialog; er ersetzt die Frage nach den Links.
  const wechsel = neuerOrt && !still ? arbeitsbereich.begriffWechselVerschieben(id, zielEltern) : [];
  let festhalten: typeof wechsel = [];
  if (wechsel.length > 0) {
    const mappe = zielEltern ? (arbeitsbereich.knoten(zielEltern)?.titel ?? '') : '';
    const wahl = await begriffUmzugFragen(k.titel, mappe, wechsel);
    if (!wahl) return null;
    if (wahl === 'festhalten') festhalten = wechsel;
  } else if (neuerOrt && !bestaetigt) {
    const folgen = arbeitsbereich.folgenVerschieben(id, zielEltern);
    if (folgen.verweise.length > 0) {
      const ja = await bestaetigen({
        titel: T.verschieben.frage(k.titel), text: T.verschieben.text, knopf: T.verschieben.knopf, folgen, verweisArt: 'anpassen',
      });
      if (!ja) return null;
    }
  }
  const alt = belegterPfad(k);
  const altEltern = elternVon(id);
  const altStelle = arbeitsbereich.stelleInReihe(id, altEltern);
  await offeneSeiteSichern(alt);
  const erg = await adresse.ersetzend(() => arbeitsbereich.verschieben(id, zielEltern, index, festhalten));
  if (!erg.ok) {
    fehlerMelden(erg, 'verschieben');
    return null;
  }
  if (zielEltern) sitzung.aufgeklappt.add(zielEltern);
  await nachVerschiebung(alt, erg.wert);
  const neuId = arbeitsbereich.knoten(erg.wert)?.id ?? erg.wert;
  const umgestellt = !neuerOrt && arbeitsbereich.stelleInReihe(neuId, zielEltern) !== altStelle;
  if ((neuerOrt || umgestellt) && !still) {
    // Verrutscht beim Ziehen: Rückgängig legt die Seite genau dorthin zurück, wo sie lag.
    const zurueck = {
      titel: T.baum.rueckgaengig,
      ausfuehren: () => void verschieben(arbeitsbereich.knoten(erg.wert)?.id ?? erg.wert, altEltern, Math.max(0, altStelle), true, true),
    };
    const ziel = zielEltern ? arbeitsbereich.knoten(zielEltern)?.titel ?? zielEltern : null;
    melden(!neuerOrt ? T.baum.umgestellt(k.titel) : ziel ? T.baum.verschoben(k.titel, ziel) : T.baum.verschobenOben(k.titel), 'erfolg', zurueck);
  }
  return erg.wert;
}

export async function duplizieren(id: string): Promise<void> {
  const k = arbeitsbereich.knoten(id);
  const erg = await arbeitsbereich.duplizieren(id);
  if (!erg.ok) return fehlerMelden(erg, 'duplizieren');
  melden(T.meldung.dupliziert(k?.titel ?? ''), 'erfolg');
}

/**
 * Welche Seite nach dem Papierkorb der offenen Seite zu sehen ist: Wer sich anmeldet (die Tabs), nennt sie;
 * nennt niemand eine, ist es die erste Seite des Bereichs.
 */
let nachfolger: (() => RelPfad | undefined) | null = null;

export function nachfolgerAnmelden(quelle: () => RelPfad | undefined): () => void {
  nachfolger = quelle;
  return () => {
    if (nachfolger === quelle) nachfolger = null;
  };
}

/**
 * Legt eine Seite nach Bestätigung in den Papierkorb. Liegt die offene darin, verwirft sie vorher Entwürfe im
 * Seitenkopf, statt sie zu übernehmen (ein neuer Titel würde die Seite erst umbenennen), und sichert sie.
 * Was sich in der Zwischenzeit umbenannt hat (ein Entwurf im Titel, der schon lief), findet sie über die Umzüge.
 */
export async function inPapierkorb(id: string): Promise<void> {
  const verfolgung = umzuegeVerfolgen();
  try {
    await inPapierkorbVerfolgt(id, verfolgung.nach);
  } finally {
    verfolgung.ende();
  }
}

async function inPapierkorbVerfolgt(id: string, nach: (pfad: RelPfad) => RelPfad): Promise<void> {
  const k = arbeitsbereich.knoten(id);
  const bereich = arbeitsbereich.zustand.bereich;
  if (!k || !bereich) return;
  const mitgehend = unterseitenAnzahl(k);
  const ort = bereich.faehigkeiten.papierkorb === 'system' ? T.papierkorb.textSystem : T.papierkorb.textEigen;
  const anfrage = geschuetzt(
    {
      titel: T.papierkorb.frage(k.titel),
      text: mitgehend > 0 ? `${T.papierkorb.unterseiten(mitgehend)} ${ort}` : ort,
      knopf: T.papierkorb.knopf,
      gefahr: true,
      folgen: arbeitsbereich.folgenPapierkorb(id),
      verweisArt: 'leer',
    },
    alleKalenderIn([k]).length > 0,
    k.titel,
    !!k.kalender,
  );
  if (!anfrage || !(await bestaetigen(anfrage))) return;
  const vorher = arbeitsbereich.knoten(nach(id));
  const offen = dokumente.zustand.aktuell?.pfad;
  const offeneBetroffen = !!vorher && !!offen && betrifft(offen, belegterPfad(vorher));
  if (offeneBetroffen) {
    if (!(await freigeben('loeschen'))) return;
    await dokumente.sichernWennAutomatisch();
  }
  // Erst nach der Freigabe steht fest, wie die Seite heißt.
  const weg = arbeitsbereich.knoten(nach(id));
  if (!weg) return;
  const erg = await arbeitsbereich.inPapierkorb(weg.id);
  if (!erg.ok) return fehlerMelden(erg, 'papierkorb');
  if (offeneBetroffen && !dokumente.zustand.aktuell) {
    const naechste = nachfolger?.() ?? ersteSeite(arbeitsbereich.zustand.baum)?.datei;
    if (naechste) await seiteOeffnen(naechste);
  }
  melden(T.papierkorb.erledigt(weg.titel), 'erfolg');
}

export function istFavorit(pfad: RelPfad): boolean {
  return arbeitsbereich.zustand.favoriten.includes(pfad);
}

export function favoritUmschalten(pfad: RelPfad): void {
  const an = !istFavorit(pfad);
  arbeitsbereich.favorit(pfad, an);
  melden(an ? T.meldung.favoritAn : T.meldung.favoritAus, 'info');
}

// ---------- Seitensymbol ----------

/** Symbol der offenen Seite setzen oder (null) entfernen: eine Änderung an ihrem Text, gespeichert wie jede andere. */
export function offenesSymbolSetzen(symbol: string | null): void {
  const pfad = dokumente.zustand.aktuell?.pfad;
  if (!pfad) return;
  const vorher = aktuellerText();
  const text = symbolInTextSetzen(pfad, vorher, symbol);
  if (text === null) {
    melden(symbolSperreText(symbolSperre(pfad, vorher)), 'fehler');
    return;
  }
  if (text === vorher) return;
  textErsetzen(text);
  void dokumente.sichernWennAutomatisch();
}

/** Symbol einer Seite, Notiz oder eines Hefts im Seitenbaum; ist sie offen, über ihr Dokument. */
export async function symbolSetzen(k: Knoten, symbol: string | null): Promise<void> {
  const datei = symbolDatei(k);
  if (datei && datei === dokumente.zustand.aktuell?.pfad) return offenesSymbolSetzen(symbol);
  const r = await arbeitsbereich.symbolSetzen(k.id, symbol);
  if (r.ok) return;
  if ('sperre' in r) melden(symbolSperreText(r.sperre), 'fehler');
  else fehlerMelden(r, 'symbol');
}

/** Knoten-ID der offenen Seite (für Umbenennen, Papierkorb, Kopie). */
export function offeneSeitenId(): string | undefined {
  const pfad = dokumente.zustand.aktuell?.pfad;
  if (!pfad) return undefined;
  return arbeitsbereich.knoten(pfad)?.id ?? pfad;
}

// ---------- Zwischenablage ----------

async function kopieren(text: string, erfolg: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    melden(erfolg, 'erfolg');
  } catch {
    melden(T.meldung.kopierenFehler, 'fehler');
  }
}

/** Kopiert die Adresse der Seite (Deeplink zum Teilen und als Lesezeichen). */
export function linkKopieren(pfad: RelPfad): Promise<void> {
  return kopieren(adresse.seitenAdresse(pfad), T.meldung.linkKopiert);
}

/**
 * Begriff anlegen (Auswahl im Text): Dialog mit Zielwahl; true, wenn angelegt. "Gilt für" steht auf der Mappe der
 * offenen Seite.
 */
export function begriffAnlegen(name = ''): Promise<boolean> {
  const seite = dokumente.zustand.aktuell?.pfad;
  const mappe = seite ? begriffeDienst.mappeVon(seite) : '';
  return begriffAnlegenIn(name, mappe, !!mappe);
}

/** Begriff anlegen mit `mappe` als Vorwahl für "Gilt für" (Seite Begriffe: die eingegrenzte Mappe oder der Bereich). */
export function begriffAnlegenIn(name: string, mappe: string, vonSeite = false): Promise<boolean> {
  return new Promise((aufloesen) => dialogOeffnen({ art: 'begriff', modus: 'anlegen', name, mappe, vonSeite, antwort: aufloesen }));
}

export function alsMarkdownKopieren(): Promise<void> {
  const titel = dokumente.zustand.aktuell?.titel ?? '';
  return kopieren(`# ${titel}\n\n${rumpf(aktuellerText()).replace(/^\s+/, '')}`, T.meldung.markdownKopiert);
}

export async function jetztSpeichern(): Promise<void> {
  await dokumente.jetztSpeichern();
}
