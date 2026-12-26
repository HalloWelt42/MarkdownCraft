<!--
  Blasenmenü bei Textauswahl. Welche Knöpfe es zeigt, regelt `blasenUmfang` (blasenumfang.ts): mit fester Werkzeugleiste
  nur Link, Kommentar und Status, denn die übrigen Formate stehen in der Leiste.
-->
<script lang="ts">
  import type { Editor } from '@tiptap/core';
  import { T } from '../../texte/editor-menues';
  import { aktuelleAusrichtung, aktuellerBlocktyp, ausrichtungen, AUSRICHTUNGEN, farbeVerfuegbar, FORMATE, HAUPTFORMATE, type Format } from './aktionen';
  import { blasenUmfang } from './blasenumfang';
  import { linkFensterOeffnen } from './link';
  import { kommentarBeginnen } from '../erweiterungen/basis/kommentare';
  import { kuerzelText } from '../../kern/befehle';
  import { editorStand } from './stand.svelte';
  import Ausklappmenue from './Ausklappmenue.svelte';
  import FarbPalette from './FarbPalette.svelte';
  import MehrListe from './MehrListe.svelte';
  import AusrichtungListe from './AusrichtungListe.svelte';
  import UmwandelnListe from './UmwandelnListe.svelte';
  import StatusListe from './StatusListe.svelte';
  import { auswahlVorlesen, karteOeffnen } from './sprache';

  let { editor }: { editor: Editor } = $props();

  const stand = editorStand(() => editor);
  const umfang = $derived.by(() => {
    void stand.wert;
    return blasenUmfang(editor);
  });
  const formate = $derived.by(() => {
    void stand.wert;
    return FORMATE.filter((f) => HAUPTFORMATE.includes(f.id) && f.verfuegbar(editor));
  });
  const blocktyp = $derived.by(() => {
    void stand.wert;
    return aktuellerBlocktyp(editor);
  });
  const mitFarbe = $derived.by(() => {
    void stand.wert;
    return farbeVerfuegbar(editor, 'text') || farbeVerfuegbar(editor, 'markierung');
  });
  const ausrichtung = $derived.by(() => {
    void stand.wert;
    return ausrichtungen(editor).length > 1 ? AUSRICHTUNGEN.find((a) => a.id === aktuelleAusrichtung(editor)) : undefined;
  });
  const linkAktiv = $derived.by(() => {
    void stand.wert;
    return editor.isActive('link');
  });

  const zumEditor = () => editor.commands.focus();

  function istAktiv(f: Format): boolean {
    void stand.wert;
    return f.aktiv(editor);
  }
</script>

