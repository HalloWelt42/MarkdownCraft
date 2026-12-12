<!--
  Suchen und Ersetzen als schwebende Leiste oben im Inhalt; die Hülle zeigt sie über Mod+F und legt den Ort fest.
  Enter springt zum nächsten Treffer, Umschalt+Enter zum vorherigen. Esc entfernt die Treffer und gibt das
  Ereignis an die Hülle weiter, die die Leiste ausblendet; der Schließen-Knopf erscheint, sobald die Hülle
  `beiSchliessen` übergibt (sonst wäre er ohne Wirkung).
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { onMount, untrack } from 'svelte';
  import type { MarkdownCraftEditor } from '../vertrag';
  import { T } from '../../texte/editor-menues';
  import { editorStand } from './stand.svelte';
  import { aktuellenErsetzen, alleErsetzen, sucheSetzen, suchZustand, trefferWechseln, type SuchAnfrage } from './suchen';

  let { editor, beiSchliessen }: { editor: MarkdownCraftEditor; beiSchliessen?: () => void } = $props();

  const tiptap = $derived(editor.tiptap);
  const stand = editorStand(() => editor.tiptap);

  let suchfeld: HTMLInputElement | undefined = $state();
  let leiste: HTMLDivElement | undefined = $state();
  let text = $state('');
  let ersatz = $state('');
  let grossKlein = $state(false);
  let ganzesWort = $state(false);
  let regulaer = $state(false);
  let ersetzenOffen = $state(false);
  let meldung = $state('');

  const anfrage: SuchAnfrage = $derived({ text, grossKlein, ganzesWort, regulaer });
  const zustand = $derived.by(() => {
    void stand.wert;
    return suchZustand(tiptap.state);
  });
  const anzahl = $derived(zustand?.ergebnis.art === 'treffer' ? zustand.ergebnis.treffer.length : 0);
  const ungueltig = $derived(zustand?.ergebnis.art === 'ungueltig');
  const anzeige = $derived.by(() => {
    if (!text) return '';
    if (ungueltig) return T.suche.ungueltig;
    if (anzahl === 0) return T.suche.keine;
    return T.suche.treffer((zustand?.aktuell ?? 0) + 1, anzahl);
  });
  const nurLesen = $derived.by(() => {
    void stand.wert;
    return !tiptap.isEditable;
  });

  $effect(() => {
    const neu = anfrage.text ? anfrage : null;
    const ziel = tiptap;
    untrack(() => sucheSetzen(ziel, neu));
  });

  // Esc schließt, egal welches Feld oder welcher Knopf der Leiste den Fokus hat.
  $effect(() => {
    const el = leiste;
    if (!el) return;
    el.addEventListener('keydown', leisteTaste);
    return () => el.removeEventListener('keydown', leisteTaste);
  });

  onMount(() => {
    const { from, to, empty } = editor.tiptap.state.selection;
    const auswahl = empty ? '' : editor.tiptap.state.doc.textBetween(from, to, '\n');
    if (auswahl && !auswahl.includes('\n')) text = auswahl;
    suchfeld?.focus();
    suchfeld?.select();
    return () => {
      if (!editor.tiptap.isDestroyed) sucheSetzen(editor.tiptap, null);
    };
  });

  function schliessen() {
    sucheSetzen(tiptap, null);
    beiSchliessen?.();
    editor.fokus();
  }

  // Enter mit Alt gehört nicht der Suche: Mod+Alt+Enter schaltet den Fokus der Hülle.
  function sucheTaste(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.altKey) {
      e.preventDefault();
      trefferWechseln(tiptap, e.shiftKey ? -1 : 1);
    }
  }

  function ersetzenTaste(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.altKey) {
      e.preventDefault();
      if (e.metaKey || e.ctrlKey) alleAustauschen();
      else einenAustauschen();
    }
  }

  function leisteTaste(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    schliessen();
  }

  function einenAustauschen() {
    meldung = '';
    aktuellenErsetzen(tiptap, ersatz);
  }

  function alleAustauschen() {
    const n = alleErsetzen(tiptap, ersatz);
    meldung = n ? T.suche.ersetzt(n) : '';
  }
</script>

