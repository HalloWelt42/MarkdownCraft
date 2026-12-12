<!--
  Schreibfeld: unten auf der Textseite an der Stelle der Tastatur, in voller Breite, mit hohen Schreibzeilen
  wie die Probenseite. Werkzeuge nur oben, einklappbar (eingeklappt bleiben Übernehmen, Aufklappen und
  Schließen). Der Stift schreibt, Finger nie; erkannter Text steht als Vorschau an der Stelle der Striche, unsicher
  gelesene Wörter hervorgehoben. Antippen zeigt andere Lesarten, Gesten korrigieren (feld.svelte.ts, gesten.ts).
  Solange das Feld offen ist, zeigt der Editor die Schreibmarke ohne Bildschirmtastatur. Die Hand löst beim Schreiben
  keine Taste aus (gemeinsame Abwehr der Zeiger-Brücke).
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import { onMount } from 'svelte';
  import { leisteUnten } from '../bausteine/schicht.svelte';
  import { anbindungen, HANDSCHRIFT } from '../../kern/anbindungen.svelte';
  import { einstellungen } from '../../kern/einstellungen.svelte';
  import { Gesten, type Absichten } from '../../handschrift/eingabe/gesten';
  import { handAufTastenAbweisen, punktAus, strichAbschliessen, strichBeginnen, zeigerAnbinden, type LaufenderStrich, type ZeigerBruecke } from '../../handschrift/eingabe/zeiger';
  import { pfadVon, strichPfad } from '../../handschrift/geometrie';
  import type { Strich } from '../../handschrift/modell';
  import { VORGABEN as KERN } from '../../handschrift/vorgaben';
  import { SCHREIBFELD, ZEILENHOEHE, zeilenFuer, type Erkennerwahl } from '../../handschrift/schreiben/vorgaben';
  import { unsicher, type VorschauWort } from '../../handschrift/schreiben/woerter';
  import type { AbschnittStand } from '../../handschrift/schreiben/feld.svelte';
  import { T } from '../../texte/huelle';
  import { anzeige } from '../zustand/anzeige.svelte';
  import { sitzung } from '../zustand/sitzung.svelte';
  import { schreibfeld as feld, schreibfeldSchliessen, stift } from '../zustand/schreibfeld.svelte';

  const t = T.schreibfeld;
  const ZEILE = SCHREIBFELD.zeile;

  let zeichnen: HTMLDivElement;
  let livePfad = $state('');
  let breite = $state(0);
  let werkzeugHoehe = $state(0);
  let fensterHoehe = $state(typeof window === 'undefined' ? 800 : window.innerHeight);
  let optionen = $state(false);

  const offen = $derived(einstellungen.stiftWerkzeuge);
  const zeilen = $derived(zeilenFuer(fensterHoehe, werkzeugHoehe));
  const hoehe = $derived(zeilen * ZEILENHOEHE + 2 * ZEILE.polster);
  const grundlinien = $derived(Array.from({ length: zeilen }, (_, i) => ZEILE.polster + i * ZEILENHOEHE + ZEILE.ueberGrundlinie));

  const DECKUNG: Record<AbschnittStand, number> = { offen: 1, wartet: 0.55, erkennt: 0.45, erkannt: 0, fehler: 0.3 };

  /** Sichtbare Tinte: alles, was noch nicht als Vorschau dasteht; blass, solange es erkannt wird oder wartet. */
  const striche = $derived<{ s: Strich; deckung: number }[]>(
    feld.abschnitte.flatMap((a) => (a.stand === 'erkannt' ? [] : a.striche.map((s) => ({ s, deckung: a.ziel ? 1 : DECKUNG[a.stand] })))),
  );

  /** Vorschau mit Merkmalen zum Zeichnen. */
  const vorschau = $derived(
    feld.abschnitte
      .filter((a) => a.stand === 'erkannt' && a.art === 'schrift')
      .flatMap((a) => a.woerter.map((w) => ({ w, abschnitt: a.id, verdeckt: feld.istVerdeckt(w.id), gewaehlt: !!feld.auswahl?.woerter.includes(w.id) }))),
  );

  const bereit = $derived(anbindungen.kannHandschrift());
  const lageText = $derived.by(() => {
    if (feld.meldung) return feld.meldung;
    if (anbindungen.dienst === 'fehlt') return t.ohneDienst;
    const zustand = anbindungen.nach(HANDSCHRIFT);
    if (anbindungen.dienst === 'verbunden' && zustand && !zustand.bereit) return t.nichtBereit(zustand.meldung);
    return t.lage[feld.lage];
  });

  /** Schrift der Vorschau: nach der Höhe des Worts, aber so, dass der Text in die Breite seiner Striche passt. */
  function schrift(w: VorschauWort): number {
    const s = SCHREIBFELD.vorschauSchrift;
    const nachBreite = w.rahmen.breite / (Math.max(1, [...w.text].length) * s.zeichenbreite);
    return Math.round(Math.max(s.kleinste, Math.min(s.max, Math.max(s.min, w.rahmen.hoehe * s.anteil), nachBreite)));
  }

  // Solange das Feld offen ist: Schreibmarke im Editor ohne Bildschirmtastatur (tastaturart.ts).
  $effect(() => {
    const ed = sitzung.editor;
    if (!ed?.setzeTastatur) return;
    ed.setzeTastatur('keine');
    const flaeche = ed.tiptap.view.dom;
    // Eine offene Tastatur geht erst mit neuem Fokus zu.
    if (document.activeElement === flaeche) {
      flaeche.blur();
      ed.fokus();
    }
    feld.uebertragen();
    return () => ed.setzeTastatur?.('fliesstext');
  });

  // Das Feld rückt nach, wenn alle Zeilen belegt sind: Es kennt die Zahl der Zeilen von hier.
  $effect(() => {
    feld.zeilen = zeilen;
  });

  // Dienst wieder bereit (Netz zurück, KiZentrale erreichbar): Wartendes sofort senden.
  $effect(() => {
    if (bereit) feld.erneutSenden();
  });

  // ---- Eingabe über den Stift-Kern (handschrift/eingabe): nur der Stift schreibt, Finger und Hand nie ----

  let laufend: LaufenderStrich | null = null;
  let bruecke: ZeigerBruecke | null = null;
  let bild = 0;

  function liveZeichnen(): void {
    if (bild) return;
    bild = requestAnimationFrame(() => {
      bild = 0;
      const l = laufend;
      livePfad = l ? strichPfad([...l.punkte, ...l.vorhersage], l.staerke, l.ohneDruck, false) : '';
    });
  }

  const absichten: Absichten = {
    strichBeginn(z) {
      if (z.art === 'stift') stift.stiftGesehen();
      laufend = strichBeginnen(z, 'text', SCHREIBFELD.staerke);
      laufend.punkte.push(punktAus(z, bruecke?.ereignis(z), laufend));
      liveZeichnen();
    },
    strichWeiter(punkte, vorhersage) {
      const l = laufend;
      if (!l) return;
      for (const z of punkte) l.punkte.push(punktAus(z, bruecke?.ereignis(z), l));
      l.vorhersage = vorhersage.map((z) => punktAus(z, bruecke?.ereignis(z), l));
      liveZeichnen();
    },
    strichEnde() {
      const l = laufend;
      laufend = null;
      livePfad = '';
      if (l?.punkte.length) feld.strich(strichAbschliessen(l));
    },
    strichVerwerfen() {
      laufend = null;
      livePfad = '';
    },
    // Zwei Finger tippen: Rückgängig im Feld. Rollen, Zoomen und Einpassen gibt es im Feld nicht.
    rueckgaengig: () => feld.rueckgaengig(),
    schweben() {},
    rollen() {},
    zoomen() {},
    ausrollen() {},
    ausrollenAnhalten() {},
    wiederholen() {},
    einpassen() {},
    gesteFertig() {},
  };
  const gesten = new Gesten(absichten, { lesen: false, mausZeichnet: false });

  // Am Rechner ohne Berührung schreibt die Maus (zum Prüfen); auf Tablets nur der Stift.
  $effect(() => {
    gesten.einstellung.mausZeichnet = !anzeige.beruehrung;
  });

  /** Ein Finger tippt auf ein erkanntes Wort: Kandidaten (eine aufgelegte Hand nie). */
  function fingerTippen(element: HTMLElement): () => void {
    const unten = new Map<number, { x: number; y: number; zeit: number }>();
    const runter = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && Math.max(e.width || 0, e.height || 0) <= KERN.eingabe.handAbPixel) unten.set(e.pointerId, { x: e.clientX, y: e.clientY, zeit: e.timeStamp });
    };
    const hoch = (e: PointerEvent) => {
      const start = unten.get(e.pointerId);
      unten.delete(e.pointerId);
      if (!start || gesten.schreibt || unten.size) return;
      const k = KERN.korrektur;
      if (e.timeStamp - start.zeit > k.tippenMs || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 2 * k.tippenPx) return;
      const r = element.getBoundingClientRect();
      feld.tippen(e.clientX - r.left, e.clientY - r.top);
    };
    element.addEventListener('pointerdown', runter);
    element.addEventListener('pointerup', hoch);
    return () => {
      element.removeEventListener('pointerdown', runter);
      element.removeEventListener('pointerup', hoch);
    };
  }

  onMount(() => {
    bruecke = zeigerAnbinden(zeichnen, gesten);
    const tippenAb = fingerTippen(zeichnen);
    // Die Hand liegt beim Schreiben auf den Werkzeugen darüber: Sie löst keine Taste aus (Übernehmen, Verwerfen).
    const handAb = handAufTastenAbweisen(zeichnen, () => gesten.schreibt);
    const online = () => feld.erneutSenden();
    window.addEventListener('online', online);
    // Ohne Fokus im Editor stünde keine Schreibmarke da.
    if (sitzung.editor && !sitzung.editor.tiptap.view.hasFocus()) sitzung.editor.fokus();
    return () => {
      bruecke?.abmelden();
      bruecke = null;
      tippenAb();
      handAb();
      cancelAnimationFrame(bild);
      window.removeEventListener('online', online);
    };
  });

  /** Tasten nehmen dem Editor den Fokus nicht (die Schreibmarke bleibt sichtbar). */
  function halten(e: Event): void {
    e.preventDefault();
  }

  const auswahlWoerter = $derived(
    feld.auswahl ? feld.auswahl.woerter.map((id) => feld.wort(feld.auswahl?.abschnitt ?? '', id)).filter((w): w is VorschauWort => !!w) : [],
  );
  const einzeln = $derived(auswahlWoerter.length === 1 ? auswahlWoerter[0] : null);
  /** Lage der Kandidaten: unter dem ersten gewählten Wort, oben, wenn unten kein Platz ist. */
  const kandidatenLage = $derived.by(() => {
    const w = auswahlWoerter[0];
    if (!w) return null;
    const links = Math.max(8, Math.min(w.rahmen.x, breite - 280));
    const unten = w.rahmen.y + w.rahmen.hoehe + 8;
    return unten + 120 < hoehe ? { links, oben: unten, unten: null } : { links, oben: null, unten: hoehe - w.rahmen.y + 8 };
  });
