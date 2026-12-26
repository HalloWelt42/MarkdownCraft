<!--
  Ein Begriff in der Liste: Name, Ziel, Varianten, Beschreibung, gleichnamige Begriffe anderer Mappen,
  Verwendungen (aufklappbar) und Aktionen.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import type { Begriff } from '../../kern/vertrag';
  import { T } from '../../texte/huelle';
  import { weiterleitungsZiel, zielArt } from '../logik/begriffe';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import * as aktion from '../dienste/aktionen';
  import { begriffeDienst, begriffeStand } from '../dienste/begriffe.svelte';

  interface Props {
    begriff: Begriff;
    schreibbar: boolean;
    /** Es gibt weitere Begriffe (sonst hat Zusammenlegen kein Ziel). */
    zusammenlegbar: boolean;
    /** Es gibt Mappen im Bereich (sonst hat "Andere Mappe" kein Ziel). */
    mitMappen: boolean;
    /** Mappen mit einem gleichnamigen Begriff, zum Anzeigen; leer: keine. */
    auchIn: string;
    onaendern: (modus: 'umbenennen' | 'umlenken' | 'zusammenlegen' | 'mappe') => void;
    onentfernen: () => void;
  }

  let { begriff, schreibbar, zusammenlegbar, mitMappen, auchIn, onaendern, onentfernen }: Props = $props();

  let offen = $state(false);
  let menueOffen = $state(false);
  let menueKnopf = $state<HTMLButtonElement | null>(null);

  const art = $derived(zielArt(begriff.ziel));
  const aufgeloest = $derived.by(() => {
    void begriffeStand.n;
    // Von der Mappe des Begriffs aus: Weiterleitungen finden dort ihre Begriffe.
    return begriffeDienst.begriffZiel(begriff);
  });
  const stellen = $derived.by(() => {
    void begriffeStand.n;
    return begriffeDienst.verwendungen(begriff);
  });
  const anzahl = $derived(stellen.reduce((n, s) => n + s.anzahl, 0));
  const zielText = $derived(art === 'weiterleitung' ? T.begriffe.zielWeiterleitung(weiterleitungsZiel(begriff.ziel)) : begriff.ziel);
  const SYMBOL = { seite: 'fa-regular fa-file-lines', extern: 'fa-solid fa-arrow-up-right-from-square', weiterleitung: 'fa-solid fa-share' } as const;

  function tun(handlung: () => void): void {
    menueOffen = false;
    handlung();
  }
</script>

