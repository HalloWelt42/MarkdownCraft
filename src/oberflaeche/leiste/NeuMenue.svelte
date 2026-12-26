<!--
  Menü hinter dem Plus im Seitenbaum: was neu entstehen kann, an einer Stelle statt als eigene Zeilen oben in
  der Seitenleiste. Am Kopf "Seiten" (ohne `eltern`) entsteht es im Bereich, am Plus einer Zeile darunter.
  Handschrift und Bild nicht am Telefon, dort zeichnet nichts; eine Scanmappe auch dort, die Kamera scannt.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import type { Knoten } from '../../kern/vertrag';
  import { befehl, gueltigesKuerzel } from '../../kern/befehle';
  import { T } from '../../texte/huelle';
  import { M } from '../../texte/malerei';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import Tasten from '../bausteine/Tasten.svelte';
  import * as aktion from '../dienste/aktionen';
  import { ART_SYMBOL, artKlasse } from '../logik/arten';
  import { bildAusDatei, neuesBild } from '../malerei/bilder.svelte';
  import { neueScanmappe } from '../scan/mappe.svelte';
  import { istTelefon } from '../schreibseite/geraet';

  interface Props {
    /** Darunter entsteht das Neue; ohne Angabe im Bereich (Handschrift und Scans in ihren Sammelordnern). */
    eltern?: Knoten | null;
    anker: HTMLElement | null;
    onschliessen: () => void;
  }

  let { eltern = null, anker, onschliessen }: Props = $props();

  /** Das Kürzel legt im Bereich an, darum steht es nur dort. */
  const kuerzel = $derived(eltern ? undefined : gueltigesKuerzel(befehl('datei.neueSeite')?.kuerzel));
  /** Unter einer Seite ohne eigenen Ordner gibt es noch keinen Ort für eine Scanmappe oder ein Bild. */
  const mitOrdner = $derived(!eltern || !!eltern.ordner);

  function tun(handlung: () => unknown): void {
    onschliessen();
    void handlung();
  }
</script>

<Schwebend {anker} {onschliessen} lage="unten-links" beschriftung={eltern ? T.baum.neu : T.leiste.neu} klasse="neu-menue">
  <MenueEintrag symbol="{ART_SYMBOL.markdown} {artKlasse('markdown')} neu-art" titel={eltern ? T.baum.unterseite : T.leiste.neueSeite} role="menuitem"
    onclick={() => tun(() => aktion.neueSeite(eltern?.id ?? null))}>
    {#snippet rechts()}{#if kuerzel}<Tasten {kuerzel} />{/if}{/snippet}
  </MenueEintrag>
  {#if !istTelefon()}
    <MenueEintrag symbol="{ART_SYMBOL.handschrift} {artKlasse('handschrift')} neu-art" titel={eltern ? T.schreibseite.unterNotiz : T.schreibseite.neuAnlegen} role="menuitem"
      onclick={() => tun(() => aktion.neueHandschrift(eltern?.id ?? null))} />
  {/if}
  {#if mitOrdner && !istTelefon()}
    <MenueEintrag symbol="{ART_SYMBOL.malerei} {artKlasse('malerei')} neu-art" titel={M.neu} role="menuitem"
      onclick={() => tun(() => neuesBild(eltern?.ordner))} />
    <MenueEintrag symbol="fa-regular fa-image {artKlasse('malerei')} neu-art" titel={M.ausDatei} role="menuitem"
      onclick={() => tun(() => bildAusDatei(eltern?.ordner))} />
  {/if}
  {#if mitOrdner}
    <MenueEintrag symbol="{ART_SYMBOL.scan} {artKlasse('scan')} neu-art" titel={T.scan.neueMappe} role="menuitem"
      onclick={() => tun(() => neueScanmappe(eltern?.ordner))} />
  {/if}
</Schwebend>

<style>
  :global(.neu-menue i.neu-art) { color: var(--kt-art); }
</style>
