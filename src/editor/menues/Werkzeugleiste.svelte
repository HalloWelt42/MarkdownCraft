<!--
  Feste Werkzeugleiste über dem Text, nur bei `einstellungen.werkzeugleiste` und in der Bearbeitungsansicht.
  Blocktyp, Formate, Farbe, Ausrichtung, Mehr, Listen, Link, Einfügen (alle Slash-Einträge), Rückgängig und Wiederholen.
  Rahmen, Linie und Rand setzt die Hülle. Bei Dichte "Sparsam" erscheinen die Nebenwerkzeuge
  (Rückgängig, Wiederholen, Mehr) erst beim Überfahren der Leiste oder mit dem Tastaturfokus.
  `schmal`: eine Zeile über der Bildschirmtastatur, unabhängig von der Einstellung; "Einfügen" steht vorn,
  damit es ohne Rollen erreichbar ist, die Leiste rollt waagrecht.
-->
<script lang="ts">
  import type { MarkdownCraftEditor } from '../vertrag';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { T } from '../../texte/editor-menues';
  import { aktuelleAusrichtung, aktuellerBlocktyp, ausrichtungen, AUSRICHTUNGEN, blocktyp, blockUmschalten, farbeVerfuegbar, FORMATE, HAUPTFORMATE, type BlocktypId } from './aktionen';
  import { linkFensterOeffnen, linkMoeglich } from './link';
  import { hatBefehl } from './schema';
  import { editorStand } from './stand.svelte';
  import Ausklappmenue from './Ausklappmenue.svelte';
  import AusrichtungListe from './AusrichtungListe.svelte';
  import EinfuegenListe from './EinfuegenListe.svelte';
  import FarbPalette from './FarbPalette.svelte';
  import MehrListe from './MehrListe.svelte';
  import UmwandelnListe from './UmwandelnListe.svelte';

  let { editor, schmal = false }: { editor: MarkdownCraftEditor; schmal?: boolean } = $props();

  const tiptap = $derived(editor.tiptap);
  const stand = editorStand(() => editor.tiptap);
  const LISTEN: BlocktypId[] = ['aufzaehlung', 'nummeriert', 'aufgaben'];

  const bearbeitbar = $derived.by(() => {
    void stand.wert;
    return tiptap.isEditable;
  });
  const formate = $derived.by(() => {
    void stand.wert;
    return FORMATE.filter((f) => HAUPTFORMATE.includes(f.id) && f.verfuegbar(tiptap));
  });
  const listen = $derived.by(() => {
    void stand.wert;
    return LISTEN.map(blocktyp).filter((b) => b.verfuegbar(tiptap));
  });
  const typ = $derived.by(() => {
    void stand.wert;
    return aktuellerBlocktyp(tiptap);
  });
  const mitFarbe = $derived.by(() => {
    void stand.wert;
    return farbeVerfuegbar(tiptap, 'text') || farbeVerfuegbar(tiptap, 'markierung');
  });
  const mitVerlauf = $derived.by(() => {
    void stand.wert;
    return hatBefehl(tiptap, 'undo');
  });
  const kannZurueck = $derived.by(() => {
    void stand.wert;
    return mitVerlauf && tiptap.can().undo();
  });
  const kannVor = $derived.by(() => {
    void stand.wert;
    return mitVerlauf && tiptap.can().redo();
  });
  const link = $derived.by(() => {
    void stand.wert;
    return linkMoeglich(tiptap);
  });
  const ausrichtung = $derived.by(() => {
    void stand.wert;
    return ausrichtungen(tiptap).length > 1 ? AUSRICHTUNGEN.find((a) => a.id === aktuelleAusrichtung(tiptap)) : undefined;
  });
  const mitEinfuegen = $derived.by(() => {
    void stand.wert;
    return (tiptap.storage.ktSlash?.eintraege.length ?? 0) > 0;
  });

  const zumEditor = () => editor.fokus();

  function istAktiv(eintrag: { aktiv(e: typeof tiptap): boolean }): boolean {
    void stand.wert;
    return eintrag.aktiv(tiptap);
  }

  const linkAktiv = $derived.by(() => {
    void stand.wert;
    return tiptap.isActive('link');
  });
</script>

