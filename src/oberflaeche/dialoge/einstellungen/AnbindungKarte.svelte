<!--
  Einrichtungskarte einer Anbindung: Symbol, Name, Zweck, Lampe, Adresse (nur lesend), letzte Prüfung,
  Meldung in Klartext und "Prüfen". Eingerichtet wird im Sync-Dienst; Schlüssel nennt die Oberfläche nie.
-->
<script lang="ts">
  import type { AnbindungZustand } from '../../../kern/anbindungen.svelte';
  import { ANBINDUNG_TEXTE as T } from '../../../texte/kern';
  import ZustandsLampe from '../../bausteine/ZustandsLampe.svelte';
  import { anbindungSymbol, kartenLampe, pruefZeit } from './anbindungen';

  let {
    anbindung,
    getrennt,
    prueft,
    onpruefen,
  }: { anbindung: AnbindungZustand; getrennt: boolean; prueft: boolean; onpruefen: () => void } = $props();

  const lampe = $derived(kartenLampe(anbindung, getrennt));
  const zeit = $derived(pruefZeit(anbindung.letztePruefung));
  const meldung = $derived(getrennt ? T.dienstGetrennt : anbindung.meldung);
  // Ohne Einrichtung im Dienst ändert Prüfen nichts; ohne Verbindung baut es sie neu auf.
  const pruefbar = $derived(!prueft && (getrennt || anbindung.eingerichtet));
</script>

<article class="karte" aria-labelledby="anbindung-{anbindung.id}">
  <div class="kopf">
    <i class="symbol {anbindungSymbol(anbindung.id)}" aria-hidden="true"></i>
    <div class="name">
      <span class="titel" id="anbindung-{anbindung.id}">{anbindung.name}</span>
      {#if T.zweck[anbindung.id]}<span class="zweck">{T.zweck[anbindung.id]}</span>{/if}
    </div>
    <ZustandsLampe farbe={lampe} text={T.lampe[lampe]} />
    <button class="kt-knopf flach" disabled={!pruefbar} onclick={onpruefen}>
      <i class="fa-solid fa-rotate" class:fa-spin={prueft} aria-hidden="true"></i>{prueft ? T.prueft : T.pruefen}
    </button>
  </div>
  {#if anbindung.extern}
    <p class="extern" title={T.externHinweis}><i class="fa-solid fa-globe" aria-hidden="true"></i><span>{T.extern}</span></p>
  {/if}
  <dl class="angaben">
    <dt>{T.adresse}</dt>
    <dd class="adresse" class:leer={!anbindung.adresse}>{anbindung.adresse || (anbindung.extern ? T.jedeAdresse : T.ohneAdresse)}</dd>
    <dt>{T.geprueft}</dt>
    <dd>{zeit ?? T.nieGeprueft}</dd>
  </dl>
  {#if meldung}<p class="meldung">{meldung}</p>{/if}
</article>

<style>
  .karte {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-2);
    padding: var(--kt-abstand-3) 0;
    border-bottom: 1px solid var(--kt-linie);
  }
  .kopf {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--kt-abstand-2) var(--kt-abstand-3);
  }
  .symbol { width: 1.25rem; text-align: center; color: var(--kt-symbol); }
  .name {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    flex: 1 1 12rem;
    min-width: 0;
  }
  .titel { font-weight: 500; }
  .zweck, .angaben, .meldung { color: var(--kt-text-gedimmt); font-size: 0.85rem; }
  .angaben {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--kt-abstand-1) var(--kt-abstand-3);
    margin: 0 0 0 calc(1.25rem + var(--kt-abstand-3));
  }
  .angaben dd { margin: 0; min-width: 0; }
  .adresse { font-family: var(--kt-schrift-code); overflow-wrap: anywhere; }
  .adresse.leer { font-family: inherit; }
  /* Meldungen nennen Einstellungen wie MARKDOWNCRAFT_KIZENTRALE_ADRESSE: lange Namen brechen um, statt überzustehen. */
  .meldung { margin: 0 0 0 calc(1.25rem + var(--kt-abstand-3)); color: var(--kt-text); overflow-wrap: anywhere; }
  .extern {
    display: inline-flex;
    align-items: baseline;
    gap: var(--kt-abstand-2);
    margin: 0 0 0 calc(1.25rem + var(--kt-abstand-3));
    color: var(--kt-text-gedimmt);
    font-size: 0.85rem;
  }
  .extern i { color: var(--kt-symbol); }
</style>
