<!--
  Kopf des Notizkalenders nach dem Entwurf Kalender 01: links Start und Pfad (Übersicht, Kalender), in der
  Mitte Blättern mit Titel und Unterzeile und "Heute", rechts die Wahl zwischen Jahr, Monat und Woche, Suchen und Mehr.
  Vor Start steht, wie überall, die Taste der zugeklappten Seitenleiste. Hochkant (Kopf bis 860 px) bleibt vom Pfad
  die Taste zur Übersicht, das Wort "Heute" weicht, Suchen wandert ins Menü "Mehr"; welche Hälfte offen ist, zeigen die Punkte unter dem
  Blatt (KalenderRand). Am Telefon (bis 520 px) bleiben Leiste, Übersicht, Titel, Heute und Mehr; geblättert wird mit
  Wischen, Jahr, Monat und Woche stehen im Menü "Mehr", das Haus weicht dem Weg zurück in den Bereich.
-->
<script lang="ts">
  import { ANSICHTEN, hatAnsicht } from '../../kalender/ansicht';
  import { jahrName } from '../../kalender/angaben';
  import { kalenderwoche, plus, teile, wochentag } from '../../kalender/datum';
  import { T } from '../../texte/huelle';
  import * as aktion from '../dienste/aktionen';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { kalenderBereich } from './kalenderbereich.svelte';
  import { uebersichtAdresse } from '../dienste/adresse.svelte';
  import { anzeige } from '../zustand/anzeige.svelte';
  import { leisteSichtbar, leisteUmschalten } from '../zustand/flaechen';
  import Netzhinweis from '../kopf/Netzhinweis.svelte';
  import KalenderSuche from './KalenderSuche.svelte';
  import KalenderMehr from './KalenderMehr.svelte';
  import type { KalenderSicht } from './sicht.svelte';

  interface Props {
    sicht: KalenderSicht;
  }

  let { sicht }: Props = $props();

  const K = T.kalender;
  let mehrAnker = $state<HTMLButtonElement | null>(null);
  let suchAnker = $state<HTMLButtonElement | null>(null);
  let mehrOffen = $state(false);

  const u = $derived(sicht.umgebung);
  const name = $derived(u ? jahrName(u.angaben) : '');

  function datumLang(t: string): string {
    const { tag, monat } = teile(t);
    return K.datum(tag, K.monate[monat - 1]);
  }

  /** Titel und Unterzeile nach der Art der Doppelseite. */
  const kopf = $derived.by((): { titel: string; unter: string } => {
    const d = u?.doppelseite;
    if (!d) return { titel: '', unter: '' };
    const monatName = (m: string) => K.monatJahr(K.monate[+m.slice(5, 7) - 1], m.slice(0, 4));
    switch (d.art) {
      case 'woche': {
        const mo = d.tag as string;
        const so = plus(mo, 6);
        // "14. bis 20. Dezember"; über einen Monatswechsel "28. Dezember bis 3. Januar".
        const von = mo.slice(0, 7) === so.slice(0, 7) ? `${teile(mo).tag}.` : datumLang(mo);
        return { titel: K.kopf.wocheTitel(von, datumLang(so)), unter: K.kw(kalenderwoche(mo).woche) };
      }
      case 'tage': {
        const t = d.tag as string;
        return { titel: K.kopf.tagTitel(K.tage[wochentag(t)], datumLang(t)), unter: K.kw(kalenderwoche(t).woche) };
      }
      case 'monat':
        return { titel: monatName(d.monat as string), unter: K.kopf.monatUnter };
      case 'gewohnheiten':
        return { titel: K.kopf.gewohnheitenIm(K.monate[+(d.monat as string).slice(5, 7) - 1]), unter: name };
      case 'jahr':
        return { titel: name, unter: K.kopf.jahresuebersicht };
      case 'notizen':
        return { titel: K.kopf.notizseite(d.nummer ?? 1), unter: name };
    }
  });

  const ansichten = $derived(u ? ANSICHTEN.filter((a) => hatAnsicht(u.seiten, a)) : []);
  /** Symbole der Ansichten im Menü "Mehr" (im Kopf stehen sie wie im Entwurf nur als Wort). */
  const ANSICHT_SYMBOL = { jahr: 'fa-solid fa-calendar', monat: 'fa-solid fa-table-cells', woche: 'fa-solid fa-table-columns' } as const;
  /** Breite des Kopfs; bis `SCHMAL_KOPF` hochkant, bis `TELEFON_KOPF` Telefon (wie die Regeln `@container` unten). */
  const SCHMAL_KOPF = 860;
  const TELEFON_KOPF = 520;
  let kopfBreite = $state(0);
  const schmal = $derived(kopfBreite > 0 && kopfBreite <= SCHMAL_KOPF);
  const telefon = $derived(kopfBreite > 0 && kopfBreite <= TELEFON_KOPF);

  /** Im gemeinsamen Kalender führt die Übersicht zurück in den Bereich, aus dem man kam. */
  function zurUebersicht(e: MouseEvent): void {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (kalenderBereich.ist(arbeitsbereich.zustand.bereich)) void kalenderBereich.zurueck();
    else void aktion.uebersichtOeffnen();
  }
