/**
 * Handlungen der Schreibseite, die Kopf, Menü und Befehle teilen: InkML exportieren und importieren.
 */
import { blattAlsInkml, inkmlLesen } from '../../handschrift/format/inkml';
import { gesamtRahmen } from '../../handschrift/geometrie';
import { zeilenRaster } from '../../handschrift/papier/papier';
import { VORGABEN } from '../../handschrift/vorgaben';
import { dokumente } from '../../kern/dokument.svelte';
import { T } from '../../texte/huelle';
import { herunterladen } from '../dienste/export';
import { melden } from '../zustand/meldungen.svelte';
import { schreibzustand } from './zustand.svelte';

function dateiStamm(): string {
  return (dokumente.zustand.aktuell?.titel || T.schreibseite.ohneTitel).replace(/[/\\:*?"<>|]/g, '-');
}

export function inkmlExportieren(): void {
  const f = schreibzustand.flaeche;
  if (!f) return;
  const text = blattAlsInkml(f.blatt, dokumente.zustand.aktuell?.titel ?? '');
  herunterladen(`${dateiStamm()}.inkml`, new Blob([text], { type: 'application/inkml+xml;charset=utf-8' }));
}

/** Liest eine gewählte InkML-Datei und hängt ihre Striche unter die vorhandene Schrift (ein Schritt zum Zurücknehmen). */
export async function inkmlAusDatei(datei: File): Promise<void> {
  const f = schreibzustand.flaeche;
  if (!f) return;
  const rahmen = gesamtRahmen(f.blatt.striche);
  const raster = zeilenRaster(f.blatt.papier);
  const obenAb = rahmen ? rahmen.y1 + raster.hoehe : raster.erste || VORGABEN.blatt.linienOben;
  const r = inkmlLesen(await datei.text(), { breite: f.blatt.breite, obenAb, jetzt: Date.now() });
  if (!r.ok) {
    melden(r.grund === 'kein_inkml' ? T.schreibseite.keinInkml : T.schreibseite.keineStriche, 'fehler');
    return;
  }
  f.stricheHinzufuegen(r.striche);
  melden(T.schreibseite.importiert(r.striche.length), 'erfolg');
}

/** Öffnet die Dateiwahl des Systems für InkML. */
export function inkmlImportieren(): void {
  const feld = document.createElement('input');
  feld.type = 'file';
  feld.accept = '.inkml,.xml,application/inkml+xml';
  feld.addEventListener('change', () => {
    const datei = feld.files?.[0];
    if (datei) void inkmlAusDatei(datei);
  });
  feld.click();
}