<div class="kt-schwebend suche" role="search" aria-label={T.suche.titel} bind:this={leiste}>
  <div class="zeile">
    <button
      type="button"
      class="kt-symbolknopf"
      class:aktiv={ersetzenOffen}
      title={T.suche.ersetzenZeigen}
      aria-label={T.suche.ersetzenZeigen}
      aria-expanded={ersetzenOffen}
      disabled={nurLesen}
      onclick={() => (ersetzenOffen = !ersetzenOffen)}
    >
      <i class="fa-solid {ersetzenOffen ? 'fa-chevron-down' : 'fa-chevron-right'}" aria-hidden="true"></i>
    </button>
    <div class="feld" class:fehler={ungueltig}>
      <input use:tastatur={'suche'}
        class="kt-eingabe"
        type="text"
        bind:this={suchfeld}
        bind:value={text}
        placeholder={T.suche.suchen}
        aria-label={T.suche.suchen}
        aria-invalid={ungueltig}
        autocomplete="off"
        onkeydown={sucheTaste}
      />
      <span class="schalter">
        <button type="button" class="kt-symbolknopf text" class:aktiv={grossKlein} title={T.suche.grossKlein} aria-label={T.suche.grossKlein} aria-pressed={grossKlein} onclick={() => (grossKlein = !grossKlein)}>Aa</button>
        <button type="button" class="kt-symbolknopf text wort" class:aktiv={ganzesWort} title={T.suche.ganzesWort} aria-label={T.suche.ganzesWort} aria-pressed={ganzesWort} onclick={() => (ganzesWort = !ganzesWort)}>ab</button>
        <button type="button" class="kt-symbolknopf text" class:aktiv={regulaer} title={T.suche.regulaer} aria-label={T.suche.regulaer} aria-pressed={regulaer} onclick={() => (regulaer = !regulaer)}>.*</button>
      </span>
    </div>
    <span class="anzahl" class:gedimmt={!ungueltig} aria-live="polite">{anzeige}</span>
    <button type="button" class="kt-symbolknopf" title={T.suche.vorheriger} aria-label={T.suche.vorheriger} disabled={anzahl === 0} onclick={() => trefferWechseln(tiptap, -1)}>
      <i class="fa-solid fa-arrow-up" aria-hidden="true"></i>
    </button>
    <button type="button" class="kt-symbolknopf" title={T.suche.naechster} aria-label={T.suche.naechster} disabled={anzahl === 0} onclick={() => trefferWechseln(tiptap, 1)}>
      <i class="fa-solid fa-arrow-down" aria-hidden="true"></i>
    </button>
    {#if beiSchliessen}
      <button type="button" class="kt-symbolknopf" title={T.suche.schliessen} aria-label={T.suche.schliessen} onclick={schliessen}>
        <i class="fa-solid fa-xmark" aria-hidden="true"></i>
      </button>
    {/if}
  </div>
  {#if ersetzenOffen && !nurLesen}
    <div class="zeile">
      <span class="einzug"></span>
      <div class="feld">
        <input use:tastatur={'kennung'}
          class="kt-eingabe"
          type="text"
          bind:value={ersatz}
          placeholder={T.suche.ersetzenFeld}
          aria-label={T.suche.ersetzenFeld}
          autocomplete="off"
          onkeydown={ersetzenTaste}
        />
      </div>
      <button type="button" class="kt-knopf" disabled={anzahl === 0} onclick={einenAustauschen}>{T.suche.ersetzen}</button>
      <button type="button" class="kt-knopf" disabled={anzahl === 0} onclick={alleAustauschen}>{T.suche.alleErsetzen}</button>
      {#if meldung}<span class="anzahl gedimmt" aria-live="polite">{meldung}</span>{/if}
    </div>
  {/if}
</div>

<style>
  .suche {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-1);
    width: 36rem;
    max-width: 100%;
    padding: var(--kt-abstand-1) var(--kt-abstand-2);
    color: var(--kt-text-leiste);
  }
  .zeile {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--kt-abstand-1);
  }
  .einzug {
    width: var(--kt-knopf);
    flex: none;
  }
  .feld {
    position: relative;
    display: flex;
    align-items: center;
    flex: 1 1 14rem;
    min-width: 10rem;
  }
  .feld .kt-eingabe {
    padding-right: calc(var(--kt-knopf) * 2.6);
  }
  .feld.fehler .kt-eingabe {
    color: var(--kt-gefahr);
  }
  .schalter {
    position: absolute;
    right: 2px;
    display: flex;
    gap: 1px;
  }
  .schalter .kt-symbolknopf {
    width: calc(var(--kt-knopf) * 0.8);
    height: calc(var(--kt-knopf) - 4px);
  }
  .text {
    font-family: var(--kt-schrift-code);
    font-size: 0.75rem;
    font-weight: 600;
  }
  .wort {
    text-decoration: underline;
    text-underline-offset: 0.15em;
  }
  .anzahl {
    min-width: 5.5rem;
    font-size: 0.8rem;
    white-space: nowrap;
    color: var(--kt-gefahr);
  }
  .anzahl.gedimmt {
    color: var(--kt-text-gedimmt);
  }
  .kt-knopf {
    min-height: calc(var(--kt-knopf) - 2px);
  }
</style>
