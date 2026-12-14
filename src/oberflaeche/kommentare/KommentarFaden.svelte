<!--
  Ein Faden in der Kommentarspalte: die Stelle (oder "Stelle nicht mehr gefunden"), der erste Kommentar, die
  Antworten, der Erledigt-Vermerk und, solange der Faden gewählt ist, das Feld zum Antworten. Erledigt steht als Taste am
  ersten Kommentar, Bearbeiten und Löschen im Menü jedes Kommentars. Ein Klick auf den Faden wählt ihn und springt zur
  Stelle; die Stelle selbst ist dafür eine Taste, damit es auch mit der Tastatur geht. Adressen, Wiki-Links und
  Kartenkennungen der Pinnwand im Text sind Links; ein Klick darauf öffnet das Ziel und wählt den Faden nicht.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import type { Faden, Kommentar } from '../../kern/kommentare/modell';
  import { T } from '../../texte/huelle';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import { uhrzeitText } from '../logik/text';
  import KommentarEingabe from './KommentarEingabe.svelte';
  import { antworten, bearbeiten, erledigen, fadenWaehlen, loeschen } from './kommentare.svelte';
  import { sprache } from '../../sprachen/sprachen';
  import { kommentarTeile } from '../../kern/kommentare/verweise';
  import { anbindungen } from '../../kern/anbindungen.svelte';
  import { editorKontext } from '../editorKontext';
  import { externOeffnen } from '../dienste/extern';

  interface Props {
    faden: Faden;
    aktiv: boolean;
    /** Der Editor kennt die Seite, findet die Stelle aber nicht. */
    verloren: boolean;
    aenderbar: boolean;
  }

  let { faden, aktiv, verloren, aenderbar }: Props = $props();

  const wurzel = $derived(faden.wurzel);
  const anker = $derived(wurzel?.anker);
  const erledigt = $derived(wurzel?.erledigt);
  const alle = $derived<Kommentar[]>(wurzel ? [wurzel, ...faden.antworten] : faden.antworten);

  /** Kommentar, der gerade bearbeitet wird. */
  let bearbeitet = $state<string | null>(null);
  let menue = $state<{ id: string; anker: HTMLElement } | null>(null);

  /** Adresse der Pinnwand, wenn sie angebunden ist; sonst bleiben Kartenkennungen Text. */
  const pinnwand = $derived.by(() => {
    const a = anbindungen.nach('pinnwand');
    return a?.eingerichtet && a.adresse ? a.adresse : undefined;
  });

  function extern(e: MouseEvent, adresse: string): void {
    e.preventDefault();
    e.stopPropagation();
    externOeffnen(adresse);
  }

  function wiki(e: MouseEvent, ziel: string): void {
    e.preventDefault();
    e.stopPropagation();
    // Wie ein Wiki-Link im Text: Begriffe, Titel, Pfade; ein fehlendes Ziel meldet der Editor.
    editorKontext.linkOeffnen(ziel);
  }

  function zeit(iso: string): string {
    const t = Date.parse(iso);
    return Number.isNaN(t) ? '' : uhrzeitText(t);
  }

  function voll(iso: string): string {
    const t = Date.parse(iso);
    return Number.isNaN(t) ? iso : new Date(t).toLocaleString(sprache(), { dateStyle: 'long', timeStyle: 'short' });
  }

  function waehlen(): void {
    if (!aktiv) fadenWaehlen(faden.id);
  }

  /** Schließt das Menü und handelt am Kommentar, zu dem es gehörte. */
  function menueTun(handlung: (id: string) => unknown): void {
    const id = menue?.id;
    menue = null;
    if (id) void handlung(id);
  }
</script>

