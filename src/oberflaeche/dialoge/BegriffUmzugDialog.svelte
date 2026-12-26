<!--
  Seite verschieben, wenn Links danach andere Begriffe finden (Entwurf Begriffe 01): In der neuen Mappe gelten
  andere Begriffe, die Liste nennt je Link das bisherige und das neue Ziel. "Ziel festhalten" schreibt die Links auf das
  bisherige Ziel um, der sichtbare Text bleibt.
-->
<script lang="ts">
  import type { ZielWechsel } from '../../kern/begriffe/dienst.svelte';
  import { festesZiel } from '../../kern/begriffe/dienst.svelte';
  import { seitenZielPfad, zerlegen } from '../../kern/begriffe/aufloesung';
  import type { LinkZiel } from '../../kern/vertrag';
  import { wikiLinkSchreiben } from '../../markdown/dialekt';
  import { T } from '../../texte/huelle';
  import Dialog from '../bausteine/Dialog.svelte';
  import type { BegriffUmzugWahl } from '../zustand/dialoge.svelte';

  let { seite, ziel, wechsel, antwort }: { seite: string; ziel: string; wechsel: ZielWechsel[]; antwort: (wahl: BegriffUmzugWahl | null) => void } = $props();

  let wahl = $state<BegriffUmzugWahl>('folgen');

  const anzahl = $derived(wechsel.reduce((n, w) => n + w.anzahl, 0));
  const mehrereSeiten = $derived(new Set(wechsel.map((w) => w.pfad)).size > 1);
  const text = $derived(!ziel ? T.begriffe.umzug.textOben(anzahl) : mehrereSeiten ? T.begriffe.umzug.textMehrere(ziel, anzahl) : T.begriffe.umzug.text(ziel, anzahl));

  /** Ziel zum Anzeigen: Pfad ohne Endung mit Anker, Adresse, oder "ins Leere". */
  function zielText(z: LinkZiel): string {
    if (z.art === 'fehlt') return T.begriffe.umzug.leer;
    if (z.art === 'extern') return z.adresse;
    if (z.art === 'handschrift') return z.pfad;
    return z.anker ? `${seitenZielPfad(z.pfad)}#${z.anker}` : seitenZielPfad(z.pfad);
  }

  function wieOft(n: number): string {
    return n === 1 ? '' : n === 2 ? T.begriffe.umzug.zweimal : T.begriffe.umzug.mal(n);
  }

  /** Beispiel für "Ziel festhalten": der erste Link, der sich festhalten lässt, so wie er danach im Text steht. */
  const beispiel = $derived.by(() => {
    for (const w of wechsel) {
      const fest = festesZiel(w.vorher, zerlegen(w.ziel).anker);
      if (fest !== null) return wikiLinkSchreiben(fest, w.ziel);
    }
    return '';
  });
  const hilfe = $derived(beispiel ? T.begriffe.umzug.festhaltenText(beispiel) : '');
  const hilfeTeile = $derived.by(() => {
    const i = beispiel ? hilfe.indexOf(beispiel) : -1;
    return i < 0 ? null : { vor: hilfe.slice(0, i), nach: hilfe.slice(i + beispiel.length) };
  });
</script>