{#snippet einfuegen()}
  {#if mitEinfuegen}
    <Ausklappmenue titel={T.leiste.einfuegen} breit zurueck={zumEditor}>
      {#snippet knopf()}
        <i class="fa-solid fa-plus" aria-hidden="true"></i>
        <span>{T.leiste.einfuegen}</span>
        <i class="fa-solid fa-chevron-down klein" aria-hidden="true"></i>
      {/snippet}
      {#snippet inhalt(fertig)}<EinfuegenListe editor={tiptap} {fertig} />{/snippet}
    </Ausklappmenue>
  {/if}
{/snippet}

{#if (einstellungen.werkzeugleiste || schmal) && bearbeitbar}
  <div class="werkzeugleiste kt-nicht-drucken" class:schmal role="toolbar" aria-label={T.leiste.titel}>
    {#if schmal && mitEinfuegen}
      {@render einfuegen()}
      <span class="kt-trenner-senkrecht"></span>
    {/if}
    {#if mitVerlauf}
      <button type="button" class="kt-symbolknopf kt-nebenwerkzeug" title={T.leiste.rueckgaengig} aria-label={T.leiste.rueckgaengig} disabled={!kannZurueck} onmousedown={(e) => e.preventDefault()} onclick={() => tiptap.chain().focus().undo().run()}>
        <i class="fa-solid fa-rotate-left" aria-hidden="true"></i>
      </button>
      <button type="button" class="kt-symbolknopf kt-nebenwerkzeug" title={T.leiste.wiederholen} aria-label={T.leiste.wiederholen} disabled={!kannVor} onmousedown={(e) => e.preventDefault()} onclick={() => tiptap.chain().focus().redo().run()}>
        <i class="fa-solid fa-rotate-right" aria-hidden="true"></i>
      </button>
      <span class="kt-trenner-senkrecht kt-nebenwerkzeug"></span>
    {/if}
    <Ausklappmenue titel={T.blocktyp.umwandeln} breit zurueck={zumEditor}>
      {#snippet knopf()}
        <span class="blocktyp">{typ?.titel ?? T.blocktyp.mehrere}</span>
        <i class="fa-solid fa-chevron-down klein" aria-hidden="true"></i>
      {/snippet}
      {#snippet inhalt(fertig)}<UmwandelnListe editor={tiptap} {fertig} stand={stand.wert} />{/snippet}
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
        onclick={() => f.umschalten(tiptap)}
      >
        <i class={f.symbol} aria-hidden="true"></i>
      </button>
    {/each}
    {#if mitFarbe}
      <Ausklappmenue titel={T.farbe.titel} zurueck={zumEditor}>
        {#snippet knopf()}<i class="fa-solid fa-palette" aria-hidden="true"></i>{/snippet}
        {#snippet inhalt(fertig)}<FarbPalette editor={tiptap} {fertig} stand={stand.wert} />{/snippet}
      </Ausklappmenue>
    {/if}
    {#if ausrichtung}
      <Ausklappmenue titel={T.ausrichtung.titel} zurueck={zumEditor}>
        {#snippet knopf()}<i class={ausrichtung.symbol} aria-hidden="true"></i>{/snippet}
        {#snippet inhalt(fertig)}<AusrichtungListe editor={tiptap} {fertig} stand={stand.wert} />{/snippet}
      </Ausklappmenue>
    {/if}
    <Ausklappmenue titel={T.format.mehr} klasse="kt-nebenwerkzeug" zurueck={zumEditor}>
      {#snippet knopf()}<i class="fa-solid fa-ellipsis" aria-hidden="true"></i>{/snippet}
      {#snippet inhalt(fertig)}<MehrListe editor={tiptap} {fertig} stand={stand.wert} />{/snippet}
    </Ausklappmenue>
    {#if listen.length}
      <span class="kt-trenner-senkrecht"></span>
      {#each listen as b (b.id)}
        <button
          type="button"
          class="kt-symbolknopf"
          class:aktiv={istAktiv(b)}
          title={b.titel}
          aria-label={b.titel}
          aria-pressed={istAktiv(b)}
          onmousedown={(e) => e.preventDefault()}
          onclick={() => blockUmschalten(tiptap, b.id)}
        >
          <i class={b.symbol} aria-hidden="true"></i>
        </button>
      {/each}
    {/if}
    <span class="kt-trenner-senkrecht"></span>
    <button
      type="button"
      class="kt-symbolknopf"
      class:aktiv={linkAktiv}
      title={T.format.link}
      aria-label={T.format.link}
      disabled={!link}
      onmousedown={(e) => e.preventDefault()}
      onclick={() => linkFensterOeffnen(tiptap)}
    >
      <i class="fa-solid fa-link" aria-hidden="true"></i>
    </button>
    {#if !schmal}{@render einfuegen()}{/if}
  </div>
{/if}

<style>
  .werkzeugleiste {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 2px;
    padding-top: var(--kt-abstand-1);
  }
  .werkzeugleiste.schmal {
    flex-wrap: nowrap;
    padding-top: 0;
  }
  .werkzeugleiste.schmal > :global(*) {
    flex: none;
  }
  /* Gesperrte Nebenwerkzeuge bleiben auch beim Einblenden in Sparsam als gesperrt erkennbar. */
  :global([data-dichte='sparsam']) .werkzeugleiste:hover > .kt-nebenwerkzeug:disabled {
    opacity: 0.4;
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
</style>
