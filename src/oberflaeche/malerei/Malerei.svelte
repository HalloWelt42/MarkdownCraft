<!--
  Malfläche: Die Leinwand füllt alles, darüber schweben vier Leisten aus frei wählbaren Bausteinen und die
  Felder. Beim Malen treten sie zurück; vier Finger blenden alles aus.
-->
<script lang="ts">
  import { leisteUnten } from '../bausteine/schicht.svelte';
  import { onMount, untrack } from 'svelte';
  import type { RelPfad } from '../../ablage/schnittstelle';
  import { handAufTastenAbweisen } from '../../handschrift/eingabe/zeiger';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { ereignisse } from '../../kern/ereignisse';
  import { dateiName, liegtIn } from '../../kern/pfade';
  import { TASTENGROESSEN, ZONEN } from '../../malerei/arbeitsplatz';
  import { MalGesten } from '../../malerei/eingabe/gesten';
  import { pfadNachHandlung } from '../../kern/seitenpfade';
  import { MALEREI } from '../../malerei/vorgaben';
  import { M } from '../../texte/malerei';
  import { verwerfenKnopf, vorVerlassenAnmelden } from '../dienste/verlassen';
  import { dialoge } from '../zustand/dialoge.svelte';
  import { melden } from '../zustand/meldungen.svelte';
  import { Anordnen } from './anordnen.svelte';
  import { bildBenennen, mitgebrachtes, unbenannt } from './bilder.svelte';
  import { dateiEinfuegen, gesteAusfuehren, taste } from './befehle';
  import { eingabeAnbinden } from './eingabe';
  import Feld from './Feld.svelte';
  import Dock from './Dock.svelte';
  import { FELD_INHALT } from './felder/inhalt';
  import Kontext from './Kontext.svelte';
  import Leiste from './Leiste.svelte';
  import './malerei.css';
  import Schnellmenue from './Schnellmenue.svelte';
  import { istPinselWerkzeug, Studio, type Ort } from './studio.svelte';
  import Ueberlagerung from './Ueberlagerung.svelte';
  import Vorrat from './Vorrat.svelte';

  let { pfad }: { pfad: RelPfad } = $props();

  // Jede Leinwand bekommt ihre eigene Ansicht (`{#key …nr}` in der Arbeitsfläche); zieht ihr Ordner um, folgt das Studio.
  const bereich = arbeitsbereich.zustand.bereich;
  // svelte-ignore state_referenced_locally
  const studio = bereich ? new Studio(bereich, pfad) : null;
  const ordner = $derived(studio?.ordner ?? pfad);
  const titel = $derived(arbeitsbereich.knoten(ordner)?.titel ?? dateiName(ordner));
  const anordnen = studio ? new Anordnen(studio.wahl) : null;

  let wurzel = $state<HTMLDivElement>();
  let dateiwahl = $state<HTMLInputElement>();
  let schwebt = $state.raw<Ort | null>(null);
  let hoehen = $state({ oben: 0, links: 0, rechts: 0, unten: 0 });
  /** Trotz gescheiterter Sicherung verlassen, ausdrücklich gewählt. */
  let aufgegeben = false;

  const platz = $derived(anordnen?.platz);
  const weg = $derived(!!studio && !studio.anordnen && (studio.leistenAus || (studio.malt && !studio.mitMaus && !!platz?.ausblenden)));

  /** Die Leiste unten zeigt die Werkzeuge der Konstruktion nur, wenn sie nirgends sonst stehen. */
  const inLeisten = $derived(!!platz && !studio?.leistenAus && ZONEN.some((z) => platz.zonen[z].includes('kLinie')));
  const RAENDER = ['links', 'rechts'] as const;
  const gedockt = $derived.by(() => {
    const zeigen = !!studio && studio.bereit && !studio.anordnen;
    const an = (rand: 'links' | 'rechts') => (zeigen ? studio.wahl.felder.filter((f) => f.rand === rand) : []);
    return { links: an('links'), rechts: an('rechts') };
  });
  const dockBreit = (rand: 'links' | 'rechts'): number => (gedockt[rand].length && !weg ? (studio?.wahl.dockBreite ?? 0) : 0);
  // Das eingepasste Blatt liegt zwischen Leisten und Docks. Der Platz für die zweizeilige Leiste des Werkzeugs bleibt immer frei, sonst
  // läge sie auf dem Blatt oder es spränge bei jedem Werkzeugwechsel.
  $effect(() => {
    if (!studio || !platz || studio.anordnen || studio.malt) return;
    const seite = TASTENGROESSEN[platz.tasten] + 14;
    const hoehe = (n: number): number => (n && !studio.leistenAus ? n + 6 : 0);
    const breite = (rand: 'links' | 'rechts'): number => dockBreit(rand) + (platz.zonen[rand].length && !studio.leistenAus ? seite : 0);
    const werkzeugleiste = studio.leistenAus ? 0 : TASTENGROESSEN[platz.tasten] * 2 + 10;
    studio.belegtSetzen({ oben: hoehe(hoehen.oben), unten: hoehe(hoehen.unten) + werkzeugleiste, links: breite('links'), rechts: breite('rechts') });
  });

  /** Farbe des Tischs, wie das Farbschema sie gerade zeigt. */
  function tischfarbe(): string {
    const w = wurzel && getComputedStyle(wurzel).backgroundColor.match(/[\d.]+/g);
    return w ? `#${w.slice(0, 3).map((x) => Math.round(Number(x)).toString(16).padStart(2, '0')).join('')}` : '#888888';
  }

  function leinwand(c: HTMLCanvasElement): { destroy(): void } {
    if (!studio) return { destroy() {} };
    const messen = (): void => {
      const r = c.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const dichte = Math.min(MALEREI.dichteMax, window.devicePixelRatio || 1);
      c.width = Math.round(r.width * dichte);
      c.height = Math.round(r.height * dichte);
      studio.groesseSetzen(r.width, r.height, dichte, tischfarbe());
    };
    messen();
    void studio.flaecheAnbinden(c);
    const groesse = new ResizeObserver(messen);
    groesse.observe(c);
    // Hell und Dunkel stehen am Wurzelelement.
    const schema = new MutationObserver(messen);
    schema.observe(document.documentElement, { attributes: true });
    const gesten = new MalGesten(studio);
    const abEingabe = eingabeAnbinden(c, studio, gesten, (p) => (schwebt = p));
    const abHand = handAufTastenAbweisen(c, () => gesten.stiftMalt);
    return {
      destroy() {
        groesse.disconnect();
        schema.disconnect();
        abEingabe();
        abHand();
        gesten.beenden();
      },
    };
  }

  /** Bild ohne eigenen Namen, nach dem beim Verlassen gefragt wird. */
  let namenlos: Blob | null = null;
  async function abschliessen(): Promise<boolean> {
    if (!studio || aufgegeben) return true;
    if (await studio.abschliessen()) {
      const bemalt = studio.bild.ebenen.some((e) => e.stand > 0 || e.zeichnung?.length);
      namenlos = studio.wahl.nameFragen && bemalt && unbenannt(ordner) ? await studio.gesamtDatei('jpeg', false, MALEREI.sichern.namenSeite) : null;
      return true;
    }
    melden(M.stand.fehler, 'fehler', verwerfenKnopf({ verwerfen: () => (aufgegeben = true) }));
    return false;
  }
  /** Legt die Dateien nacheinander ein, jede auf ihre Ebene. Passt keine Ebene mehr dazu, ist Schluss. */
  async function bilderGewaehlt(dateien: Iterable<File>): Promise<void> {
    for (const datei of [...dateien]) {
      if (!studio) return;
      const vorher = studio.bild.ebenen.length;
      if (!(await dateiEinfuegen(studio, datei))) melden(M.referenz.nichtLesbar, 'fehler');
      else if (studio.bild.ebenen.length === vorher && !studio.konstruktion.aktiv) return;
    }
  }
  $effect(() => {
    if (studio?.bereit) untrack(() => void bilderGewaehlt([mitgebrachtes(ordner) ?? []].flat()));
  });
  /** Gilt ein Ereignis der Tastatur dem Bild? In Eingabefeldern, Seitenleiste und Dialogen gelten deren Tasten. */
  function fuersBild(e: Event): boolean {
    const ziel = e.target as HTMLElement | null;
    if (e.defaultPrevented || ziel?.closest?.('input, textarea, select, [contenteditable="true"]')) return false;
    return !ziel || ziel === document.body || !!wurzel?.contains(ziel);
  }
  /** Ein Bild aus einem anderen Programm geht vor, sonst kommt, was hier zuletzt kopiert wurde. */
  function eingefuegt(e: ClipboardEvent): void {
    if (!studio || !fuersBild(e)) return;
    const bilder = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
    const text = e.clipboardData?.getData('text/plain') ?? '';
    // Fremdes SVG kommt als Text; die eigene Kopie kennt mehr als ihr SVG.
    const svg = /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(text) && !studio.konstruktion.istEigeneKopie(text);
    if (!bilder.length && !svg && !studio.hatAblage && !studio.konstruktion.hatAblage) return;
    e.preventDefault();
    e.stopPropagation();
    if (bilder.length) void bilderGewaehlt(bilder);
    else if (svg) void bilderGewaehlt([new File([text], `${M.ebenen.eingefuegt}.svg`, { type: 'image/svg+xml' })]);
    else studio.einfuegen();
  }
  const mitBild = (e: DragEvent): boolean => !!e.dataTransfer?.types.includes('Files');
  function abgelegt(e: DragEvent): void {
    if (!mitBild(e)) return;
    e.preventDefault();
    e.stopPropagation();
    void bilderGewaehlt(e.dataTransfer?.files ?? []);
  }
  function getippt(e: KeyboardEvent): void {
    if (!studio || !fuersBild(e) || !taste(studio, e)) return;
    e.preventDefault();
    e.stopPropagation();
  }

  onMount(() => {
    if (!studio) return;
    studio.beiGeste = (ziel, ort) => gesteAusfuehren(studio, ziel, ort);
    studio.beiBildwahl = () => dateiwahl?.click();
    void studio.laden();
    const abVerlassen = vorVerlassenAnmelden({ abschliessen });
    const abUmbau = ereignisse.an('vorStrukturAenderung', async () => void (await studio.abschliessen()));
    const abUmzug = ereignisse.an('verschoben', (d) => {
      const neu = d.bereich === bereich ? pfadNachHandlung(ordner, d.umzuege) : null;
      if (neu !== null) studio.umziehen(neu);
    });
    // Arbeitet ein anderes Gerät am selben Bild, kommt sein Stand gleich herein.
    const abAussen = ereignisse.an('aussenGeaendert', (d) => {
      if (d.bereich === bereich && d.aenderungen.some((a) => liegtIn(a.pfad, ordner) || (a.art === 'unklar' && liegtIn(ordner, a.pfad)))) void studio.vonAussen();
    });
    // Geht das Tablet in den Ruhezustand, kommt die App vielleicht nie wieder.
    const sichtbar = (): void => {
      if (document.visibilityState === 'hidden') void studio.sichern();
      else {
        studio.anfordern();
        void studio.vonAussen();
      }
    };
    // Beim Neuladen und Schließen wartet der Browser nicht auf uns, er fragt nur nach.
    const schliesst = (e: BeforeUnloadEvent): void => {
      if (!studio.ungesichert) return;
      void studio.sichern();
      e.preventDefault();
    };
    window.addEventListener('beforeunload', schliesst);
    document.addEventListener('visibilitychange', sichtbar);
    window.addEventListener('keydown', getippt, true);
    window.addEventListener('paste', eingefuegt, true);
    // Der Rand einer Auswahl läuft, dafür reichen wenige Bilder je Sekunde.
    const lauf = setInterval(() => studio.hatAuswahl && studio.anfordern(), 120);
    return () => {
      clearInterval(lauf);
      document.removeEventListener('visibilitychange', sichtbar);
      window.removeEventListener('beforeunload', schliesst);
      window.removeEventListener('keydown', getippt, true);
      window.removeEventListener('paste', eingefuegt, true);
      abVerlassen();
      abUmbau();
      abUmzug();
      abAussen();
      // Ist der Ordner umgezogen oder weg, bleiben seine alten Dateien, wo sie sind.
      const reste = studio.stand === 'gesichert' && arbeitsbereich.knoten(ordner) ? studio.verwaiste() : [];
      studio.beenden();
      if (namenlos && arbeitsbereich.zustand.bereich === bereich && arbeitsbereich.knoten(ordner) && !dialoge.offen) void bildBenennen(ordner, namenlos);
      if (reste.length) void arbeitsbereich.dateienInPapierkorb(reste, titel);
    };
  });
