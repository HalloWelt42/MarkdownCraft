<!--
  Wechsler oben in der Seitenleiste: zeigt Bereich und Speicher; das Menü listet alle Speicher mit
  Zustandslampe und ihren Bereichen, springt frei hin und her (jeder Bereich öffnet mit seiner zuletzt offenen
  Seite) und legt je Speicher einen neuen Bereich an. Darunter die Wege Ordner, Datei, Dateimanager, den offenen
  Bereich als ZIP, den offenen eigenen Bereich in den Papierkorb und Startseite. Das Malbuch steht als fester Bereich für sich: Es gehört zur App und lässt sich weder umbenennen noch löschen.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import { tastatur } from '../../kern/tastaturart';
  import { onMount } from 'svelte';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { T } from '../../texte/huelle';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { ablage, bereicheImBrowser, LOKAL, mitLampe, speicherRegister } from '../dienste/ablage';
  import * as aktion from '../dienste/aktionen';
  import { imDateimanagerZeigen, kannImDateimanagerZeigen } from '../dienste/dateimanager';
  import { speicherwahl, type BereichZeile } from '../dienste/speicherwahl.svelte';
  import Lampe from '../bausteine/Lampe.svelte';
  import { bereichInPapierkorb, kannInPapierkorb } from '../dienste/bereich-entfernen';
  import { bereichSymbol } from '../logik/arten';
  import { hilfeOeffnen } from '../hilfe/zustand.svelte';
  import { MALBUCH } from '../../inhalte/malbuch/index';
  import { ordnerZipExportieren, zipExportMoeglich } from '../dienste/export';

  const bereich = $derived(arbeitsbereich.zustand.bereich);
  const speicherId = $derived(sitzung.speicher ?? LOKAL);
  const speicher = $derived(speicherwahl.spalten.find((s) => s.eintrag.id === speicherId)?.eintrag ?? speicherRegister.nach(speicherId));

  // Lampe und Speichername auch, wenn die App direkt über eine Adresse startet (ohne Startseite).
  onMount(() => void speicherwahl.laden());
  const mehrereSpeicher = $derived(speicherwahl.spalten.length > 1);
  /** Zeile des offenen Bereichs, wenn er ein eigener ist und sich jetzt in den Papierkorb legen lässt. */
  const loeschbar = $derived.by(() => {
    const zeile = speicherwahl.spalten.find((s) => s.eintrag.id === speicherId)?.bereiche.find((b) => b.id === bereich?.id);
    return speicher && zeile && kannInPapierkorb(speicher, zeile.eigen) ? zeile : null;
  });

  let knopf = $state<HTMLButtonElement | null>(null);
  let offen = $state(false);
  /** Speicher, in dem gerade ein neuer Bereich benannt wird. */
  let neuIn = $state<string | null>(null);
  let name = $state('');
  let feld = $state<HTMLInputElement>();

  function umschalten(): void {
    offen = !offen;
    neuIn = null;
    if (offen) void speicherwahl.laden();
  }

  function schliessen(): void {
    offen = false;
    neuIn = null;
  }

  function tun(handlung: () => unknown): void {
    schliessen();
    void handlung();
  }

  function wechseln(sp: string, b: BereichZeile): void {
    if (bereich?.id === b.id && speicherId === sp) return schliessen();
    tun(() => aktion.zuletztFortsetzen({ id: b.id, seite: b.seite }, sp));
  }

  function neuBeginnen(sp: string): void {
    neuIn = sp;
    name = T.speicher.bereichVorgabe;
    queueMicrotask(() => feld?.select());
  }

  function anlegen(e: SubmitEvent, sp: string): void {
    e.preventDefault();
    const wert = name.trim();
    if (!wert) return;
    tun(() => aktion.speicherbereichBeginnen(wert, sp));
  }
</script>

