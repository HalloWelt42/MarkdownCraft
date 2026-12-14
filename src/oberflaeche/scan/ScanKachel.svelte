<!--
  Kachel einer Seite der Scanmappe (Entwurf Scanner 01): Vorschaubild, Nummer, Herkunft und Größe. Ein Tipp
  öffnet die Seite groß, beim Auswählen wählt er sie; das Kreuz legt sie (nach Nachfrage) in den Papierkorb.
-->
<script lang="ts">
  import type { Arbeitsbereich } from '../../ablage/schnittstelle';
  import { groesseText } from '../../texte/editor-medien';
  import { T } from '../../texte/huelle';
  import { vorschau } from './bilder';
  import type { ScanSeite } from './mappen.svelte';

  interface Props {
    bereich: Arbeitsbereich;
    seite: ScanSeite;
    waehlen: boolean;
    gewaehlt: boolean;
    darfAendern: boolean;
    /** Der Text der Seite ist gelesen (Stufe E). */
    hatText?: boolean;
    ontipp: () => void;
    onweg: () => void;
  }

  let { bereich, seite, waehlen, gewaehlt, darfAendern, hatText = false, ontipp, onweg }: Props = $props();

  const HERKUNFT_SYMBOL = { kamera: 'fa-solid fa-camera', datei: 'fa-regular fa-image', scanner: 'fa-solid fa-print', ordner: 'fa-regular fa-folder-open' };

  let adresse = $state<string | null>(null);
  $effect(() => {
    const zu = { aus: false };
    void vorschau(bereich, seite.datei, seite.fassung).then((a) => {
      if (!zu.aus) adresse = a;
    });
    return () => {
      zu.aus = true;
    };
  });
</script>

<div class="kachel" class:gewaehlt role="listitem">
  <button type="button" class="bild" aria-pressed={waehlen ? gewaehlt : undefined}
    aria-label={waehlen ? T.scan.seiteWaehlen(seite.nummer) : T.scan.seiteOeffnen(seite.nummer)} onclick={ontipp}>
    {#if adresse}<img src={adresse} alt="" draggable="false" />{:else}<span class="laedt"></span>{/if}
    {#if waehlen}<span class="haken"><i class="fa-solid fa-check"></i></span>{/if}
  </button>
  <div class="unten">
    <b class="nummer">{seite.nummer}</b>
    {#if seite.herkunft}<i class="{HERKUNFT_SYMBOL[seite.herkunft]} herkunft" title={T.scan.herkunft[seite.herkunft]}></i>{/if}
    {#if hatText}<i class="fa-solid fa-font text" title={T.scan.lesen.kachel} aria-label={T.scan.lesen.kachel}></i>{/if}
    {#if seite.fassung}<span class="groesse">{groesseText(seite.fassung.groesse)}</span>{/if}
    {#if darfAendern && !waehlen}
      <button type="button" class="kt-symbolknopf weg" title={T.scan.seiteWeg(seite.nummer)} aria-label={T.scan.seiteWeg(seite.nummer)} onclick={onweg}>
        <i class="fa-solid fa-xmark"></i>
      </button>
    {/if}
  </div>
</div>

<style>
  .kachel { display: flex; flex-direction: column; gap: var(--kt-abstand-1); min-width: 0; }
  .bild {
    position: relative; display: grid; place-items: center; aspect-ratio: 210 / 297; padding: 0; overflow: hidden;
    border: 1px solid var(--kt-linie); border-radius: 4px; background: var(--kt-flaeche-leiste); cursor: pointer;
  }
  .bild img { width: 100%; height: 100%; object-fit: contain; background: #fff; }
  .gewaehlt .bild { background: var(--kt-akzent-flaeche); }
  .gewaehlt .bild img { opacity: 0.7; }
  .laedt { width: 40%; height: 3px; border-radius: 2px; background: var(--kt-linie); }
  .haken {
    position: absolute; top: var(--kt-abstand-2); right: var(--kt-abstand-2); display: grid; place-items: center;
    width: 1.6rem; height: 1.6rem; border-radius: 50%; background: var(--kt-abdunkeln); color: transparent; font-size: 0.8rem;
  }
  .gewaehlt .haken { background: var(--kt-akzent); color: var(--kt-akzent-text); }
  .unten { display: flex; align-items: center; gap: var(--kt-abstand-2); min-height: var(--kt-knopf); font-size: 0.85rem; color: var(--kt-text-gedimmt); }
  .nummer { color: var(--kt-text); font-variant-numeric: tabular-nums; }
  .text { color: var(--kt-art-scan); font-size: 0.8rem; }
  .groesse { font-variant-numeric: tabular-nums; }
  .weg { margin-left: auto; }
</style>
