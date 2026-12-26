<!--
  Notizkalender gestalten (Entwurf Kalender 01): Aufbau, Feiertage nach Bundesland, Seiten für Jahr, Monat,
  Gewohnheiten und Rückblick, Notizseiten am Ende, Schulferien und Umschlag. Kalender entstehen von selbst, je Jahr
  einer; hier werden sie nur gestaltet. Das Jahr bleibt, wie es ist. Den Beginn (Januar oder Schuljahr) gibt
  es zu wählen, solange der Kalender leer ist, denn die Seiten hängen daran. Einträge und Handschrift bleiben erhalten.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { AUFBAUTEN, NOTIZPAPIERE, UMSCHLAG_FARBEN, jahrName, kalenderNeu, type KalenderAngaben, type KalenderWahl } from '../../kalender/angaben';
  import { LAENDER } from '../../kalender/feiertage';
  import { doppelseiten } from '../../kalender/seiten';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { T } from '../../texte/huelle';
  import { farbWert } from '../../uebersicht/umschlag';
  import Dialog from '../bausteine/Dialog.svelte';
  import Schalter from '../bausteine/Schalter.svelte';
  import { DIENSTE_ANGEBOTEN, ferienHolen } from './handlungen';
  import { kalenderAendern } from './kalender.svelte';

  interface Props {
    ordner: string;
    angaben: KalenderAngaben;
    onschliessen: () => void;
  }

  let { ordner, angaben, onschliessen }: Props = $props();

  const N = T.kalender.neu;
  const NOTIZSEITEN = [0, 12, 24, 48];
  const vorher = untrack(() => angaben);
  let wahl = $state<KalenderWahl>((({ fassung: _f, eintraege: _e, fremd: _x, ...w }) => w)($state.snapshot(vorher) as KalenderAngaben));
  let laeuft = $state(false);

  /** Der Beginn lässt sich nur wählen, solange es keine Einträge und keine beschriebenen Seiten gibt. */
  const beginnFrei = untrack(() => !Object.keys(vorher.eintraege).length && !arbeitsbereich.knoten(ordner)?.kinder.length);
  const seiten = $derived(doppelseiten(kalenderNeu(wahl)).length * 2);

  async function uebernehmen(): Promise<void> {
    laeuft = true;
    try {
      const w = $state.snapshot(wahl) as KalenderWahl;
      const ok = await kalenderAendern(ordner, (k) => ({ ...k, ...w, jahr: k.jahr, beginn: beginnFrei ? w.beginn : k.beginn }));
      if (ok) onschliessen();
      if (ok && w.schulferien && !vorher.schulferien && w.land !== 'bund') void ferienHolen(ordner);
    } finally {
      laeuft = false;
    }
  }
</script>

