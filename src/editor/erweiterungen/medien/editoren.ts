/**
 * Skizze und Zeichnung im Vollbild-Dialog bearbeiten. Beide speichern eine SVG mit eingebetteter Quelle
 * neben der Seite: neue über `anhangSpeichern` (Ordner und Namensgleichheit regelt die Hülle), vorhandene
 * werden über `anhangSchreiben` überschrieben.
 */
import { TEXTE_MEDIEN } from '../../../texte/editor-medien';
import { dialogOeffnen } from './bedienung/vollbild';
import type { MedienDienst } from './dienst';
import { skizzeEinsetzen, type SkizzenInsel } from '../../../integration/skizze/insel';
import { zeichnungStarten, type ZeichnungsSitzung } from '../../../integration/zeichnung/protokoll';

const T = TEXTE_MEDIEN.dialog;
const M = TEXTE_MEDIEN.meldung;

/**
 * Neue Dateien bekommen eine kurze Zufallskennung, damit die doppelte Endung nie einen Zähler braucht. Der Stamm steht
 * in der Sprache der Oberfläche beim Anlegen; erkannt wird eine Datei an der Endung, nie am Stamm.
 */
function neuerName(stamm: string, endung: string): string {
  return `${stamm}-${crypto.randomUUID().slice(0, 8)}${endung}`;
}

export const neueSkizze = () => neuerName(TEXTE_MEDIEN.dateiname.skizze, '.excalidraw.svg');
export const neueZeichnung = () => neuerName(TEXTE_MEDIEN.dateiname.zeichnung, '.drawio.svg');
const SVG_MIME = 'image/svg+xml';

/** Schreibt die SVG an den vorhandenen Ort oder legt sie neu ab; liefert den Verweis oder null. */
async function svgSichern(dienst: MedienDienst, verweis: string | null, dateiname: string, svg: string): Promise<string | null> {
  if (verweis) return (await dienst.schreiben(verweis, svg)) ? verweis : null;
  return dienst.ablegen(new File([svg], dateiname, { type: SVG_MIME }));
}

async function vorhandeneLesen(dienst: MedienDienst, verweis: string | null): Promise<{ ok: true; daten: Uint8Array | null } | { ok: false }> {
  if (!verweis) return { ok: true, daten: null };
  const daten = await dienst.lesen(verweis);
  return daten ? { ok: true, daten } : { ok: false };
}

/**
 * Öffnet den Skizzen-Editor. `verweis` null legt eine neue Skizze an.
 * Liefert den Verweis der gespeicherten Datei oder null, wenn nichts gespeichert wurde.
 */
export async function skizzeBearbeiten(dienst: MedienDienst, verweis: string | null): Promise<string | null> {
  const vorhanden = await vorhandeneLesen(dienst, verweis);
  if (!vorhanden.ok) {
    dienst.melden(M.skizzeLadenFehler, 'fehler');
    return null;
  }
  return new Promise((erfuellen) => {
    let insel: SkizzenInsel | null = null;
    let ergebnis: string | null = null;
    const dialog = dialogOeffnen({
      titel: T.skizze,
      geaendert: () => insel?.geaendert() ?? false,
      speichern: async () => {
        if (!insel) return false;
        try {
          ergebnis = await svgSichern(dienst, verweis, neueSkizze(), await insel.alsSvg());
        } catch {
          dienst.melden(M.speichernFehler, 'fehler');
          return false;
        }
        return ergebnis !== null;
      },
      geschlossen: () => {
        insel?.schliessen();
        erfuellen(ergebnis);
      },
    });
    dialog.bereit(false);
    dialog.zustand(T.laedt);
    const szene = vorhanden.daten ? new Blob([vorhanden.daten as BlobPart], { type: SVG_MIME }) : null;
    skizzeEinsetzen(dialog.koerper, { szene, dunkel: dienst.dunkel() })
      .then((fertig) => {
        insel = fertig;
        dialog.bereit(true);
        dialog.zustand(null);
      })
      .catch(() => {
        dienst.melden(M.skizzeLadenFehler, 'fehler');
        dialog.schliessen();
      });
  });
}

/**
 * Öffnet die Zeichnungs-Anwendung. `verweis` null legt eine neue Zeichnung an.
 * Liefert den Verweis der gespeicherten Datei oder null, wenn nichts gespeichert wurde.
 */
export async function zeichnungBearbeiten(dienst: MedienDienst, verweis: string | null): Promise<string | null> {
  const vorhanden = await vorhandeneLesen(dienst, verweis);
  if (!vorhanden.ok) {
    dienst.melden(M.zeichnungLadenFehler, 'fehler');
    return null;
  }
  return new Promise((erfuellen) => {
    let ergebnis: string | null = null;
    let sitzung: ZeichnungsSitzung | null = null;
    const dialog = dialogOeffnen({
      titel: T.zeichnung,
      geaendert: () => sitzung?.istGeaendert() ?? false,
      speichern: async () => {
        if (!sitzung) return false;
        try {
          ergebnis = await svgSichern(dienst, verweis, neueZeichnung(), await sitzung.exportieren());
        } catch {
          dienst.melden(M.speichernFehler, 'fehler');
          return false;
        }
        return ergebnis !== null;
      },
      geschlossen: () => {
        sitzung?.beenden();
        erfuellen(ergebnis);
      },
    });
    dialog.bereit(false);
    dialog.zustand(T.laedt);
    sitzung = zeichnungStarten(
      dialog.koerper,
      {
        quelle: dienst.zeichnungQuelle(),
        mitgeliefert: dienst.zeichnungMitgeliefert(),
        dunkel: dienst.dunkel(),
        svg: vorhanden.daten ? new TextDecoder().decode(vorhanden.daten) : null,
      },
      {
        bereit: () => {
          dialog.bereit(true);
          dialog.zustand(null);
        },
        beendet: () => dialog.schliessen(),
        speichernGewuenscht: () => dialog.speichern(),
        keineAntwort: () => {
          dienst.melden(M.zeichnungKeineVerbindung, 'fehler');
          dialog.schliessen();
        },
      },
    );
  });
}