<div class="kt-schwebend kt-leiste blase" role="toolbar" aria-label={T.format.leiste}>
  {#if umfang.formatieren}
    <Ausklappmenue titel={T.blocktyp.umwandeln} breit zurueck={zumEditor}>
      {#snippet knopf()}
        <span class="blocktyp">{blocktyp?.titel ?? T.blocktyp.mehrere}</span>
        <i class="fa-solid fa-chevron-down klein" aria-hidden="true"></i>
      {/snippet}
      {#snippet inhalt(fertig)}
        <div class="kt-menue-kopf">{T.blocktyp.umwandeln}</div>
        <UmwandelnListe {editor} {fertig} stand={stand.wert} />
      {/snippet}
    </Ausklappmenue>
    <span class="kt-trenner-senkrecht"></span>
    {#each formate as f (f.id)}
      <button
        type="button"
        class="kt-symbolknopf"
        class:aktiv={istAktiv(f)}
        title={f.titel}
        aria-label={f.titel}
        aria-pressed={istAktiv(f)}
        onmousedown={(e) => e.preventDefault()}
        onclick={() => f.umschalten(editor)}
      >
        <i class={f.symbol} aria-hidden="true"></i>
      </button>
    {/each}
  {/if}
  {#if umfang.link}
    <button
      type="button"
      class="kt-symbolknopf"
      class:aktiv={linkAktiv}
      title={T.format.link}
      aria-label={T.format.link}
      onmousedown={(e) => e.preventDefault()}
      onclick={() => linkFensterOeffnen(editor)}
    >
      <i class="fa-solid fa-link" aria-hidden="true"></i>
    </button>
  {/if}
  {#if umfang.kommentar}
    <button
      type="button"
      class="kt-symbolknopf"
      title="{T.format.kommentar} ({kuerzelText('Mod+Alt+M')})"
      aria-label={T.format.kommentar}
      onmousedown={(e) => e.preventDefault()}
      onclick={() => kommentarBeginnen(editor)}
    >
      <i class="fa-regular fa-comment" aria-hidden="true"></i>
    </button>
  {/if}
  {#if umfang.formatieren}
    {#if mitFarbe}
      <Ausklappmenue titel={T.farbe.titel} zurueck={zumEditor}>
        {#snippet knopf()}<i class="fa-solid fa-palette" aria-hidden="true"></i>{/snippet}
        {#snippet inhalt(fertig)}<FarbPalette {editor} {fertig} stand={stand.wert} />{/snippet}
      </Ausklappmenue>
    {/if}
  {/if}
  {#if umfang.status}
    <Ausklappmenue titel={T.status.titel} zurueck={zumEditor}>
      {#snippet knopf()}<i class="fa-solid fa-tag" aria-hidden="true"></i>{/snippet}
      {#snippet inhalt(fertig)}<StatusListe {editor} {fertig} />{/snippet}
    </Ausklappmenue>
  {/if}
  {#if umfang.uebersetzen || umfang.vorlesen}
    <span class="kt-trenner-senkrecht"></span>
    {#if umfang.uebersetzen}
      <button
        type="button"
        class="kt-symbolknopf sprachknopf"
        title={T.sprache.uebersetzen}
        aria-label={T.sprache.uebersetzen}
        onmousedown={(e) => e.preventDefault()}
        onclick={() => karteOeffnen(editor)}
      >
        <i class="fa-solid fa-language" aria-hidden="true"></i><span class="beschriftung">{T.sprache.uebersetzen}</span>
      </button>
    {/if}
    {#if umfang.vorlesen}
      <button
        type="button"
        class="kt-symbolknopf"
        title={T.sprache.vorlesen}
        aria-label={T.sprache.vorlesen}
        onmousedown={(e) => e.preventDefault()}
        onclick={() => auswahlVorlesen(editor)}
      >
        <i class="fa-solid fa-volume-high" aria-hidden="true"></i>
      </button>
    {/if}
    {#if umfang.formatieren}<span class="kt-trenner-senkrecht"></span>{/if}
  {/if}
  {#if umfang.formatieren}
    {#if ausrichtung}
      <Ausklappmenue titel={T.ausrichtung.titel} zurueck={zumEditor}>
        {#snippet knopf()}<i class={ausrichtung.symbol} aria-hidden="true"></i>{/snippet}
        {#snippet inhalt(fertig)}<AusrichtungListe {editor} {fertig} stand={stand.wert} />{/snippet}
      </Ausklappmenue>
    {/if}
    <Ausklappmenue titel={T.format.mehr} zurueck={zumEditor}>
      {#snippet knopf()}<i class="fa-solid fa-ellipsis" aria-hidden="true"></i>{/snippet}
      {#snippet inhalt(fertig)}<MehrListe {editor} {fertig} stand={stand.wert} />{/snippet}
    </Ausklappmenue>
  {/if}
</div>

<style>
  .blase {
    max-width: calc(100vw - 1rem);
    flex-wrap: wrap;
  }
  .blocktyp {
    max-width: 9rem;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .klein {
    font-size: 0.65rem;
    color: var(--kt-symbol);
  }
  /* Übersetzen hervorgehoben, mit Namen; am Telefon nur das Symbol */
  .sprachknopf {
    width: auto;
    padding: 0 0.45rem;
    gap: 0.375rem;
    background: var(--kt-akzent-flaeche);
    color: var(--kt-akzent);
  }
  .sprachknopf:hover,
  .sprachknopf:focus-visible {
    background: var(--kt-akzent-flaeche);
    color: var(--kt-akzent);
    filter: brightness(0.97);
  }
  @media (max-width: 37.5rem) {
    .sprachknopf .beschriftung {
      display: none;
    }
  }
</style>
