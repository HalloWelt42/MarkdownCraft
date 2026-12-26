<!--
  "Verschieben nach ...": Ziel im Baum wählen (Suche darüber, "Oberste Ebene"), nicht die Seite selbst und
  nicht ihre Unterseiten, keine Handschrift-Notiz (ohne Unterseiten) und kein Heft (Seiten bekommt es nur über seine
  eigenen Handlungen). Die Folgenvorschau nennt mitwandernde Unterseiten, Anhänge und angepasste Links;
  erst der Knopf verschiebt.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import { tastatur } from '../../kern/tastaturart';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { endung, istSeitenDatei } from '../../kern/pfade';
  import { istHandschriftKnoten } from '../../kern/seitenbaum';
  import { T } from '../../texte/huelle';
  import Dialog from '../bausteine/Dialog.svelte';
  import { flach, istNachfahre, knotenAnzeige, unterseitenAnzahl } from '../logik/baum';
  import { bewertung } from '../logik/palette';
  import { dialogSchliessen } from '../zustand/dialoge.svelte';
  import * as aktion from '../dienste/aktionen';

  let { id }: { id: string } = $props();

  const knoten = $derived(arbeitsbereich.knoten(id));
  const elternJetzt = $derived(aktion.elternVon(id));
  let filter = $state('');

  const ziele = $derived(
    flach(arbeitsbereich.zustand.baum).filter(
      ({ knoten: k }) =>
        k.art !== 'datei' && !k.heft && !k.kalender && !k.malerei && !istHandschriftKnoten(k) && k.id !== id && !istNachfahre(arbeitsbereich.zustand.baum, id, k.id)
        && (!filter.trim() || bewertung(k.titel, [], filter) > 0),
    ),
  );

  /** undefined: noch nichts gewählt; null: oberste Ebene. */
  let gewaehlt = $state<string | null | undefined>(undefined);
  const zielTitel = $derived(gewaehlt === null ? T.verschieben.oberste : gewaehlt ? (arbeitsbereich.knoten(gewaehlt)?.titel ?? '') : '');

  const folgen = $derived.by(() => {
    if (gewaehlt === undefined || gewaehlt === elternJetzt || !knoten) return null;
    const f = arbeitsbereich.folgenVerschieben(id, gewaehlt);
    const anhaenge = f.dateien.filter((p) => endung(p) !== '' && !istSeitenDatei(p)).length;
    return { unterseiten: unterseitenAnzahl(knoten), anhaenge, links: f.verweise.length };
  });

  function waehlen(ziel: string | null): void {
    gewaehlt = ziel;
  }

  function ausfuehren(): void {
    const ziel = gewaehlt;
    // Die Kennung kommt aus dem offenen Dialog: nach dem Schließen ist sie nicht mehr zu lesen.
    const seite = id;
    if (ziel === undefined || ziel === elternJetzt) return;
    dialogSchliessen();
    void aktion.verschieben(seite, ziel, undefined, true);
  }
</script>

