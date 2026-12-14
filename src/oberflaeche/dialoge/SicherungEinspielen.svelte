<!--
  Sicherung einspielen (Entwurf Sicherung 01): zeigt vorher, was dazukommt. Je Bereich und Dokument ein
  Häkchen und die Marke "Neu" oder "Kommt als Kopie"; Einstellungen nur auf Wunsch. Überschrieben wird nichts.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { T } from '../../texte/huelle';
  import { groesseText } from '../../texte/editor-medien';
  import { bereichsInhalt, type GeleseneSicherung } from '../../sicherung/einspielen';
  import type { PlanEintrag } from '../../sicherung/plan';
  import Dialog from '../bausteine/Dialog.svelte';
  import Schalter from '../bausteine/Schalter.svelte';
  import { sicherung, zeitpunkt } from '../sicherung/sicherung.svelte';
  import { dialogSchliessen } from '../zustand/dialoge.svelte';

  let { gelesen, dateiname }: { gelesen: GeleseneSicherung; dateiname: string } = $props();
  const S = T.sicherung;

  let plan = $state.raw<PlanEintrag[]>([]);
  let gewaehlt = $state<Record<string, boolean>>({});
  let mitEinstellungen = $state(false);
  let laeuft = $state(false);
  const schluessel = (e: PlanEintrag) => `${e.art}:${e.id}`;

  onMount(async () => {
    plan = await sicherung.plan(gelesen);
    gewaehlt = Object.fromEntries(plan.map((e) => [schluessel(e), true]));
  });

  const erstellt = $derived(zeitpunkt(gelesen.manifest.erstellt));
  const auswahl = $derived(plan.filter((e) => gewaehlt[schluessel(e)]));
  const hatEinstellungen = $derived(Object.keys(gelesen.einstellungen).length > 0);
  const fussText = $derived.by(() => {
    const bereiche = auswahl.filter((e) => e.art === 'bereich').length;
    const dokumente = auswahl.length - bereiche;
    const teile = [bereiche ? S.summeBereiche(bereiche) : '', dokumente ? S.summeDokumente(dokumente) : ''].filter(Boolean);
    const summe = teile.length ? ` · ${teile.join(', ')} · ${groesseText(auswahl.reduce((n, e) => n + e.bytes, 0))}` : '';
    return S.gewaehlt(auswahl.length, plan.length) + summe;
  });

  function zusatz(e: PlanEintrag): string {
    if (e.art === 'dokument') return e.status === 'kopie' ? `${S.dokument} · ${S.kopieDokument(e.name, e.zielName)}` : S.dokument;
    const i = bereichsInhalt(gelesen, e.id);
    const teile = [i.seiten ? S.inhaltSeiten(i.seiten) : '', i.handschrift ? S.inhaltHandschrift(i.handschrift) : '', !i.seiten && !i.handschrift && i.dateien ? S.inhaltDateien(i.dateien) : ''].filter(Boolean);
    const inhalt = teile.length ? teile.join(', ') : S.inhaltLeer;
    return e.status === 'kopie' ? `${inhalt} · ${S.kopieBereich(e.name, e.zielName)}` : inhalt;
  }

  async function los(): Promise<void> {
    laeuft = true;
    try {
      await sicherung.einspielen(gelesen, auswahl, mitEinstellungen && hatEinstellungen);
      dialogSchliessen();
    } finally {
      laeuft = false;
    }
  }
</script>

