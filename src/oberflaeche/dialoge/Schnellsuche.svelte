<!--
  Schnellsuche und Befehlspalette: ein Feld, Ergebnisse gruppiert in Seiten, Inhalte und Befehle.
  ">" am Anfang zeigt nur Befehle; leeres Feld zeigt zuletzt geöffnete Seiten.
-->
<script lang="ts">
  import { tastatur } from '../../kern/tastaturart';
  import { onMount, tick } from 'svelte';
  import { alleBefehle, gueltigesKuerzel, type Befehl } from '../../kern/befehle';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import type { SuchTreffer } from '../../kern/vertrag';
  import { T } from '../../texte/huelle';
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import Tasten from '../bausteine/Tasten.svelte';
  import { fokusFalle, portal } from '../bausteine/portal';
  import { hintergrundSchliesst, meldungenAusweichen } from '../bausteine/schicht.svelte';
  import { anfrageZerlegen, ausschnittTeile, befehleFiltern, naechsteWahl, type PaletteModus } from '../logik/palette';
  import { knotenAnzeige } from '../logik/baum';
  import { istReinText } from '../../kern/pfade';
  import { anzeige } from '../zustand/anzeige.svelte';
  import { sitzung } from '../zustand/sitzung.svelte';
  import * as aktion from '../dienste/aktionen';

  interface Props {
    modus: PaletteModus;
    text: string;
  }

  let { modus, text }: Props = $props();

  type Ergebnis =
    | { art: 'seite'; treffer: SuchTreffer }
    | { art: 'inhalt'; treffer: SuchTreffer }
    | { art: 'befehl'; befehl: Befehl };

  interface Gruppe {
    titel: string;
    eintraege: Ergebnis[];
  }

  // Anfangswert aus den Props; danach gehört das Feld der Nutzerin oder dem Nutzer.
  // svelte-ignore state_referenced_locally
  let eingabe = $state(text ? text : modus === 'befehle' ? '> ' : '');
  let feld: HTMLInputElement;
  let fenster: HTMLDivElement;
  let listeEl = $state<HTMLDivElement>();
  let wahl = $state(0);

  const bereichOffen = $derived(!!arbeitsbereich.zustand.bereich);
  const anfrage = $derived(anfrageZerlegen(eingabe, modus));

  function seitenAusZuletzt(): SuchTreffer[] {
    return arbeitsbereich.zustand.zuletzt
      .map((pfad) => ({ pfad, knoten: arbeitsbereich.knoten(pfad) }))
      .filter((x) => x.knoten)
      .slice(0, 8)
      .map((x) => ({ pfad: x.pfad, titel: x.knoten?.titel ?? x.pfad, ort: arbeitsbereich.eltern(x.pfad).map((k) => k.titel).join(' / ') }));
  }

  const gruppen = $derived.by((): Gruppe[] => {
    const { modus: m, text: q } = anfrage;
    const liste: Gruppe[] = [];
    const befehle = () => befehleFiltern(alleBefehle(), q, m === 'befehle' ? 60 : 6).map((b): Ergebnis => ({ art: 'befehl', befehl: b }));
    if (m === 'befehle' || !bereichOffen) {
      liste.push({ titel: T.palette.befehle, eintraege: befehle() });
      return liste.filter((g) => g.eintraege.length > 0);
    }
    if (!q) {
      liste.push({ titel: T.palette.zuletzt, eintraege: seitenAusZuletzt().map((t): Ergebnis => ({ art: 'seite', treffer: t })) });
      return liste;
    }
    if (m === 'alles' || m === 'seiten') {
      liste.push({ titel: T.palette.seiten, eintraege: arbeitsbereich.seitenNachTitel(q, m === 'seiten' ? 30 : 8).map((t): Ergebnis => ({ art: 'seite', treffer: t })) });
    }
    if (m === 'alles' || m === 'inhalte') {
      liste.push({ titel: T.palette.inhalte, eintraege: arbeitsbereich.suchen(q, m === 'inhalte' ? 40 : 8).map((t): Ergebnis => ({ art: 'inhalt', treffer: t })) });
    }
    if (m === 'alles') liste.push({ titel: T.palette.befehle, eintraege: befehle() });
    return liste.filter((g) => g.eintraege.length > 0);
  });

  const flach = $derived(gruppen.flatMap((g) => g.eintraege));

  /** Name wie im Baum: gleichnamige Seiten eines Ordners (`probe.md`, `probe.txt`) mit Endung. */
  function trefferName(t: SuchTreffer): string {
    const id = arbeitsbereich.knoten(t.pfad)?.id;
    return (id && knotenAnzeige(arbeitsbereich.zustand.baum, id)) || t.titel;
  }

  function trefferSymbol(t: SuchTreffer, art: 'seite' | 'inhalt'): string {
    if (art === 'inhalt') return 'fa-solid fa-align-left';
    return istReinText(t.pfad) ? 'fa-regular fa-file' : 'fa-regular fa-file-lines';
  }

  $effect(() => {
    void anfrage.text;
    void anfrage.modus;
    wahl = 0;
  });

  function schliessen(): void {
    sitzung.palette = null;
  }

  function ausfuehren(e: Ergebnis): void {
    schliessen();
    if (e.art === 'befehl') {
      const b = e.befehl;
      setTimeout(() => b.ausfuehren(), 0);
    } else void aktion.seiteOeffnen(e.treffer.pfad, e.art === 'inhalt' ? e.treffer.anker : undefined);
  }

  async function sichtbarMachen(): Promise<void> {
    await tick();
    listeEl?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }

  function tasten(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      schliessen();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      wahl = naechsteWahl(wahl, flach.length, e.key === 'ArrowDown' ? 1 : -1);
      void sichtbarMachen();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const ziel = flach[wahl];
      if (ziel) ausfuehren(ziel);
    } else fokusFalle(e, fenster);
  }

  const platzhalter = $derived(
    modus === 'seiten' ? T.palette.platzhalterSeiten : modus === 'inhalte' ? T.palette.platzhalterInhalte : modus === 'befehle' ? T.palette.platzhalterBefehle : T.palette.platzhalter,
  );

  onMount(() => {
    const vorher = document.activeElement as HTMLElement | null;
    feld.focus();
    feld.setSelectionRange(eingabe.length, eingabe.length);
    return () => vorher?.focus?.({ preventScroll: true });
  });

  function stelleVon(e: Ergebnis): number {
    return flach.indexOf(e);
  }
