<!--
  Sehr große Textdatei zum Lesen: Geladen und gezeichnet ist nur die Umgebung der Stelle, beim Rollen kommen
  Stücke dazu und fallen am anderen Ende weg. Der Regler nennt die Stelle in der ganzen Datei und springt dorthin.
  Die Datei ist kein offenes Dokument: Was hier steht, ist ein Ausschnitt und kann nie als ganze Datei gespeichert
  werden. "Ganz laden" öffnet sie als Dokument zum Bearbeiten.
-->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { Fassung, RelPfad } from '../../ablage/schnittstelle';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { ereignisse } from '../../kern/ereignisse';
  import { dateiName, dokumentArt, ohneEndung } from '../../kern/pfade';
  import { groesseText } from '../../texte/editor-medien';
  import { T } from '../../texte/huelle';
  import * as aktion from '../dienste/aktionen';
  import Sonderkopf from '../kopf/Sonderkopf.svelte';
  import { ART_SYMBOL, artVonDokument } from '../logik/arten';
  import { fehlerText } from '../logik/fehler';
  import { StueckLeser, type GelesenesStueck, type TextStueck } from '../logik/lesefenster';
  import { melden } from '../zustand/meldungen.svelte';
  import type { Ergebnis } from '../../ablage/schnittstelle';

  let { pfad }: { pfad: RelPfad } = $props();

  /** So viele Stücke stehen höchstens im Fenster. */
  const STUECKE_HOECHSTENS = 8;
  /** Vorrat vor und hinter dem Sichtbaren, in Höhen des Rollfelds; wegfallen darf nur, was weiter weg ist. */
  const VORRAT = 1.5;
  const WEG_AB = 3;
  const SPRUNG_PAUSE_MS = 120;

  const titel = $derived(arbeitsbereich.knoten(pfad)?.titel ?? ohneEndung(dateiName(pfad)));
  const symbol = $derived(ART_SYMBOL[artVonDokument(dokumentArt(pfad))]);
  let stuecke = $state.raw<TextStueck[]>([]);
  let fassung = $state.raw<Fassung | undefined>(undefined);
  let stelle = $state(0);
  let fehler = $state('');
  let rollfeld: HTMLDivElement;
  const groesse = $derived(fassung?.groesse ?? arbeitsbereich.fassungVon(pfad)?.groesse ?? 0);
  const zuGross = $derived(groesse > aktion.GANZ_LADEN_HOECHSTENS);

  /** Zählt Sprünge: Was für einen früheren gelesen wurde, gilt nicht mehr. */
  let lauf = 0;
  let laedtNach = false;
  let abgebaut = false;

  const leser = (): StueckLeser | null => {
    const bereich = arbeitsbereich.zustand.bereich;
    return bereich ? new StueckLeser(bereich, pfad) : null;
  };

  /** Prüft ein gelesenes Stück; null, wenn es nicht mehr gilt. Eine andere Fassung lädt die Stelle neu. */
  function angenommen(r: Ergebnis<GelesenesStueck>, meiner: number): TextStueck | null {
    if (abgebaut || meiner !== lauf) return null;
    if (!r.ok) {
      fehler = fehlerText(r.fehler, 'oeffnen');
      return null;
    }
    fehler = '';
    const neu = r.wert.fassung;
    if (fassung && (neu.geaendert !== fassung.geaendert || neu.groesse !== fassung.groesse)) {
      melden(T.grosseDatei.geaendert);
      fassung = undefined;
      void springen(Math.min(stelle, neu.groesse));
      return null;
    }
    fassung = neu;
    return r.wert.stueck;
  }

  async function springen(ziel: number): Promise<void> {
    const meiner = ++lauf;
    const l = leser();
    if (!l) return;
    const ende = groesse > 0 && ziel >= groesse;
    const s = angenommen(await (ende ? l.rueckwaerts(groesse) : l.ab(ziel)), meiner);
    if (!s) return;
    stuecke = [s];
    await tick();
    rollfeld.scrollTop = ende ? rollfeld.scrollHeight : 0;
    stelleBestimmen();
    void nachladen();
  }

  /** Setzt die Stücke neu, ohne dass sich das Sichtbare bewegt; `halt` ist ein Stück, das bleibt. */
  async function ersetzen(neu: TextStueck[], halt: TextStueck): Promise<void> {
    const oben = () => rollfeld.querySelector<HTMLElement>(`[data-von="${halt.von}"]`)?.offsetTop ?? 0;
    const vorher = oben();
    stuecke = neu;
    await tick();
    const versatz = oben() - vorher;
    if (versatz) rollfeld.scrollTop += versatz;
  }

  /** Füllt den Vorrat in beide Richtungen, ein Stück nach dem anderen. */
  async function nachladen(): Promise<void> {
    if (laedtNach) return;
    laedtNach = true;
    try {
      for (;;) {
        const meiner = lauf;
        const l = leser();
        const erstes = stuecke[0];
        const letztes = stuecke[stuecke.length - 1];
        if (!l || !erstes || abgebaut) return;
        const hoehe = rollfeld.clientHeight;
        const darunter = rollfeld.scrollHeight - rollfeld.scrollTop - hoehe;
        const vorwaerts = darunter < hoehe * VORRAT && letztes.bis < groesse;
        if (!vorwaerts && !(rollfeld.scrollTop < hoehe * VORRAT && erstes.von > 0)) return;
        const s = angenommen(await (vorwaerts ? l.vorwaerts(letztes.bis) : l.rueckwaerts(erstes.von)), meiner);
        if (meiner !== lauf) continue;
        // Ein leeres Stück käme immer wieder: Dann ist hier Schluss.
        if (!s || s.bis <= s.von) return;
        await ersetzen(vorwaerts ? [...stuecke, s] : [s, ...stuecke], vorwaerts ? letztes : erstes);
        await kuerzen(vorwaerts);
      }
    } finally {
      laedtNach = false;
    }
  }

  /** Nimmt am anderen Ende weg, was weit außerhalb des Sichtbaren liegt. */
  async function kuerzen(vorn: boolean): Promise<void> {
    if (stuecke.length <= STUECKE_HOECHSTENS) return;
    const bloecke = rollfeld.querySelectorAll<HTMLElement>('[data-von]');
    const weg = bloecke[vorn ? 0 : bloecke.length - 1]?.offsetHeight ?? 0;
    const abstand = vorn ? rollfeld.scrollTop : rollfeld.scrollHeight - rollfeld.scrollTop - rollfeld.clientHeight;
    if (abstand - weg < rollfeld.clientHeight * WEG_AB) return;
    const rest = vorn ? stuecke.slice(1) : stuecke.slice(0, -1);
    await ersetzen(rest, rest[0]);
  }

  /** Stelle der obersten sichtbaren Zeile, anteilig in ihrem Stück; ganz unten das Ende der Datei. */
  function stelleBestimmen(): void {
    const letztes = stuecke[stuecke.length - 1];
    if (letztes && letztes.bis >= groesse && rollfeld.scrollHeight - rollfeld.scrollTop - rollfeld.clientHeight < 2) {
      stelle = rollfeld.scrollTop > 0 ? groesse : 0;
      return;
    }
    const bloecke = [...rollfeld.querySelectorAll<HTMLElement>('[data-von]')];
    const i = bloecke.findIndex((b) => b.offsetTop + b.offsetHeight > rollfeld.scrollTop);
    if (i < 0 || !stuecke[i]) return;
    const anteil = Math.max(0, rollfeld.scrollTop - bloecke[i].offsetTop) / Math.max(1, bloecke[i].offsetHeight);
    stelle = Math.round(stuecke[i].von + anteil * (stuecke[i].bis - stuecke[i].von));
  }

  let rahmen = 0;
  function gerollt(): void {
    if (rahmen) return;
    rahmen = requestAnimationFrame(() => {
      rahmen = 0;
      if (sprungZeitgeber === undefined) stelleBestimmen();
      void nachladen();
    });
  }

  let sprungZeitgeber: ReturnType<typeof setTimeout> | undefined;
  /** Der Regler zeigt die Stelle sofort, gelesen wird, wenn er kurz steht. */
  function gezogen(wert: number): void {
    stelle = wert;
    clearTimeout(sprungZeitgeber);
    sprungZeitgeber = setTimeout(() => {
      sprungZeitgeber = undefined;
      void springen(wert);
    }, SPRUNG_PAUSE_MS);
  }

  /** Anfang und Ende meinen die Datei, nicht das geladene Stück. */
  function tasten(e: KeyboardEvent): void {
    if (e.altKey || e.shiftKey) return;
    const anfang = e.key === 'Home' || (e.metaKey && e.key === 'ArrowUp');
    const ende = e.key === 'End' || (e.metaKey && e.key === 'ArrowDown');
    if (!anfang && !ende) return;
    e.preventDefault();
    void springen(anfang ? 0 : groesse);
  }

  onMount(() => {
    void springen(0);
    rollfeld.focus({ preventScroll: true });
    const hoehe = new ResizeObserver(() => void nachladen());
    hoehe.observe(rollfeld);
    const ab = [
      ereignisse.an('aussenGeaendert', ({ aenderungen }) => {
        if (aenderungen.some((a) => a.pfad === pfad)) void springen(stelle);
      }),
    ];
    return () => {
      abgebaut = true;
      clearTimeout(sprungZeitgeber);
      cancelAnimationFrame(rahmen);
      hoehe.disconnect();
      ab.forEach((f) => f());
    };
  });
