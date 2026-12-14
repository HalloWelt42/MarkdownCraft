<!--
  Fuß des Abschreibens (Entwurf Abschreiben 01): Lineal hoch und runter (mit dem Finger, ohne Tastatur),
  Schalter Mitlaufen, die Tasten als Hinweis und rechts, in welcher Zeile das Lineal steht. Die Tasten wirken nur,
  wenn das Lineal zu sehen ist; die Hinweise auf Tasten fehlen, wo es keine Tastatur mit Alt gibt (Berührung).
-->
<script lang="ts">
  import Tasten from '../bausteine/Tasten.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { T } from '../../texte/huelle';
  import Schalter from '../bausteine/Schalter.svelte';
  import { hatMaus } from '../schreibseite/geraet';
  import { abschrift, linealUm } from '../zustand/abschreiben.svelte';

  const e = $derived(einstellungen.abschreiben);
  const anzahl = $derived(abschrift.zeilen.length);
  const mitTasten = hatMaus();
</script>

<div class="fuss kt-nicht-drucken">
  <button class="kt-symbolknopf" title={T.abschreiben.linealHoch} aria-label={T.abschreiben.linealHoch} disabled={!e.lineal || !anzahl}
    onclick={() => linealUm(-1)}>
    <i class="fa-solid fa-arrow-up"></i>
  </button>
  <button class="kt-symbolknopf" title={T.abschreiben.linealRunter} aria-label={T.abschreiben.linealRunter} disabled={!e.lineal || !anzahl}
    onclick={() => linealUm(1)}>
    <i class="fa-solid fa-arrow-down"></i>
  </button>
  <span class="mitlaufen" title={T.abschreiben.mitlaufenHinweis}>
    <Schalter an={e.mitlaufen && e.lineal} beschriftung={T.abschreiben.mitlaufen} onwechsel={(an) => (e.mitlaufen = an)} />
    <span>{T.abschreiben.mitlaufen}</span>
  </span>
  {#if mitTasten && e.lineal}
    <span class="hinweis"><Tasten kuerzel="Enter" /> {T.abschreiben.eingabeWeiter}</span>
    <span class="hinweis"><Tasten kuerzel="Alt+ArrowUp" /> <Tasten kuerzel="ArrowDown" /> {T.abschreiben.nurLineal}</span>
  {/if}
  <span class="luecke"></span>
  {#if anzahl && e.lineal}
    <span class="stand">{T.abschreiben.zeileVon(abschrift.zeile + 1, anzahl)}</span>
  {/if}
</div>

<style>
  .fuss {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    flex: none;
    min-height: var(--kt-knopf);
    padding: var(--kt-abstand-1) var(--kt-abstand-3);
    user-select: none;
    border-top: 1px solid var(--kt-linie);
    background: var(--kt-flaeche-inhalt);
    color: var(--kt-text-gedimmt);
    font-size: 0.85rem;
    overflow-x: auto;
  }
  .fuss > * { flex: none; white-space: nowrap; }
  .kt-symbolknopf:disabled { opacity: 0.4; }
  .mitlaufen { display: inline-flex; align-items: center; gap: var(--kt-abstand-2); margin: 0 var(--kt-abstand-2); color: var(--kt-text); }
  .hinweis { display: inline-flex; align-items: center; gap: 3px; }
  .luecke { flex: 1; }
  .stand { font-variant-numeric: tabular-nums; }
</style>