<Dialog titel={ziel ? T.begriffe.umzug.frage(seite, ziel) : T.begriffe.umzug.frageOben(seite)} onschliessen={() => antwort(null)} breite="mittel">
  <div class="inhalt">
    <p class="text">{text}</p>
    <ul class="folgen">
      {#each wechsel as w (`${w.pfad}\u0000${w.ziel}`)}
        <li>
          <span class="link">
            {#if mehrereSeiten}<span class="titel">{w.titel}</span>{/if}
            <code>{wikiLinkSchreiben(w.ziel)}</code>{#if wieOft(w.anzahl)}{' '}{wieOft(w.anzahl)}{/if}
          </span>
          <span class="wechsel">
            <s>{zielText(w.vorher)}</s><i class="fa-solid fa-arrow-right" aria-hidden="true"></i><span>{zielText(w.nachher)}</span>
          </span>
        </li>
      {/each}
    </ul>
    <div class="feld">
      <span class="beschriftung" id="umzug-links">{T.begriffe.umzug.dieseLinks}</span>
      <div class="wahl" role="radiogroup" aria-labelledby="umzug-links">
        <button type="button" role="radio" aria-checked={wahl === 'folgen'} class:an={wahl === 'folgen'} onclick={() => (wahl = 'folgen')} data-anfang="ja">
          {ziel ? T.begriffe.umzug.folgen(ziel) : T.begriffe.umzug.folgenOben}
        </button>
        <button type="button" role="radio" aria-checked={wahl === 'festhalten'} class:an={wahl === 'festhalten'} onclick={() => (wahl = 'festhalten')}
          disabled={!beispiel}>
          {T.begriffe.umzug.festhalten}
        </button>
      </div>
      {#if hilfeTeile}
        <span class="hilfe">{hilfeTeile.vor}<code>{beispiel}</code>{hilfeTeile.nach}</span>
      {:else if hilfe}
        <span class="hilfe">{hilfe}</span>
      {/if}
    </div>
  </div>

  {#snippet fuss()}
    <button class="kt-knopf" type="button" onclick={() => antwort(null)}>{T.dialog.abbrechen}</button>
    <button class="kt-knopf primaer" type="button" onclick={() => antwort(wahl)}>{T.begriffe.umzug.knopf}</button>
  {/snippet}
</Dialog>

<style>
  .inhalt { display: flex; flex-direction: column; gap: var(--kt-abstand-3); }
  .text { margin: 0; }
  .folgen { list-style: none; margin: 0; padding: 0; border: 1px solid var(--kt-linie); border-radius: 4px; }
  .folgen li {
    display: grid;
    gap: 0.2rem;
    padding: var(--kt-abstand-2) var(--kt-abstand-3);
    border-bottom: 1px solid var(--kt-linie);
    font-size: 0.9rem;
  }
  .folgen li:last-child { border-bottom: 0; }
  .link { font-weight: 600; overflow-wrap: anywhere; }
  .link .titel { margin-right: var(--kt-abstand-2); }
  .wechsel { display: flex; flex-wrap: wrap; align-items: center; gap: var(--kt-abstand-2); color: var(--kt-text-gedimmt); overflow-wrap: anywhere; }
  .wechsel s { color: var(--kt-text-gedimmt); }
  .wechsel span { color: var(--kt-text); }
  code { padding: 0.05rem 0.25rem; border-radius: 3px; background: var(--kt-flaeche-hover); font-family: var(--kt-schrift-code); font-size: 0.86em; font-weight: 400; }
  .feld { display: flex; flex-direction: column; gap: var(--kt-abstand-1); }
  .beschriftung { font-size: 0.85rem; font-weight: 500; }
  .hilfe { color: var(--kt-text-gedimmt); font-size: 0.8rem; overflow-wrap: anywhere; }
  /* Wahl wie "Gilt für" im Begriffsdialog (Entwurf Begriffe 01). */
  .wahl { display: flex; width: max-content; max-width: 100%; border: 1px solid var(--kt-linie-stark); border-radius: 4px; overflow: hidden; }
  .wahl button {
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: 0 var(--kt-abstand-3);
    border: 0;
    border-right: 1px solid var(--kt-linie-stark);
    background: transparent;
    color: var(--kt-text-leiste);
    text-align: left;
  }
  .wahl button:last-child { border-right: 0; }
  .wahl button.an { background: var(--kt-text); color: var(--kt-flaeche-inhalt); font-weight: 500; }
  .wahl button:not(.an):not(:disabled):hover, .wahl button:not(.an):focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .wahl button:disabled { color: var(--kt-text-gedimmt); cursor: default; }
</style>