</script>

<svelte:window bind:innerHeight={fensterHoehe} />

<!-- Meldungen stehen über dem Feld, nie auf ihm. -->
<section class="schreibfeld kt-nicht-drucken" aria-label={t.titel} use:leisteUnten>
  <div class="werkzeuge" role="toolbar" aria-label={t.werkzeuge} bind:offsetHeight={werkzeugHoehe}>
    {#if offen}
      <button type="button" class="kt-symbolknopf" title={t.umsetzen} aria-label={t.umsetzen} onmousedown={halten}
        disabled={!feld.abschnitte.some((a) => a.stand === 'offen' || a.stand === 'fehler' || a.stand === 'wartet')}
        onclick={() => (feld.lage === 'wartet' ? feld.erneutSenden() : feld.umsetzen())}>
        <i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i>
      </button>
    {/if}
    <button type="button" class="kt-knopf uebernehmen" title={t.uebernehmenLang} onmousedown={halten} disabled={feld.leer} onclick={() => feld.uebernehmen()}>
      <i class="fa-solid fa-check" aria-hidden="true"></i>{t.uebernehmen}
    </button>
    {#if offen}
      <button type="button" class="kt-symbolknopf" title={t.absatz} aria-label={t.absatz} onmousedown={halten} onclick={() => feld.absatz()}>
        <i class="fa-solid fa-paragraph" aria-hidden="true"></i>
      </button>
      <button type="button" class="kt-symbolknopf" title={t.rueckgaengig} aria-label={t.rueckgaengig} onmousedown={halten} disabled={!feld.kannRueckgaengig} onclick={() => feld.rueckgaengig()}>
        <i class="fa-solid fa-rotate-left" aria-hidden="true"></i>
      </button>
      <button type="button" class="kt-symbolknopf" title={t.verwerfen} aria-label={t.verwerfen} onmousedown={halten} disabled={feld.leer} onclick={() => feld.verwerfen()}>
        <i class="fa-solid fa-eraser" aria-hidden="true"></i>
      </button>
      <button type="button" class="kt-symbolknopf" class:aktiv={optionen} title={t.optionen} aria-label={t.optionen} aria-expanded={optionen} onmousedown={halten} onclick={() => (optionen = !optionen)}>
        <i class="fa-solid fa-sliders" aria-hidden="true"></i>
      </button>
    {/if}
    <span class="lage" class:hinweis={!!feld.meldung} role="status" aria-live="polite">
      {#if feld.lage === 'erkennt'}<i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i>{/if}
      {lageText}
    </span>
    <button type="button" class="kt-symbolknopf" title={offen ? t.zuklappen : t.aufklappen} aria-label={offen ? t.zuklappen : t.aufklappen} aria-expanded={offen}
      onmousedown={halten} onclick={() => (einstellungen.stiftWerkzeuge = !offen)}>
      <i class={offen ? 'fa-solid fa-chevron-down' : 'fa-solid fa-chevron-up'} aria-hidden="true"></i>
    </button>
    <button type="button" class="kt-symbolknopf" title={t.schliessen} aria-label={t.schliessen} onmousedown={halten} onclick={schreibfeldSchliessen}>
      <i class="fa-solid fa-xmark" aria-hidden="true"></i>
    </button>
    {#if offen && optionen}
      <div class="optionen">
        <label>
          <span>{t.pause}</span>
          <select class="kt-eingabe" bind:value={einstellungen.stiftPauseMs}>
            {#each SCHREIBFELD.pausen as ms (ms)}<option value={ms}>{t.pauseWert(ms)}</option>{/each}
          </select>
        </label>
        <label>
          <span>{t.erkenner}</span>
          <select class="kt-eingabe" bind:value={einstellungen.stiftErkenner}>
            {#each ['beide', 'system', 'bildmodell'] as Erkennerwahl[] as art (art)}<option value={art}>{t.erkennerArt[art]}</option>{/each}
          </select>
        </label>
      </div>
    {/if}
  </div>

  <div class="flaeche" style:height="{hoehe}px" bind:clientWidth={breite}>
    {#each grundlinien as y (y)}
      <div class="grundlinie" style:top="{y}px" aria-hidden="true"></div>
    {/each}
    <div class="zeichnen" bind:this={zeichnen} role="img" aria-label={t.flaeche}>
      <svg class="tinte" width={breite} height={hoehe} aria-hidden="true">
        {#each striche as t (t.s.id)}<path d={pfadVon(t.s)} opacity={t.deckung} />{/each}
        {#if livePfad}<path d={livePfad} />{/if}
      </svg>
      {#each vorschau as v (v.w.id)}
        <span
          class="wort"
          class:unsicher={unsicher(v.w, SCHREIBFELD.unsicherUnter)}
          class:gewaehlt={v.gewaehlt}
          class:verdeckt={v.verdeckt}
          style:left="{v.w.rahmen.x}px"
          style:top="{v.w.rahmen.y}px"
          style:width="{v.w.rahmen.breite}px"
          style:height="{v.w.rahmen.hoehe}px"
          style:font-size="{schrift(v.w)}px"
          title={unsicher(v.w, SCHREIBFELD.unsicherUnter) ? t.unsicher : undefined}
        >{v.w.text}</span>
      {/each}
    </div>
    {#if feld.auswahl && kandidatenLage}
      <div class="kandidaten" role="menu" aria-label={t.kandidaten}
        style:left="{kandidatenLage.links}px" style:top={kandidatenLage.oben === null ? undefined : `${kandidatenLage.oben}px`}
        style:bottom={kandidatenLage.unten === null ? undefined : `${kandidatenLage.unten}px`}>
        {#if einzeln}
          {#each einzeln.kandidaten as k (k)}
            <MenueEintrag klasse="kandidat" titel={k} role="menuitem" onmousedown={halten}
              onclick={() => feld.auswahl && feld.kandidatWaehlen(feld.auswahl.abschnitt, einzeln.id, k)} />
          {:else}
            <p class="leer">{t.keineKandidaten}</p>
          {/each}
        {:else}
          <p class="leer">{t.gewaehlt(auswahlWoerter.length)}</p>
        {/if}
        <div class="aktionen">
          <button type="button" class="kt-knopf" onmousedown={halten} onclick={() => feld.woerterLoeschen(auswahlWoerter.map((w) => w.id))}>
            <i class="fa-regular fa-trash-can" aria-hidden="true"></i>{t.loeschen}
          </button>
          <button type="button" class="kt-knopf" onmousedown={halten} onclick={() => feld.auswahlAufheben()}>{t.abbrechen}</button>
        </div>
      </div>
    {/if}
  </div>
</section>

<style>
  .schreibfeld {
    flex: none;
    display: flex;
    flex-direction: column;
    min-width: 0;
    border-top: 1px solid var(--kt-linie-stark, var(--kt-linie));
    background: var(--kt-flaeche-inhalt);
    padding-bottom: env(safe-area-inset-bottom, 0px);
  }
  .werkzeuge {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--kt-abstand-1);
    min-width: 0;
    padding: 2px var(--kt-abstand-2);
    border-bottom: 1px solid var(--kt-linie);
    background: var(--kt-flaeche-leiste, var(--kt-flaeche-inhalt));
  }
  .uebernehmen {
    flex: none;
  }
  .lage {
    flex: 1 1 8rem;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-1);
    padding: 0 var(--kt-abstand-1);
    font-size: 0.85rem;
    color: var(--kt-text-gedimmt);
    overflow-wrap: anywhere;
  }
  .lage.hinweis {
    color: var(--kt-text);
  }
  .optionen {
    flex: 1 0 100%;
    display: flex;
    flex-wrap: wrap;
    gap: var(--kt-abstand-2) var(--kt-abstand-3);
    padding: var(--kt-abstand-1) 0;
  }
  .optionen label {
    display: flex;
    align-items: center;
    gap: var(--kt-abstand-1);
    font-size: 0.85rem;
  }
  .flaeche {
    position: relative;
    width: 100%;
    overflow: hidden;
  }
  .grundlinie {
    position: absolute;
    left: 0;
    right: 0;
    height: 0;
    border-top: 1px solid var(--kt-linie);
    pointer-events: none;
  }
  .zeichnen {
    position: absolute;
    inset: 0;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    cursor: crosshair;
  }
  .tinte {
    position: absolute;
    inset: 0;
    pointer-events: none;
    fill: var(--kt-text);
  }
  .wort {
    position: absolute;
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    padding: 0 2px;
    white-space: nowrap;
    border-radius: 3px;
    color: var(--kt-text);
    font-family: var(--kt-schrift-text);
    line-height: 1;
    pointer-events: none;
  }
  .wort.unsicher {
    background: color-mix(in srgb, var(--kt-akzent) 22%, transparent);
  }
  .wort.gewaehlt {
    background: var(--kt-textauswahl);
  }
  .wort.verdeckt {
    opacity: 0.25;
  }
  .kandidaten {
    position: absolute;
    z-index: 5;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 12rem;
    max-width: calc(100% - 16px);
    padding: var(--kt-abstand-1);
    border: 1px solid var(--kt-linie);
    border-radius: 4px;
    background: var(--kt-flaeche-schwebend);
    box-shadow: var(--kt-schatten);
  }
  .kandidaten :global(.kandidat) {
    font-family: var(--kt-schrift-text);
    font-size: 1.1rem;
  }
  .leer {
    margin: var(--kt-abstand-1);
    font-size: 0.85rem;
    color: var(--kt-text-gedimmt);
  }
  .aktionen {
    display: flex;
    flex-wrap: wrap;
    gap: var(--kt-abstand-1);
    padding-top: var(--kt-abstand-1);
    border-top: 1px solid var(--kt-linie);
  }
</style>
