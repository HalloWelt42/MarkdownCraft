<!--
  Kopfleiste der Schreibseite (Entwurf Schreibseite 02, Variante "A mit großer Stufe aus C"): eine einzige
  Leiste statt Seitenkopf, Werkzeugleiste und Griff. Oben links sitzt genau ein Schalter mit den Stufen Zu, Normal und
  Groß. Eingeklappt bleibt nur das Blatt, und der Schalter schwebt an seiner Stelle; ein Tipp holt die zuletzt gewählte
  Stufe zurück. Zwei Finger tippen bleibt Rückgängig.

  Teile in fester Reihenfolge: Schalter, Zurück und Titel | Werkzeuge | Eigenschaften des Werkzeugs | Platz | Rückgängig
  und Wiederholen | Papier, Mehr und "Fertig" (Stufe 6, nur aus einem Handschrift-Block geöffnet). Welche Form die Leiste
  annimmt, entscheidet allein der Platz: die erste, in die alles ohne Rollen passt (normal eine Zeile, sonst oben Zurück,
  Titel, Verlauf, Papier und Mehr und darunter die Stifte; groß die Stifte mit Namen und 56 px großen Tasten in zwei oder
  drei Reihen). In einer Zeile weicht nur der Titel. Die Eigenschaften halten den Platz des breitesten Werkzeugs frei,
  damit die Leiste beim Wechsel des Werkzeugs nicht springt. Am Telefon (Lesefassung) stehen nur Schalter, Zurück, Titel,
  Mehr und "Fertig". Seitenleiste, Darstellung, Netz und Speicherzustand stehen unter "Mehr" (ein Punkt am Knopf zeigt
  einen Zustand, der Aufmerksamkeit braucht). Eingeklappt meldet die Leiste, wo der Schalter schwebt (`schalter`), damit
  die Menüs auf dem Blatt ihn nicht verdecken.
