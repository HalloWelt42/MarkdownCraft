<!--
  Menü "Neu" im Kopf der Übersicht (Entwurf Übersicht 01): Mitschrift auf dem Papier der Mappe (nicht am
  Telefon, dort wird nicht geschrieben), Bild (ebenso), Dokument, Scanmappe, Notizkalender und Mappe. Was angelegt wird und wo, entscheidet die
  Übersicht; das Menü meldet nur die Wahl und schließt sich.
-->
<script lang="ts" module>
  export type NeuWahl = 'mitschrift' | 'dokument' | 'scanmappe' | 'bild' | 'bildAusDatei' | 'mappe';
</script>

<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import { T } from '../../texte/huelle';
  import { M } from '../../texte/malerei';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import { ART_SYMBOL, artKlasse } from '../logik/arten';

  interface Props {
    anker: HTMLElement | null;
    /** Name des Papiers, auf dem eine neue Mitschrift beginnt. */
    papierName: string;
    /** Mitschrift und Bild anbieten (nicht am Telefon). */
    mitschrift: boolean;
    onwahl: (wahl: NeuWahl) => void;
    onschliessen: () => void;
  }

  let { anker, papierName, mitschrift, onwahl, onschliessen }: Props = $props();

  function waehlen(wahl: NeuWahl): void {
    onschliessen();
    onwahl(wahl);
  }
</script>

<Schwebend {anker} lage="unten-rechts" beschriftung={T.uebersicht.neu} {onschliessen}>
  {#if mitschrift}
    <MenueEintrag symbol="{ART_SYMBOL.handschrift} {artKlasse('handschrift')}" titel={T.uebersicht.neueMitschrift} zusatz={papierName} role="menuitem" onclick={() => waehlen('mitschrift')} />
  {/if}
  {#if mitschrift}
    <MenueEintrag symbol="{ART_SYMBOL.malerei} {artKlasse('malerei')}" titel={M.neu} role="menuitem" onclick={() => waehlen('bild')} />
    <MenueEintrag symbol="fa-regular fa-image {artKlasse('malerei')}" titel={M.ausDatei} role="menuitem" onclick={() => waehlen('bildAusDatei')} />
  {/if}
  <MenueEintrag symbol="{ART_SYMBOL.markdown} {artKlasse('markdown')}" titel={T.uebersicht.dokument} role="menuitem" onclick={() => waehlen('dokument')} />
  <MenueEintrag symbol="{ART_SYMBOL.scan} {artKlasse('scan')}" titel={T.uebersicht.scanmappe} role="menuitem" onclick={() => waehlen('scanmappe')} />
  <MenueEintrag symbol="fa-regular fa-folder" titel={T.uebersicht.mappe} role="menuitem" aria-haspopup="dialog" onclick={() => waehlen('mappe')} />
</Schwebend>
