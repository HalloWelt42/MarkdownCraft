/**
 * Handschrift-Notizen in Textseiten (Stufe 6), die Seite der Hülle zum Editor (`HandschriftAnbindung`):
 *
 * - Anlegen: eine leere `.handschrift.svg` nach der Ablageregel der Anhänge (wie Bilder, `assets/` neben der Seite),
 *   über den Dokument-Kern; Name "Handschrift", bei Namensgleichheit mit Zähler.
 * - Wählen: Dialog mit allen Notizen des Bereichs (Blätter, Stapel, Hefte, Notizen unter Seiten); der Verweis ist
 *   relativ zur Seite, wie ihn das Markdown schreibt.
 * - Öffnen: die Notiz auf der Schreibseite, mit einem Rückweg (`sitzung.rueckkehr`), den "Fertig" im Kopf nimmt.
 *   Am Telefon öffnet sie zum Lesen (die Schreibseite hat dort die Lesefassung).
 */
import { einstellungen } from '../../kern/einstellungen.svelte';
import type { RelPfad } from '../../ablage/schnittstelle';
import type { HandschriftAnbindung, NotizVerweis } from '../../editor/vertrag';
import { blattSchreiben } from '../../handschrift/format/svg';
import { neuesBlatt } from '../../handschrift/modell';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { ereignisse } from '../../kern/ereignisse';
import { dokumente } from '../../kern/dokument.svelte';
import { pfadKodieren, zielAufloesen } from '../../kern/links';
import { dateiName, HANDSCHRIFT_ENDUNG, istHandschrift, relativerPfad } from '../../kern/pfade';
import { T } from '../../texte/huelle';
import { istTelefon } from '../schreibseite/geraet';
import { handschriftWaehlen } from '../zustand/dialoge.svelte';
import { melden } from '../zustand/meldungen.svelte';
import { sitzung } from '../zustand/sitzung.svelte';
import { seiteOeffnen } from './aktionen';
import { hefte } from '../handschrift/hefte.svelte';
import { flach } from '../logik/baum';
import { pfadNachUmzuegen } from '../logik/pfade';

/** Eine Notiz zur Wahl: Datei, Titel (bei einer Heftseite mit Nummer) und Ort ("Handschrift / Ideen"). */
export interface NotizWahl {
  datei: RelPfad;
  titel: string;
  ort: string;
}

/** Titel einer Notiz: bei einer Seite eines Hefts "Heft, Seite 3", sonst der Titel im Baum bzw. der Dateiname. */
export function handschriftTitel(datei: RelPfad): string {
  const heft = hefte.umgebung(datei);
  if (heft) return T.handschrift.heftSeite(heft.heft.titel, heft.index + 1);
  return arbeitsbereich.knoten(datei)?.titel ?? dateiName(datei).slice(0, -HANDSCHRIFT_ENDUNG.length);
}

/** Alle Notizen des Bereichs in der Reihenfolge des Baums, die Seiten eines Hefts in seiner Reihenfolge. */
export function notizenZurWahl(): NotizWahl[] {
  const baum = arbeitsbereich.zustand.baum;
  const liste: NotizWahl[] = [];
  for (const { knoten } of flach(baum)) {
    if (knoten.heft && knoten.ordner) {
      const heft = hefte.umgebung(knoten.kinder.find((k) => k.datei && istHandschrift(k.datei))?.datei ?? '');
      const ort = arbeitsbereich.eltern(knoten.id).map((k) => k.titel).concat(knoten.titel).join(' / ');
      for (const seite of heft?.seiten ?? []) liste.push({ datei: seite.datei, titel: handschriftTitel(seite.datei), ort });
      continue;
    }
    if (!knoten.datei || !istHandschrift(knoten.datei) || hefte.umgebung(knoten.datei)) continue;
    liste.push({ datei: knoten.datei, titel: knoten.titel, ort: arbeitsbereich.eltern(knoten.id).map((k) => k.titel).join(' / ') });
  }
  return liste;
}

/** Datei, auf die ein Verweis der offenen Seite zeigt; null, wenn er nicht in den Bereich führt. */
function dateiVon(verweis: string): RelPfad | null {
  const seite = dokumente.zustand.aktuell?.pfad;
  if (!seite) return null;
  return zielAufloesen(seite, verweis)?.pfad ?? null;
}

function verweisAuf(datei: RelPfad): string {
  const seite = dokumente.zustand.aktuell?.pfad;
  return pfadKodieren(seite ? relativerPfad(seite, datei) : datei);
}

