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

  Buchseite (`buch`,, Entwurf Buchseiten 01): links "Zurück ins Buch" mit Titel und Seite, rechts der Zettel für
  mehr Platz, Mehr und "Fertig". Die Werkzeuge stehen in einer zweiten Reihe und nur, solange eine Kachel offen ist. Die
  Stufen entfallen, die Leiste ist immer normal groß.
-->
<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { paletteVon, pxMm, leistenBreiten, stiftVon } from '../../handschrift/stifte';
  import { uebungsPapier } from '../../handschrift/papier/uebungslinien';
  import { zahl } from '../../sprachen/format';
  import { FORMARTEN } from '../../handschrift/formen/modell';
  import type { Rahmen } from '../../handschrift/modell';
  import { VORGABEN } from '../../handschrift/vorgaben';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import * as aktion from '../dienste/aktionen';
  import { dokumente } from '../../kern/dokument.svelte';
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
  import PapierDialog from '../papier/PapierDialog.svelte';
  import { zeichenhilfe } from './hilfeZustand.svelte';
  import { HILFE_ARTEN, type HilfeArt } from '../../handschrift/zeichenhilfe';
  import { schreibzustand } from './zustand.svelte';
  import type { Papier } from '../../handschrift/papier/papier';
  import { einstellungen, papierNeuerSeitenSetzen } from '../../kern/einstellungen.svelte';
  import SchreibMenue from './SchreibMenue.svelte';
  import { istStift, type Schreibflaeche, type Werkzeug } from './flaeche';
  import StiftMenue from './StiftMenue.svelte';
  import StrichProbe from './StrichProbe.svelte';
  import { aktiveArt, artWaehlen, stiftNehmen, werteAendern, werteVon } from './stiftbedienung';
  import { gleich, wahlVon, type StiftWahl } from '../../handschrift/stiftwahl';
  import { notizTitel, ruecksprung } from './ruecksprung';
  import type { BuchSicht } from './buchsicht.svelte';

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
    /** Das Blatt ist eine Buchseite. */
    buch?: BuchSicht;
  }

  let { flaeche, lesen, unlesbar, kannZurueck, kannVor, ablageVoll, einfuegen, schalter = $bindable(null), buch }: Props = $props();

  const wahl = einstellungen.schreibseite;
  const ohneWerkzeuge = $derived(lesen || unlesbar);
  const zu = $derived(wahl.leisteZu && !buch);
  const gross = $derived(wahl.leisteGross && !ohneWerkzeuge && !buch);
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

  /** Neben dem Stift (eine Taste für alle) die übrigen Werkzeuge. */
  const WERKZEUGE: [Werkzeug, string, string][] = [
    ['radierer', 'fa-solid fa-eraser', T.schreibseite.radierer],
    ['lasso', 'fa-solid fa-draw-polygon', T.schreibseite.lasso],
    ['formen', 'fa-solid fa-shapes', T.schreibseite.formen],
  ];
  const FORM_WAHL = ['auto', ...FORMARTEN] as const;
  /** Lineal und Geodreieck: Symbol und Name; ein Tipp legt sie auf das Blatt oder nimmt sie weg. */
  const HILFE_SYMBOL: Record<HilfeArt, string> = { lineal: 'fa-solid fa-ruler', geodreieck: 'fa-solid fa-compass-drafting' };

  const PUNKT_RADIERER: Record<number, number> = { 12: 6, 24: 11, 44: 18 };

  /** Der Stift der Leiste: gewählt, sonst der zuletzt gewählte; seine Farbe, Breite und Winkel. */
  const art = $derived(aktiveArt(wahl));
  const werte = $derived(werteVon(wahl, art));
  const stiftAn = $derived(istStift(wahl.werkzeug));
  const fein = $derived(stiftVon(art).gruppe === 'kalligrafie');

  function farbeWaehlen(id: string): void {
    werteAendern(wahl, art, { farbe: id });
  }

  function staerkeWaehlen(wert: number): void {
    werteAendern(wahl, art, { staerke: wert });
  }

  /** Feinschritt der Breite (Kalligrafie): ein Viertelmillimeter, in den Grenzen des Stifts. */
  function feiner(richtung: 1 | -1): void {
    const st = stiftVon(art);
    const schritt = st.schritt * 5;
    const neu = Math.min(st.spanne.max, Math.max(st.spanne.min, Math.round((werte.staerke + richtung * schritt) / schritt) * schritt));
    werteAendern(wahl, art, { staerke: Math.round(neu * 100) / 100 });
  }

  const mm = (px: number): string => T.stifte.mm(zahl(pxMm(px), { maximumFractionDigits: 2 }));
  const stiftName = (a: string): string => T.stifte.namen[a] ?? a;
  const stiftBeschreibung = (s: StiftWahl): string => T.stifte.nehmen(stiftName(s.art), farbName(s.farbe), mm(s.staerke));
  // Derselbe Vergleich wie beim Stern im Stiftmenü: Ein Liebling ist genau dann gewählt, wenn das Menü ihn als Liebling zeigt.
  const gleicherStift = (s: StiftWahl): boolean => stiftAn && gleich(s, wahlVon(art, werte));

  // ---------- Stiftmenü ----------

  let stiftKnopf = $state<HTMLButtonElement | null>(null);
  let stiftMenueOffen = $state(false);

  function stiftTaste(): void {
    if (stiftAn) stiftMenueOffen = !stiftMenueOffen;
    else artWaehlen(wahl, art);
  }

  /** Übungslinien für die Feder: Papier des offenen Blatts als Befehl, zurücknehmbar wie jede Papierwahl. */
  function uebungslinien(federMm: number): void {
    const f = schreibzustand.flaeche;
    if (!f) return;
    f.papierSetzen(uebungsPapier(f.blatt.papier, federMm));
    stiftMenueOffen = false;
  }

  function farbName(id: string): string {
    return T.schreibseite.farben[id] ?? T.schreibseite.markerFarben[id] ?? id;
  }

  // ---------- Form der Leiste nach Platz ----------

  type Teil = 'app' | 'werkzeuge' | 'hilfen' | 'kontext' | 'platz' | 'verlauf' | 'seite';
  type LeistenForm = 'eine' | 'zeilen' | 'zeilen-hilfen' | 'drei' | 'gross-zwei' | 'gross-drei' | 'kopf';
  const REIHEN: Record<LeistenForm, Teil[][]> = {
    eine: [['app', 'werkzeuge', 'kontext', 'platz', 'verlauf', 'seite']],
    zeilen: [['app', 'platz', 'verlauf', 'seite'], ['werkzeuge', 'kontext']],
    // iPad mini hochkant: Mit Lineal und Geodreieck wäre die zweite Reihe zu breit; in der ersten ist Platz.
    'zeilen-hilfen': [['app', 'platz', 'hilfen', 'verlauf', 'seite'], ['werkzeuge', 'kontext']],
    // Noch schmaler (geteilter Bildschirm): die Eigenschaften in einer eigenen Reihe.
    drei: [['app', 'platz', 'verlauf', 'seite'], ['werkzeuge'], ['kontext']],
    'gross-zwei': [['app', 'platz', 'verlauf', 'seite'], ['werkzeuge', 'kontext']],
    'gross-drei': [['app', 'platz', 'verlauf', 'seite'], ['werkzeuge'], ['kontext']],
    // Ganze Buchseite: Geschrieben wird erst in einer Kachel.
    kopf: [['app', 'platz', 'verlauf', 'seite']],
  };
  const NUR_LESEN: Teil[][] = [['app', 'platz', 'seite']];
  const kandidaten = $derived<LeistenForm[]>(ohneWerkzeuge ? ['eine'] : buch ? (buch.kachel ? ['zeilen', 'zeilen-hilfen', 'drei'] : ['kopf']) : gross ? ['gross-zwei', 'gross-drei'] : ['eine', 'zeilen', 'zeilen-hilfen', 'drei']);

  let form = $state<LeistenForm>('eine');
  let titelZeigen = $state(true);
  let leisteEl = $state<HTMLDivElement | null>(null);
  const reihen = $derived(ohneWerkzeuge ? NUR_LESEN : REIHEN[form]);
  /** Lineal und Geodreieck stehen bei den Werkzeugen, außer sie haben in dieser Form einen eigenen Platz. */
  const hilfenEigen = $derived(reihen.some((r) => r.includes('hilfen')));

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
  let schwebeEl = $state<HTMLDivElement | null>(null);
  let zuKnopf = $state<HTMLButtonElement | null>(null);
  let zeigenGroesse = $state({ breite: 0, hoehe: 0 });

  /** Eingeklappt neben dem Schalter: Lieblinge, dahinter die zuletzt benutzten Stifte. */
  const schnellwahl = $derived(ohneWerkzeuge ? [] : [...wahl.lieblinge, ...wahl.zuletzt]);

  // Der schwebende Schalter liegt samt Schnellwahl über dem Blatt: Wo er sitzt, meldet die Leiste der Seite (auch nach
  // anderer Schrift oder anderen Lieblingen).
  $effect(() => {
    const k = schwebeEl;
    void [zeigenGroesse.breite, zeigenGroesse.hoehe, schnellwahl.length];
    schalter = zu && k ? { x0: k.offsetLeft, y0: k.offsetTop, x1: k.offsetLeft + k.offsetWidth, y1: k.offsetTop + k.offsetHeight } : null;
  });

  async function einklappen(): Promise<void> {
    papierOffen = false;
    menueOffen = false;
    stiftMenueOffen = false;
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

  let menueKnopf = $state<HTMLButtonElement | null>(null);
  let papierOffen = $state(false);

  /** Papier aus der Papierwahl: für das offene Blatt als Befehl (zurücknehmbar) oder für neue Seiten. */
  function papierUebernehmen(papier: Papier, ziel: 'seite' | 'neue'): void {
    if (ziel === 'seite') schreibzustand.flaeche?.papierSetzen(papier);
    else papierNeuerSeitenSetzen(papier);
    papierOffen = false;
  }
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

{#snippet buchApp(b: BuchSicht)}
  <div class="teil app">
    <button class="taste" title={T.buchseite.zurueck} aria-label={T.buchseite.zurueck} onclick={() => void b.zurueckInsBuch(ziel.gehen)}><i class="fa-solid fa-book-open"></i></button>
    <span class="titel" title={b.buch?.titel}>{b.buch?.titel} <span class="leise">{b.buch ? T.buchseite.seite(b.buch.gedruckt ?? String(b.buch.seite)) : ''}</span></span>
  </div>
{/snippet}

{#snippet buchSeite(b: BuchSicht)}
  {@const k = b.kachel}
  {@const voll = b.beschrieben(k)}
  <div class="teil seite">
    {#if k && !ohneWerkzeuge}
      {@const name = k.zettel && !voll ? T.buchseite.zettelWeg : T.buchseite.zettel}
      <button class="taste" class:aktiv={!!k.zettel} title={name} aria-label={name} aria-pressed={!!k.zettel} disabled={voll}
        onclick={() => b.zettelUmschalten()}><i class="fa-regular fa-note-sticky"></i></button>
    {/if}
    <span class="mehr"><MenueKnopf bind:knopf={menueKnopf} offen={menueOffen} mitZustand onclick={() => (menueOffen = !menueOffen)} /></span>
    <button class="kt-knopf primaer fertig" onclick={() => void b.zurueckInsBuch(ziel.gehen)}>{T.buchseite.fertig}</button>
  </div>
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
    <!-- Das Haus steht in jeder Ansicht oben links; führt der Rücksprung woandershin, steht er daneben. -->
    {#if !ziel.start}
      <button class="taste" title={T.leiste.zurStart} aria-label={T.leiste.zurStart} onclick={() => void aktion.bereichSchliessen()}>
        <i class="fa-solid fa-house"></i>
      </button>
    {/if}
    <button class="taste" title={ziel.name} aria-label={ziel.name} onclick={() => void ziel.gehen()}>
      <i class={ziel.start ? 'fa-solid fa-house' : 'fa-solid fa-arrow-left'}></i>
    </button>
    {#if titelZeigen}<span class="titel" title={titel}>{titel}</span>{/if}
  </div>
{/snippet}

{#snippet werkzeuge()}
  <div class="teil werkzeuge">
    {#snippet stiftBild()}<i class={stiftVon(art).symbol}></i>{/snippet}
    {@render taste(stiftName(art), stiftAn, () => artWaehlen(wahl, art), stiftBild, { beschriftet: gross })}
    {#each WERKZEUGE as [id, symbol, name] (id)}
      {#snippet bild()}<i class={symbol}></i>{/snippet}
      {@render taste(name, wahl.werkzeug === id, () => (wahl.werkzeug = id), bild, { beschriftet: gross })}
    {/each}
    {#if !hilfenEigen}{@render hilfsTasten()}{/if}
  </div>
{/snippet}

{#snippet hilfsTasten()}
  {#each HILFE_ARTEN as id (id)}
    {#snippet bild()}<i class={HILFE_SYMBOL[id]}></i>{/snippet}
    {@render taste(T.zeichenhilfe[id], zeichenhilfe.lage?.art === id, () => zeichenhilfe.umschalten(id), bild, { beschriftet: gross })}
  {/each}
{/snippet}

{#snippet kontext()}
  <div class="teil kontext">
    {#if stiftAn}
      <button bind:this={stiftKnopf} class="taste stiftwahl" class:aktiv={stiftMenueOffen} title={T.stifte.stiftWahl(stiftName(art))}
        aria-label={T.stifte.stiftWahl(stiftName(art))} aria-haspopup="dialog" aria-expanded={stiftMenueOffen} onclick={stiftTaste}>
        <StrichProbe {art} farbe={werte.farbe} staerke={werte.staerke} winkel={werte.winkel} gefuehl={werte.gefuehl} breite={40} hoehe={24} />
        <span class="stiftname">{stiftName(art)}</span>
        <i class="fa-solid fa-angle-down klein"></i>
      </button>
      <span class="trenner" aria-hidden="true"></span>
      {#each paletteVon(art) as t (t.id)}
        {#snippet bild()}<span class="farbe" style:background={`var(--kt-${t.id})`}></span>{/snippet}
        {@render taste(farbName(t.id), werte.farbe === t.id, () => farbeWaehlen(t.id), bild)}
      {/each}
      <span class="trenner" aria-hidden="true"></span>
      {#each leistenBreiten(art) as b (b)}
        {#snippet bild()}<StrichProbe {art} farbe={werte.farbe} staerke={b} winkel={werte.winkel} gefuehl={werte.gefuehl} breite={34} hoehe={22} />{/snippet}
        {@render taste(mm(b), Math.abs(werte.staerke - b) < 0.01, () => staerkeWaehlen(b), bild)}
      {/each}
      {#if fein}
        <span class="fein">
          {#snippet minus()}<i class="fa-solid fa-minus"></i>{/snippet}
          {@render taste(T.stifte.schmaler, false, () => feiner(-1), minus, { druck: false, gesperrt: werte.staerke <= stiftVon(art).spanne.min + 0.01 })}
          <span class="wert" aria-live="polite">{mm(werte.staerke)}</span>
          {#snippet plus()}<i class="fa-solid fa-plus"></i>{/snippet}
          {@render taste(T.stifte.breiter, false, () => feiner(1), plus, { druck: false, gesperrt: werte.staerke >= stiftVon(art).spanne.max - 0.01 })}
        </span>
      {/if}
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
      <button class="taste" class:aktiv={papierOffen} title={T.schreibseite.papier} aria-label={T.schreibseite.papier}
        aria-haspopup="dialog" aria-expanded={papierOffen} onclick={() => (papierOffen = !papierOffen)}><i class="fa-solid fa-grip-lines"></i></button>
    {/if}
    <span class="mehr"><MenueKnopf bind:knopf={menueKnopf} offen={menueOffen} mitZustand onclick={() => (menueOffen = !menueOffen)} /></span>
    <FertigTaste />
  </div>
{/snippet}

{#snippet teil(name: Teil)}
  {#if name === 'app'}{#if buch}{@render buchApp(buch)}{:else}{@render app()}{/if}
  {:else if name === 'werkzeuge'}{@render werkzeuge()}
  {:else if name === 'hilfen'}<div class="teil hilfen">{@render hilfsTasten()}</div>
  {:else if name === 'kontext'}{@render kontext()}
  {:else if name === 'verlauf'}{@render verlauf()}
  {:else if name === 'seite'}{#if buch}{@render buchSeite(buch)}{:else}{@render seite()}{/if}
  {:else}<span class="platz" aria-hidden="true"></span>{/if}
{/snippet}

{#if zu}
  <!-- Eingeklappt schwebt der Schalter genau dort, wo er in der Leiste saß; daneben die Lieblinge und zuletzt benutzten Stifte. -->
  <div bind:this={schwebeEl} bind:offsetWidth={zeigenGroesse.breite} bind:offsetHeight={zeigenGroesse.hoehe} class="schwebe kt-nicht-drucken"
    role="toolbar" aria-label={T.stifte.lieblinge}>
    <button bind:this={zeigenKnopf} class="zeigen" title={T.schreibseite.leisteZeigen} aria-label={T.schreibseite.leisteZeigen} aria-expanded="false"
      onclick={aufklappen}><i class="fa-solid fa-angle-down"></i></button>
    {#each schnellwahl as s, i (i)}
      {#if i === wahl.lieblinge.length && i > 0}<span class="trenner" aria-hidden="true"></span>{/if}
      <button class="taste lieb" class:aktiv={gleicherStift(s)} aria-pressed={gleicherStift(s)} title={stiftBeschreibung(s)} aria-label={stiftBeschreibung(s)}
        onclick={() => stiftNehmen(wahl, s)}>
        <StrichProbe art={s.art} farbe={s.farbe} staerke={s.staerke} winkel={s.winkel} gefuehl={s.gefuehl} breite={40} hoehe={24} />
      </button>
    {/each}
    {#if !ohneWerkzeuge}
      {#if schnellwahl.length}<span class="trenner" aria-hidden="true"></span>{/if}
      {#each HILFE_ARTEN as id (id)}
        <button class="taste lieb" class:aktiv={zeichenhilfe.lage?.art === id} aria-pressed={zeichenhilfe.lage?.art === id} title={T.zeichenhilfe[id]}
          aria-label={T.zeichenhilfe[id]} onclick={() => zeichenhilfe.umschalten(id)}><i class={HILFE_SYMBOL[id]}></i></button>
      {/each}
    {/if}
  </div>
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

{#if papierOffen && !zu && schreibzustand.flaeche}
  <PapierDialog start={schreibzustand.flaeche.blatt.papier} ziel="seite" ziele={['seite', 'neue']} massstab={schreibzustand.flaeche.zoom}
    onuebernehmen={papierUebernehmen} onschliessen={() => (papierOffen = false)} />
{/if}
{#if stiftMenueOffen && !zu && stiftAn}
  <StiftMenue anker={stiftKnopf} massstab={schreibzustand.flaeche?.zoom ?? 1}
    onuebungslinien={schreibzustand.flaeche ? uebungslinien : undefined} onschliessen={() => (stiftMenueOffen = false)} />
{/if}
{#if menueOffen && !zu}
  <SchreibMenue anker={menueKnopf} {lesen} onschliessen={() => (menueOffen = false)} />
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
  .kontext { min-width: calc(11 * var(--taste) + 34px); }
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
  .leise { font-weight: 400; color: var(--kt-text-gedimmt); }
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
  .taste.aktiv:disabled { opacity: 1; background: var(--kt-flaeche-aktiv); }
  .farbe {
    display: block;
    width: 1.05rem;
    height: 1.05rem;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--kt-text) 14%, transparent);
  }
  .staerke { display: block; width: var(--d); height: var(--d); border-radius: 50%; background: currentColor; }
  .taste.stiftwahl { width: auto; gap: 4px; padding: 0 6px; }
  .stiftname { font-size: 0.9rem; color: var(--kt-text); white-space: nowrap; }
  .klein { font-size: 0.75em; }
  /* Breitentasten mit Strichprobe; die Stiftwahl trägt auch eine Probe, ist aber so breit wie ihr Inhalt. */
  .kontext .taste:not(.stiftwahl):has(:global(.probe)) { width: calc(var(--taste) * 1.1); }
  .fein { display: inline-flex; align-items: center; gap: 2px; margin-left: 4px; }
  .wert { min-width: 3.6em; text-align: center; font-size: 0.85rem; color: var(--kt-text-gedimmt); font-variant-numeric: tabular-nums; }
  /* Schmal (iPad hochkant): Name der Stiftwahl und Feinschritte weichen, sie stehen im Stiftmenü. */
  @media (max-width: 900px) {
    .stiftname, .fein { display: none; }
  }
  .seite :global(.fertig) { margin-left: 4px; }

  /* Groß: nur die Tasten des Stifts wachsen, die Werkzeuge tragen ihren Namen. */
  .gross :is(.werkzeuge, .kontext) { --taste: 56px; --linie-lang: 2rem; }
  .gross :is(.werkzeuge, .kontext) .taste { font-size: 1.2rem; }
  .gross .kontext .farbe { width: 1.55rem; height: 1.55rem; }
  .gross .kontext .staerke { width: calc(var(--d) * 1.4); height: calc(var(--d) * 1.4); }
  .taste.beschriftet { flex-direction: column; gap: 3px; width: auto; min-width: 64px; padding: 0 6px; }
  .name { font-size: 0.7rem; font-weight: 500; line-height: 1; white-space: nowrap; }
  .taste.aktiv .name { font-weight: 600; }

  /*
   * Eingeklappt: nur das Blatt, der Schalter schwebt genau dort, wo er in der Leiste saß (erste Taste der ersten Reihe),
   * daneben in derselben Schwebe die Lieblinge und zuletzt benutzten Stifte.
   */
  .schwebe {
    --taste: max(var(--kt-tippziel), min(var(--kt-knopf), 44px));
    --linie-lang: 1.4rem;
    position: absolute;
    top: var(--kt-abstand-1);
    left: 8px;
    z-index: 9;
    display: flex;
    align-items: center;
    gap: 2px;
    max-width: calc(100% - 16px);
    overflow-x: auto;
    border-radius: 4px;
    background: var(--kt-flaeche-schwebend);
    box-shadow: var(--kt-schatten);
  }
  .zeigen:hover, .zeigen:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  .taste.lieb { width: calc(var(--taste) * 1.15); }
</style>