-->
<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { farbenFuer, staerkenFuer } from '../../handschrift/auswahl';
  import { FORMARTEN } from '../../handschrift/formen/modell';
  import type { Rahmen } from '../../handschrift/modell';
  import { VORGABEN } from '../../handschrift/vorgaben';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { dokumente } from '../../kern/dokument.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { T } from '../../texte/huelle';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import MenueKnopf from '../kopf/MenueKnopf.svelte';
  import SpeichernUnter from '../kopf/SpeichernUnter.svelte';
  import DarstellungsWahl from '../leiste/DarstellungsWahl.svelte';
  import { hefte } from '../handschrift/hefte.svelte';
  import { leisteSichtbar } from '../zustand/flaechen';
  import { sitzung } from '../zustand/sitzung.svelte';
  import FertigTaste from './FertigTaste.svelte';
  import FormSymbol from './FormSymbol.svelte';
  import Papierwahl from './Papierwahl.svelte';
  import SchreibMenue from './SchreibMenue.svelte';
  import { istStift, type Schreibflaeche, type Werkzeug } from './flaeche';
  import { notizTitel, ruecksprung } from './ruecksprung';

  interface Props {
    flaeche: Schreibflaeche | null;
    /** Lesefassung (Telefon): keine Werkzeuge, kein Papier. */
    lesen: boolean;
    /** Die Datei ließ sich nicht als Handschrift lesen: nur Weg zurück und Menü. */
    unlesbar: boolean;
    kannZurueck: boolean;
    kannVor: boolean;
    ablageVoll: boolean;
    einfuegen: () => void;
    /** Eingeklappt: wo der Schalter schwebt (Pixel der Schreibseite), sonst null; Menüs auf dem Blatt rücken von ihm weg. */
    schalter?: Rahmen | null;
  }

  let { flaeche, lesen, unlesbar, kannZurueck, kannVor, ablageVoll, einfuegen, schalter = $bindable(null) }: Props = $props();

  const wahl = einstellungen.schreibseite;
  const ohneWerkzeuge = $derived(lesen || unlesbar);
  const zu = $derived(wahl.leisteZu);
  const gross = $derived(wahl.leisteGross && !ohneWerkzeuge);
  const pfad = $derived(dokumente.zustand.aktuell?.pfad);
  const ziel = $derived.by(() => {
    void arbeitsbereich.zustand.baum;
    return ruecksprung(pfad);
  });
  const titel = $derived.by(() => {
    void arbeitsbereich.zustand.baum;
    void hefte.umgebung(pfad ?? '');
    return notizTitel(pfad);
  });

  const WERKZEUGE: [Werkzeug, string, string][] = [
    ['fueller', 'fa-solid fa-pen-nib', T.schreibseite.fueller],
    ['bleistift', 'fa-solid fa-pencil', T.schreibseite.bleistift],
    ['marker', 'fa-solid fa-highlighter', T.schreibseite.marker],
    ['radierer', 'fa-solid fa-eraser', T.schreibseite.radierer],
    ['lasso', 'fa-solid fa-draw-polygon', T.schreibseite.lasso],
    ['formen', 'fa-solid fa-shapes', T.schreibseite.formen],
  ];
  const FORM_WAHL = ['auto', ...FORMARTEN] as const;

  /** Durchmesser der Punkte für die Stärken in der Leiste (Pixel), je Werkzeug Fein, Mittel, Breit. */
  const PUNKTE = [5, 8, 12];
  const PUNKT_RADIERER: Record<number, number> = { 12: 6, 24: 11, 44: 18 };

  /** Farbe und Stärke des gewählten Stifts, je Werkzeug gemerkt. */
  const stiftWahl = $derived(wahl.werkzeug === 'bleistift' ? wahl.bleistift : wahl.werkzeug === 'marker' ? wahl.marker : { farbe: wahl.farbe, staerke: wahl.staerke });

  function farbeWaehlen(id: string): void {
    if (wahl.werkzeug === 'bleistift') wahl.bleistift.farbe = id;
    else if (wahl.werkzeug === 'marker') wahl.marker.farbe = id;
    else wahl.farbe = id;
  }

  function staerkeWaehlen(wert: number): void {
    if (wahl.werkzeug === 'bleistift') wahl.bleistift.staerke = wert;
    else if (wahl.werkzeug === 'marker') wahl.marker.staerke = wert;
    else wahl.staerke = wert;
  }

  function farbName(id: string): string {
    return T.schreibseite.farben[id] ?? T.schreibseite.markerFarben[id] ?? id;
  }

  // ---------- Form der Leiste nach Platz ----------

  type Teil = 'app' | 'werkzeuge' | 'kontext' | 'platz' | 'verlauf' | 'seite';
  type LeistenForm = 'eine' | 'zeilen' | 'gross-zwei' | 'gross-drei';
  const REIHEN: Record<LeistenForm, Teil[][]> = {
    eine: [['app', 'werkzeuge', 'kontext', 'platz', 'verlauf', 'seite']],
    zeilen: [['app', 'platz', 'verlauf', 'seite'], ['werkzeuge', 'kontext']],
    'gross-zwei': [['app', 'platz', 'verlauf', 'seite'], ['werkzeuge', 'kontext']],
    'gross-drei': [['app', 'platz', 'verlauf', 'seite'], ['werkzeuge'], ['kontext']],
  };
  const NUR_LESEN: Teil[][] = [['app', 'platz', 'seite']];
  const kandidaten = $derived<LeistenForm[]>(ohneWerkzeuge ? ['eine'] : gross ? ['gross-zwei', 'gross-drei'] : ['eine', 'zeilen']);

  let form = $state<LeistenForm>('eine');
  let titelZeigen = $state(true);
  let leisteEl = $state<HTMLDivElement | null>(null);
  const reihen = $derived(ohneWerkzeuge ? NUR_LESEN : REIHEN[form]);

  /** Passt jede Reihe ohne Rollen, und ragt nichts aus dem Teil mit Schalter und Titel? */
  function passt(el: HTMLElement): boolean {
    const voll = (x: Element) => x.scrollWidth <= x.clientWidth + 1;
    return [...el.querySelectorAll('.reihe')].every(voll) && [...el.querySelectorAll('.app')].every(voll);
  }

  let lauf = 0;
  /** Die erste Form, in die alles passt; in einer Zeile weicht der Titel, wenn er nicht ganz passt. */
  async function einpassen(): Promise<void> {
    const meins = ++lauf;
    const liste = kandidaten;
    for (const k of liste) {
      form = k;
      titelZeigen = true;
      await tick();
      if (meins !== lauf || !leisteEl) return;
      if (passt(leisteEl)) break;
    }
    const t = leisteEl?.querySelector('.titel');
    if (form === 'eine' && t && t.scrollWidth > t.clientWidth + 1) titelZeigen = false;
  }

  // Neu einpassen bei anderer Stufe, Schrift (Größe, Art, Dichte), Lesefassung, Titel und "Fertig"; die Breite
  // beobachtet der Beobachter.
  $effect(() => {
    void [kandidaten.join(), einstellungen.schriftgroesse, einstellungen.schriftart, einstellungen.dichte, titel, sitzung.rueckkehr, zu];
    if (!zu) void einpassen();
  });

  $effect(() => {
    const el = leisteEl;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let breite = 0;
    const beobachter = new ResizeObserver(() => {
      if (Math.abs(el.clientWidth - breite) < 0.5) return;
      breite = el.clientWidth;
      void einpassen();
    });
    beobachter.observe(el);
    return () => beobachter.disconnect();
  });

  // ---------- Schalter ----------

  let zeigenKnopf = $state<HTMLButtonElement | null>(null);
  let zuKnopf = $state<HTMLButtonElement | null>(null);
  let zeigenGroesse = $state({ breite: 0, hoehe: 0 });

  // Der schwebende Schalter liegt über dem Blatt: Wo er sitzt, meldet die Leiste der Seite (auch nach anderer Schrift).
  $effect(() => {
    const k = zeigenKnopf;
    void [zeigenGroesse.breite, zeigenGroesse.hoehe];
    schalter = zu && k ? { x0: k.offsetLeft, y0: k.offsetTop, x1: k.offsetLeft + k.offsetWidth, y1: k.offsetTop + k.offsetHeight } : null;
  });

  async function einklappen(): Promise<void> {
    papierOffen = false;
    menueOffen = false;
    wahl.leisteZu = true;
    await tick();
    zeigenKnopf?.focus({ preventScroll: true });
  }

  async function aufklappen(): Promise<void> {
    wahl.leisteZu = false;
    await tick();
    zuKnopf?.focus({ preventScroll: true });
  }

  // ---------- Schwebendes ----------

  let papierKnopf = $state<HTMLButtonElement | null>(null);
  let menueKnopf = $state<HTMLButtonElement | null>(null);
  let papierOffen = $state(false);
  let menueOffen = $state(false);
  /** Darstellung öffnet hier, solange die Seitenleiste zu ist (sonst dort an ihrem Knopf). */
  const darstellungHier = $derived(sitzung.darstellungOffen && !leisteSichtbar());
  const schwebAnker = $derived(menueKnopf ?? zeigenKnopf);
