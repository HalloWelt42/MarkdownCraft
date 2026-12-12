<!--
  Eine Zeile der Karte "Eigenschaften": Symbol der Art und Name, daneben der Wert. Bearbeitbar je nach Art
  als Feld, Schalter oder Liste; in der Ansicht Lesen nur zu sehen. Werte, die nur der Quelltext ändern kann (Objekte,
  mehrzeilige Werte, Anker), stehen wörtlich da, mit dem Hinweis und dem Weg in den Quelltext.
-->
<script lang="ts">
  import { T } from '../../../texte/huelle';
  import type { Eigenschaft, Wert } from '../../../markdown/eigenschaften';
  import { ART_SYMBOL, datumAnzeigen, eingabeFehlerText, linkAnzeigen, wertAusEingabe } from '../../logik/eigenschaften';
  import { editorKontext } from '../../editorKontext';
  import { verlaufTaste } from './verlauf';
  import WertFeld from './WertFeld.svelte';
  import WertListe from './WertListe.svelte';

  let {
    eigenschaft,
    bearbeitbar,
    onsetzen,
    onentfernen,
    onquelltext,
  }: {
    eigenschaft: Eigenschaft;
    bearbeitbar: boolean;
    onsetzen: (wert: Wert) => void;
    onentfernen: () => void;
    /** Wechsel in den Quelltext; fehlt, wo es ihn nicht gibt. */
    onquelltext?: () => void;
  } = $props();

  const name = $derived(eigenschaft.schluessel);
  const wert = $derived(eigenschaft.wert);
  const titel = $derived(wert.art === 'roh' ? T.eigenschaften.roh[wert.grund] : T.eigenschaften.arten[wert.art]);

  /** Übernimmt eine Eingabe in ein Feld der Art; liefert die Meldung, wenn sie so nicht geht. */
  function eingabeUebernehmen(art: Wert['art'], text: string): string | null {
    const neu = wertAusEingabe({ art, text, an: false });
    if ('fehler' in neu) return eingabeFehlerText(neu.fehler, text);
    onsetzen(neu);
    return null;
  }

  function linkKlick(e: MouseEvent, adresse: string): void {
    e.preventDefault();
    editorKontext.linkOeffnen(adresse);
  }
</script>