async function anlegen(): Promise<NotizVerweis | null> {
  if (!handschriftAnbindung.anlegenMoeglich()) {
    melden(T.handschriftBlock.ohneOrt, 'info');
    return null;
  }
  const name = `${T.schreibseite.ohneTitel}${HANDSCHRIFT_ENDUNG}`;
  const erg = await dokumente.anhangSpeichern(new File([blattSchreiben(neuesBlatt(einstellungen.papierwahl.neue))], name, { type: 'image/svg+xml' }));
  if (!erg.ok) {
    melden(T.handschriftBlock.anlegenFehler, 'fehler');
    return null;
  }
  const datei = dateiVon(erg.wert.verweis);
  return { verweis: erg.wert.verweis, titel: datei ? dateiName(datei).slice(0, -HANDSCHRIFT_ENDUNG.length) : T.schreibseite.ohneTitel };
}

async function waehlen(): Promise<NotizVerweis | null> {
  const datei = await handschriftWaehlen();
  if (!datei) return null;
  return { verweis: verweisAuf(datei), titel: handschriftTitel(datei) };
}

function oeffnen(verweis: string): void {
  const datei = dateiVon(verweis);
  const seite = dokumente.zustand.aktuell?.pfad;
  if (!datei || !seite || !istHandschrift(datei)) {
    melden(T.handschriftBlock.fehlt, 'fehler');
    return;
  }
  const titel = dokumente.zustand.aktuell?.titel ?? dateiName(seite);
  sitzung.rueckkehr = { von: seite, zu: datei, titel, rollen: sitzung.rollbereich?.scrollTop ?? 0 };
  void seiteOeffnen(datei).then((geoeffnet) => {
    if (!geoeffnet && sitzung.rueckkehr?.zu === datei) sitzung.rueckkehr = null;
  });
}

/**
 * Rückweg bei Umbenennen und Verschieben (einmal in der Wurzel der Hülle anmelden; liefert die Abmeldung): Textseite
 * und Notiz behalten ihn unter ihrem neuen Pfad, der Hinweis von "Fertig" nennt den neuen Titel der Textseite. Sonst führte "Fertig" nach dem Umbenennen der Textseite ins Leere
 * (die alte Datei gibt es nicht mehr), und nach dem Umbenennen der offenen Notiz verschwände die Taste.
 */
export function rueckwegMitziehen(): () => void {
  return ereignisse.an('verschoben', ({ umzuege }) => {
    const weg = sitzung.rueckkehr;
    if (!weg) return;
    const von = pfadNachUmzuegen(weg.von, umzuege);
    const zu = pfadNachUmzuegen(weg.zu, umzuege);
    if (von === weg.von && zu === weg.zu) return;
    // Der Hinweis der Taste nennt die Textseite mit ihrem neuen Titel.
    const titel = von !== weg.von ? (arbeitsbereich.knoten(von)?.titel ?? weg.titel) : weg.titel;
    sitzung.rueckkehr = { ...weg, von, zu, titel };
  });
}

/** Zweiter Versuch, die alte Stelle der Textseite herzustellen, wenn die Bilder der Blöcke stehen. */
const ROLLEN_NACH_MS = 300;

/** "Fertig" auf der Schreibseite: zurück zur Textseite des Blocks, an die Stelle, an der sie verlassen wurde. */
export async function zurueckZurSeite(): Promise<void> {
  const weg = sitzung.rueckkehr;
  if (!weg) return;
  if (!(await seiteOeffnen(weg.von))) return;
  sitzung.rueckkehr = null;
  // Die Seite baut sich auf, ihre Blöcke lesen die Notiz neu; danach steht der Rollbereich wieder an der alten Stelle.
  // Ein zweites Mal nur, wenn inzwischen niemand gerollt hat (die Bilder können die Seite noch verlängert haben).
  let gesetzt: number | null = null;
  const rollen = () => {
    const bereich = sitzung.rollbereich;
    if (!bereich) return;
    if (gesetzt !== null && Math.abs(bereich.scrollTop - gesetzt) > 1) return;
    bereich.scrollTo({ top: weg.rollen });
    gesetzt = bereich.scrollTop;
  };
  requestAnimationFrame(() => requestAnimationFrame(rollen));
  setTimeout(rollen, ROLLEN_NACH_MS);
}

export const handschriftAnbindung: HandschriftAnbindung = {
  anlegenMoeglich: () => !istTelefon() && !!dokumente.zustand.aktuell?.pfad && !!arbeitsbereich.zustand.bereich?.faehigkeiten.ordner,
  nurLesen: istTelefon,
  anlegen,
  waehlen,
  oeffnen,
};
