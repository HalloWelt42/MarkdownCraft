<!--
  Menü "Mehr" im Kopf des Notizkalenders: Kalender gestalten, Gewohnheiten und Notizseiten aufschlagen, als PDF
  drucken, Termine weitergeben, Schulferien holen und den Kalender (nur mit Kennwort) in den Papierkorb legen. Am Telefon
  stehen oben zusätzlich Jahr, Monat und Woche, hochkant und am Telefon auch Suchen, die dort nicht in den Kopf passen.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import { T } from '../../texte/huelle';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { DIENSTE_ANGEBOTEN, ferienHolen, terminDateiSichern, kalenderDrucken } from './handlungen';
  import { inPapierkorb } from '../dienste/aktionen';
  import type { KalenderSicht } from './sicht.svelte';
  import type { Ansicht as KalenderAnsicht } from '../../kalender/ansicht';

  interface Props {
    anker: HTMLElement | null;
    sicht: KalenderSicht;
    /** Ansichten zum Wechseln, nur wenn der Kopf sie nicht zeigt (Telefon). */
    ansichten?: readonly KalenderAnsicht[];
    symbole?: Readonly<Record<KalenderAnsicht, string>>;
    /** Suchen steht im Menü, weil der Kopf die Taste nicht zeigt (hochkant und Telefon). */
    suchen?: boolean;
    onschliessen: () => void;
  }

  let { anker, sicht, ansichten = [], symbole, suchen = false, onschliessen }: Props = $props();

  const K = T.kalender;
  const u = $derived(sicht.umgebung);
  const schreiben = $derived(!!arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben);
  const gewohnheiten = $derived(u?.seiten.find((d) => d.art === 'gewohnheiten' && d.monat === sicht.tag.slice(0, 7)));
  const notizen = $derived(u?.seiten.find((d) => d.art === 'notizen'));

  function tun(f: () => void): void {
    onschliessen();
    f();
  }
</script>

<Schwebend {anker} lage="unten-rechts" beschriftung={K.kopf.mehr} {onschliessen}>
  {#if ansichten.length > 1}
    {#each ansichten as a (a)}
      <MenueEintrag symbol={symbole?.[a]} titel={K.kopf.ansichten[a]} haken={sicht.ansicht === a} role="menuitemradio" aria-checked={sicht.ansicht === a}
        onclick={() => tun(() => sicht.ansichtZeigen(a))} />
    {/each}
    <hr class="kt-trenner" />
  {/if}
  {#if suchen}
    <MenueEintrag symbol="fa-solid fa-magnifying-glass" titel={K.kopf.suchen} role="menuitem" aria-haspopup="dialog" onclick={() => tun(() => (sicht.suche = true))} />
    <hr class="kt-trenner" />
  {/if}
  {#if schreiben}
    <MenueEintrag symbol="fa-solid fa-palette" titel={K.kopf.gestalten} role="menuitem" aria-haspopup="dialog" onclick={() => tun(() => (sicht.gestalten = true))} />
  {/if}
  {#if gewohnheiten}
    <MenueEintrag symbol="fa-solid fa-list-check" titel={K.kopf.gewohnheitenIm(K.monate[+sicht.tag.slice(5, 7) - 1])} role="menuitem" onclick={() => tun(() => sicht.oeffnen(gewohnheiten))} />
  {/if}
  {#if notizen}
    <MenueEintrag symbol="fa-regular fa-note-sticky" titel={K.kopf.notizen} role="menuitem" onclick={() => tun(() => sicht.oeffnen(notizen))} />
  {/if}
  <hr class="kt-trenner" />
  <MenueEintrag symbol="fa-solid fa-print" titel={K.kopf.drucken} role="menuitem" onclick={() => tun(() => u && void kalenderDrucken(u))} />
  <MenueEintrag symbol="fa-solid fa-share-from-square" titel={K.kopf.weitergeben} role="menuitem" onclick={() => tun(() => u && void terminDateiSichern(u))} />
  {#if schreiben && u}
    {#if DIENSTE_ANGEBOTEN}
      <MenueEintrag symbol="fa-solid fa-umbrella-beach" titel={K.kopf.ferienHolen} zusatz={K.laender[u.angaben.land]} role="menuitem" onclick={() => tun(() => void ferienHolen(u.ordner))} />
    {/if}
    <hr class="kt-trenner" />
    <MenueEintrag symbol="fa-solid fa-trash-can" titel={K.kopf.papierkorb} role="menuitem" aria-haspopup="dialog" onclick={() => tun(() => { if (u) void inPapierkorb(u.ordner); })} />
  {/if}
</Schwebend>