</script>

<header class="kopf kt-nicht-drucken" class:telefon class:dunkel={anzeige.dunkel} bind:clientWidth={kopfBreite}>
  {#if !leisteSichtbar()}
    <button class="taste leiste" title={T.leiste.ausklappen} aria-label={T.leiste.ausklappen} onclick={leisteUmschalten}>
      <i class={anzeige.leisteUeberlagert ? 'fa-solid fa-bars' : 'fa-solid fa-angles-right'} aria-hidden="true"></i>
    </button>
  {/if}
  <button class="taste start" title={T.leiste.zurStart} aria-label={T.leiste.zurStart} onclick={() => void aktion.bereichSchliessen()}>
    <i class="fa-solid fa-house" aria-hidden="true"></i>
  </button>
  <nav class="pfad" aria-label={K.kopf.pfad}>
    <a class="stufe" href={uebersichtAdresse()} onclick={zurUebersicht} title={T.uebersicht.titel} aria-label={T.uebersicht.titel}>
      <i class="fa-solid fa-layer-group" aria-hidden="true"></i><span class="name">{T.uebersicht.titel}</span>
    </a>
    <i class="fa-solid fa-chevron-right trenner" aria-hidden="true"></i>
    <h1 class="stufe jetzt" aria-current="page" title={K.ordnerName(name)}><i class="fa-solid fa-calendar-days kal" aria-hidden="true"></i><span class="name">{K.ordnerName(name)}</span></h1>
  </nav>

  <span class="luecke"></span>
  <div class="navi">
    <button class="taste pfeil" title={K.kopf.zurueck} aria-label={K.kopf.zurueck} onclick={() => sicht.blaettern(-1)}><i class="fa-solid fa-chevron-left"></i></button>
    <div class="titel">
      <strong>{kopf.titel}</strong>
      <span class="unter">{kopf.unter}</span>
    </div>
    <button class="taste pfeil" title={K.kopf.weiter} aria-label={K.kopf.weiter} onclick={() => sicht.blaettern(1)}><i class="fa-solid fa-chevron-right"></i></button>
    <button class="taste leise heute" title={K.kopf.heuteTitel} aria-label={K.kopf.heute} onclick={() => sicht.heute()}>
      <i class="fa-regular fa-calendar-check" aria-hidden="true"></i><span class="wort">{K.kopf.heute}</span>
    </button>
  </div>
  <span class="luecke"></span>

  <span class="netz"><Netzhinweis /></span>
  {#if ansichten.length > 1}
    <span class="wahl" role="group" aria-label={K.kopf.ansicht}>
      {#each ansichten as a (a)}
        <button class="taste" class:an={sicht.ansicht === a} aria-pressed={sicht.ansicht === a} title={K.kopf.ansichten[a]} onclick={() => sicht.ansichtZeigen(a)}>
          {K.kopf.ansichten[a]}
        </button>
      {/each}
    </span>
  {/if}
  <button class="taste suche" bind:this={suchAnker} aria-haspopup="dialog" aria-expanded={sicht.suche} title={K.kopf.suchen} aria-label={K.kopf.suchen}
    onclick={() => (sicht.suche = !sicht.suche)}><i class="fa-solid fa-magnifying-glass"></i></button>
  {#if sicht.suche}
    <KalenderSuche anker={schmal ? mehrAnker : suchAnker} {sicht} onschliessen={() => (sicht.suche = false)} />
  {/if}
  <button class="taste" bind:this={mehrAnker} aria-haspopup="menu" aria-expanded={mehrOffen} title={K.kopf.mehr} aria-label={K.kopf.mehr} onclick={() => (mehrOffen = !mehrOffen)}>
    <i class="fa-solid fa-ellipsis"></i>
  </button>
  {#if mehrOffen}
    <KalenderMehr anker={mehrAnker} {sicht} ansichten={telefon ? ansichten : []} symbole={ANSICHT_SYMBOL} suchen={schmal} onschliessen={() => (mehrOffen = false)} />
  {/if}
</header>

<style>
  /* Maße und Farben wie im Entwurf Kalender 01 (Kopf 54 px, Tasten 34 px, Wahl als Schieber). */
  .kopf {
    min-height: 54px; flex: none; display: flex; align-items: center; gap: 6px; padding: 0 12px;
    border-bottom: 1px solid var(--kt-linie); background: var(--kt-flaeche-inhalt); min-width: 0;
    container-type: inline-size;
  }
  .luecke { flex: 1 1 0; min-width: 0; }
  .taste {
    height: max(34px, var(--kt-tippziel)); min-width: max(34px, var(--kt-tippziel)); padding: 0 10px; border: 0; border-radius: 4px;
    display: inline-flex; align-items: center; justify-content: center; gap: 7px; white-space: nowrap; background: none; color: var(--kt-text); font: inherit; flex: none;
  }
  .taste:hover, .taste:focus-visible { background: var(--kt-flaeche-hover); outline: none; }
  .taste.leise { color: var(--kt-text-gedimmt); }
  .start i { color: var(--kt-akzent); }
  .pfad { display: flex; align-items: center; gap: 4px; white-space: nowrap; flex: none; min-width: 0; }
  /* Wie im Entwurf: Symbol über dem Namen, so passt der Pfad auch quer auf dem iPad neben Blättern und Wahl. */
  .stufe {
    margin: 0; padding: 2px 8px; min-height: 46px; border-radius: 4px; display: inline-flex; flex-direction: column; align-items: center;
    justify-content: center; gap: 1px; min-width: 0; line-height: 1.15;
    color: var(--kt-text-gedimmt); text-decoration: none; font: inherit; font-size: 0.88rem;
  }
  .stufe i { font-size: 0.85em; }
  a.stufe:hover, a.stufe:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); outline: none; }
  .stufe.jetzt { color: var(--kt-text); font-weight: 600; }
  .stufe .kal { color: #2d3e66; }
  .kopf.dunkel .stufe .kal { color: #8fa6dc; }
  .stufe .name { overflow: hidden; text-overflow: ellipsis; }
  .trenner { font-size: 0.7em; color: var(--kt-text-gedimmt); flex: none; }
  .navi { display: flex; align-items: center; gap: 2px; min-width: 0; flex: 0 1 auto; }
  .titel { display: flex; flex-direction: column; align-items: center; min-width: 210px; padding: 0 6px; line-height: 1.2; text-align: center; font-weight: 600; }
  .titel strong { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
  .unter { font-weight: 400; font-size: 0.8em; color: var(--kt-text-gedimmt); margin-top: -2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
  .netz { display: inline-flex; align-items: center; flex: none; }
  .netz:empty { display: none; }
  .wahl { display: inline-flex; background: var(--kt-flaeche-hover); border-radius: 5px; padding: 3px; gap: 2px; flex: none; }
  .wahl .taste { height: max(30px, calc(var(--kt-tippziel) - 6px)); color: var(--kt-text-gedimmt); padding: 0 10px; }
  .wahl .taste.an { background: var(--kt-flaeche-inhalt); color: var(--kt-text); font-weight: 500; }

  /* Quer auf dem iPad (Kopf bis 1100 px): Die Tasten sind dort Tippziele mit 44 px, deshalb weicht das Wort "Heute" dem
     Titel, das Symbol bleibt. */
  @container (max-width: 1100px) {
    .heute .wort { display: none; }
    .titel { min-width: 0; }
  }
  /* Hochkant (iPad mini): Namen im Pfad und das Wort "Heute" weichen, Suchen steht im Menü "Mehr". */
  @container (max-width: 860px) {
    .pfad .name, .pfad .trenner, .pfad .jetzt, .heute .wort, .suche { display: none; }
    .kopf { gap: 2px; padding: 0 6px; }
    .titel { min-width: 0; padding: 0 2px; }
    .pfeil { min-width: 34px; padding: 0 4px; }
    .wahl .taste { padding: 0 7px; }
  }
  .kopf.telefon { gap: 2px; padding: 0 6px; }
  .kopf.telefon a.stufe { height: max(34px, var(--kt-tippziel)); min-width: max(34px, var(--kt-tippziel)); min-height: 0; justify-content: center; }
  @container (max-width: 860px) { a.stufe { min-height: 0; height: max(34px, var(--kt-tippziel)); min-width: max(34px, var(--kt-tippziel)); } .stufe i { font-size: 1em; } }
  /* Telefon: blättern mit Wischen, Ansichten im Menü "Mehr", zurück in den Bereich über die Übersicht statt Start. */
  @container (max-width: 520px) {
    .start, .pfeil, .wahl, .pfad .jetzt { display: none; }
    .navi { flex: 1 1 auto; }
    .titel { align-items: flex-start; text-align: left; flex: 1 1 auto; }
  }
</style>