<Dialog titel={T.verschieben.titel(knoten?.titel ?? '')} onschliessen={dialogSchliessen} breite="schmal">
  <input use:tastatur={'suche'} class="kt-eingabe filter" bind:value={filter} placeholder={T.verschieben.filter} aria-label={T.verschieben.filter} data-anfang="filter" />
  <ul class="ziele">
    {#if !filter.trim()}
      <li>
        <MenueEintrag klasse={['ziel', { aktuell: elternJetzt === null, gewaehlt: gewaehlt === null }]} symbol="fa-solid fa-layer-group" titel={T.verschieben.oberste}
          haken={elternJetzt === null} aria-pressed={gewaehlt === null} onclick={() => waehlen(null)} />
      </li>
    {/if}
    {#each ziele as { knoten: k, ebene } (k.id)}
      <li>
        <MenueEintrag klasse={['ziel', { aktuell: elternJetzt === k.id, gewaehlt: gewaehlt === k.id }]} symbol={k.symbol ? undefined : 'fa-regular fa-file-lines'}
          titel={knotenAnzeige(arbeitsbereich.zustand.baum, k.id) ?? k.titel} haken={elternJetzt === k.id} aria-pressed={gewaehlt === k.id}
          style="padding-left: calc({filter.trim() ? 0 : ebene}rem + var(--kt-abstand-2))" onclick={() => waehlen(k.id)}>
          {#snippet vorn()}{#if k.symbol}<span class="symbol">{k.symbol}</span>{/if}{/snippet}
        </MenueEintrag>
      </li>
    {:else}
      {#if filter.trim()}<li class="leer">{T.verschieben.keine}</li>{/if}
    {/each}
  </ul>

  {#if gewaehlt !== undefined}
    <section class="folgen" aria-live="polite">
      <h3>{T.verschieben.ziel(zielTitel)}</h3>
      {#if gewaehlt === elternJetzt}
        <p>{T.verschieben.hier}</p>
      {:else if folgen}
        <p class="kt-gedimmt">{T.verschieben.folgen}</p>
        <ul class="punkte">
          {#if folgen.unterseiten === 0 && folgen.anhaenge === 0}<li>{T.verschieben.nurSeite}</li>{/if}
          {#if folgen.unterseiten > 0}<li><i class="fa-regular fa-file-lines"></i>{T.verschieben.unterseiten(folgen.unterseiten)}</li>{/if}
          {#if folgen.anhaenge > 0}<li><i class="fa-solid fa-paperclip"></i>{T.verschieben.anhaenge(folgen.anhaenge)}</li>{/if}
          {#if folgen.links > 0}<li><i class="fa-solid fa-link"></i>{T.verschieben.links(folgen.links)}</li>{/if}
        </ul>
      {/if}
    </section>
  {/if}

  {#snippet fuss()}
    <button class="kt-knopf" onclick={dialogSchliessen}>{T.dialog.abbrechen}</button>
    <button class="kt-knopf primaer" disabled={gewaehlt === undefined || gewaehlt === elternJetzt} onclick={ausfuehren}>{T.verschieben.knopf}</button>
  {/snippet}
</Dialog>

<style>
  .filter { margin-bottom: var(--kt-abstand-2); }
  .ziele { list-style: none; margin: 0; padding: 0; }
  /* Ziele sind Menüeinträge (MenueEintrag) mit den Maßen der Liste: etwas größer, Tippziel auch mit Maus. */
  .ziele :global(.ziel) {
    gap: 0 var(--kt-abstand-2);
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: 0 var(--kt-abstand-2);
    font-size: 0.9rem;
  }
  .ziele :global(.ziel.aktuell) { font-weight: 600; }
  .ziele :global(.ziel.gewaehlt) { background: var(--kt-flaeche-aktiv); }
  .ziele :global(.ziel > .rechts) { color: var(--kt-symbol); font-size: inherit; }
  .ziele { max-height: 50vh; overflow-y: auto; }
  .folgen { margin-top: var(--kt-abstand-3); padding: var(--kt-abstand-2) var(--kt-abstand-3); border-radius: 4px; background: var(--kt-flaeche-leiste); font-size: 0.875rem; }
  .folgen h3 { margin: 0 0 var(--kt-abstand-1); font-size: 0.875rem; font-weight: 600; }
  .folgen p { margin: 0 0 var(--kt-abstand-1); }
  .punkte { list-style: none; margin: 0; padding: 0; }
  .punkte li { display: flex; align-items: center; gap: var(--kt-abstand-2); padding: 0.1rem 0; }
  .punkte i { width: 1rem; text-align: center; color: var(--kt-symbol); }
  .leer { padding: var(--kt-abstand-3) var(--kt-abstand-2); color: var(--kt-text-gedimmt); font-size: 0.9rem; }
</style>