</script>

{#if studio && anordnen && platz}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="malerei" bind:this={wurzel} ondragover={(e) => mitBild(e) && e.preventDefault()} ondrop={abgelegt} style:--kt-tippziel="{TASTENGROESSEN[platz.tasten]}px" style:--mal-links="{dockBreit('links')}px" style:--mal-rechts="{dockBreit('rechts')}px" style:--mal-oben="{hoehen.oben}px" style:--mal-unten="{hoehen.unten}px">
    {#if studio.fehler}
      <div class="fehler" role="alert"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><p>{studio.fehler}</p></div>
    {:else if studio.flaechenNr}
      {#key studio.flaechenNr}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <canvas use:leinwand class:ohnezeiger={!!schwebt && istPinselWerkzeug(studio.werkzeug) && !studio.verwandelt} tabindex="0" aria-label={titel}></canvas>
      {/key}
      <Ueberlagerung {studio} {schwebt} />
    {/if}
    {#if !studio.bereit && !studio.fehler}<p class="laedt" role="status">{M.laedt}</p>{/if}

    {#each ZONEN as zone (zone)}
      <Leiste {studio} {platz} {zone} {anordnen} {weg} bind:hoehe={hoehen[zone]} />
    {/each}
    {#if studio.bereit && !studio.anordnen && !studio.malt}<Kontext {studio} {inLeisten} />{/if}

    {#if wurzel && studio.bereit && !studio.anordnen}
      {#each RAENDER as rand (rand)}
        {#if gedockt[rand].length}<Dock {studio} {rand} felder={gedockt[rand]} flaeche={wurzel} {weg} />{/if}
      {/each}
      {#each studio.wahl.felder.filter((f) => !f.rand) as f (f.id)}
        <Feld {studio} id={f.id} fest={f} flaeche={wurzel} {weg} Inhalt={FELD_INHALT[f.id]} />
      {/each}
      {#if studio.feld}
        {#key studio.feld.id}<Feld {studio} id={studio.feld.id} anker={studio.feld.anker} flaeche={wurzel} {weg} Inhalt={FELD_INHALT[studio.feld.id]} />{/key}
      {/if}
      <Schnellmenue {studio} />
    {/if}
    {#if studio.anordnen}<Vorrat {studio} {anordnen} />{/if}

    {#if studio.leistenAus}
      <button type="button" class="zurueck mal-flaeche mal-taste" title={M.zeigeLeisten} aria-label={M.zeigeLeisten} onclick={() => (studio.leistenAus = false)}><i class="fa-solid fa-eye" aria-hidden="true"></i></button>
    {/if}
    {#if studio.stand === 'fehler'}
      <button type="button" class="stand mal-flaeche" use:leisteUnten onclick={() => void studio.sichern()}><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>{M.stand.fehler}</button>
    {/if}
    <input bind:this={dateiwahl} type="file" accept="image/*,.svg" multiple hidden onchange={(e) => { void bilderGewaehlt(e.currentTarget.files ?? []); e.currentTarget.value = ''; }} />
  </div>
{/if}

<style>
  .malerei { position: relative; flex: 1 1 0; width: 100%; height: 100%; min-width: 0; min-height: 0; overflow: hidden; background: var(--kt-flaeche-aktiv); user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: crosshair; outline: none; }
  canvas.ohnezeiger { cursor: none; }
  canvas:global(.greift) { cursor: grab; }
  .laedt { position: absolute; inset: 0; margin: auto; height: 1.5em; text-align: center; color: var(--kt-text-gedimmt); pointer-events: none; }
  .fehler { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 24px; text-align: center; }
  .fehler i { font-size: 1.8rem; color: var(--kt-symbol); }
  .fehler p { max-width: 40ch; margin: 0; }
  .zurueck { position: absolute; z-index: 3; right: 8px; top: 8px; opacity: 0.55; }
  .stand { position: absolute; z-index: 3; right: 8px; bottom: calc(var(--mal-unten) + 10px + env(safe-area-inset-bottom, 0px)); display: flex; align-items: center; gap: 8px; min-height: 34px; padding: 0 10px; font-size: 0.85rem; }
</style>
