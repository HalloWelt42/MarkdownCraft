<!--
  Schwebende Fläche an einem Anker (Menü, Popover). Schließt bei Klick daneben und Esc,
  Pfeiltasten wandern durch die Einträge. Bleibt im sichtbaren Bereich, also über der Bildschirmtastatur und den
  Meldungen: Sie meldet sich als Schicht an, und `lage.ts` zieht den Platz der Meldungen vom Bereich ab.
  Ein Menü unter seinem Anker behält dabei Platz für mindestens einen Eintrag: Es meldet sich als Ebene mit einer
  Grenze an, bis zu der die Meldungen unten reichen dürfen (reicht der Rest für die neueste Meldung nicht, rollt ihr
  Text), und rollt den Eintrag mit dem Fokus in Sicht.
-->
<script lang="ts">
  import { onMount, tick, type Snippet } from 'svelte';
  import { beiSichtbaremBereich, berechneLage, natuerlicheGroesse, sichtbarerBereich } from '../../editor/menues/lage';
  import { danebenGetippt, ebeneOeffnen, ebenenMelden } from '../../editor/menues/ebene';
  import { portal } from './portal';
  import { meldungenAusweichen } from './schicht.svelte';

  type Lage = 'unten-links' | 'unten-rechts' | 'oben-links' | 'oben-rechts' | 'rechts';

  interface Props {
    anker: HTMLElement | null;
    onschliessen: () => void;
    lage?: Lage;
    /** Menü mit Einträgen (Pfeiltasten) oder freie Fläche (Popover). */
    art?: 'menue' | 'popover';
    beschriftung?: string;
    klasse?: string;
    children: Snippet;
  }

  let { anker, onschliessen, lage = 'unten-links', art = 'menue', beschriftung, klasse = '', children }: Props = $props();

  let flaeche: HTMLDivElement;
  let x = $state(0);
  let y = $state(0);
  let bereit = $state(false);
  /** So viel px vom unteren Rand dürfen die Meldungen höchstens belegen, damit ein Eintrag zu sehen bleibt. */
  let meldungsGrenze = Infinity;

  const RAND = 8;
  const ABSTAND = 4;

  function platzieren(): void {
    if (!anker || !flaeche) return;
    // Über, unter oder neben dem Anker, nie über ihn: passt die Fläche auf keine Seite, rollt sie auf der größeren.
    const l = berechneLage(anker.getBoundingClientRect(), natuerlicheGroesse(flaeche), sichtbarerBereich(), {
      seite: lage === 'rechts' ? 'rechts' : lage.startsWith('oben') ? 'oben' : 'unten',
      ausrichtung: lage.endsWith('rechts') ? 'ende' : 'start',
      abstand: ABSTAND,
      rand: RAND,
    });
    x = l.x;
    y = l.y;
    // Direkt am Element, nicht über einen Zustand: Die Messung oben nimmt die Höchsthöhe kurz weg (und stellt sie samt
    // Rollstand wieder her), ein Zustand mit gleichem Wert setzte sie danach nicht neu (die Liste ragte über den Rand).
    flaeche.style.maxHeight = `${l.maxHoehe}px`;
    bereit = true;
    grenzeSetzen(l.y >= anker.getBoundingClientRect().bottom - 0.5 ? l.y : null);
    const aktiv = document.activeElement;
    if (aktiv instanceof HTMLElement && aktiv !== flaeche && flaeche.contains(aktiv)) aktiv.scrollIntoView?.({ block: 'nearest' });
  }

  /** Grenze für die Meldungen, wenn das Menü bei `oben` unter dem Anker beginnt; darüber braucht es keine. */
  function grenzeSetzen(oben: number | null): void {
    const erster = art === 'menue' ? eintraege()[0] : undefined;
    let grenze = Infinity;
    if (oben !== null && erster) grenze = Math.max(0, Math.floor(innerHeight - oben - erster.getBoundingClientRect().height - RAND));
    if (grenze === meldungsGrenze) return;
    meldungsGrenze = grenze;
    ebenenMelden();
  }

  function eintraege(): HTMLElement[] {
    return [...flaeche.querySelectorAll<HTMLElement>('.kt-menue-eintrag:not(:disabled), [data-menue-eintrag]:not(:disabled)')];
  }

  function tasten(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      // Den Anker vor dem Schließen festhalten: Aufrufer reichen ihn oft aus dem Menüzustand (`anker={menue.anker}`),
      // den `onschliessen` leert. Die Eigenschaft danach zu lesen wirft und der Fokus käme nicht zurück.
      const zurueck = anker;
      onschliessen();
      zurueck?.focus();
      return;
    }
    if (art !== 'menue' || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const liste = eintraege();
    if (liste.length === 0) return;
    e.preventDefault();
    const i = liste.indexOf(document.activeElement as HTMLElement);
    const ziel =
      e.key === 'Home' ? 0 : e.key === 'End' ? liste.length - 1 : e.key === 'ArrowDown' ? (i + 1) % liste.length : (i - 1 + liste.length) % liste.length;
    liste[ziel].focus();
  }

  function daneben(e: PointerEvent): void {
    if (danebenGetippt(e, flaeche, anker)) onschliessen();
  }

  onMount(() => {
    void tick().then(async () => {
      platzieren();
      // Erst sichtbar (bereit), dann der Fokus: Verborgenes nimmt keinen Fokus, sonst blieben Pfeiltasten und Escape
      // am auslösenden Knopf hängen.
      await tick();
      // Ein Popover kann sein erstes Fokusziel nennen (`data-erster-fokus`, etwa ein Suchfeld), sonst die Fläche selbst.
      if (art === 'menue') eintraege()[0]?.focus({ preventScroll: true });
      else (flaeche.querySelector<HTMLElement>('[data-erster-fokus]') ?? flaeche).focus({ preventScroll: true });
    });
    const ebeneAb = ebeneOeffnen(flaeche, { grenzeUnten: () => meldungsGrenze });
    const beobachter = new ResizeObserver(platzieren);
    beobachter.observe(flaeche);
    window.addEventListener('pointerdown', daneben, true);
    window.addEventListener('resize', platzieren);
    const abSicht = beiSichtbaremBereich(platzieren);
    return () => {
      ebeneAb();
      abSicht();
      beobachter.disconnect();
      window.removeEventListener('pointerdown', daneben, true);
      window.removeEventListener('resize', platzieren);
    };
  });
</script>

<div
  bind:this={flaeche}
  use:portal
  use:meldungenAusweichen
  class="kt-schwebend schwebend {art === 'menue' ? 'kt-menue' : ''} {klasse}"
  class:bereit
  role={art === 'menue' ? 'menu' : 'dialog'}
  aria-label={beschriftung}
  tabindex="-1"
  style:left="{x}px"
  style:top="{y}px"
  onkeydown={tasten}
>
  {@render children()}
</div>

<style>
  .schwebend {
    position: fixed;
    z-index: 60;
    visibility: hidden;
    max-height: calc(var(--kt-sichtbar-hoehe, 100dvh) - 1rem);
    overflow-y: auto;
  }
  .schwebend.bereit {
    visibility: visible;
  }
</style>
