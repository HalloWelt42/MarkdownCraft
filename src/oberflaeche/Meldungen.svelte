<!--
  Meldungen unten mittig (neben festen Leisten über dem Inhaltsbereich, `meldungsplatz.spalte`), höchstens drei, mit optionaler Aktion; über den Leisten am unteren Rand (Zellauswahl,
  Tastaturleiste, Schreibfeld, Blättern, Kommentare am Telefon; `--kt-meldungen-abstand`,; die hohen Kommentare
  enden so weit unter dem Kopf, dass der Stapel in seiner kleinsten Form darüber passt, `--kt-meldungen-sockel`). Mehrere
  Aktionen (etwa die Wahl bei einem Zusammenstoß) stehen in einer Reihe unter dem Text und brechen um; ebenso
  eine, wo der Text daneben zu schmal würde (Telefon mit großer Schrift).
  Die Meldungen stehen über der Bildschirmtastatur. Ist eine überlagernde Schicht offen (Dialog, Schnellsuche, Menü,
  Seitenleiste, Gliederung und Kommentare über der Seite, Menüs des Editors, Formel-Werkstatt), misst der Stapel seinen
  Platz und trägt ihn ein; die Schicht lässt ihn unten frei, so liegt keine Meldung auf ihren Bedienelementen (`logik/meldungsplatz.ts`). Braucht der Stapel mehr als den erlaubten Teil (höchstens die Hälfte, bei der Werkstatt im
  Vollbild nur bis unter Formelfeld und Schreibfläche), sind die älteren zusammengefasst: Die neueste steht ganz da,
  darüber die Zeile "2 weitere Meldungen" (Nutzerentscheidung 12.12.2026). Passt nicht einmal die neueste, wird nur ihr
  Text kürzer und rollt, Zeile und Tasten bleiben ganz zu sehen. Ein Tipp auf die Zeile klappt den Stapel auf, er rollt
  dann (`--kt-meldungen-platz`, `--kt-meldungen-rollen`) unter der Zeile, die nun "Weniger anzeigen" heißt; zu klappt
  er mit ihr, mit Esc, sobald alles wieder passt oder daneben getippt wird. Per Tastatur geht der Fokus beim Aufklappen
  auf die neueste bisher verborgene Meldung. Verborgene Meldungen laufen nicht ab, und der Zeiger über der Zeile hält
  alle an. Ein Tipp auf die Meldungen schließt kein offenes Menü (`data-kt-ueber-allem`), und aus einem Dialog heraus
  erreicht Tab auch die Meldungen (`bausteine/portal.ts`).