<!-- Klick irgendwo auf den Faden wählt ihn; mit der Tastatur geht das über die Stelle oben. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<article class="faden" class:aktiv class:erledigt={!!erledigt} data-faden={faden.id} aria-current={aktiv ? 'true' : undefined} onclick={waehlen}>
  {#if anker}
    <button class="stelle" class:verloren onclick={(e) => { e.stopPropagation(); fadenWaehlen(faden.id); }}>
      {#if verloren}
        <span class="verloren-hinweis" title={T.kommentare.verlorenText}><i class="fa-solid fa-link-slash"></i>{T.kommentare.verloren}</span>
      {/if}
      <span class="zitat">{anker.zitat}</span>
    </button>
  {:else if !wurzel}
    <p class="ohne-anfang">{T.kommentare.ohneAnfang}</p>
  {/if}

  {#each alle as k (k.id)}
    <div class="kommentar" class:antwort={!!k.zu}>
      <div class="kopf">
        <span class="autor">{k.autor}</span>
        <time datetime={k.erstellt} title={voll(k.erstellt)}>{zeit(k.erstellt)}</time>
        {#if k.geaendert}<span class="bearbeitet" title={voll(k.geaendert)}>{T.kommentare.bearbeitet}</span>{/if}
        {#if aenderbar}
          <span class="tasten">
            {#if k === wurzel}
              <button
                class="kt-symbolknopf"
                class:aktiv={!!erledigt}
                aria-pressed={!!erledigt}
                title={erledigt ? T.kommentare.wiederOeffnen : T.kommentare.erledigt}
                aria-label={erledigt ? T.kommentare.wiederOeffnen : T.kommentare.erledigt}
                onclick={(e) => { e.stopPropagation(); void erledigen(k.id, !erledigt); }}
              ><i class={erledigt ? 'fa-solid fa-circle-check' : 'fa-regular fa-circle-check'}></i></button>
            {/if}
            <button
              class="kt-symbolknopf"
              title={T.kommentare.mehr}
              aria-label={T.kommentare.mehr}
              aria-haspopup="menu"
              aria-expanded={menue?.id === k.id}
              onclick={(e) => { e.stopPropagation(); menue = menue?.id === k.id ? null : { id: k.id, anker: e.currentTarget }; }}
            ><i class="fa-solid fa-ellipsis"></i></button>
          </span>
        {/if}
      </div>
      {#if bearbeitet === k.id}
        <KommentarEingabe
          wert={k.text}
          platzhalter={T.kommentare.platzhalter}
          beschriftung={T.kommentare.bearbeiten}
          autofokus
          onspeichern={(text) => { bearbeitet = null; void bearbeiten(k.id, text); }}
          onabbrechen={() => (bearbeitet = null)}
        />
      {:else}
        <p class="text">{#each kommentarTeile(k.text, pinnwand) as t, i (i)}{#if t.art === 'text'}{t.text}{:else if t.art === 'wiki'}<a class="verweis" href={'#'} onclick={(e) => wiki(e, t.ziel)}>{t.text}</a>{:else}<a class="verweis" href={t.adresse} target="_blank" rel="noopener noreferrer" onclick={(e) => extern(e, t.adresse)}>{t.text}</a>{/if}{/each}</p>
      {/if}
    </div>
  {/each}

  {#if erledigt}
    <p class="vermerk"><i class="fa-solid fa-check"></i>{T.kommentare.erledigtVon(erledigt.von)}</p>
  {/if}

  {#if aktiv && aenderbar && !erledigt && wurzel}
    <div class="antworten">
      <KommentarEingabe kompakt platzhalter={T.kommentare.antwortPlatzhalter} beschriftung={T.kommentare.antworten}
        onspeichern={(text) => void antworten(faden.id, text)} />
    </div>
  {/if}
</article>

{#if menue}
  <Schwebend anker={menue.anker} onschliessen={() => (menue = null)} lage="unten-rechts" beschriftung={T.kommentare.mehr}>
    <MenueEintrag symbol="fa-solid fa-pen" titel={T.kommentare.bearbeiten} role="menuitem" onclick={() => menueTun((id) => { bearbeitet = id; fadenWaehlen(faden.id); })} />
    <MenueEintrag klasse="gefahr" symbol="fa-regular fa-trash-can" titel={T.kommentare.loeschen} role="menuitem" onclick={() => menueTun(loeschen)} />
  </Schwebend>
{/if}

<style>
  .faden {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-2);
    padding: var(--kt-abstand-2) var(--kt-abstand-3) var(--kt-abstand-3);
    border-bottom: 1px solid var(--kt-linie);
    cursor: default;
  }
  .faden.aktiv { background: var(--kt-flaeche-inhalt); }
  .faden.erledigt:not(.aktiv) { opacity: 0.75; }
  .stelle {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--kt-abstand-1);
    width: 100%;
    min-height: var(--kt-tippziel);
    padding: var(--kt-abstand-1) var(--kt-abstand-2);
    border: 0;
    border-radius: 2px;
    background: var(--kt-kommentar);
    color: var(--kt-text);
    text-align: left;
    font-size: 0.8rem;
  }
  .stelle:hover, .stelle:focus-visible, .aktiv .stelle { background: var(--kt-kommentar-aktiv); }
  .stelle.verloren { background: var(--kt-flaeche-hover); color: var(--kt-text-gedimmt); }
  .zitat {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
    white-space: pre-line;
  }
  .verloren .zitat { text-decoration: line-through; }
  .verloren-hinweis { display: inline-flex; align-items: center; gap: var(--kt-abstand-1); font-weight: 600; color: var(--kt-text); }
  .ohne-anfang { margin: 0; color: var(--kt-text-gedimmt); font-size: 0.8rem; font-style: italic; }
  .kommentar { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .kommentar.antwort { padding-left: var(--kt-abstand-3); border-left: 2px solid var(--kt-linie); }
  .kopf {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    column-gap: var(--kt-abstand-2);
    min-height: var(--kt-knopf);
    font-size: 0.8rem;
    color: var(--kt-text-gedimmt);
  }
  .autor { font-weight: 600; color: var(--kt-text); overflow-wrap: anywhere; }
  .bearbeitet { font-style: italic; }
  .tasten { display: inline-flex; margin-left: auto; }
  .text { margin: 0; font-size: 0.875rem; white-space: pre-wrap; overflow-wrap: anywhere; }
  .verweis { color: inherit; text-decoration: underline; text-decoration-color: var(--kt-unterkante); text-decoration-thickness: 1px; text-underline-offset: 0.2em; }
  .verweis:hover { text-decoration-color: var(--kt-text); }
  .vermerk { display: flex; align-items: center; gap: var(--kt-abstand-2); margin: 0; font-size: 0.8rem; color: var(--kt-text-gedimmt); }
  .antworten { padding-top: var(--kt-abstand-1); }
</style>
