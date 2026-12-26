<!--
  Eine Tonnotiz: Titel zum Umbenennen, Spieler, was sich damit tun lässt, darunter die Sätze mit ihrer Zeit.
  Der laufende Satz ist hinterlegt, ein Tipp auf einen Satz springt dorthin.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { AnbindungsFehler, anbindungen } from '../../kern/anbindungen.svelte';
  import { dokumente } from '../../kern/dokument.svelte';
  import { externOeffnen } from '../dienste/extern';
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import { tastatur } from '../../kern/tastaturart';
  import { zeitpunkt } from '../../sprachen/format';
  import { TEXTE_TON as T } from '../../texte/tonnotizen';
  import { dauerZiffern, ganzerText, seiteAus, type TonAbschnitt, type Tonnotiz } from '../../tonnotizen/modell';
  import { spielerBauen, type Spieler } from '../../tonnotizen/spieler';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import { seiteMitInhalt, tonnotizenOeffnen } from '../dienste/aktionen';
  import { sprachdienst } from '../dienste/sprachdienst.svelte';
  import { vorleser } from '../dienste/vorleser.svelte';
  import Sonderkopf from '../kopf/Sonderkopf.svelte';
  import { dialoge, dialogOeffnen } from '../zustand/dialoge.svelte';
  import { melden } from '../zustand/meldungen.svelte';
  import { tondienst } from './dienst';
  import { inSeiteEinfuegen, seiteZumEinfuegen } from './einfuegen';
  import HalteTaste from './HalteTaste.svelte';
  import { tonnotizen } from './notizen.svelte';
  import { aufnehmenMoeglich, rekorder } from './rekorder.svelte';
  import StimmWahl from './StimmWahl.svelte';
  import { seiteGemeldet } from './verwendung';
  import { unterzeile } from './zeile';

  let { id }: { id: string } = $props();

  let notiz = $state.raw<Tonnotiz | null>(null);
  let abschnitte = $state.raw<TonAbschnitt[]>([]);
  let fehler = $state('');
  let name = $state('');
  let zeit = $state(0);
  let laeuft = $state(false);
  let spieler: Spieler | null = null;
  let menueKnopf = $state<HTMLButtonElement | null>(null);
  let menueOffen = $state(false);
  let stimmKnopf = $state<HTMLButtonElement | null>(null);
  let stimmeOffen = $state(false);

  const bereit = $derived(tonnotizen.bereit());
  const seite = $derived(seiteZumEinfuegen());
  const mitText = $derived(abschnitte.length > 0);
  const jetzt = $derived(laeuft || zeit > 0 ? abschnitte.reduce((letzter, a, i) => (a.start <= zeit ? i : letzter), -1) : -1);
  const nimmtAuf = $derived(rekorder.laeuft || tonnotizen.speichert);

  $effect(() => {
    void tonnotizen.stand;
    if (!bereit) return;
    const lauf = new AbortController();
    void (async () => {
      try {
        const da = await tondienst.notiz(id, lauf.signal);
        if (lauf.signal.aborted) return;
        // Ein angefangener neuer Name bleibt stehen.
        if (!notiz || name === notiz.name) name = da.notiz.name;
        notiz = da.notiz;
        abschnitte = da.abschnitte;
        fehler = '';
        spieler?.setzen(tondienst.ton(da.notiz));
        if (da.notiz.arbeit) tonnotizen.nachsehen();
      } catch (f) {
        if (lauf.signal.aborted) return;
        fehler = f instanceof AnbindungsFehler && f.status === 404 ? T.fehlt : f instanceof Error ? f.message : String(f);
        if (fehler === T.fehlt) notiz = null;
      }
    })();
    return () => lauf.abort();
  });

  function spielerEinhaengen(ort: HTMLElement) {
    spieler = spielerBauen(T, (s, l) => {
      zeit = s;
      laeuft = l;
    });
    ort.append(spieler.element);
    // Ohne Bindung an die Notiz: sonst baut jedes Nachladen den Spieler neu.
    const da = untrack(() => notiz);
    if (da) spieler.setzen(tondienst.ton(da));
    return () => {
      spieler?.abbauen();
      spieler = null;
    };
  }

  async function umbenennen(): Promise<void> {
    if (!notiz) return;
    const neu = name.trim();
    if (!neu || neu === notiz.name) {
      name = notiz.name;
      return;
    }
    const da = await tonnotizen.umbenennen(id, neu);
    if (da) notiz = da;
    name = notiz.name;
  }

  function nameTaste(e: KeyboardEvent & { currentTarget: HTMLInputElement }): void {
    if (e.key === 'Escape') name = notiz?.name ?? '';
    if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
  }

  async function kopieren(): Promise<void> {
    try {
      await navigator.clipboard.writeText(ganzerText(abschnitte));
      melden(T.kopiert, 'erfolg');
    } catch {
      melden(T.kopierenFehler, 'fehler');
    }
  }

  function ordnerZeigen(): void {
    menueOffen = false;
    dialogOeffnen({
      art: 'tonordner',
      aktuell: notiz?.ordner ?? '',
      antwort: (o) => {
        dialoge.offen = null;
        if (o !== notiz?.ordner) void tonnotizen.verschieben(id, o);
      },
    });
  }

  async function alsSeite(): Promise<void> {
    if (!notiz) return;
    const text = seiteAus(notiz, abschnitte);
    if (!(await seiteMitInhalt(notiz.name, text))) return;
    // Eine angelegte Seite meldet kein Speichern: Wo die Notiz jetzt steht, wird hier gesagt.
    const pfad = dokumente.zustand.aktuell?.pfad;
    if (pfad) seiteGemeldet(pfad, text);
  }

  async function loeschen(): Promise<void> {
    if (notiz && (await tonnotizen.loeschen(notiz))) void tonnotizenOeffnen();
  }

  function vorlesen(): void {
    spieler?.anhalten();
    vorleser.textVorlesen(ganzerText(abschnitte));
  }

  $effect(() => {
    if (anbindungen.kannVorlesen()) void sprachdienst.listenHolen();
  });