-->
<script lang="ts">
  import { T } from '../texte/huelle';
  import { tick, untrack } from 'svelte';
  import { fokusFalle } from './bausteine/portal';
  import { meldungen, meldungHalten, meldungSchliessen, meldungWeiter } from './zustand/meldungen.svelte';
  import { meldungsplatz, meldungsplatzSetzen, meldungsSockelSetzen } from './zustand/meldungsplatz.svelte';
  import { meldungsPlatz, meldungsSockel } from './logik/meldungsplatz';

  const SYMBOL = { info: 'fa-solid fa-circle-info', erfolg: 'fa-solid fa-check', fehler: 'fa-solid fa-triangle-exclamation' };

  let stapel: HTMLDivElement | undefined = $state();
  /** Der aufgeklappte Stapel passt nicht ganz in seinen Teil des Fensters und rollt. */
  let rollt = $state(false);
  /** Die älteren Meldungen sind zusammengefasst: Zu sehen sind die Zeile "weitere Meldungen" und die neueste. */
  let zusammengefasst = $state(false);
  /** Der Nutzer hat die zusammengefassten aufgeklappt; zu mit der Zeile, mit Esc, wenn alles passt oder daneben. */
  let aufgeklappt = $state(false);
  /** Platz des Stapels vom unteren Fensterrand in px, auch ohne Schicht (begrenzt den rollenden Stapel). */
  let frei = $state(0);
  /** Höchste Höhe des Texts der neuesten Meldung in px, wenn sie allein nicht ganz passt; sonst `null`. */
  let textHoechstens = $state<number | null>(null);
  /** Per Tastatur aufgeklappt: Diese Meldung bekommt den Fokus (die neueste bisher verborgene). */
  let fokusAuf: number | null = null;
  /** Woher der Fokus in die Meldungen kam (etwa ein Eintrag des offenen Menüs); Esc schickt ihn dorthin zurück. */
  let herkunft: HTMLElement | null = null;

  const weitere = $derived(Math.max(0, meldungen.liste.length - 1));
  /** Die Zeile steht da, solange zusammengefasst oder aufgeklappt ist. */
  const mitZeile = $derived(zusammengefasst || aufgeklappt);

  const zeileElement = () => stapel?.querySelector<HTMLElement>(':scope > .platz > .weitere') ?? null;
  const abstand = (element: HTMLElement) => parseFloat(getComputedStyle(element).rowGap) || 0;

  // Platz des Stapels messen, bei jeder Änderung seiner Größe (neue Meldung, Schrift, Breite) und des Fensters: Passt
  // er nicht in höchstens die Hälfte (neben einer Schicht deren Teil), sind die älteren zusammengefasst. Neben einer
  // offenen Schicht wird der Platz eingetragen; ohne Schicht braucht ihn niemand.
  $effect(() => {
    void meldungen.liste.map((m) => m.id);
    void meldungsplatz.grenze;
    const offen = aufgeklappt;
    const mitSchicht = meldungsplatz.schichten > 0;
    const element = stapel;
    if (!element || meldungen.liste.length === 0) {
      untrack(() => (meldungsplatzSetzen(0), meldungsSockelSetzen(0)));
      rollt = zusammengefasst = aufgeklappt = false;
      frei = 0;
      textHoechstens = null;
      return;
    }
    const messen = () => {
      // Jede Meldung in ihrer natürlichen Höhe, auch zusammengefasst (ihre Hülle ist dann 0 hoch, sie selbst nicht) und
      // die neueste auch mit gekürztem Text.
      const flaechen = [...element.querySelectorAll<HTMLElement>(':scope > .platz > .meldung')];
      const hoehen = flaechen.map((m) => m.offsetHeight);
      const text = flaechen.at(-1)?.querySelector<HTMLElement>('.text') ?? null;
      if (text) hoehen[hoehen.length - 1] += text.scrollHeight - text.clientHeight;
      const textZeile = text ? parseFloat(getComputedStyle(text).lineHeight) || 16 : 0;
      const zeile = zeileElement()?.offsetHeight ?? 0;
      const luecke = abstand(element);
      // Kleinste Form (Zeile und neueste mit einer Zeile Text): So viel lässt eine hohe Leiste am unteren Rand über sich.
      const neuesteMindest = (hoehen.at(-1) ?? 0) - (text ? Math.max(0, text.scrollHeight - textZeile) : 0);
      const mindest = neuesteMindest + (hoehen.length > 1 ? luecke + zeile : 0);
      untrack(() => meldungsSockelSetzen(meldungsSockel({ mindest, luecke })));
      const platz = meldungsPlatz({
        fenster: innerHeight,
        stapel: hoehen.reduce((a, b) => a + b, 0) + luecke * Math.max(0, hoehen.length - 1),
        unten: innerHeight - element.getBoundingClientRect().bottom,
        luecke,
        grenze: Number.isFinite(meldungsplatz.grenze) ? meldungsplatz.grenze : undefined,
        kurz: hoehen.length > 1 ? hoehen[hoehen.length - 1] + luecke + zeile : undefined,
        aufgeklappt: offen,
      });
      untrack(() => meldungsplatzSetzen(mitSchicht ? platz.frei : 0));
      zusammengefasst = platz.zusammengefasst;
      rollt = platz.rollt;
      frei = platz.frei;
      // Mindestens eine Zeile Text bleibt stehen.
      textHoechstens = platz.kuerzen > 0 && text ? Math.max(textZeile, text.scrollHeight - platz.kuerzen) : null;
      // Passt der ganze Stapel wieder, gibt es nichts mehr aufzuklappen.
      if (offen && !platz.rollt && !platz.zusammengefasst) aufgeklappt = false;
    };
    const beobachter = new ResizeObserver(messen);
    beobachter.observe(element);
    for (const m of element.querySelectorAll(':scope > .platz > *')) beobachter.observe(m);
    window.addEventListener('resize', messen);
    messen();
    return () => {
      beobachter.disconnect();
      window.removeEventListener('resize', messen);
    };
  });

  // Verborgene Meldungen laufen nicht ab: Ihre Frist ruht, bis sie wieder zu sehen sind.
  $effect(() => {
    const ids = meldungen.liste.map((m) => m.id);
    const verborgen = zusammengefasst;
    untrack(() => ids.forEach((id, i) => (verborgen && i < ids.length - 1 ? meldungHalten(id, 'verborgen') : meldungWeiter(id, 'verborgen'))));
  });

  // Der Zeiger über der Zeile hält alle an; geht die Zeile weg, ohne dass er sie verlässt, laufen sie weiter.
  let zeileGehalten = false;
  function zeileHalten(an: boolean): void {
    zeileGehalten = an;
    for (const m of meldungen.liste) (an ? meldungHalten : meldungWeiter)(m.id, 'zeile');
  }
  $effect(() => {
    if (!mitZeile && untrack(() => zeileGehalten)) zeileHalten(false);
  });

  function aufklappen(perTastatur: boolean): void {
    // Per Tastatur bekommt die neueste bisher verborgene den Fokus; der Effekt unten rollt sie in Sicht.
    fokusAuf = perTastatur ? (meldungen.liste.at(-2)?.id ?? null) : null;
    aufgeklappt = true;
  }

  function zuklappen(fokusMit: boolean): void {
    aufgeklappt = false;
    if (!fokusMit) return;
    // Der Fokus geht zurück, woher er kam, damit ein weiteres Esc dort wirkt wie bisher (etwa das Menü schließt).
    if (herkunft?.isConnected && !herkunft.closest('[inert]')) {
      herkunft.focus({ preventScroll: true });
      return;
    }
    // Sonst bleibt er im Stapel: auf der Zeile, oder, passt nun alles, auf der neuesten Meldung.
    void tick().then(() => {
      const zeile = zeileElement();
      const ziel = zeile && !zeile.closest('[inert]') ? zeile : stapel?.querySelector<HTMLElement>(':scope > .platz:last-child button');
      ziel?.focus({ preventScroll: true });
    });
  }

  function zeileGetippt(e: MouseEvent): void {
    if (aufgeklappt) zuklappen(true);
    // `detail` 0: per Tastatur (Enter, Leertaste) ausgelöst.
    else aufklappen(e.detail === 0);
  }

  // Aufgeklappt: ein Tipp neben den Stapel klappt ihn wieder zu.
  $effect(() => {
    if (!aufgeklappt) return;
    const daneben = (e: PointerEvent) => {
      if (stapel && e.target instanceof Node && !stapel.contains(e.target)) aufgeklappt = false;
    };
    document.addEventListener('pointerdown', daneben, true);
    return () => document.removeEventListener('pointerdown', daneben, true);
  });

  // Esc klappt einen aufgeklappten Stapel zu, vor jedem Menü und Dialog: am Fenster in der Einfangphase, angemeldet beim
  // Start, also vor allen anderen. Zugeklappt geht Esc weiter wie bisher (schließt etwa das offene Menü).
  $effect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || !aufgeklappt) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      zuklappen(!!stapel?.contains(document.activeElement));
    };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  });

  // Tab in den Meldungen bei offenem Dialog oder offener Schnellsuche: weiter in deren Falle, nicht ins Dahinter.
  // Dazu merkt sich der Stapel, woher der Fokus kam.
  $effect(() => {
    const element = stapel;
    if (!element) return;
    const tab = (e: KeyboardEvent) => fokusFalle(e);
    const hinein = (e: FocusEvent) => {
      if (e.relatedTarget instanceof HTMLElement && !element.contains(e.relatedTarget)) herkunft = e.relatedTarget;
    };
    element.addEventListener('keydown', tab);
    element.addEventListener('focusin', hinein);
    return () => {
      element.removeEventListener('keydown', tab);
      element.removeEventListener('focusin', hinein);
    };
  });

  // Rollt der Stapel, steht oben im sichtbaren Teil, unter der Zeile, die Meldung mit dem Fokus (per Tastatur
  // aufgeklappt: die neueste bisher verborgene), sonst die neueste; auch nachdem sein Platz sich geändert hat (Fenster
  // gedreht, Schicht geöffnet). Erst nach `tick`: Die Messung oben kann den Stapel im selben Durchgang begrenzen.
  $effect(() => {
    void rollt;
    void frei;
    void zusammengefasst;
    void aufgeklappt;
    const neueste = meldungen.liste.at(-1)?.id;
    if (neueste === undefined) return;
    void tick().then(() => {
      const fokusZiel = fokusAuf;
      fokusAuf = null;
      if (!stapel) return;
      const aktiv = document.activeElement;
      const fokusHuelle = aktiv && stapel.contains(aktiv) ? aktiv.closest<HTMLElement>('.platz[data-meldung]') : null;
      const huelle =
        fokusZiel !== null
          ? stapel.querySelector<HTMLElement>(`:scope > .platz[data-meldung="${fokusZiel}"]`)
          : (fokusHuelle ?? stapel.querySelector<HTMLElement>(`:scope > .platz[data-meldung="${neueste}"]`));
      // Die Meldung selbst, nicht ihre Hülle: Deren Abstand oben stünde sonst als Lücke über der Meldung.
      const meldung = huelle?.firstElementChild;
      if (!(meldung instanceof HTMLElement)) return;
      const zeile = zeileElement();
      const ueber = aufgeklappt && zeile ? zeile.offsetHeight + abstand(stapel) : 0;
      stapel.scrollTop = Math.max(0, meldung.offsetTop - ueber);
      if (fokusZiel !== null) meldung.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    });
  });