</script>

<div
  class="hintergrund"
  use:portal
  use:meldungenAusweichen
  use:hintergrundSchliesst={{ schliessen, flaeche: () => fenster }}
  role="presentation"
>
  <div bind:this={fenster} class="kt-schwebend palette" role="dialog" aria-modal="true" aria-label={T.befehle.palette} tabindex="-1" onkeydown={tasten}>
    <div class="feldzeile">
      <i class="fa-solid fa-magnifying-glass"></i>
      <input use:tastatur={'suche'}
        bind:this={feld}
        bind:value={eingabe}
        class="feld"
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-liste"
        aria-activedescendant={flach.length ? `palette-${wahl}` : undefined}
        aria-autocomplete="list"
        placeholder={platzhalter}
        autocomplete="off"
      />
      {#if anzeige.beruehrung}
        <!-- Ohne Esc-Taste und mit Tastatur bleibt neben dem Fenster kaum Fläche zum Wegtippen. -->
        <button class="kt-symbolknopf" title={T.dialog.schliessen} aria-label={T.dialog.schliessen} onclick={schliessen}>
          <i class="fa-solid fa-xmark"></i>
        </button>
      {/if}
    </div>
    <div class="liste" id="palette-liste" role="listbox" bind:this={listeEl} aria-label={T.befehle.palette}>
      {#if !bereichOffen && anfrage.modus !== 'befehle'}
        <p class="hinweis">{T.palette.ohneBereich}</p>
      {/if}
      {#each gruppen as g (g.titel)}
        <div class="gruppe" role="group" aria-label={g.titel}>
          <div class="gruppe-kopf">{g.titel}</div>
          {#each g.eintraege as e, i (i)}
            {@const stelle = stelleVon(e)}
            <!-- Aus dem Baustein: Titel, Ort und Ausschnitt brechen um, Haken und Kürzel rücken bei
                 Platzmangel rechtsbündig in eine eigene Zeile. -->
            {#if e.art === 'befehl'}
              {@const an = !!e.befehl.an?.()}
              {@const kuerzel = gueltigesKuerzel(e.befehl.kuerzel)}
              {#snippet befehlZusatz()}
                <!-- Schalter (Befehl.an): Ein Haken zeigt, dass er gerade an ist. -->
                {#if an}<i class="fa-solid fa-check haken" aria-hidden="true"></i>{/if}
                {#if kuerzel}<Tasten {kuerzel} />{/if}
              {/snippet}
              <MenueEintrag
                id="palette-{stelle}"
                klasse={['eintrag', { gewaehlt: stelle === wahl }]}
                symbol={e.befehl.symbol ?? 'fa-solid fa-terminal'}
                titel={e.befehl.titel}
                rechts={an || kuerzel ? befehlZusatz : undefined}
                role="option"
                aria-selected={stelle === wahl}
                aria-checked={e.befehl.an ? an : undefined}
                tabindex={-1}
                onpointermove={() => (wahl = stelle)}
                onclick={() => ausfuehren(e)}
              />
            {:else}
              {@const k = arbeitsbereich.knoten(e.treffer.pfad)}
              {@const ausschnitt = e.art === 'inhalt' ? e.treffer.ausschnitt : undefined}
              {#snippet trefferUnter()}
                {#if e.treffer.ort}<span class="ort">{e.treffer.ort}</span>{/if}
                {#if ausschnitt}
                  <span class="ausschnitt">
                    {#each ausschnittTeile(ausschnitt, e.treffer.fundstellen) as teil, j (j)}
                      {#if teil.treffer}<mark>{teil.text}</mark>{:else}{teil.text}{/if}
                    {/each}
                  </span>
                {/if}
              {/snippet}
              <MenueEintrag
                id="palette-{stelle}"
                klasse={['eintrag', { gewaehlt: stelle === wahl }]}
                titel={trefferName(e.treffer)}
                unter={e.treffer.ort || ausschnitt ? trefferUnter : undefined}
                role="option"
                aria-selected={stelle === wahl}
                tabindex={-1}
                onpointermove={() => (wahl = stelle)}
                onclick={() => ausfuehren(e)}
              >
                {#snippet vorn()}<span class="symbol">{#if k?.symbol}{k.symbol}{:else}<i class={trefferSymbol(e.treffer, e.art)}></i>{/if}</span>{/snippet}
              </MenueEintrag>
            {/if}
          {/each}
        </div>
      {/each}
      {#if flach.length === 0 && (bereichOffen || anfrage.modus === 'befehle')}
        <p class="hinweis">{anfrage.text ? T.palette.keine : T.palette.tippen}</p>
      {/if}
    </div>
    <div class="fuss" aria-hidden="true">
      <span><kbd class="kt-kbd">↑</kbd><kbd class="kt-kbd">↓</kbd> {T.palette.hilfe.waehlen}</span>
      <span><kbd class="kt-kbd">↵</kbd> {T.palette.hilfe.oeffnen}</span>
      <span><kbd class="kt-kbd">Esc</kbd> {T.palette.hilfe.schliessen}</span>
      <span class="anzahl">{T.palette.anzahl(flach.length)}</span>
    </div>
  </div>
</div>

<style>
  /* Wie Dialog: oben unter dem Geräterand, unten über der Bildschirmtastatur und dem Platz der Meldungen. */
  .hintergrund {
    position: fixed;
    inset: 0 0 var(--kt-tastatur, 0px) 0;
    z-index: 55;
    display: flex;
    justify-content: center;
    align-items: flex-start;
    --kt-schicht-unten: 1rem;
    padding: calc(var(--kt-rand-oben, 0px) + max(1rem, 12vh)) calc(var(--kt-rand-rechts, 0px) + 1rem)
      max(var(--kt-schicht-unten), var(--kt-meldungen-frei, 0px)) calc(var(--kt-rand-links, 0px) + 1rem);
    background: var(--kt-abdunkeln);
  }
  .palette {
    display: flex;
    flex-direction: column;
    width: 100%;
    max-width: 40rem;
    max-height: min(36rem, 100%);
    overflow: hidden;
  }
  .feldzeile {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-3);
    padding: 0 var(--kt-abstand-4);
    border-bottom: 1px solid var(--kt-linie);
  }
  .feldzeile > i { color: var(--kt-symbol); }
  .feld {
    flex: 1;
    min-width: 0;
    min-height: 3rem;
    border: 0;
    background: transparent;
    color: var(--kt-text);
    font-size: max(1.05rem, var(--kt-eingabe-mindestschrift));
  }
  .feld::placeholder { color: var(--kt-platzhalter); }
  .liste {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: var(--kt-abstand-1);
  }
  .gruppe + .gruppe { margin-top: var(--kt-abstand-2); }
  .gruppe-kopf {
    padding: var(--kt-abstand-2) var(--kt-abstand-3) var(--kt-abstand-1);
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--kt-text-gedimmt);
  }
  /* Einträge aus dem Baustein; das Zeichen vorn ist 1.1rem breit und begrenzt den Titel daneben. */
  .liste { --kt-menue-vorn: 1.1rem; }
  .liste :global(.eintrag) {
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: var(--kt-abstand-1) var(--kt-abstand-3);
    font-size: 0.9rem;
  }
  .liste :global(.eintrag > i), .symbol { width: 1.1rem; flex: none; text-align: center; color: var(--kt-symbol); }
  .liste :global(.eintrag .kt-menue-titel) { font-weight: 500; }
  .liste :global(.eintrag .rechts) { display: inline-flex; align-items: center; gap: var(--kt-abstand-3); font-size: inherit; }
  .ort { display: block; }
  .ausschnitt { display: block; font-size: 0.8rem; }
  mark { background: var(--kt-mark-gelb); color: inherit; border-radius: 2px; }
  .haken { color: var(--kt-text-gedimmt); font-size: 0.8rem; }
  .hinweis {
    margin: 0;
    padding: var(--kt-abstand-4) var(--kt-abstand-3);
    color: var(--kt-text-gedimmt);
    font-size: 0.9rem;
    text-align: center;
  }
  .fuss {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--kt-abstand-4);
    padding: var(--kt-abstand-2) var(--kt-abstand-4);
    border-top: 1px solid var(--kt-linie);
    color: var(--kt-text-gedimmt);
    font-size: 0.75rem;
  }
  .fuss kbd { margin-right: 2px; }
  .anzahl { margin-left: auto; }
  @media (max-width: 48rem) {
    .hintergrund {
      --kt-schicht-unten: 0.5rem;
      padding: calc(var(--kt-rand-oben, 0px) + 0.5rem) calc(var(--kt-rand-rechts, 0px) + 0.5rem)
        max(var(--kt-schicht-unten), var(--kt-meldungen-frei, 0px)) calc(var(--kt-rand-links, 0px) + 0.5rem);
    }
    .fuss span:not(.anzahl) { display: none; }
  }
</style>