<Dialog titel={S.einspielenTitel} onschliessen={dialogSchliessen}>
  <div class="inhalt">
    <div class="quelle">
      <i class="fa-solid fa-file-zipper" aria-hidden="true"></i>
      <div>
        <div class="name">{dateiname}</div>
        <div class="zusatz">{S.quelle(erstellt.tag, erstellt.zeit, gelesen.manifest.app || '?')}</div>
      </div>
    </div>
    {#if plan.length}
      <div class="liste">
        {#each plan as e (schluessel(e))}
          <label class="listen-zeile">
            <input type="checkbox" bind:checked={gewaehlt[schluessel(e)]} disabled={laeuft} />
            <div class="mitte">
              <div class="name">
                <i class="{e.art === 'bereich' ? 'fa-regular fa-folder' : 'fa-regular fa-file-lines'} art" aria-hidden="true"></i>{e.name}
                <span class="marke" class:kopie={e.status === 'kopie'}>{e.status === 'kopie' ? S.kopie : S.neu}</span>
              </div>
              <div class="zusatz">{zusatz(e)}</div>
            </div>
            <div class="zahl">{groesseText(e.bytes)}</div>
          </label>
        {/each}
      </div>
    {/if}
    {#if hatEinstellungen}
      <div class="zeile">
        <div class="beschreibung">
          <span class="titel">{S.einstellungenTitel}</span>
          <span class="text">{S.einstellungenText}</span>
        </div>
        <Schalter an={mitEinstellungen} beschriftung={S.einstellungenTitel} onwechsel={(an) => (mitEinstellungen = an)} />
      </div>
    {/if}
  </div>

  {#snippet fuss()}
    <span class="info">{fussText}</span>
    <button class="kt-knopf aktion" onclick={dialogSchliessen} disabled={laeuft}>{T.dialog.abbrechen}</button>
    <button class="kt-knopf primaer aktion" onclick={() => void los()} disabled={laeuft || (!auswahl.length && !(mitEinstellungen && hatEinstellungen))}>
      <i class="fa-solid {laeuft ? 'fa-circle-notch fa-spin' : 'fa-upload'}" aria-hidden="true"></i>{S.einspielen}
    </button>
  {/snippet}
</Dialog>

<style>
  .inhalt { display: flex; flex-direction: column; gap: var(--kt-abstand-3); min-width: 0; }
  .quelle {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-3);
    padding: var(--kt-abstand-2) var(--kt-abstand-3);
    border-radius: 4px;
    background: var(--kt-flaeche-hover);
    overflow-wrap: anywhere;
  }
  .quelle > i { font-size: 1.2em; color: var(--kt-akzent); }
  .liste { border: 1px solid var(--kt-linie); border-radius: 4px; }
  .listen-zeile {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--kt-abstand-3);
    padding: var(--kt-abstand-2) var(--kt-abstand-3);
    border-bottom: 1px solid var(--kt-linie);
    cursor: pointer;
  }
  .listen-zeile:last-child { border-bottom: 0; }
  .listen-zeile input { width: 18px; height: 18px; margin: 0; accent-color: var(--kt-akzent); }
  .mitte { min-width: 0; }
  .listen-zeile .name { font-weight: 500; overflow-wrap: anywhere; }
  .art { margin-right: var(--kt-abstand-2); color: var(--kt-text-gedimmt); }
  .zusatz { color: var(--kt-text-gedimmt); font-size: 0.85rem; overflow-wrap: anywhere; }
  .zahl { font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--kt-text-gedimmt); font-size: 0.85rem; }
  .marke {
    display: inline-block;
    margin-left: var(--kt-abstand-2);
    padding: 1px 6px;
    border-radius: 3px;
    font-size: 0.78em;
    font-weight: 600;
    vertical-align: 1px;
    background: var(--kt-akzent-flaeche);
    color: var(--kt-akzent);
  }
  .marke.kopie { background: color-mix(in srgb, var(--kt-warnung) 14%, transparent); color: var(--kt-warnung); }
  .zeile { display: flex; flex-wrap: wrap; align-items: center; gap: var(--kt-abstand-2) var(--kt-abstand-4); }
  .beschreibung { display: flex; flex-direction: column; gap: 0.1rem; flex: 1 1 14rem; min-width: 0; }
  .titel { font-weight: 500; }
  .text { color: var(--kt-text-gedimmt); font-size: 0.85rem; }
  .info { flex: 1 1 auto; color: var(--kt-text-gedimmt); font-size: 0.85rem; min-width: 0; }
  .aktion i { margin-right: var(--kt-abstand-1); }
</style>
