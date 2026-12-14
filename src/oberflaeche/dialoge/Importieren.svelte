<!--
  Importieren (Entwurf Sicherung 01): erst der Weg (Dateien, Ordner, ZIP) und das Ziel, dann die Vorschau
  mit "Neu", "Kommt als ..." und "Bleibt draußen". Geschrieben wird erst mit der Taste; nichts wird überschrieben.
-->
<script lang="ts">
  import { T } from '../../texte/huelle';
  import { groesseText } from '../../texte/editor-medien';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import type { ImportEintrag } from '../../import/plan';
  import Dialog from '../bausteine/Dialog.svelte';
  import { auswaehlen, importieren, importZiele, ordnerWahlMoeglich, planen, type ImportAuswahl, type ImportWeg } from '../dienste/importieren.svelte';
  import { dialogSchliessen } from '../zustand/dialoge.svelte';
  import { melden } from '../zustand/meldungen.svelte';

  let { eltern }: { eltern: string | null } = $props();
  const I = T.importieren;
  const bereichName = arbeitsbereich.zustand.bereich?.name ?? '';
  const ziele = importZiele();
  // svelte-ignore state_referenced_locally
  let ziel = $state<string | null>(ziele.some((z) => z.id === eltern) ? eltern : null);
  const zielText = (id: string | null) => (id === null ? I.zielOben(bereichName) : I.zielUnter(ziele.find((z) => z.id === id)?.titel ?? id));

  let auswahl = $state.raw<ImportAuswahl | null>(null);
  let plan = $state.raw<ImportEintrag[]>([]);
  let liest = $state(false);
  let stand = $state<{ fertig: number; gesamt: number } | null>(null);
  const ordnerMoeglich = ordnerWahlMoeglich();

  const dazu = $derived(plan.filter((e) => e.ziel).length);
  const draussen = $derived(plan.length - dazu);

  async function waehlen(weg: ImportWeg): Promise<void> {
    liest = true;
    try {
      const a = await auswaehlen(weg);
      if (!a) return;
      const p = await planen(a, ziel);
      if (!p.length) return void melden(I.leer, 'info');
      auswahl = a;
      plan = p;
    } finally {
      liest = false;
    }
  }

  async function los(): Promise<void> {
    if (!auswahl) return;
    stand = { fertig: 0, gesamt: dazu };
    try {
      if (await importieren(auswahl, ziel, plan, (fertig, gesamt) => (stand = { fertig, gesamt }))) dialogSchliessen();
    } finally {
      stand = null;
    }
  }

  const SYMBOL: Record<string, string> = {
    seite: 'fa-regular fa-file-lines',
    handschrift: 'fa-solid fa-signature',
    bild: 'fa-regular fa-image',
    video: 'fa-solid fa-film',
    audio: 'fa-solid fa-music',
    pdf: 'fa-regular fa-file-pdf',
  };

  function zusatz(e: ImportEintrag): string {
    if (e.status === 'draussen') return e.grund === 'pfad' ? I.grundPfad : I.grundArt;
    const art = e.art ? I.art[e.art] : '';
    return e.status === 'kopie' ? `${art}, ${I.kopieGrund}` : art;
  }
</script>