</script>

<Sonderkopf titel={notiz?.name ?? T.eine} symbol="fa-solid fa-microphone" vorher={[{ titel: T.zurueck, oeffnen: () => void tonnotizenOeffnen() }]}>
  {#snippet rechts(knapp)}
    {#if notiz?.aufgenommen && !knapp}<span class="wann">{zeitpunkt(notiz.aufgenommen, { dateStyle: 'medium', timeStyle: 'short' })}</span>{/if}
    <button bind:this={menueKnopf} class="kt-symbolknopf" title={T.mehrTaten} aria-label={T.mehrTaten} aria-haspopup="menu" aria-expanded={menueOffen} disabled={!notiz} onclick={() => (menueOffen = !menueOffen)}><i class="fa-solid fa-ellipsis" aria-hidden="true"></i></button>
  {/snippet}
</Sonderkopf>
{#if !bereit}
  <p class="hinweis" role="status"><i class="fa-solid fa-plug-circle-xmark" aria-hidden="true"></i>{T.ohneVerbindung}</p>
{/if}
<div class="rollbereich">
  <div class="spalte">
    {#if fehler && !notiz}
      <p class="leise">{fehler}</p>
    {:else}
      <input use:tastatur={'name'} class="name" aria-label={T.name} maxlength="150" bind:value={name} disabled={!notiz || !bereit} onblur={() => void umbenennen()} onkeydown={nameTaste} />
      {#if notiz?.art === 'text'}
        <p class="leise">{T.nurText}</p>
      {:else}
        <div class="spieler" {@attach spielerEinhaengen}></div>
      {/if}
      <div class="tasten">
        <button class="kt-knopf primaer" disabled={!notiz || !seite} title={seite ? T.einfuegen : T.einfuegenOhneSeite} onclick={() => notiz && void inSeiteEinfuegen(notiz)}><i class="fa-solid fa-file-import" aria-hidden="true"></i>{T.einfuegen}</button>
        <button class="kt-knopf" disabled={!notiz} onclick={() => void alsSeite()}><i class="fa-solid fa-file-circle-plus" aria-hidden="true"></i>{T.alsSeite}</button>
        <span class="reihe">
        {#if anbindungen.kannVorlesen()}
          <span class="doppel">
            <button class="kt-knopf" disabled={!mitText} onclick={vorlesen}><i class="fa-solid fa-volume-high" aria-hidden="true"></i>{T.vorlesen}</button>
            <button bind:this={stimmKnopf} class="kt-knopf" title={T.stimme} aria-haspopup="dialog" aria-expanded={stimmeOffen} onclick={() => (stimmeOffen = !stimmeOffen)}><span class="stimme">{sprachdienst.stimmeName(sprachdienst.standardStimme())}</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i></button>
          </span>
        {/if}
        {#if notiz?.art === 'ton'}
          <button class="kt-knopf" disabled={!bereit || !aufnehmenMoeglich() || nimmtAuf} title={T.weiterTitel} aria-label={T.weiter} onclick={() => notiz && void tonnotizen.aufnehmen('', { id, name: notiz.name })}><i class="fa-solid fa-microphone" aria-hidden="true"></i><span class="weiter">{T.weiter}</span></button>
        {/if}
        <button class="kt-knopf" disabled={!mitText} title={T.kopieren} aria-label={T.kopieren} onclick={() => void kopieren()}><i class="fa-solid fa-copy" aria-hidden="true"></i></button>
        {#if notiz}
          <HalteTaste symbol="fa-solid fa-trash" titel={T.loeschenTitel} disabled={!bereit} onhalten={() => void loeschen()}
            folgen={[T.loeschenHalten(notiz.name), ...(notiz.verwendet.length ? [T.loeschenVerwendet(notiz.verwendet.length), ...notiz.verwendet.slice(0, 5).map((v) => v.titel)] : [])]} />
        {/if}
        </span>
      </div>
      {#if notiz?.verwendet.length}
        <p class="verwendet">{T.verwendetIn}
          {#each notiz.verwendet as v (v.app + v.kennung)}
            {#if v.adresse}<button onclick={() => externOeffnen(v.adresse ?? '')}>{v.titel}</button>{:else}<span>{v.titel}</span>{/if}
          {/each}
        </p>
      {/if}
      {#if notiz?.arbeit}<p class="leise" role="status"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> {unterzeile(notiz)}</p>{/if}
      {#each abschnitte as a, i (i)}
        <button class="satz" class:jetzt={i === jetzt} disabled={notiz?.art === 'text'} aria-current={i === jetzt ? 'true' : undefined} onclick={() => spieler?.abspielenAb(a.start)}>
          <span class="stelle">{dauerZiffern(a.start)}</span><span>{a.text}</span>
        </button>
      {:else}
        {#if notiz && !notiz.arbeit}
          <p class="leise">{notiz.mitText ? T.keineSprache : T.ohneText}
            {#if !notiz.mitText}<button class="kt-knopf" disabled={!bereit} onclick={() => void tonnotizen.textHolen(id)}><i class="fa-solid fa-closed-captioning" aria-hidden="true"></i>{T.textHolen}</button>{/if}
          </p>
        {/if}
      {/each}
    {/if}
  </div>
</div>

{#if menueOffen}
  <Schwebend anker={menueKnopf} onschliessen={() => (menueOffen = false)} lage="unten-rechts" beschriftung={T.ansichtsMenue}>
    <MenueEintrag symbol="fa-solid fa-folder" titel={T.ordnerWaehlen} zusatz={notiz?.ordner || T.ohneOrdner} role="menuitem" disabled={!bereit} onclick={ordnerZeigen} />
    {#if notiz && notiz.art !== 'text'}
      <MenueEintrag symbol="fa-solid fa-closed-captioning" titel={T.textHolen} role="menuitem" disabled={!bereit || !!notiz.arbeit} onclick={() => { menueOffen = false; void tonnotizen.textHolen(id); }} />
    {/if}
  </Schwebend>
{/if}
{#if stimmeOffen}<StimmWahl anker={stimmKnopf} onschliessen={() => (stimmeOffen = false)} />{/if}

<style>
  .wann { color: var(--kt-text-gedimmt); font-size: 0.8rem; white-space: nowrap; }
  .hinweis { display: flex; align-items: center; gap: var(--kt-abstand-3); flex: none; margin: 0; padding: var(--kt-abstand-2) var(--kt-inhalt-rand); background: var(--kt-box-warning-flaeche); font-size: 0.92rem; }
  .hinweis i { color: var(--kt-box-warning); }
  .rollbereich { flex: 1; min-height: 0; overflow-x: hidden; overflow-y: auto; }
  .spalte { max-width: calc(48.75rem + 2 * var(--kt-inhalt-rand)); margin: 0 auto; padding: var(--kt-abstand-4) var(--kt-inhalt-rand) 6rem; }
  .name { width: 100%; min-height: var(--kt-tippziel); margin: 0 0 var(--kt-abstand-3); padding: 0; border: 0; background: transparent; color: var(--kt-text); font-size: 1.9rem; font-weight: 600; line-height: 1.25; text-overflow: ellipsis; }
  .name:focus { outline: none; background: var(--kt-flaeche-hover); }
  .name:disabled { opacity: 1; }
  .spieler { margin-bottom: var(--kt-abstand-3); padding: var(--kt-abstand-2) var(--kt-abstand-3) var(--kt-abstand-2) var(--kt-abstand-2); border-radius: 6px; background: var(--kt-flaeche-code); }
  .tasten { display: flex; flex-wrap: wrap; gap: var(--kt-abstand-2); margin-bottom: var(--kt-abstand-3); }
  .tasten :global(.kt-knopf) { min-height: max(var(--kt-knopf), var(--kt-tippziel)); }
  .reihe { display: contents; }
  .doppel { display: inline-flex; gap: 1px; max-width: 100%; }
  .doppel .kt-knopf:first-child { border-top-right-radius: 0; border-bottom-right-radius: 0; }
  .doppel .kt-knopf:last-child { min-width: 0; border-top-left-radius: 0; border-bottom-left-radius: 0; white-space: normal; }
  .doppel .fa-chevron-down { font-size: 0.7em; }
  .verwendet { display: flex; flex-wrap: wrap; gap: 0 var(--kt-abstand-3); margin: 0 0 var(--kt-abstand-3); color: var(--kt-text-gedimmt); font-size: 0.85rem; }
  .verwendet { align-items: center; }
  .verwendet button { min-height: var(--kt-tippziel); padding: 0; border: 0; background: transparent; color: var(--kt-akzent-schrift, var(--kt-akzent)); }
  .verwendet button:hover, .verwendet button:focus-visible { text-decoration: underline; }
  .satz { display: grid; grid-template-columns: 3.4rem minmax(0, 1fr); width: 100%; min-height: var(--kt-tippziel); padding: 0.25rem 0.375rem; border: 0; border-radius: 4px; background: transparent; color: var(--kt-text); font-size: 1.02rem; line-height: 1.55; text-align: left; }
  .satz:not(:disabled):hover, .satz:focus-visible { background: var(--kt-flaeche-hover); }
  .satz.jetzt { background: var(--kt-akzent-flaeche); }
  .stelle { color: var(--kt-text-gedimmt); font-size: 0.8rem; line-height: 2; font-variant-numeric: tabular-nums; }
  .leise { color: var(--kt-text-gedimmt); }
  @media (max-width: 48rem) {
    .hinweis { padding-left: var(--kt-rand-telefon); padding-right: var(--kt-rand-telefon); }
    .spalte { padding: var(--kt-abstand-2) var(--kt-rand-telefon) 6rem; }
    .name { font-size: 1.5rem; }
    /* Die zweite Reihe bleibt eine Reihe: Nur der Name der Stimme gibt nach. */
    .reihe { display: flex; gap: var(--kt-abstand-2); max-width: 100%; }
    .stimme { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .weiter { display: none; }
  }
</style>