<Dialog titel={N.gestalten} {onschliessen} breite="breit">
  <div class="neu">
    <div class="probe">
      <div class="buch" style:--farbe={farbWert(wahl.umschlag)}>
        <i class="fa-solid fa-calendar-days" aria-hidden="true"></i>
        <span class="titel">{jahrName(wahl)}</span>
        <span class="band" aria-hidden="true"></span>
      </div>
      <span class="leise">{N.seitenAngabe(seiten)}</span>
    </div>
    <div class="felder">
      <div class="paar">
        <div>
          <h3>{N.jahr}</h3>
          <div class="jahr"><span class="zahl">{jahrName(wahl)}</span></div>
        </div>
        <label><h3>{N.beginn}</h3>
          <select class="feld" bind:value={wahl.beginn} disabled={!beginnFrei}>
            <option value="januar">{N.beginne.januar}</option>
            <option value="august">{N.beginne.august}</option>
          </select></label>
      </div>

      <h3>{N.aufbau}</h3>
      <div class="aufbauten" role="radiogroup" aria-label={N.aufbau}>
        {#each AUFBAUTEN as a (a)}
          <button role="radio" aria-checked={wahl.aufbau === a} class:an={wahl.aufbau === a} onclick={() => (wahl.aufbau = a)}>{N.aufbauten[a]}</button>
        {/each}
      </div>
      {#if wahl.aufbau !== vorher.aufbau}<p class="hinweis">{N.aufbauGeaendert}</p>{/if}

      <div class="paar">
        <label><h3>{N.feiertage}</h3>
          <select class="feld" bind:value={wahl.land}>
            {#each LAENDER as l (l)}<option value={l}>{T.kalender.laender[l]}</option>{/each}
          </select></label>
        <div class="paar">
          <label><h3>{N.notizseiten}</h3>
            <select class="feld" bind:value={wahl.notizseiten}>
              {#each NOTIZSEITEN as n (n)}<option value={n}>{n ? N.seiten(n) : N.keineNotizen}</option>{/each}
            </select></label>
          <label><h3>{N.notizpapier}</h3>
            <select class="feld" bind:value={wahl.notizpapier} disabled={!wahl.notizseiten}>
              {#each NOTIZPAPIERE as p (p)}<option value={p}>{N.notizpapiere[p]}</option>{/each}
            </select></label>
        </div>
      </div>

      <div class="schalter">
        {#snippet zeile(text: string, an: boolean, setzen: (an: boolean) => void, gesperrt = false)}
          <div class="zeile" class:gesperrt><span>{text}</span><Schalter {an} beschriftung={text} onwechsel={(x) => !gesperrt && setzen(x)} /></div>
        {/snippet}
        {@render zeile(N.jahresuebersicht, wahl.jahresuebersicht, (x) => (wahl.jahresuebersicht = x))}
        {@render zeile(N.monatsseiten, wahl.aufbau === 'monat' || wahl.monatsseiten, (x) => (wahl.monatsseiten = x), wahl.aufbau === 'monat')}
        {@render zeile(N.gewohnheiten, wahl.gewohnheiten, (x) => (wahl.gewohnheiten = x))}
        {@render zeile(N.rueckblick, wahl.rueckblick, (x) => (wahl.rueckblick = x), wahl.aufbau !== 'woche')}
        {#if DIENSTE_ANGEBOTEN}{@render zeile(N.schulferien, wahl.schulferien, (x) => (wahl.schulferien = x), wahl.land === 'bund')}{/if}
      </div>
      {#if DIENSTE_ANGEBOTEN && wahl.schulferien && wahl.land !== 'bund'}<p class="hinweis">{T.kalender.ferien.quelle}</p>{/if}

      <h3>{N.umschlag}</h3>
      <div class="farben" role="radiogroup" aria-label={N.umschlag}>
        {#each UMSCHLAG_FARBEN as f (f)}
          <button role="radio" aria-checked={wahl.umschlag === f} title={N.umschlaege[f]} aria-label={N.umschlaege[f]} style:background={farbWert(f)}
            onclick={() => (wahl.umschlag = f)}>{#if wahl.umschlag === f}<i class="fa-solid fa-check"></i>{/if}</button>
        {/each}
      </div>
    </div>
  </div>
  {#snippet fuss()}
    <span class="luecke"></span>
    <button class="kt-knopf" onclick={onschliessen}>{N.abbrechen}</button>
    <button class="kt-knopf primaer" disabled={laeuft} onclick={() => void uebernehmen()}>{N.uebernehmen}</button>
  {/snippet}
</Dialog>

<style>
  .neu { display: grid; grid-template-columns: 200px minmax(0, 1fr); }
  .probe { background: var(--kt-flaeche-leiste); padding: 22px; display: flex; flex-direction: column; gap: 12px; align-items: center; border-radius: 4px; }
  .buch {
    position: relative; width: 120px; aspect-ratio: 148 / 210; border-radius: 3px 8px 8px 3px; background: var(--farbe); color: #fff;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px;
    box-shadow: inset 6px 0 0 color-mix(in srgb, #000 22%, transparent), 0 4px 12px color-mix(in srgb, #000 18%, transparent);
  }
  .buch i { font-size: 1.8em; opacity: 0.9; }
  .buch .titel { font-weight: 600; font-size: 1.05em; }
  .band { position: absolute; right: 18px; bottom: -10px; width: 8px; height: 26px; background: var(--kt-farbe-rot); border-radius: 0 0 2px 2px; }
  .leise { color: var(--kt-text-gedimmt); font-size: 0.88em; text-align: center; }
  .felder { padding: 0 0 0 18px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  h3 { font-size: 0.82em; font-weight: 600; color: var(--kt-text-gedimmt); margin: 12px 0 6px; }
  label { display: block; min-width: 0; }
  .feld { height: max(34px, var(--kt-tippziel)); border-radius: 4px; background: var(--kt-flaeche-hover); border: 0; padding: 0 10px; outline: none; width: 100%; color: var(--kt-text); font: inherit; }
  select.feld { appearance: auto; }
  .paar { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; align-items: end; }
  .jahr { display: flex; align-items: center; gap: 4px; }
  .jahr .zahl { flex: 1; text-align: center; font-size: 1.25em; font-weight: 600; }
  .hinweis { color: var(--kt-text-gedimmt); font-size: 0.88em; margin: 6px 0 0; }
  .aufbauten { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
  .aufbauten button {
    min-height: max(34px, var(--kt-tippziel)); padding: 6px; border: 0; border-radius: 5px; background: var(--kt-flaeche-hover);
    color: var(--kt-text-gedimmt); font: inherit; min-width: 0; overflow-wrap: anywhere;
  }
  .aufbauten button.an { background: var(--kt-akzent-flaeche); color: var(--kt-text); font-weight: 500; }
  .schalter { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 16px; margin-top: 12px; }
  .zeile { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: max(34px, var(--kt-tippziel)); }
  .zeile.gesperrt { opacity: 0.45; }
  .farben { display: flex; gap: 6px; flex-wrap: wrap; }
  .farben button { width: max(34px, var(--kt-tippziel)); height: max(34px, var(--kt-tippziel)); border: 0; border-radius: 5px; color: #fff; }
  .luecke { flex: 1; }
  @media (max-width: 52rem) {
    .neu { grid-template-columns: minmax(0, 1fr); }
    .probe { flex-direction: row; justify-content: center; padding: 14px; }
    .buch { width: 70px; }
    .felder { padding: 14px 0 0; }
    .aufbauten, .schalter { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
</style>