</script>

<div
  class="meldungen kt-nicht-drucken"
  aria-live="polite"
  aria-relevant="additions"
  bind:this={stapel}
  data-kt-ueber-allem
  style:left={meldungsplatz.spalte ? `${meldungsplatz.spalte.mitte}px` : undefined}
  style:width={meldungsplatz.spalte ? `${meldungsplatz.spalte.breite}px` : undefined}
  style:--kt-meldungen-platz={rollt ? `${frei}px` : undefined}
  style:--kt-meldungen-rollen={rollt ? 'auto' : undefined}
>
  <!-- Jede Fläche steckt in einer Hülle; verborgen ist die Hülle 0 hoch und träge, ihr Inhalt behält seine Höhe zum
       Messen. Die Zeile steht zusammengefasst und aufgeklappt da, aufgeklappt oben angeheftet. -->
  <div class="platz kopf" class:weg={!mitZeile} class:klebt={aufgeklappt} inert={!mitZeile}>
    <button
      type="button"
      class="kt-schwebend weitere"
      aria-expanded={aufgeklappt}
      onclick={zeileGetippt}
      onpointerenter={() => zeileHalten(true)}
      onpointerleave={() => zeileHalten(false)}
    >
      <i class={aufgeklappt ? 'fa-solid fa-chevron-down' : 'fa-solid fa-chevron-up'}></i>{aufgeklappt ? T.meldung.weniger : T.meldung.weitere(weitere)}
    </button>
  </div>
  {#each meldungen.liste as m, i (m.id)}
    {@const verborgen = zusammengefasst && i < meldungen.liste.length - 1}
    {@const gekuerzt = textHoechstens !== null && i === meldungen.liste.length - 1}
    <div class="platz" class:weg={verborgen} inert={verborgen} data-meldung={m.id}>
      <div
        class="kt-schwebend meldung {m.art}"
        class:mehrere={m.aktionen.length > 1}
        role={m.art === 'fehler' ? 'alert' : 'status'}
        onpointerenter={() => meldungHalten(m.id)}
        onpointerleave={() => meldungWeiter(m.id)}
      >
        <i class={SYMBOL[m.art]}></i>
        <span class="text" class:gekuerzt style:max-height={gekuerzt ? `${textHoechstens}px` : undefined}>{m.text}</span>
        {#if m.aktionen.length > 0}
          <span class="aktionen">
            {#each m.aktionen as aktion (aktion.titel)}
              <button class="kt-knopf flach" onclick={() => { aktion.ausfuehren(); meldungSchliessen(m.id); }}>{aktion.titel}</button>
            {/each}
          </span>
        {/if}
        <button class="kt-symbolknopf zu" title={T.meldung.schliessen} aria-label={T.meldung.schliessen} onclick={() => meldungSchliessen(m.id)}>
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>
    </div>
  {/each}
</div>

<style>
  .meldungen {
    position: fixed;
    left: 50%;
    /* Über einer Leiste am unteren Rand (Blättern im Stapel), die `--kt-meldungen-abstand` setzt, und über der
       Bildschirmtastatur. */
    bottom: calc(var(--kt-abstand-4) + var(--kt-meldungen-abstand, 0px) + var(--kt-tastatur, 0px));
    /* Über der Formel-Werkstatt höher (werkstatt.css). */
    z-index: var(--kt-meldungen-ebene, 90);
    /* Abstand zwischen den sichtbaren Hüllen (`.platz`); als `row-gap` hier nur zum Messen in `Meldungen.svelte`. */
    row-gap: var(--kt-abstand-2);
    /* Nur mit `--kt-meldungen-platz` begrenzt und mit `--kt-meldungen-rollen` rollend; sonst wie immer, Schatten ganz. */
    max-height: calc(var(--kt-meldungen-platz) - var(--kt-abstand-4) - var(--kt-meldungen-abstand, 0px) - var(--kt-tastatur, 0px) - var(--kt-abstand-2));
    overflow-y: var(--kt-meldungen-rollen, visible);
    overscroll-behavior: contain;
    /* Über dem ganzen Fenster; neben festen Leisten setzt `meldungsplatz.spalte` Mitte und Breite (gleiche Maße in
       `MELDUNGSPLATZ`). */
    width: min(30rem, calc(100vw - 2rem));
    transform: translateX(-50%);
    pointer-events: none;
    container: meldungen / inline-size;
  }
  /* Block, nicht Flex: Eine 0 hohe Flex-Hülle zöge ihren Inhalt auf 0 zusammen, und die Höhe zum Messen ginge verloren. */
  .platz { display: block; }
  .platz:not(.weg) ~ .platz:not(.weg) { padding-top: var(--kt-abstand-2); }
  /* Aufgeklappt bleibt die Zeile oben stehen, der Stapel rollt unter ihr. */
  .platz.klebt { position: sticky; top: 0; z-index: 1; }
  /* Zusammengefasst: 0 hoch, unsichtbar, nicht bedienbar; der Inhalt bleibt so hoch, wie er wäre. */
  .platz.weg { height: 0; overflow: hidden; visibility: hidden; }
  /* Schmale Zeile über der neuesten Meldung, Fläche wie die Meldungen. */
  .weitere {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--kt-abstand-2);
    width: 100%;
    min-height: max(var(--kt-knopf), var(--kt-tippziel));
    padding: var(--kt-abstand-1) var(--kt-abstand-3);
    font: inherit;
    font-size: 0.85rem;
    color: var(--kt-text-gedimmt);
    cursor: pointer;
    pointer-events: auto;
  }
  .weitere > i { font-size: 0.75em; }
  .meldung {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-3);
    width: 100%;
    padding: var(--kt-abstand-2) var(--kt-abstand-2) var(--kt-abstand-2) var(--kt-abstand-4);
    font-size: 0.9rem;
    pointer-events: auto;
  }
  .meldung > i { flex: none; color: var(--kt-symbol); }
  .erfolg > i { color: var(--kt-erfolg); }
  .fehler > i { color: var(--kt-gefahr); }
  .text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  /* Passt die neueste allein nicht, rollt nur ihr Text; Symbol und Tasten bleiben stehen. */
  .text.gekuerzt { overflow-y: auto; overscroll-behavior: contain; }
  .aktionen { display: contents; }
  /* Mehrere Aktionen: eigene Reihe unter dem Text, rechtsbündig, umbrechend; Symbol, Text und Schließen bleiben oben. */
  .mehrere { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: start; row-gap: var(--kt-abstand-1); }
  .mehrere > i { grid-area: 1 / 1; margin-top: 0.2em; }
  .mehrere .text { grid-area: 1 / 2; }
  .mehrere .zu { grid-area: 1 / 3; }
  .mehrere .aktionen { grid-area: 2 / 1 / 3 / 4; display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--kt-abstand-2); }
  .zu { width: 1.75rem; height: 1.75rem; font-size: 0.8rem; }
  /* Ebenso eine Aktion, wo neben ihr nur wenige Zeichen je Zeile blieben (Telefon mit großer Schrift). */
  @container meldungen (width < 18rem) {
    .meldung:has(.aktionen) { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: start; row-gap: var(--kt-abstand-1); }
    .meldung:has(.aktionen) > i { grid-area: 1 / 1; margin-top: 0.2em; }
    .meldung:has(.aktionen) .text { grid-area: 1 / 2; }
    .meldung:has(.aktionen) .zu { grid-area: 1 / 3; }
    .meldung:has(.aktionen) .aktionen { grid-area: 2 / 1 / 3 / 4; display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--kt-abstand-2); }
  }
</style>
