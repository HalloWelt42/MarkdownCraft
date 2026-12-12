/** Zustand des Slash-Menüs: gruppierte Treffer, darüber die gemeinsame Listenwahl. */
import type { SlashEintrag } from '../vertrag';
import { Listenwahl } from './listenwahl.svelte';
import { flach, type SlashGruppeMitEintraegen } from './suche';

export class SlashListe extends Listenwahl<SlashEintrag> {
  gruppen: SlashGruppeMitEintraegen[] = $state([]);

  setzeGruppen(gruppen: SlashGruppeMitEintraegen[]): void {
    this.gruppen = gruppen;
    this.setzen(flach(gruppen));
  }
}