<div class="eintrag">
  <dt>
    <i class="symbol {ART_SYMBOL[wert.art]}" title={titel} aria-hidden="true"></i>
    <span class="name">{name}</span>
  </dt>
  <dd class:roh={wert.art === 'roh'}>
    {#if wert.art === 'roh'}
      <span class="rohtext">{wert.text}</span>
      {#if bearbeitbar}
        <span class="hinweis">
          <span>{T.eigenschaften.nurQuelltext(T.eigenschaften.roh[wert.grund])}</span>
          {#if onquelltext}
            <button class="kt-knopf flach quelltext" onkeydown={verlaufTaste} onclick={onquelltext}><i class="fa-solid fa-code" aria-hidden="true"></i>{T.eigenschaften.imQuelltext}</button>
          {/if}
        </span>
      {/if}
    {:else if wert.art === 'liste'}
      <WertListe eintraege={wert.eintraege} {name} {bearbeitbar} onsetzen={(eintraege) => onsetzen({ art: 'liste', eintraege })} />
    {:else if wert.art === 'janein'}
      {#if bearbeitbar}
        {@const an = wert.an}
        <button class="schalter" role="switch" aria-checked={an} aria-label={T.eigenschaften.wertVon(name)}
          onkeydown={verlaufTaste} onclick={() => onsetzen({ art: 'janein', an: !an })}>
          <i class={an ? 'fa-solid fa-square-check' : 'fa-regular fa-square'} aria-hidden="true"></i>{an ? T.eigenschaften.ja : T.eigenschaften.nein}
        </button>
      {:else}
        <span class="anzeige schalter-anzeige"><i class={wert.an ? 'fa-solid fa-square-check' : 'fa-regular fa-square'} aria-hidden="true"></i>{wert.an ? T.eigenschaften.ja : T.eigenschaften.nein}</span>
      {/if}
    {:else if bearbeitbar}
      <WertFeld art={wert.art} wert={wert.text} {name} onuebernehmen={(text) => eingabeUebernehmen(wert.art, text)} />
    {:else if wert.text === ''}
      <span class="anzeige leer">{T.eigenschaften.leer}</span>
    {:else if wert.art === 'link'}
      <a class="anzeige link" href={wert.text} onclick={(e) => linkKlick(e, wert.text)}>{linkAnzeigen(wert.text)}</a>
    {:else if wert.art === 'datum'}
      <span class="anzeige">{datumAnzeigen(wert.text)}</span>
    {:else}
      <span class="anzeige" class:zahl={wert.art === 'zahl'}>{wert.text}</span>
    {/if}
    {#if bearbeitbar && wert.art !== 'roh'}
      <button class="kt-symbolknopf weg kt-nebenwerkzeug" title={T.eigenschaften.entfernen(name)} aria-label={T.eigenschaften.entfernen(name)}
        onkeydown={verlaufTaste} onclick={onentfernen}><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
    {/if}
  </dd>
</div>

<style>
  .eintrag { display: contents; }
  /* Der Name steht auf der ersten Zeile des Werts, auch wenn der Wert umbricht (Liste, Rohtext). */
  dt {
    align-self: start;
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    min-width: 0;
    min-height: var(--eig-zeile);
    padding-left: var(--kt-abstand-2);
    color: var(--kt-text-gedimmt);
  }
  .symbol { flex: none; width: 1rem; text-align: center; color: var(--kt-symbol); font-size: 0.75rem; }
  .name { min-width: 0; overflow-wrap: anywhere; }
  dd {
    display: flex;
    align-items: flex-start;
    gap: var(--kt-abstand-1);
    min-width: 0;
    min-height: var(--eig-zeile);
    margin: 0;
  }
  dd.roh { flex-direction: column; align-items: stretch; gap: 0; }
  .anzeige {
    display: block;
    min-width: 0;
    padding: max(0px, calc((var(--eig-zeile) - 1.45em) / 2)) var(--kt-abstand-2);
    line-height: 1.45;
    overflow-wrap: anywhere;
  }
  .anzeige.zahl { font-variant-numeric: tabular-nums; }
  .anzeige.leer { color: var(--kt-platzhalter); }
  /* Wie ein Link im Text: Linkfarbe mit ruhiger Unterkante, beim Überfahren in Textfarbe. */
  .link {
    color: var(--kt-link);
    text-decoration-line: underline;
    text-decoration-color: var(--kt-linie-stark);
    text-decoration-thickness: 1px;
    text-underline-offset: 0.2em;
  }
  .link:hover, .link:focus-visible { text-decoration-color: var(--kt-text); }
  .schalter, .schalter-anzeige {
    display: inline-flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    min-height: var(--eig-zeile);
    padding: 0 var(--kt-abstand-2);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text);
    font-size: inherit;
  }
  .schalter > i, .schalter-anzeige > i { color: var(--kt-symbol); }
  .schalter[aria-checked='true'] > i, .schalter-anzeige > .fa-square-check { color: var(--kt-akzent); }
  .schalter:hover, .schalter:focus-visible { background: var(--kt-flaeche-hover); }
  .rohtext {
    padding: max(0px, calc((var(--eig-zeile) - 1.45em) / 2)) var(--kt-abstand-2);
    font-family: var(--kt-schrift-code);
    font-size: 0.8rem;
    line-height: 1.45;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    color: var(--kt-text);
  }
  .hinweis {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--kt-abstand-2);
    padding: 0 var(--kt-abstand-2);
    color: var(--kt-text-gedimmt);
    font-size: 0.8rem;
  }
  .quelltext { min-height: max(1.5rem, var(--kt-tippziel)); padding: 0 var(--kt-abstand-2); font-size: 0.8rem; }
  .weg {
    margin-left: auto;
    width: var(--eig-zeile);
    min-width: var(--eig-zeile);
    height: var(--eig-zeile);
    min-height: var(--eig-zeile);
    font-size: 0.75rem;
  }
</style>
