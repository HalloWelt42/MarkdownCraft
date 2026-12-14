<!--
  Bestätigung mit Folgenvorschau: kurze Angaben, betroffene Dateien, Links und weitere Listen werden aufgezeigt; erst
  der ausdrückliche Knopf löst aus. Der Fokus liegt zuerst auf "Abbrechen". Lange Listen kürzt "und n weitere".
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { T } from '../../texte/huelle';
  import Dialog from '../bausteine/Dialog.svelte';
  import Fundstellen from '../bausteine/Fundstellen.svelte';
  import type { BestaetigungsAnfrage } from '../zustand/dialoge.svelte';

  interface Props {
    anfrage: BestaetigungsAnfrage;
    antwort: (ja: boolean) => void;
  }

  let { anfrage, antwort }: Props = $props();

  const GRENZE = 12;
  const dateien = $derived(anfrage.folgen?.dateien ?? []);
  const verweise = $derived(anfrage.folgen?.verweise ?? []);
  /** Ganz gezeigte Listen: "dateien" oder der Index eines Abschnitts. */
  let ganz = $state(new Set<string>());

  function sichtbar(schluessel: string, liste: string[]): string[] {
    return ganz.has(schluessel) ? liste : liste.slice(0, GRENZE);
  }

  // Geschützte Bestätigung: erst das richtige Kennwort löst aus.
  let kennwort = $state('');
  let falsch = $state(false);
  let prueft = $state(false);

  async function ja(): Promise<void> {
    const schutz = anfrage.kennwort;
    if (!schutz) return antwort(true);
    if (!kennwort || prueft) return;
    prueft = true;
    try {
      falsch = !(await schutz.pruefen(kennwort));
      if (!falsch) antwort(true);
    } finally {
      prueft = false;
    }
  }

  function dateiSymbol(pfad: string): string {
    return pfad.endsWith('.md') ? 'fa-regular fa-file-lines' : pfad.includes('.') ? 'fa-regular fa-file' : 'fa-regular fa-folder';
  }
</script>

