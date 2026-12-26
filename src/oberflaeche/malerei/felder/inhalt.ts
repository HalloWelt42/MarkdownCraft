/** Welches Feld welchen Inhalt zeigt. */
import type { Component } from 'svelte';
import type { FeldId } from '../../../malerei/wahl';
import type { Studio } from '../studio.svelte';
import AnpassenFeld from './AnpassenFeld.svelte';
import AnsichtFeld from './AnsichtFeld.svelte';
import ArbeitsplatzFeld from './ArbeitsplatzFeld.svelte';
import AusgebenFeld from './AusgebenFeld.svelte';
import BlattFeld from './BlattFeld.svelte';
import EbenenFeld from './EbenenFeld.svelte';
import FarbeFeld from './FarbeFeld.svelte';
import FingerFeld from './FingerFeld.svelte';
import MaskenFeld from './MaskenFeld.svelte';
import MischFeld from './MischFeld.svelte';
import ObjektFeld from './ObjektFeld.svelte';
import PinselFeld from './PinselFeld.svelte';
import RasterFeld from './RasterFeld.svelte';
import ReferenzFeld from './ReferenzFeld.svelte';
import SammlungFeld from './SammlungFeld.svelte';
import SchriftFeld from './SchriftFeld.svelte';
import StudioFeld from './StudioFeld.svelte';
import SymmetrieFeld from './SymmetrieFeld.svelte';
import VorlagenFeld from './VorlagenFeld.svelte';

export const FELD_INHALT: Record<FeldId, Component<{ studio: Studio }>> = {
  pinsel: PinselFeld, studio: StudioFeld, farbe: FarbeFeld, mischpalette: MischFeld, ebenen: EbenenFeld, anpassen: AnpassenFeld, finger: FingerFeld,
  symmetrie: SymmetrieFeld, raster: RasterFeld, objekt: ObjektFeld, schrift: SchriftFeld, maske: MaskenFeld, vorlagen: VorlagenFeld, sammlung: SammlungFeld, referenz: ReferenzFeld, blatt: BlattFeld, ausgeben: AusgebenFeld, arbeitsplatz: ArbeitsplatzFeld, ansicht: AnsichtFeld,
};
