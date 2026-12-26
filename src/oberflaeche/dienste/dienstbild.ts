/**
 * Bilder aus einem eigenen Dienst in die Seite legen, die Seite der Hülle (`DienstbildAnbindung`): Der
 * Sync-Dienst holt das Original mit seinem Schlüssel, abgelegt wird es wie ein Bild aus dem Netz in den Ordner für
 * Anhänge der Seite, benannt nach seinem Titel. Danach hängt die Seite nicht mehr am Dienst.
 */
import type { DienstbildAnbindung } from '../../editor/vertrag';
import { anbindungen } from '../../kern/anbindungen.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { dienstbildName } from '../../kern/netzbild';
import { T } from '../../texte/huelle';
import { bildAblegen } from './netzbild.svelte';

export const dienstbildAnbindung: DienstbildAnbindung = {
  liefert: (adresse) => dokumente.anhaengeMoeglich() && anbindungen.kannDienstbild(adresse),
  speichern: ({ adresse, titel }) =>
    bildAblegen(() => anbindungen.dienstbildHolen(adresse), (bild) => dienstbildName(titel, bild.medientyp, T.netzbild.ersatzName)),
};