<button bind:this={knopf} class="wechsler" aria-haspopup="dialog" aria-expanded={offen} title={T.speicher.wechseln} onclick={umschalten}>
  <span class="symbol"><i class={bereich?.art === 'browser-speicher' ? 'fa-solid fa-globe' : bereichSymbol({ art: bereich?.art, einzeldatei: !!bereich?.einzeldatei })}></i></span>
  <span class="namen">
    <span class="name">{bereich?.name ?? ''}</span>
    {#if mehrereSpeicher && speicher}<span class="speicher">{speicher.name}</span>{/if}
  </span>
  {#if speicher && mitLampe(speicher)}<Lampe an={speicher.erreichbar} />{/if}
  <i class="fa-solid fa-chevron-down pfeil"></i>
</button>

{#snippet eintrag(sp: string, b: BereichZeile)}
  {@const aktiv = bereich?.id === b.id && speicherId === sp}
  <MenueEintrag klasse={{ aktiv }} symbol={bereichSymbol(b)} titel={b.name} haken={aktiv} aria-current={aktiv ? 'true' : undefined} onclick={() => wechseln(sp, b)} />
{/snippet}

{#if offen}
  <Schwebend anker={knopf} onschliessen={schliessen} art="popover" lage="unten-links" klasse="kt-wechsler" beschriftung={T.speicher.wechseln}>
    {#each speicherwahl.spalten as spalte (spalte.eintrag.id)}
      {@const sp = spalte.eintrag}
      <div class="kt-menue-kopf kopf">
        <i class={sp.symbol}></i><span>{sp.name}</span>
        {#if mitLampe(sp)}<Lampe an={sp.erreichbar} />{/if}
        <span class="ort">{sp.ort}</span>
      </div>
      {#each spalte.bereiche as b (b.id)}
        {@render eintrag(sp.id, b)}
      {/each}
      {#if neuIn === sp.id}
        <form class="neu" onsubmit={(e) => anlegen(e, sp.id)}>
          <input use:tastatur={'name'} bind:this={feld} bind:value={name} class="kt-eingabe" aria-label={T.speicher.bereichName}
            onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); neuIn = null; } }} />
          <button class="kt-knopf primaer" type="submit" disabled={!name.trim() || (mitLampe(sp) && !sp.erreichbar)}>{T.speicher.anlegen}</button>
        </form>
      {:else if !(mitLampe(sp) && !sp.erreichbar)}
        <MenueEintrag klasse="gedimmt" symbol="fa-solid fa-plus" titel={sp.id === LOKAL ? `${T.speicher.neuerBereich} (${bereicheImBrowser(sp.ablage) ? T.speicher.imBrowser : T.speicher.inDerApp})` : T.speicher.neuerBereich} onclick={() => neuBeginnen(sp.id)} />
      {/if}
    {/each}
    <div class="kt-menue-kopf kopf"><i class="fa-solid fa-lock"></i><span>{T.malbuch.fest}</span></div>
    <MenueEintrag symbol="fa-solid fa-book-open" titel={T.malbuch.titel} onclick={() => tun(() => hilfeOeffnen(MALBUCH))} />
    <hr class="kt-trenner" />
    {#if ablage.echteDateien}
      <MenueEintrag symbol="fa-regular fa-folder-open" titel={T.leiste.ordnerOeffnen} onclick={() => tun(aktion.ordnerOeffnen)} />
      <MenueEintrag symbol="fa-regular fa-file" titel={T.leiste.dateiOeffnen} onclick={() => tun(aktion.dateiOeffnen)} />
    {/if}
    {#if kannImDateimanagerZeigen()}
      <MenueEintrag symbol="fa-solid fa-arrow-up-right-from-square" titel={T.leiste.imDateimanager} onclick={() => tun(() => imDateimanagerZeigen(''))} />
    {/if}
    {#if zipExportMoeglich()}
      <MenueEintrag symbol="fa-solid fa-file-zipper" titel={T.befehle.exportZip} onclick={() => tun(() => ordnerZipExportieren(null))} />
    {/if}
    {#if speicher && loeschbar}
      {@const sp = speicher}
      {@const zeile = loeschbar}
      <MenueEintrag klasse="gefahr" symbol="fa-solid fa-trash-can" titel={T.bereichPapierkorb.wechsler} onclick={() => tun(() => bereichInPapierkorb(sp, zeile))} />
    {/if}
    <MenueEintrag symbol="fa-solid fa-house" titel={T.leiste.zurStart} onclick={() => tun(aktion.bereichSchliessen)} />
  </Schwebend>
{/if}

<style>
  .wechsler {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    flex: 1;
    min-width: 0;
    min-height: max(var(--kt-knopf), var(--kt-tippziel));
    padding: var(--kt-abstand-1) var(--kt-abstand-2);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text);
    text-align: left;
  }
  .wechsler:hover, .wechsler:focus-visible, .wechsler[aria-expanded='true'] { background: var(--kt-flaeche-hover); }
  .symbol {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 1.5rem;
    height: 1.5rem;
    border-radius: 4px;
    background: var(--kt-flaeche-aktiv);
    color: var(--kt-symbol);
    font-size: 0.75rem;
  }
  .namen { display: flex; flex-direction: column; flex: 1; min-width: 0; line-height: 1.2; }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; font-size: 0.95rem; }
  .speicher { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--kt-text-gedimmt); font-size: 0.75rem; }
  .pfeil { font-size: 0.6rem; color: var(--kt-symbol); }

  :global(.kt-wechsler) {
    width: min(20rem, calc(100vw - 1rem));
    max-height: min(32rem, calc(100vh - 6rem));
    overflow-y: auto;
    padding: var(--kt-abstand-1);
  }
  .kopf { display: flex; align-items: center; gap: var(--kt-abstand-2); flex-wrap: wrap; }
  :global(.kt-menue-eintrag) + .kopf, .neu + .kopf { margin-top: var(--kt-abstand-2); }
  .kopf i { color: var(--kt-symbol); }
  .ort { margin-left: auto; font-weight: 400; color: var(--kt-text-gedimmt); }
  .gedimmt { color: var(--kt-text-gedimmt); }
  .neu { display: flex; gap: var(--kt-abstand-2); padding: var(--kt-abstand-1) var(--kt-abstand-2); }
  .neu .kt-eingabe { flex: 1; min-width: 0; width: auto; }
</style>
