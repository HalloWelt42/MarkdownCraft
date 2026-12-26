/**
 * PDF aus Handschrift: sammelt die Blätter für den Auftrag. "Dieses Blatt" nimmt das offene Blatt, "Ganzer
 * Stapel" und "Ganzes Heft" alle Blätter oder Seiten in der Reihenfolge, in der die Schreibseite blättert. Das offene
 * Blatt kommt mit seinem Stand in der Schreibseite (auch ungespeichert), die anderen aus ihren Dateien. Den Auftrag
 * baut `pdf/handschrift.ts`.
 */
import { blattLesen } from '../../handschrift/format/svg';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { einstellungen, seitenbildAus } from '../../kern/einstellungen.svelte';
import type { RelPfad } from '../../ablage/schnittstelle';
import type { Aufbereitung } from '../../pdf/aufbereiten';
import { handschriftAufbereiten, type BlattImSatz } from '../../pdf/handschrift';
import { sprache } from '../../sprachen/sprachen';
import { KERN_TEXTE } from '../../texte/kern';
import { schreibzustand } from '../schreibseite/zustand.svelte';
import { exportTitelDerSeite } from '../dienste/exportname';
import { aktuellerText } from '../dienste/text';
import { alsDateiname } from '../logik/exportname';
import { reiheDesOffenenBlatts, type HandschriftUmfang } from './reihe';

/** Das offene Blatt, wie die Schreibseite es gerade zeigt (auch ungespeichert). */
function offenesBlatt(titel: string): BlattImSatz {
  const blatt = schreibzustand.flaeche?.blatt;
  return blatt ? { blatt, titel } : blattImSatz(aktuellerText(), titel);
}

/** Ein Blatt des Stapels oder Hefts: das offene aus der Schreibseite, jedes andere aus seiner Datei. */
async function blattAus(datei: RelPfad, titel: string): Promise<BlattImSatz> {
  if (datei === dokumente.zustand.aktuell?.pfad) return offenesBlatt(titel);
  const bereich = arbeitsbereich.zustand.bereich;
  if (!bereich) throw new Error('kein Bereich');
  const gelesen = await bereich.leseText(datei);
  if (!gelesen.ok) throw new Error(`nicht lesbar: ${datei}`);
  return blattImSatz(gelesen.wert.text, titel);
}

function blattImSatz(text: string, titel: string): BlattImSatz {
  const gelesen = blattLesen(text);
  if (!gelesen.ok) throw new Error(`keine Handschrift: ${titel}`);
  return { blatt: gelesen.blatt, titel };
}

/** Auftrag samt Titel und Dateiname (ohne Endung) für den gewählten Umfang. */
export async function handschriftAuftrag(umfang: HandschriftUmfang): Promise<Aufbereitung & { titel: string; stamm: string }> {
  const dok = dokumente.zustand.aktuell;
  if (dok?.art !== 'handschrift') throw new Error('kein Blatt');
  const reihe = umfang === 'reihe' ? reiheDesOffenenBlatts() : null;
  const titel = reihe ? reihe.titel : exportTitelDerSeite();
  const blaetter = reihe ? await Promise.all(reihe.dateien.map((d) => blattAus(d.datei, d.titel))) : [offenesBlatt(titel)];
  const aufbereitung = handschriftAufbereiten({
    blaetter,
    meta: { titel, autoren: [], schlagwoerter: [], beschreibung: null, sprache: document.documentElement.lang || sprache() },
    seitenbild: seitenbildAus(einstellungen),
    schriftart: einstellungen.schriftart,
    zaehlung: reihe?.art === 'heft' ? 'durchgehend' : 'je-blatt',
  });
  return { ...aufbereitung, titel, stamm: alsDateiname(titel, KERN_TEXTE.ohneTitel) };
}