<Dialog titel={I.titel} onschliessen={dialogSchliessen}>
  <div class="inhalt">
    {#if !auswahl}
      <p>{I.text(bereichName)}</p>
      <div class="wahl">
        <button class="weg" disabled={liest} onclick={() => void waehlen('dateien')}>
          <i class="fa-regular fa-file-lines" aria-hidden="true"></i><span class="name">{I.dateien}</span><span class="zusatz">{I.dateienText}</span>
        </button>
        {#if ordnerMoeglich}
          <button class="weg" disabled={liest} onclick={() => void waehlen('ordner')}>
            <i class="fa-regular fa-folder-open" aria-hidden="true"></i><span class="name">{I.ordner}</span><span class="zusatz">{I.ordnerText}</span>
          </button>
        {/if}
        <button class="weg" disabled={liest} onclick={() => void waehlen('zip')}>
          <i class="fa-solid fa-file-zipper" aria-hidden="true"></i><span class="name">{I.zip}</span><span class="zusatz">{I.zipText}</span>
        </button>
      </div>
      <label class="ziel">
        <span>{I.ziel}</span>
        <select class="kt-eingabe" bind:value={ziel}>
          {#each ziele as z (z.id ?? '')}<option value={z.id}>{zielText(z.id)}</option>{/each}
        </select>
      </label>
      {#if liest}<p class="hinweis"><i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i> {I.liest}</p>{/if}
      {#if !ordnerMoeglich}<p class="hinweis">{I.nurZip}</p>{/if}
    {:else}
      <div class="quelle">
        <i class="fa-solid {auswahl.weg === 'zip' ? 'fa-file-zipper' : auswahl.weg === 'ordner' ? 'fa-folder-open' : 'fa-file-lines'}" aria-hidden="true"></i>
        <div>
          <div class="name">{auswahl.name}</div>
          <div class="zusatz">{I.umfang(plan.length, groesseText(plan.reduce((n, e) => n + e.groesse, 0)))} · {I.zielAngabe(zielText(ziel))}</div>
        </div>
      </div>
      <div class="liste">
        {#each plan as e (e.quelle)}
          <div class="listen-zeile">
            <i class="art {e.art ? SYMBOL[e.art] : 'fa-regular fa-file'}" aria-hidden="true"></i>
            <div class="mitte">
              <div class="name">
                <!-- Umbruch bevorzugt nach jedem Schrägstrich, erst dann mitten im Namen. -->
                {#each e.quelle.split('/') as teil, i (i)}{#if i}/<wbr />{/if}{teil}{/each}
                <span class="marke {e.status}">{e.status === 'neu' ? I.neu : e.status === 'kopie' ? I.kopie(e.alsName ?? '') : I.draussen}</span>
              </div>
              <div class="zusatz">{zusatz(e)}</div>
            </div>
            <div class="zahl">{e.groesse ? groesseText(e.groesse) : ''}</div>
          </div>
        {/each}
      </div>
    {/if}
  </div>

  {#snippet fuss()}
    {#if auswahl}
      <span class="info">{stand ? I.laeuft(stand.fertig, stand.gesamt) : [I.dazu(dazu), draussen ? I.bleibtDraussen(draussen) : ''].filter(Boolean).join(', ')}</span>
      <button class="kt-knopf aktion" disabled={!!stand} onclick={() => { auswahl = null; plan = []; }}>{I.zurueck}</button>
      <button class="kt-knopf primaer aktion" disabled={!!stand || !dazu} onclick={() => void los()}>
        <i class="fa-solid {stand ? 'fa-circle-notch fa-spin' : 'fa-file-import'}" aria-hidden="true"></i>{I.los(dazu)}
      </button>
    {:else}
      <span class="info"></span>
      <button class="kt-knopf aktion" onclick={dialogSchliessen}>{T.dialog.abbrechen}</button>
    {/if}
  {/snippet}
</Dialog>

<style>
  .inhalt { display: flex; flex-direction: column; gap: var(--kt-abstand-3); min-width: 0; }
  p { margin: 0; line-height: 1.45; }
  .wahl { display: grid; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); gap: var(--kt-abstand-2); }
  .weg {
    display: flex; flex-direction: column; align-items: center; gap: 4px; padding: var(--kt-abstand-3) var(--kt-abstand-2);
    border: 1px solid var(--kt-linie); border-radius: 4px; background: transparent; color: var(--kt-text); font: inherit; text-align: center;
  }
  .weg:hover:not(:disabled), .weg:focus-visible { background: var(--kt-flaeche-hover); outline: none; }
  .weg i { font-size: 1.4em; color: var(--kt-akzent); }
  .weg .name { font-weight: 600; }
  .weg .zusatz { font-size: 0.82rem; color: var(--kt-text-gedimmt); }
  .ziel { display: flex; align-items: center; gap: var(--kt-abstand-3); }
  .ziel span { color: var(--kt-text-gedimmt); }
  .ziel select { flex: 1; min-width: 0; }
  .hinweis { color: var(--kt-text-gedimmt); font-size: 0.9em; }
  .quelle {
    display: flex; align-items: center; gap: var(--kt-abstand-3); padding: var(--kt-abstand-2) var(--kt-abstand-3);
    border-radius: 4px; background: var(--kt-flaeche-hover); overflow-wrap: anywhere;
  }
  .quelle > i { font-size: 1.2em; color: var(--kt-akzent); }
  .liste { border: 1px solid var(--kt-linie); border-radius: 4px; }
  .listen-zeile {
    display: grid; grid-template-columns: 1.5rem minmax(0, 1fr) auto; align-items: center; gap: var(--kt-abstand-3);
    padding: var(--kt-abstand-2) var(--kt-abstand-3); border-bottom: 1px solid var(--kt-linie);
  }
  .listen-zeile:last-child { border-bottom: 0; }
  .art { color: var(--kt-text-gedimmt); text-align: center; }
  .mitte { min-width: 0; }
  /* Pfade und Dateinamen nie mit Trennstrich trennen: Er sähe aus wie ein Teil des Namens. */
  .listen-zeile .name, .quelle .name { font-weight: 500; overflow-wrap: break-word; -webkit-hyphens: none; hyphens: none; }
  .zusatz { color: var(--kt-text-gedimmt); font-size: 0.85rem; overflow-wrap: break-word; }
  .zahl { font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--kt-text-gedimmt); font-size: 0.85rem; }
  .marke {
    display: inline-block; margin-left: var(--kt-abstand-2); padding: 1px 6px; border-radius: 3px; font-size: 0.78em; font-weight: 600;
    vertical-align: 1px; background: var(--kt-akzent-flaeche); color: var(--kt-akzent);
  }
  .marke.kopie { background: color-mix(in srgb, var(--kt-warnung) 14%, transparent); color: var(--kt-warnung); }
  .marke.draussen { background: var(--kt-flaeche-hover); color: var(--kt-text-gedimmt); }
  .info { flex: 1 1 auto; color: var(--kt-text-gedimmt); font-size: 0.85rem; min-width: 0; }
  .aktion i { margin-right: var(--kt-abstand-1); }
</style>