{#snippet gekuerzt(schluessel: string, liste: string[], symbol: (eintrag: string) => string)}
  <ul class="liste">
    {#each sichtbar(schluessel, liste) as eintrag, i (`${i}:${eintrag}`)}
      <li><i class={symbol(eintrag)}></i><span>{eintrag}</span></li>
    {/each}
  </ul>
  {#if liste.length > GRENZE && !ganz.has(schluessel)}
    <button class="kt-knopf flach mehr" onclick={() => (ganz = new Set([...ganz, schluessel]))}>{T.dialog.weitere(liste.length - GRENZE)}</button>
  {/if}
{/snippet}

<Dialog titel={anfrage.titel} onschliessen={() => antwort(false)} breite="mittel">
  {#if anfrage.hinweis}<p class="hinweis" role="status"><i class="fa-solid fa-circle-info"></i><span>{anfrage.hinweis}</span></p>{/if}
  <p class="text">{anfrage.text}</p>

  {#if anfrage.bild}
    <!-- Selbst erzeugt aus den Zahlen eines Blatts (handschrift/vorschau.ts), nie Text aus einer Datei. -->
    <div class="bild-und-angaben">
      <figure class="bild" aria-label={anfrage.bild.beschriftung}>{@html anfrage.bild.svg}</figure>
      {#if anfrage.angaben && anfrage.angaben.length > 0}
        <dl class="angaben">
          {#each anfrage.angaben as a (a.name)}
            <dt>{a.name}</dt><dd>{a.wert}</dd>
          {/each}
        </dl>
      {/if}
    </div>
  {:else if anfrage.angaben && anfrage.angaben.length > 0}
    <dl class="angaben">
      {#each anfrage.angaben as a (a.name)}
        <dt>{a.name}</dt><dd>{a.wert}</dd>
      {/each}
    </dl>
  {/if}

  {#if dateien.length > 0}
    <section>
      <h3>{T.dialog.dateien} ({dateien.length})</h3>
      {@render gekuerzt('dateien', dateien, dateiSymbol)}
    </section>
  {/if}

  {#each anfrage.abschnitte ?? [] as abschnitt, i (abschnitt.titel)}
    <section>
      <h3>{abschnitt.titel}{#if abschnitt.eintraege.length > 0}&nbsp;({abschnitt.eintraege.length}){/if}</h3>
      {#if abschnitt.eintraege.length > 0}{@render gekuerzt(`abschnitt-${i}`, abschnitt.eintraege, () => abschnitt.symbol)}{/if}
      {#if abschnitt.zusatz}<p class="zusatz">{abschnitt.zusatz}</p>{/if}
    </section>
  {/each}

  {#if verweise.length > 0}
    <section>
      <h3>{anfrage.verweisArt === 'leer' ? T.dialog.verweiseLeer : T.dialog.verweiseAnpassen} ({verweise.length})</h3>
      <ul class="liste">
        {#each verweise as v (v.pfad)}
          <li><i class="fa-solid fa-link"></i><span>{v.pfad}</span><span class="anzahl">{T.dialog.verweisAnzahl(v.anzahl)}</span></li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if anfrage.fundstellen && anfrage.fundstellen.length > 0}
    <Fundstellen stellen={anfrage.fundstellen} titel={anfrage.fundstellenTitel} />
  {/if}

  {#if anfrage.kennwort}
    <form class="kennwort" onsubmit={(e) => { e.preventDefault(); void ja(); }}>
      <label><span>{anfrage.kennwort.feld}</span>
        <input class="kt-eingabe" type="password" autocomplete="current-password" use:tastatur={'kennung'} bind:value={kennwort}
          oninput={() => (falsch = false)} aria-invalid={falsch} /></label>
      {#if falsch}<p class="falsch" role="alert">{anfrage.kennwort.falsch}</p>{/if}
    </form>
  {/if}

  {#snippet fuss()}
    <button class="kt-knopf" data-anfang="ja" onclick={() => antwort(false)}>{T.dialog.abbrechen}</button>
    <button class="kt-knopf {anfrage.gefahr ? 'gefahr' : 'primaer'}" disabled={!!anfrage.kennwort && (!kennwort || prueft)} onclick={() => void ja()}>{anfrage.knopf}</button>
  {/snippet}
</Dialog>

<style>
  .kennwort { margin-top: var(--kt-abstand-3); display: grid; gap: 6px; max-width: 22rem; }
  .kennwort label { display: grid; gap: 4px; }
  .kennwort label span { font-size: 0.9em; color: var(--kt-text-gedimmt); }
  .falsch { margin: 0; color: var(--kt-gefahr); }
  .text { margin: 0 0 var(--kt-abstand-3); color: var(--kt-text-leiste); }
  section + section, section + :global(section) { margin-top: var(--kt-abstand-3); }
  h3 {
    margin: 0 0 var(--kt-abstand-1);
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--kt-text-gedimmt);
  }
  .liste {
    list-style: none;
    margin: 0;
    padding: var(--kt-abstand-1) var(--kt-abstand-2);
    max-height: 14rem;
    overflow-y: auto;
    border-radius: 4px;
    background: var(--kt-flaeche-leiste);
  }
  li {
    display: flex;
    align-items: baseline;
    gap: var(--kt-abstand-2);
    padding: 0.15rem 0;
    font-size: 0.85rem;
  }
  li i { flex: none; width: 1rem; text-align: center; color: var(--kt-symbol); }
  li span:first-of-type { min-width: 0; overflow-wrap: anywhere; }
  .anzahl { margin-left: auto; flex: none; color: var(--kt-text-gedimmt); font-size: 0.8rem; }
  .mehr { margin-top: var(--kt-abstand-1); }
  .hinweis {
    display: flex;
    align-items: baseline;
    gap: var(--kt-abstand-2);
    margin: 0 0 var(--kt-abstand-3);
    padding: var(--kt-abstand-2) var(--kt-abstand-3);
    border-radius: 4px;
    background: var(--kt-flaeche-leiste);
    font-size: 0.9rem;
  }
  .hinweis i { flex: none; color: var(--kt-symbol); }
  .hinweis span { min-width: 0; overflow-wrap: anywhere; }
  .angaben {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.2rem var(--kt-abstand-3);
    margin: 0 0 var(--kt-abstand-3);
    font-size: 0.85rem;
  }
  .angaben dt { color: var(--kt-text-gedimmt); }
  .bild-und-angaben { display: flex; align-items: flex-start; gap: var(--kt-abstand-3); margin: 0 0 var(--kt-abstand-3); }
  .bild-und-angaben .angaben { flex: 1; min-width: 0; margin: 0; }
  .bild { flex: none; width: min(7.5rem, 32%); margin: 0; }
  .bild > :global(svg) { display: block; width: 100%; height: auto; aspect-ratio: 3 / 4; background: var(--kt-flaeche-inhalt); box-shadow: 0 0 0 1px var(--kt-linie); }
  .angaben dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
  .zusatz { margin: var(--kt-abstand-1) 0 0; color: var(--kt-text-gedimmt); font-size: 0.85rem; }
</style>
