<!--
  Pfad zur offenen Seite; ab vier Ebenen gekürzt mit Auswahlmenü, im schlanken oder engen Kopf (`knapp`) steht nur die
  offene Seite da, die übrigen Ebenen hinter den drei Punkten; im engsten Kopf (`titel`) nur ihr Titel, ohne die drei
  Punkte (übergeordnete Seiten über die Seitenleiste). Er ist der dehnbare Teil des Kopfs (`data-kopf="pfad"`).
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import type { Knoten } from '../../kern/vertrag';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { dokumente } from '../../kern/dokument.svelte';
  import { T } from '../../texte/huelle';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import { kuerzen } from '../logik/breadcrumbs';
  import { knotenAnzeige } from '../logik/baum';
  import * as aktion from '../dienste/aktionen';
  import { handschriftAdresse, seitenAdresse } from '../dienste/adresse.svelte';
  import { istHeftKnoten, istStapelKnoten } from '../../kern/handschrift';
  import { hefte } from '../handschrift/hefte.svelte';
  import { HANDSCHRIFT_ORDNER } from '../../kern/pfade';
  import { handschriftAusDatei } from '../logik/adresse';

  interface Glied {
    id: string;
    titel: string;
    symbol?: string;
    knoten?: Knoten;
  }

  /** Wie viel vom Pfad steht: alles (gekürzt ab vier Ebenen), knapp die offene Seite mit drei Punkten, nur ihr Titel. */
  let { umfang }: { umfang: 'voll' | 'knapp' | 'titel' } = $props();
  const HOECHSTENS = { voll: 3, knapp: 1, titel: 0 } as const;

  const dok = $derived(dokumente.zustand.aktuell);
  const glieder = $derived.by((): Glied[] => {
    if (!dok?.pfad) return dok ? [{ id: '', titel: dok.titel || T.seite.ohneTitel }] : [];
    // Baum lesen, damit Umbenennen und Verschieben den Pfad neu bilden.
    void arbeitsbereich.zustand.baum;
    // Gleichnamige Seiten eines Ordners (`probe.md`, `probe.txt`) heißen wie im Baum, mit Endung; auch als Eltern.
    const baum = arbeitsbereich.zustand.baum;
    const eltern = arbeitsbereich.eltern(dok.pfad).map((k) => ({ id: k.id, titel: knotenAnzeige(baum, k.id) ?? k.titel, symbol: k.symbol, knoten: k }));
    const selbst = arbeitsbereich.knoten(dok.pfad);
    const name = selbst ? knotenAnzeige(baum, selbst.id) : undefined;
    // Eine Seite eines Hefts heißt nach ihrer Stelle ("Seite 3"), nicht nach ihrer Datei.
    const imHeft = hefte.umgebung(dok.pfad);
    const titel = imHeft ? T.handschrift.seite(imHeft.index + 1) : name && selbst && name !== selbst.titel ? name : dok.titel;
    return [...eltern, { id: dok.pfad, titel: titel || T.seite.ohneTitel, symbol: selbst?.symbol }];
  });
  const gekuerzt = $derived(kuerzen(glieder, HOECHSTENS[umfang]));

  let mehrKnopf = $state<HTMLButtonElement | null>(null);
  let mehrOffen = $state(false);

  function oeffnen(g: Glied): void {
    mehrOffen = false;
    if (g.knoten) void aktion.knotenOeffnen(g.knoten);
  }

  /** Echter Link (neuer Tab, Adresse kopieren); ein einfacher Klick öffnet in der App. */
  function klick(e: MouseEvent, g: Glied): void {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    oeffnen(g);
  }

  /** Der Ordner Handschrift/ öffnet den Bereich Handschrift, ein Ordner darin seinen Stapel. */
  function istHandschriftWurzel(k: Knoten | undefined): boolean {
    return !!k && k.ordner === HANDSCHRIFT_ORDNER && !k.datei;
  }

  function hrefVon(g: Glied): string | undefined {
    if (istHandschriftWurzel(g.knoten)) return handschriftAdresse();
    if (g.knoten && (istStapelKnoten(g.knoten) || istHeftKnoten(g.knoten))) return handschriftAdresse(handschriftAusDatei(g.knoten.id));
    return g.knoten?.art === 'seite' ? seitenAdresse(aktion.seitenPfadVon(g.knoten)) : undefined;
  }
</script>

<nav class="pfad" data-kopf="pfad" aria-label={T.kopf.pfad}>
  {#each gekuerzt as teil, i (i)}
    {#if i > 0}<i class="fa-solid fa-chevron-right trenner" aria-hidden="true"></i>{/if}
    {#if teil.art === 'verborgen'}
      <button bind:this={mehrKnopf} class="glied mehr" title={T.kopf.mehrPfad} aria-label={T.kopf.mehrPfad} aria-haspopup="menu"
        onclick={() => (mehrOffen = !mehrOffen)}><i class="fa-solid fa-ellipsis"></i></button>
      {#if mehrOffen}
        <Schwebend anker={mehrKnopf} onschliessen={() => (mehrOffen = false)} beschriftung={T.kopf.mehrPfad}>
          {#each teil.werte as g (g.id)}
            {#if g.symbol}
              <MenueEintrag titel={g.titel} role="menuitem" onclick={() => oeffnen(g)}>
                {#snippet vorn()}<span class="symbol">{g.symbol}</span>{/snippet}
              </MenueEintrag>
            {:else}
              <MenueEintrag symbol="fa-regular fa-file-lines" titel={g.titel} role="menuitem" onclick={() => oeffnen(g)} />
            {/if}
          {/each}
        </Schwebend>
      {/if}
    {:else}
      {@const g = teil.wert}
      {@const letztes = i === gekuerzt.length - 1}
      {#if letztes}
        <span class="glied aktuell" title={g.titel} aria-current="page">{#if g.symbol}<span class="symbol">{g.symbol}</span>{/if}{g.titel}</span>
      {:else}
        <a class="glied" href={hrefVon(g)} title={g.titel} onclick={(e) => klick(e, g)}>{#if g.symbol}<span class="symbol">{g.symbol}</span>{:else if istHandschriftWurzel(g.knoten)}<i class="fa-solid fa-signature symbol-fa" aria-hidden="true"></i>{/if}{g.titel}</a>
      {/if}
    {/if}
  {/each}
</nav>

<style>
  .pfad {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-1);
    min-width: 0;
    flex: 1;
    overflow: hidden;
  }
  .glied {
    display: inline-block;
    max-width: 12rem;
    min-width: 0;
    padding: 0.15rem var(--kt-abstand-2);
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-text-gedimmt);
    font-size: 0.875rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 0 1 auto;
  }
  button.glied:hover, button.glied:focus-visible, a.glied:hover, a.glied:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  a.glied { text-decoration: none; cursor: pointer; }
  .aktuell { color: var(--kt-text); font-weight: 500; }
  .mehr { flex: none; }
  .symbol { margin-right: 0.3rem; }
  .symbol-fa { margin-right: var(--kt-abstand-2); color: var(--kt-symbol); }
  .trenner { flex: none; font-size: 0.55rem; color: var(--kt-platzhalter); }
</style>