</script>

{#snippet rechts(knapp: boolean)}
  {@const name = zuGross ? T.grosseDatei.zuGross(groesseText(aktion.GANZ_LADEN_HOECHSTENS)) : T.grosseDatei.ganzTitel(groesseText(groesse))}
  <button class="kt-knopf" title={name} aria-label={name} disabled={zuGross} onclick={() => void aktion.ganzLaden(pfad)}>
    <i class="fa-solid fa-pen"></i>{#if !knapp}<span>{T.grosseDatei.ganz}</span>{/if}
  </button>
{/snippet}

<Sonderkopf {titel} {symbol} haus {rechts} />

<div class="ort kt-nicht-drucken">
  <input type="range" min="0" max={groesse} step="1" value={stelle} aria-label={T.grosseDatei.regler}
    aria-valuetext={T.grosseDatei.stelle(groesseText(stelle), groesseText(groesse))} oninput={(e) => gezogen(Number(e.currentTarget.value))} />
  <span class="zahl">{T.grosseDatei.stelle(groesseText(stelle), groesseText(groesse))}</span>
  <span class="hinweis">{T.grosseDatei.hinweis}</span>
</div>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div class="rollbereich lesefenster" id="inhalt" tabindex="0" role="document" aria-label={titel} bind:this={rollfeld} onscroll={gerollt} onkeydown={tasten}>
  {#each stuecke as s (s.von)}
    <pre class="stueck" data-von={s.von}>{s.text}</pre>
  {/each}
  {#if fehler}
    <div class="fehler" role="alert">
      <p>{fehler}</p>
      <button class="kt-knopf" onclick={() => (stuecke.length ? void nachladen() : void springen(stelle))}>{T.grosseDatei.erneut}</button>
    </div>
  {/if}
</div>

<style>
  .ort {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--kt-abstand-1) var(--kt-abstand-3);
    /* Regler und Angaben fluchten mit der Spalte des Texts. */
    padding: var(--kt-abstand-2) max(var(--kt-inhalt-rand), calc((100% - var(--kt-textbreite)) / 2));
    border-bottom: 1px solid var(--kt-linie);
    font-size: 0.85rem;
    color: var(--kt-text-leise);
  }
  .ort input {
    flex: 1 1 12rem;
    min-width: 0;
    margin: 0;
    min-height: var(--kt-tippziel);
    accent-color: var(--kt-akzent);
  }
  .zahl {
    min-width: 11rem;
    text-align: left;
    font-variant-numeric: tabular-nums;
  }
  /* `position` für offsetTop der Stücke; das Ausgleichen beim Nachladen macht die Ansicht selbst, in jedem Browser gleich. */
  .rollbereich {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    overflow-anchor: none;
    outline: none;
    padding: var(--kt-abstand-4) var(--kt-inhalt-rand);
  }
  .stueck {
    max-width: var(--kt-textbreite);
    margin: 0 auto;
    font-family: var(--kt-schrift-text);
    font-size: 1rem;
    line-height: var(--kt-zeilenhoehe-text);
    color: var(--kt-text);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    tab-size: 4;
  }
  .fehler {
    max-width: var(--kt-textbreite);
    margin: var(--kt-abstand-4) auto;
  }
</style>
