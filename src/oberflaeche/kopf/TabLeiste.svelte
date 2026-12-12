<!--
  Tab-Leiste über der Seite, nur mit "Seiten in Tabs öffnen": je Tab Symbol und Titel wie im Seitenbaum und
  die Taste zum Schließen. Klick wählt den Tab, Mittelklick und Entf schließen ihn, Ziehen ordnet um (mit dem Finger
  nach kurzem Halten). Der Tab der sichtbaren Seite hat die Fläche der Seite; ein Punkt zeigt, was noch nicht
  gespeichert ist (nur ohne automatisches Speichern, bei Fehler oder Konflikt). Im Fokus tritt die Leiste mit dem Kopf
  zurück (`Arbeitsflaeche.svelte`).
-->
<script lang="ts">
  import type { RelPfad } from '../../ablage/schnittstelle';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { dokumente } from '../../kern/dokument.svelte';
  import { dateiName, dokumentArt, ohneEndung } from '../../kern/pfade';
  import { T } from '../../texte/huelle';
  import { ART_SYMBOL, artKlasse } from '../logik/arten';
  import { knotenAnzeige } from '../logik/baum';
  import { sichtbareSeite } from '../dienste/aktionen';
  import { tabs, tabsAn, tabSchliessen, tabVerschieben, tabWaehlen } from '../dienste/tabs.svelte';

  /** Mit dem Finger beginnt das Ziehen erst nach kurzem Halten, sonst rollt die Leiste. */
  const HALTEN_MS = 400;
  /** So weit bewegt sich die Maus, bevor aus dem Klick ein Ziehen wird. */
  const ZIEH_SCHWELLE_PX = 5;

  const offen = $derived(sichtbareSeite());

  interface Eintrag {
    pfad: RelPfad;
    name: string;
    symbol?: string;
    art: ReturnType<typeof dokumentArt>;
    ort: string;
  }

  function eintrag(pfad: RelPfad): Eintrag {
    const k = arbeitsbereich.knoten(pfad);
    const dok = dokumente.zustand.aktuell;
    const name = (k && knotenAnzeige(arbeitsbereich.zustand.baum, k.id)) || (dok?.pfad === pfad ? dok.titel : '') || ohneEndung(dateiName(pfad));
    const ort = arbeitsbereich.eltern(pfad).map((x) => x.titel).join(' / ');
    return { pfad, name, symbol: k?.symbol, art: dokumentArt(pfad), ort };
  }

  const eintraege = $derived(tabsAn() ? tabs.stand.pfade.map(eintrag) : []);

  /** Was am Tab der offenen Seite als Punkt erscheint; mit automatischem Speichern nur Fehler und Konflikt. */
  const offenerZustand = $derived.by(() => {
    const dok = dokumente.zustand.aktuell;
    if (!dok?.pfad) return null;
    if (dok.zustand === 'konflikt') return T.kopf.konflikt;
    if (dok.zustand === 'fehler') return T.kopf.fehler;
    if (dok.zustand === 'ungespeichert' && !dokumente.automatisch()) return T.kopf.ungespeichert;
    return null;
  });

  let leiste = $state<HTMLElement | null>(null);

  // Der Tab der sichtbaren Seite steht immer im Bild, auch in einer langen Leiste.
  $effect(() => {
    const pfad = offen;
    if (!pfad || !leiste) return;
    leiste.querySelector<HTMLElement>(`[data-tab="${CSS.escape(pfad)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

  // ---------- Ziehen ----------

  interface Ziehen {
    pfad: RelPfad;
    zeiger: number;
    startX: number;
    startY: number;
    aktiv: boolean;
    finger: boolean;
    ursprung: number;
    halten?: ReturnType<typeof setTimeout>;
  }

  let ziehen = $state<Ziehen | null>(null);
  /** Nach einem Ziehen löst das Loslassen keinen Klick aus. */
  let klickSperre = false;

  function zeigerRunter(e: PointerEvent, pfad: RelPfad): void {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.zu')) return;
    const finger = e.pointerType === 'touch';
    ziehen = { pfad, zeiger: e.pointerId, startX: e.clientX, startY: e.clientY, aktiv: false, finger, ursprung: tabs.stand.pfade.indexOf(pfad) };
    if (finger) {
      ziehen.halten = setTimeout(() => {
        if (ziehen?.pfad === pfad) ziehen.aktiv = true;
      }, HALTEN_MS);
    }
    window.addEventListener('pointermove', zeigerBewegt);
    window.addEventListener('pointerup', zeigerHoch);
    window.addEventListener('pointercancel', ziehenEnde);
    window.addEventListener('keydown', ziehenTaste, true);
  }

  function zeigerBewegt(e: PointerEvent): void {
    const z = ziehen;
    if (!z || e.pointerId !== z.zeiger) return;
    const weg = Math.hypot(e.clientX - z.startX, e.clientY - z.startY);
    if (!z.aktiv) {
      // Der Finger rollt die Leiste, bevor er lange genug gehalten hat; die Maus zieht nach ein paar Punkten.
      if (z.finger) {
        if (weg > ZIEH_SCHWELLE_PX * 2) ziehenEnde();
        return;
      }
      if (weg < ZIEH_SCHWELLE_PX) return;
      z.aktiv = true;
    }
    tabVerschieben(z.pfad, zielStelle(e.clientX, z.pfad));
  }

  /** Stelle in der Leiste unter dem Zeiger: so viele andere Tabs, wie mit ihrer Mitte links davon liegen. */
  function zielStelle(x: number, pfad: RelPfad): number {
    const andere = [...(leiste?.querySelectorAll<HTMLElement>('[data-tab]') ?? [])].filter((el) => el.dataset.tab !== pfad);
    return andere.filter((el) => {
      const r = el.getBoundingClientRect();
      return r.left + r.width / 2 < x;
    }).length;
  }

  function zeigerHoch(e: PointerEvent): void {
    if (ziehen && e.pointerId !== ziehen.zeiger) return;
    if (ziehen?.aktiv) {
      klickSperre = true;
      setTimeout(() => (klickSperre = false));
    }
    ziehenEnde();
  }

  /** Esc bricht das Ziehen ab, der Tab kehrt an seine Stelle zurück. */
  function ziehenTaste(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || !ziehen?.aktiv) return;
    e.preventDefault();
    e.stopPropagation();
    tabVerschieben(ziehen.pfad, ziehen.ursprung);
    ziehenEnde();
  }

  function ziehenEnde(): void {
    if (ziehen?.halten) clearTimeout(ziehen.halten);
    ziehen = null;
    window.removeEventListener('pointermove', zeigerBewegt);
    window.removeEventListener('pointerup', zeigerHoch);
    window.removeEventListener('pointercancel', ziehenEnde);
    window.removeEventListener('keydown', ziehenTaste, true);
  }

  // Zieht der Finger einen Tab, rollt die Leiste nicht mit (dafür braucht es einen nicht passiven Lauscher).
  $effect(() => {
    const el = leiste;
    if (!el) return;
    const rollen = (e: TouchEvent) => {
      if (ziehen?.aktiv) e.preventDefault();
    };
    el.addEventListener('touchmove', rollen, { passive: false });
    return () => {
      el.removeEventListener('touchmove', rollen);
      ziehenEnde();
    };
  });

  // ---------- Bedienen ----------

  function waehlen(pfad: RelPfad): void {
    if (klickSperre) return;
    void tabWaehlen(pfad);
  }

  function mittelklick(e: MouseEvent, pfad: RelPfad): void {
    if (e.button !== 1) return;
    e.preventDefault();
    void tabSchliessen(pfad);
  }

  function taste(e: KeyboardEvent, pfad: RelPfad): void {
    if (e.key !== 'Delete' && e.key !== 'Backspace') return;
    e.preventDefault();
    void tabSchliessen(pfad);
  }
</script>

{#if eintraege.length > 0}
  <nav class="tableiste kt-nicht-drucken" aria-label={T.tabs.leiste} bind:this={leiste}>
    <ul>
      {#each eintraege as e (e.pfad)}
        {@const aktiv = e.pfad === offen}
        <li class="tab" class:aktiv class:gezogen={ziehen?.aktiv && ziehen.pfad === e.pfad} data-tab={e.pfad}>
          <button
            class="waehlen"
            aria-current={aktiv ? 'page' : undefined}
            title={e.ort ? `${e.ort} / ${e.name}` : e.name}
            onpointerdown={(ev) => zeigerRunter(ev, e.pfad)}
            onclick={() => waehlen(e.pfad)}
            onauxclick={(ev) => mittelklick(ev, e.pfad)}
            onmousedown={(ev) => ev.button === 1 && ev.preventDefault()}
            onkeydown={(ev) => taste(ev, e.pfad)}
            oncontextmenu={(ev) => ziehen?.aktiv && ev.preventDefault()}
          >
            <span class="symbol {artKlasse(e.art)}" aria-hidden="true">{#if e.symbol}{e.symbol}{:else}<i class={ART_SYMBOL[e.art]}></i>{/if}</span>
            <span class="titel">{e.name}</span>
            {#if aktiv && offenerZustand}
              <span class="punkt" title={offenerZustand}><span class="kt-unsichtbar">{offenerZustand}</span></span>
            {/if}
          </button>
          <button class="zu" title={T.tabs.schliessen} aria-label={T.tabs.schliessenVon(e.name)} onclick={() => void tabSchliessen(e.pfad)}>
            <i class="fa-solid fa-xmark"></i>
          </button>
        </li>
      {/each}
    </ul>
  </nav>
{/if}

<style>
  .tableiste {
    flex: none;
    min-width: 0;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    padding: var(--kt-abstand-1) var(--kt-abstand-3) 0;
    background: var(--kt-flaeche-leiste);
  }
  .tableiste::-webkit-scrollbar { display: none; }
  ul {
    display: flex;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .tab {
    position: relative;
    display: flex;
    align-items: center;
    flex: 0 1 13rem;
    min-width: 7rem;
    max-width: 13rem;
    border-radius: 4px 4px 0 0;
    color: var(--kt-text-gedimmt);
    font-size: 0.85rem;
    font-weight: 500;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    touch-action: pan-x;
  }
  .tab.aktiv { background: var(--kt-flaeche-inhalt); color: var(--kt-text); font-weight: 600; }
  .tab.gezogen { background: var(--kt-flaeche-aktiv); color: var(--kt-text); }
  @media (hover: hover) {
    .tab:not(.aktiv):hover { background: var(--kt-flaeche-hover); }
  }
  .waehlen {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-2);
    flex: 1;
    min-width: 0;
    min-height: max(var(--kt-zeile), var(--kt-tippziel));
    padding: 0 0 0 var(--kt-abstand-2);
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  /* Fokus über die Fläche, wie in Seitenbaum und Menüs. */
  .tab:has(.waehlen:focus-visible) { background: var(--kt-flaeche-aktiv); color: var(--kt-text); }
  .symbol { flex: none; width: 1rem; text-align: center; color: var(--kt-art, var(--kt-symbol)); font-size: 0.8rem; }
  .titel { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .punkt {
    flex: none;
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    background: var(--kt-akzent);
  }
  .zu {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 1.5rem;
    height: 1.5rem;
    min-width: var(--kt-tippziel);
    min-height: var(--kt-tippziel);
    margin-right: 2px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--kt-symbol);
    font-size: 0.75rem;
    opacity: 0;
    cursor: pointer;
  }
  .tab.aktiv .zu, .tab:hover .zu, .tab:focus-within .zu { opacity: 1; }
  .zu:hover, .zu:focus-visible { background: var(--kt-flaeche-hover); color: var(--kt-text); }
  @media (hover: none) {
    .zu { opacity: 1; }
  }
</style>
