<!-- Optionale Statusleiste: Wörter, Zeichen, Lesezeit, Ansicht. -->
<script lang="ts">
  import { T } from '../../texte/huelle';
  import { lesezeit, lesezeitText, woerter, zeichen } from '../logik/text';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { inhaltsText } from '../dienste/text';
  import { dokumente } from '../../kern/dokument.svelte';
  import { gezeigteAnsicht } from '../kopf/ansichten';

  const ANSICHT = { bearbeiten: T.kopf.bearbeiten, lesen: T.kopf.lesen, quelltext: T.kopf.quelltext };

  let zahlen = $state({ woerter: 0, zeichen: 0 });
  /** Eine leere Seite hat keine Lesezeit. */
  const zeit = $derived(lesezeit(zahlen.woerter, einstellungen.woerterJeMinute));
  let zeitgeber: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    void sitzung.textStand;
    void sitzung.editor;
    void sitzung.ansicht;
    clearTimeout(zeitgeber);
    zeitgeber = setTimeout(() => {
      // Wörtlicher Text zählt ganz; bei Markdown ohne Vorspann und Zeichen.
      const text = inhaltsText();
      zahlen = { woerter: woerter(text), zeichen: zeichen(text) };
    }, 200);
    return () => clearTimeout(zeitgeber);
  });
</script>

<footer class="status kt-nicht-drucken">
  <span>{T.status.woerter(zahlen.woerter)}</span>
  <span>{T.status.zeichen(zahlen.zeichen)}</span>
  {#if zeit}<span>{lesezeitText(zeit)}</span>{/if}
  <span class="rechts">{ANSICHT[gezeigteAnsicht(dokumente.zustand.aktuell)]}</span>
</footer>

<style>
  .status {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-4);
    flex: none;
    min-height: 1.75rem;
    padding: 0 var(--kt-abstand-4);
    border-top: 1px solid var(--kt-linie);
    color: var(--kt-text-gedimmt);
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
  }
  .rechts { margin-left: auto; }
  @media (max-width: 48rem) {
    .status { padding: 0 var(--kt-rand-telefon); }
  }
</style>