</script>

{#snippet taste(name: string, aktiv: boolean, handlung: () => void, inhalt: Snippet, extra: { gesperrt?: boolean; druck?: boolean; beschriftet?: boolean } = {})}
  <button class="taste" class:aktiv class:beschriftet={extra.beschriftet} title={name} aria-label={name}
    aria-pressed={extra.druck === false ? undefined : aktiv} disabled={extra.gesperrt} onclick={handlung}>
    {@render inhalt()}{#if extra.beschriftet}<span class="name">{name}</span>{/if}
  </button>
{/snippet}

{#snippet app()}
  <div class="teil app">
    <span class="stufen" role="radiogroup" aria-label={T.schreibseite.leiste}>
      <button bind:this={zuKnopf} class="taste schalter" role="radio" aria-checked="false" title={T.schreibseite.leisteZu}
        aria-label={T.schreibseite.leisteZu} onclick={einklappen}><i class="fa-solid fa-angle-up"></i></button>
      <button class="taste schalter" class:aktiv={!gross} role="radio" aria-checked={!gross} title={T.schreibseite.leisteNormal}
        aria-label={T.schreibseite.leisteNormal} onclick={() => (wahl.leisteGross = false)}>
        <svg class="stufe" viewBox="0 0 16 16" aria-hidden="true"><rect x="4.5" y="4.5" width="7" height="7" rx="1" /></svg>
      </button>
      {#if !ohneWerkzeuge}
        <button class="taste schalter" class:aktiv={gross} role="radio" aria-checked={gross} title={T.schreibseite.leisteGross}
          aria-label={T.schreibseite.leisteGross} onclick={() => (wahl.leisteGross = true)}>
          <svg class="stufe" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="13" rx="1" /></svg>
        </button>
      {/if}
    </span>
    <button class="taste" title={ziel.name} aria-label={ziel.name} onclick={() => void ziel.gehen()}>
      <i class={ziel.start ? 'fa-solid fa-house' : 'fa-solid fa-arrow-left'}></i>
    </button>
    {#if titelZeigen}<span class="titel" title={titel}>{titel}</span>{/if}
  </div>
{/snippet}

{#snippet werkzeuge()}
  <div class="teil werkzeuge">
    {#each WERKZEUGE as [id, symbol, name] (id)}
      {#snippet bild()}<i class={symbol}></i>{/snippet}
      {@render taste(name, wahl.werkzeug === id, () => (wahl.werkzeug = id), bild, { beschriftet: gross })}
    {/each}
  </div>
{/snippet}

{#snippet kontext()}
  <div class="teil kontext">
    {#if istStift(wahl.werkzeug)}
      {@const art = wahl.werkzeug}
      {#each farbenFuer(art) as t (t.id)}
        {#snippet bild()}<span class="farbe" style:background={`var(--kt-${t.id})`}></span>{/snippet}
        {@render taste(farbName(t.id), stiftWahl.farbe === t.id, () => farbeWaehlen(t.id), bild)}
      {/each}
      <span class="trenner" aria-hidden="true"></span>
      {#each staerkenFuer(art) as s, i (s.wert)}
        {#snippet bild()}<span class="staerke" class:eckig={art === 'marker'} style:--d={`${PUNKTE[i] ?? 8}px`}></span>{/snippet}
        {@render taste(T.schreibseite.staerken[s.name] ?? s.name, stiftWahl.staerke === s.wert, () => staerkeWaehlen(s.wert), bild)}
      {/each}
    {:else if wahl.werkzeug === 'radierer'}
      {#each VORGABEN.radierer.staerken as s (s.wert)}
        {#snippet bild()}<span class="staerke" style:--d={`${PUNKT_RADIERER[s.wert] ?? 11}px`}></span>{/snippet}
        {@render taste(T.schreibseite.radiererStaerke(T.schreibseite.staerken[s.name] ?? s.name), wahl.radierer === s.wert, () => (wahl.radierer = s.wert), bild)}
      {/each}
      <span class="trenner" aria-hidden="true"></span>
      {#snippet marker()}<i class="fa-solid fa-highlighter"></i>{/snippet}
      {@render taste(T.schreibseite.nurMarker, wahl.nurMarker, () => (wahl.nurMarker = !wahl.nurMarker), marker)}
    {:else if wahl.werkzeug === 'lasso'}
      {#snippet ablage()}<i class="fa-solid fa-paste"></i>{/snippet}
      {@render taste(T.schreibseite.einfuegen, false, einfuegen, ablage, { gesperrt: !ablageVoll, druck: false })}
      {#snippet alle()}<i class="fa-solid fa-object-group"></i>{/snippet}
      {@render taste(T.schreibseite.allesWaehlen, false, () => flaeche?.allesWaehlen(), alle, { druck: false })}
    {:else}
      {#each FORM_WAHL as art (art)}
        {#snippet bild()}<FormSymbol {art} />{/snippet}
        {@render taste(T.schreibseite.formArten[art], wahl.formArt === art, () => (wahl.formArt = art), bild)}
      {/each}
      <span class="trenner" aria-hidden="true"></span>
      {#snippet fuellung()}<i class="fa-solid fa-fill-drip"></i>{/snippet}
      {@render taste(T.schreibseite.neueGefuellt, wahl.formFuellung, () => (wahl.formFuellung = !wahl.formFuellung), fuellung)}
    {/if}
  </div>
{/snippet}

{#snippet verlauf()}
  <div class="teil verlauf">
    {#snippet zurueck()}<i class="fa-solid fa-rotate-left"></i>{/snippet}
    {@render taste(T.schreibseite.rueckgaengig, false, () => flaeche?.rueckgaengig(), zurueck, { gesperrt: !kannZurueck, druck: false })}
    {#snippet vor()}<i class="fa-solid fa-rotate-right"></i>{/snippet}
    {@render taste(T.schreibseite.wiederholen, false, () => flaeche?.wiederholen(), vor, { gesperrt: !kannVor, druck: false })}
  </div>
{/snippet}

{#snippet seite()}
  <div class="teil seite">
    {#if !ohneWerkzeuge}
      <button bind:this={papierKnopf} class="taste" class:aktiv={papierOffen} title={T.schreibseite.papier} aria-label={T.schreibseite.papier}
        aria-haspopup="dialog" aria-expanded={papierOffen} onclick={() => (papierOffen = !papierOffen)}><i class="fa-solid fa-grip-lines"></i></button>
    {/if}
    <span class="mehr"><MenueKnopf bind:knopf={menueKnopf} offen={menueOffen} mitZustand onclick={() => (menueOffen = !menueOffen)} /></span>
    <FertigTaste />
  </div>
{/snippet}

{#snippet teil(name: Teil)}
  {#if name === 'app'}{@render app()}
  {:else if name === 'werkzeuge'}{@render werkzeuge()}
  {:else if name === 'kontext'}{@render kontext()}
  {:else if name === 'verlauf'}{@render verlauf()}
  {:else if name === 'seite'}{@render seite()}
  {:else}<span class="platz" aria-hidden="true"></span>{/if}
{/snippet}

{#if zu}
  <!-- Eingeklappt schwebt der Schalter genau dort, wo er in der Leiste saß: zweimal tippen bringt dich zurück. -->
  <button bind:this={zeigenKnopf} bind:offsetWidth={zeigenGroesse.breite} bind:offsetHeight={zeigenGroesse.hoehe} class="zeigen kt-nicht-drucken"
    title={T.schreibseite.leisteZeigen} aria-label={T.schreibseite.leisteZeigen} aria-expanded="false" onclick={aufklappen}><i class="fa-solid fa-angle-down"></i></button>
{:else}
  <div bind:this={leisteEl} class="schreibleiste kt-nicht-drucken" class:gross role="toolbar" aria-label={T.schreibseite.werkzeuge}
    data-form={ohneWerkzeuge ? 'lesen' : form} data-titel={titelZeigen ? 'ja' : 'nein'}>
    {#each reihen as reihe, i (i)}
      <div class="reihe">
        {#each reihe as name (name)}{@render teil(name)}{/each}
      </div>
    {/each}
  </div>
{/if}

{#if papierOffen && !zu}
  <Papierwahl anker={papierKnopf} onschliessen={() => (papierOffen = false)} />
{/if}
{#if menueOffen && !zu}
  <SchreibMenue anker={menueKnopf} {lesen} mitStart={!ziel.start} onschliessen={() => (menueOffen = false)} />
{/if}
{#if darstellungHier}
  <Schwebend anker={schwebAnker} art="popover" lage="unten-rechts" klasse="darstellung" beschriftung={T.darstellung.titel}
    onschliessen={() => (sitzung.darstellungOffen = false)}>
    <DarstellungsWahl />
  </Schwebend>
{/if}
{#if sitzung.speichernUnterOffen}
  <SpeichernUnter anker={schwebAnker} onschliessen={() => (sitzung.speichernUnterOffen = false)} />
{/if}

<style>
  .schreibleiste {
    /* Tasten wachsen mit der Schrift nur bis zum Tippziel (44 px), die Symbole wachsen weiter mit. */
    --taste: max(var(--kt-tippziel), min(var(--kt-knopf), 44px));
    --linie-lang: 1.4rem;
    display: flex;
    flex-direction: column;
    flex: none;
    min-width: 0;
    background: var(--kt-flaeche-leiste);
    border-bottom: 1px solid var(--kt-linie);
  }
  .reihe {
    display: flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    padding: var(--kt-abstand-1) 8px;
    overflow: hidden;
  }
  .reihe + .reihe { padding-top: 0; }
  .teil { display: flex; align-items: center; gap: 2px; flex: none; }
  .app { flex: 0 1 auto; min-width: 0; overflow: hidden; }
  .platz { flex: 1 1 var(--kt-abstand-3); min-width: var(--kt-abstand-3); }
  /*
   * Die Eigenschaften halten den Platz des breitesten Werkzeugs frei (Stifte: fünf Farben, Trenner, drei Stärken), damit
   * die Leiste beim Wechsel des Werkzeugs dieselbe Form behält.
   */
  .kontext { min-width: calc(8 * var(--taste) + 25px); }
  /* Eine Linie zwischen benachbarten Teilen derselben Reihe; die Lücke vor dem Verlauf trennt ohne Linie. */
  .reihe > .teil + .teil::before, .trenner {
    content: '';
    flex: none;
    width: 1px;
    height: var(--linie-lang);
    margin: 0 4px;
    background: var(--kt-linie);
  }
  .titel {
    flex: 0 1 auto;
    min-width: 0;
    margin: 0 var(--kt-abstand-2) 0 var(--kt-abstand-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--kt-text);
  }
  .stufen { display: inline-flex; gap: 2px; flex: none; }
  .stufe { width: 1.05em; height: 1.05em; fill: currentColor; }
  .taste, .zeigen, .mehr :global(.menueknopf) {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: var(--taste);
    height: var(--taste);
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-symbol);
    font-size: 0.95rem;
    touch-action: manipulation;
  }
  .mehr { display: contents; }
  .taste:hover, .taste:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .taste.aktiv { background: var(--kt-flaeche-aktiv); color: var(--kt-text); }
  .taste:disabled { opacity: 0.4; cursor: default; background: transparent; }
  .farbe {
    display: block;
    width: 1.05rem;
    height: 1.05rem;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--kt-text) 14%, transparent);
  }
  .staerke { display: block; width: var(--d); height: var(--d); border-radius: 50%; background: currentColor; }
  .staerke.eckig { border-radius: 2px; }
  .seite :global(.fertig) { margin-left: 4px; }

  /* Groß: nur die Tasten des Stifts wachsen, die Werkzeuge tragen ihren Namen. */
  .gross :is(.werkzeuge, .kontext) { --taste: 56px; --linie-lang: 2rem; }
  .gross :is(.werkzeuge, .kontext) .taste { font-size: 1.2rem; }
  .gross .kontext .farbe { width: 1.55rem; height: 1.55rem; }
  .gross .kontext .staerke { width: calc(var(--d) * 1.4); height: calc(var(--d) * 1.4); }
  .taste.beschriftet { flex-direction: column; gap: 3px; width: auto; min-width: 64px; padding: 0 6px; }
  .name { font-size: 0.7rem; font-weight: 500; line-height: 1; white-space: nowrap; }
  .taste.aktiv .name { font-weight: 600; }

  /* Eingeklappt: nur das Blatt, der Schalter schwebt genau dort, wo er in der Leiste saß (erste Taste der ersten Reihe). */
  .zeigen {
    --taste: max(var(--kt-tippziel), min(var(--kt-knopf), 44px));
    position: absolute;
    top: var(--kt-abstand-1);
    left: 8px;
    z-index: 9;
    background: var(--kt-flaeche-schwebend);
    box-shadow: var(--kt-schatten);
  }
  .zeigen:hover, .zeigen:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
</style>
