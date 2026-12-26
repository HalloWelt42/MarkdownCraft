<!--
  Tonnotizen in der Seitenleiste: das Mikrofon nimmt auf, darunter Ordner mit Anzahl und die neuesten Notizen
  ohne Ordner. Was auf diesem Gerät wartet, steht zuerst. Ohne eingerichtete Vertonung bleibt der Abschnitt weg.
-->
<script lang="ts">
  import { anbindungen, TONNOTIZEN } from '../../kern/anbindungen.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { TEXTE_TON as T } from '../../texte/tonnotizen';
  import { dauerZiffern, ordnerMitInhalt, ordnerSortieren, type Tonnotiz } from '../../tonnotizen/modell';
  import { tonnotizenOeffnen } from '../dienste/aktionen';
  import { dialogOeffnen } from '../zustand/dialoge.svelte';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { NotizListe } from './liste.svelte';
  import { tonnotizen } from './notizen.svelte';
  import OrdnerInhalt from './OrdnerInhalt.svelte';
  import { aufnehmenMoeglich, rekorder } from './rekorder.svelte';
  import { notizSymbol } from './zeile';

  /** So viele Notizen stehen hier ohne Ordner; alle zeigt die Ansicht. */
  const HIER = 6;
  /** So viele Ordner; alle zeigt das Ordnerfenster. */
  const ORDNER = 8;

  const liste = new NotizListe();
  const bereit = $derived(tonnotizen.bereit());
  const eingerichtet = $derived(!!anbindungen.nach(TONNOTIZEN)?.eingerichtet || tonnotizen.wartend.length > 0);
  const offen = $derived(sitzung.sonderansicht?.art === 'tonnotizen' ? sitzung.sonderansicht : null);
  const ordner = $derived(ordnerSortieren(ordnerMitInhalt(liste.ordner), einstellungen.tonOrdner));
  let auf = $state<string[]>([]);

  $effect(() => {
    void tonnotizen.stand;
    if (bereit) void liste.laden({ ordner: '' }, HIER);
  });
  $effect(() => () => liste.abbauen());

  const ordnerZeigen = (): void => dialogOeffnen({ art: 'tonordner' });
  function klappen(o: string): void {
    auf = auf.includes(o) ? auf.filter((x) => x !== o) : [...auf, o];
  }
</script>

{#snippet zeile(n: Tonnotiz)}
  <button class="eintrag" class:aktiv={offen?.id === n.id} aria-current={offen?.id === n.id ? 'page' : undefined} onclick={() => void tonnotizenOeffnen({ id: n.id })}>
    <i class="{notizSymbol(n)} ton" aria-hidden="true"></i><span class="name">{n.name}</span><span class="zahl">{n.dauer === null ? '' : dauerZiffern(n.dauer)}</span>
  </button>
{/snippet}

{#if eingerichtet}
  <section class="abschnitt">
    <div class="kopf">
      <button class="titel" class:aktiv={!!offen && !offen.id && offen.ordner === undefined} onclick={() => void tonnotizenOeffnen()}>{T.titel}</button>
      <button class="kt-symbolknopf" title={T.ordner} aria-label={T.ordner} aria-haspopup="dialog" disabled={!bereit} onclick={ordnerZeigen}><i class="fa-solid fa-folder-tree" aria-hidden="true"></i></button>
      <button class="kt-symbolknopf" title={aufnehmenMoeglich() ? T.neueAufnahme : T.mikrofonGehtNicht} aria-label={T.neueAufnahme} disabled={!aufnehmenMoeglich() || rekorder.laeuft || tonnotizen.speichert}
        onclick={() => void tonnotizen.aufnehmen(offen?.ordner ?? '')}><i class="fa-solid fa-microphone" aria-hidden="true"></i></button>
    </div>
    {#each tonnotizen.wartend as a (a.id)}
      <button class="eintrag" title={T.aufDemGeraet} onclick={() => void tonnotizenOeffnen()}>
        <i class="fa-solid fa-mobile-screen wartet" aria-hidden="true"></i><span class="name">{a.name}</span><span class="zahl">{dauerZiffern(a.dauer)}</span>
      </button>
    {/each}
    {#each ordner.slice(0, ORDNER) as o (o.ordner)}
      {@const offenHier = auf.includes(o.ordner)}
      <button class="eintrag" aria-expanded={offenHier} onclick={() => klappen(o.ordner)}>
        <i class={offenHier ? 'fa-solid fa-folder-open' : 'fa-solid fa-folder'} aria-hidden="true"></i><span class="name">{o.ordner}</span><span class="zahl">{o.anzahl}</span>
      </button>
      {#if offenHier}<div class="innen"><OrdnerInhalt ordner={o.ordner} {zeile} /></div>{/if}
    {/each}
    {#if ordner.length > ORDNER}
      <button class="eintrag" aria-haspopup="dialog" onclick={ordnerZeigen}><i class="fa-solid fa-ellipsis" aria-hidden="true"></i><span class="name">{T.alleOrdner}</span><span class="zahl">{ordner.length}</span></button>
    {/if}
    {#each liste.eintraege.slice(0, HIER) as n (n.id)}{@render zeile(n)}{/each}
    {#if liste.gesamt > HIER}
      <button class="eintrag" onclick={() => void tonnotizenOeffnen()}><i class="fa-solid fa-ellipsis" aria-hidden="true"></i><span class="name">{T.mehr}</span><span class="zahl">{liste.alle}</span></button>
    {/if}
  </section>
{/if}

<style>
  .abschnitt { margin-top: var(--kt-abstand-3); }
  .kopf { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; min-height: max(1.75rem, var(--kt-tippziel)); margin-bottom: var(--kt-abstand-1); padding-left: var(--kt-abstand-2); background: var(--kt-flaeche-leiste); }
  .titel { flex: 1; min-height: inherit; padding: 0; border: 0; background: transparent; color: var(--kt-text-gedimmt); font-size: 0.75rem; font-weight: 600; text-align: left; }
  .titel:hover, .titel:focus-visible, .titel.aktiv { color: var(--kt-text); }
  .kopf .kt-symbolknopf { width: max(1.75rem, var(--kt-tippziel)); height: max(1.75rem, var(--kt-tippziel)); font-size: 0.85rem; }
  .abschnitt :global(.eintrag) {
    display: flex; align-items: center; gap: var(--kt-abstand-3); width: 100%; min-height: max(var(--kt-zeile), var(--kt-tippziel)); padding: 0 var(--kt-abstand-2);
    border: 0; border-radius: 4px; background: transparent; color: var(--kt-text-leiste); font-size: 0.875rem; font-weight: 500; text-align: left;
  }
  .abschnitt :global(.eintrag:hover), .abschnitt :global(.eintrag:focus-visible) { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .abschnitt .eintrag.aktiv { background: var(--kt-flaeche-aktiv); color: var(--kt-text); }
  .eintrag > i { flex: none; width: 1.1rem; color: var(--kt-symbol); text-align: center; }
  .eintrag > i.ton { color: var(--kt-art-scan); }
  .eintrag > i.wartet { color: var(--kt-box-warning); }
  .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .zahl { flex: none; color: var(--kt-text-gedimmt); font-weight: 400; font-variant-numeric: tabular-nums; }
  .innen { padding-left: 1.25rem; }
</style>
