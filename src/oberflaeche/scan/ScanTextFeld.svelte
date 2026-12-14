<!--
  Gelesener Text zum Verbessern (Stufe E): ein normales Textfeld, dahinter ein Spiegel mit demselben Text, der
  unsichere Wörter mit einer Wellenlinie zeigt. Tab und Umschalt+Tab springen zum nächsten unsicheren Wort und
  markieren es ganz, Tippen ersetzt es. Eingabe auf einem markierten unsicheren Wort heißt "richtig so", Esc beendet.
  Mit Berührung erscheint "Richtig so" als Taste, sobald die Schreibmarke in einem unsicheren Wort steht.
  Das Feld wächst mit dem Text; gerollt wird die Spalte drumherum.
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { unsicherStellen, type WortStelle } from '../../scan/text';
  import { T } from '../../texte/huelle';
  import Tasten from '../bausteine/Tasten.svelte';

  interface Props {
    text: string;
    unsicher: readonly string[];
    darfAendern: boolean;
    /** Mit Tastatur: Tastenhinweise zeigen. */
    mitTasten: boolean;
    beschriftung: string;
    onaendern: (text: string) => void;
    onbestaetigen: (wort: string) => void;
  }

  let { text, unsicher, darfAendern, mitTasten, beschriftung, onaendern, onbestaetigen }: Props = $props();

  const L = T.scan.lesen;
  let feld = $state<HTMLTextAreaElement | null>(null);
  let auswahl = $state<{ von: number; bis: number }>({ von: 0, bis: 0 });

  const stellen = $derived(unsicherStellen(text, unsicher));
  /** Die Stelle, in der die Schreibmarke steht (oder die ganz markiert ist). */
  const dran = $derived(stellen.find((s) => auswahl.von >= s.von && auswahl.bis <= s.bis) ?? null);

  /** Spiegel: Text in Stücke, unsichere Stellen eigens. */
  const stuecke = $derived.by(() => {
    const aus: { text: string; stelle: WortStelle | null }[] = [];
    let i = 0;
    for (const s of stellen) {
      if (s.von > i) aus.push({ text: text.slice(i, s.von), stelle: null });
      aus.push({ text: text.slice(s.von, s.bis), stelle: s });
      i = s.bis;
    }
    aus.push({ text: `${text.slice(i)}\n`, stelle: null });
    return aus;
  });

  function auswahlLesen(): void {
    if (feld) auswahl = { von: feld.selectionStart, bis: feld.selectionEnd };
  }

  function springen(rueckwaerts: boolean): boolean {
    if (!feld || !stellen.length) return false;
    const marke = rueckwaerts ? feld.selectionStart : feld.selectionEnd;
    const ziel = rueckwaerts
      ? ([...stellen].reverse().find((s) => s.bis < marke) ?? stellen[stellen.length - 1])
      : (stellen.find((s) => s.von >= marke && !(s.von === feld?.selectionStart && s.bis === feld?.selectionEnd)) ?? stellen[0]);
    feld.focus();
    feld.setSelectionRange(ziel.von, ziel.bis);
    auswahlLesen();
    return true;
  }

  function bestaetigen(): void {
    if (!dran) return;
    onbestaetigen(dran.wort);
  }

  function taste(e: KeyboardEvent): void {
    if (e.key === 'Tab' && !e.altKey && !e.metaKey && !e.ctrlKey) {
      if (springen(e.shiftKey)) e.preventDefault();
    } else if (e.key === 'Enter' && dran && feld && feld.selectionStart === dran.von && feld.selectionEnd === dran.bis) {
      // Ganz markiertes unsicheres Wort: Eingabe heißt "richtig so", dann weiter zum nächsten.
      e.preventDefault();
      const wort = dran.wort;
      const nach = dran.bis;
      onbestaetigen(wort);
      feld.setSelectionRange(nach, nach);
      queueMicrotask(() => springen(false));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      feld?.blur();
    }
  }
</script>

{#if darfAendern && unsicher.length}
  <div class="hinweis" aria-live="polite">
    {#if mitTasten}
      <span><Tasten kuerzel="Tab" /> {L.naechstesWort}</span>
      <span><Tasten kuerzel="Enter" /> {L.richtigSo}</span>
      <span><Tasten kuerzel="Escape" /> {L.fertigTaste}</span>
    {:else}
      <span>{L.tippen}</span>
    {/if}
    {#if dran}
      <button type="button" class="kt-knopf richtig" onpointerdown={(e) => e.preventDefault()} onclick={bestaetigen}>
        <i class="fa-solid fa-check"></i>{L.richtigSo}
      </button>
    {/if}
  </div>
{/if}

<div class="feld">
  <div class="spiegel" aria-hidden="true">{#each stuecke as s, i (i)}{#if s.stelle}<span class="unsicher" class:dran={dran === s.stelle}>{s.text}</span>{:else}{s.text}{/if}{/each}</div>
  <textarea use:tastatur={'fliesstext'} bind:this={feld} value={text} readonly={!darfAendern} spellcheck="true" aria-label={beschriftung}
    oninput={(e) => { onaendern((e.currentTarget as HTMLTextAreaElement).value); auswahlLesen(); }}
    onselect={auswahlLesen} onkeyup={auswahlLesen} onpointerup={auswahlLesen} onfocus={auswahlLesen} onkeydown={taste}></textarea>
</div>

<style>
  .hinweis {
    display: flex; flex-wrap: wrap; align-items: center; gap: var(--kt-abstand-1) var(--kt-abstand-3);
    margin-bottom: var(--kt-abstand-2); color: var(--kt-text-gedimmt); font-size: 0.85rem;
  }
  .hinweis > span { white-space: nowrap; }
  .richtig { gap: var(--kt-abstand-2); margin-left: auto; }
  /* Spiegel und Feld liegen im selben Rasterfeld; der Spiegel gibt die Höhe vor. */
  .feld { display: grid; }
  .spiegel, textarea {
    grid-area: 1 / 1; margin: 0; padding: var(--kt-abstand-2) var(--kt-abstand-3); border: 0;
    font: inherit; font-size: 1rem; line-height: 1.6; letter-spacing: normal;
    white-space: pre-wrap; overflow-wrap: break-word; word-break: normal; tab-size: 4;
  }
  .spiegel { color: transparent; pointer-events: none; }
  textarea {
    resize: none; overflow: hidden; min-height: 6rem; border-radius: 4px; background: transparent; color: var(--kt-text);
    outline: none;
  }
  textarea:focus { background: color-mix(in srgb, var(--kt-flaeche-leiste) 50%, transparent); }
  .unsicher {
    border-radius: 2px; background: color-mix(in srgb, var(--kt-warnung) 14%, transparent);
    text-decoration: underline wavy var(--kt-warnung); text-decoration-thickness: 1.5px; text-underline-offset: 4px;
  }
  .unsicher.dran { background: color-mix(in srgb, var(--kt-warnung) 34%, transparent); }
</style>