<li class="begriff">
  <div class="kopf">
    <strong class="name">{begriff.name}</strong>
    <button class="ziel" class:fehlt={aufgeloest.art === 'fehlt'} title={aufgeloest.art === 'fehlt' ? T.begriffe.zielFehlt : T.begriffe.zielOeffnen}
      disabled={aufgeloest.art === 'fehlt'} onclick={() => aktion.linkZielOeffnen(aufgeloest)}>
      <i class={aufgeloest.art === 'fehlt' ? 'fa-solid fa-link-slash' : SYMBOL[art]}></i><span>{zielText}</span>
    </button>
    <button class="anzahl" aria-expanded={offen} disabled={anzahl === 0}
      title={offen ? T.begriffe.stellenVerbergen : T.begriffe.stellenZeigen} onclick={() => (offen = !offen)}>
      {T.begriffe.verwendungen(anzahl)}
    </button>
    {#if schreibbar}
      <button bind:this={menueKnopf} class="kt-symbolknopf" title={T.begriffe.menue} aria-label={T.begriffe.menue} aria-haspopup="menu"
        aria-expanded={menueOffen} onclick={() => (menueOffen = !menueOffen)}>
        <i class="fa-solid fa-ellipsis"></i>
      </button>
    {/if}
  </div>
  {#if begriff.varianten.length > 0 || begriff.beschreibung || auchIn}
    <div class="mehr">
      {#if begriff.varianten.length > 0}
        <span class="varianten" aria-label={T.begriffe.varianten}>
          {#each begriff.varianten as v (v)}<span class="variante">{v}</span>{/each}
        </span>
      {/if}
      {#if begriff.beschreibung}<span class="beschreibung">{begriff.beschreibung}</span>{/if}
      {#if auchIn}<span class="auchin"><i class="fa-regular fa-clone" aria-hidden="true"></i>{T.begriffe.auchIn(auchIn)}</span>{/if}
    </div>
  {/if}
  {#if offen && stellen.length > 0}
    <ul class="stellen">
      {#each stellen as s (s.pfad)}
        <li>
          <button onclick={() => aktion.seiteOeffnen(s.pfad)}>
            <span class="titel">{s.titel}</span>
            <span class="ausschnitt">{s.ausschnitt}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</li>

{#if menueOffen}
  <Schwebend anker={menueKnopf} onschliessen={() => (menueOffen = false)} lage="unten-rechts" beschriftung={T.begriffe.menue}>
    <MenueEintrag symbol="fa-solid fa-pen" titel={T.begriffe.umbenennen} role="menuitem" onclick={() => tun(() => onaendern('umbenennen'))} />
    <MenueEintrag symbol="fa-solid fa-share" titel={T.begriffe.umlenken} role="menuitem" onclick={() => tun(() => onaendern('umlenken'))} />
    {#if zusammenlegbar}
      <MenueEintrag symbol="fa-solid fa-code-merge" titel={T.begriffe.zusammenlegen} role="menuitem" onclick={() => tun(() => onaendern('zusammenlegen'))} />
    {/if}
    {#if mitMappen}
      <MenueEintrag symbol="fa-regular fa-folder-open" titel={T.begriffe.andereMappe} role="menuitem" onclick={() => tun(() => onaendern('mappe'))} />
    {/if}
    <hr class="kt-trenner" />
    <MenueEintrag klasse="gefahr" symbol="fa-regular fa-trash-can" titel={T.begriffe.entfernen} role="menuitem" onclick={() => tun(onentfernen)} />
  </Schwebend>
{/if}

<style>
  .begriff {
    padding: var(--kt-abstand-2) 0;
    border-bottom: 1px solid var(--kt-linie);
  }
  .kopf {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--kt-abstand-1) var(--kt-abstand-3);
    min-width: 0;
  }
  .name { font-weight: 600; overflow-wrap: anywhere; }
  .ziel, .anzahl, .stellen button {
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text-gedimmt);
    font-size: 0.85rem;
  }
  .ziel {
    display: inline-flex;
    align-items: center;
    gap: var(--kt-abstand-1);
    flex: 1 1 10rem;
    min-width: 0;
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: 0 var(--kt-abstand-2);
    text-align: left;
  }
  .ziel span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ziel i { flex: none; color: var(--kt-symbol); font-size: 0.75rem; }
  .ziel.fehlt, .ziel.fehlt i { color: var(--kt-gefahr); }
  .ziel:disabled { cursor: default; }
  .anzahl { min-height: max(var(--kt-zeile), var(--kt-tippziel)); padding: 0 var(--kt-abstand-2); white-space: nowrap; }
  .anzahl:disabled { cursor: default; }
  .ziel:not(:disabled):hover, .ziel:not(:disabled):focus-visible, .anzahl:not(:disabled):hover, .anzahl:not(:disabled):focus-visible,
  .anzahl[aria-expanded='true'] { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .mehr {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--kt-abstand-1) var(--kt-abstand-3);
    margin-top: var(--kt-abstand-1);
    font-size: 0.85rem;
  }
  .varianten { display: inline-flex; flex-wrap: wrap; gap: var(--kt-abstand-1); }
  .variante { padding: 0 var(--kt-abstand-2); border-radius: 4px; background: var(--kt-flaeche-leiste); color: var(--kt-text-leiste); }
  .beschreibung { color: var(--kt-text-gedimmt); }
  .auchin { display: inline-flex; align-items: baseline; gap: var(--kt-abstand-2); color: var(--kt-text-gedimmt); }
  .stellen { list-style: none; margin: var(--kt-abstand-2) 0 0; padding: 0; }
  .stellen button {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    width: 100%;
    padding: var(--kt-abstand-1) var(--kt-abstand-2);
    text-align: left;
  }
  .stellen button:hover, .stellen button:focus-visible { background: var(--kt-flaeche-hover); }
  .stellen .titel { color: var(--kt-text); font-weight: 500; }
  .stellen .ausschnitt { overflow-wrap: anywhere; }
</style>
