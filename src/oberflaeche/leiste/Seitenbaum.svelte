<!--
  Seitenbaum nach dem WAI-ARIA-Baummuster (ein Tab-Stopp, Pfeiltasten, Pos1/Ende, Enter, F2, Entf,
  Tippsuche; Alt+Pfeil verschiebt in der Reihe, Tab und Umschalt+Tab rücken ein und aus) mit Ziehen über
  Pointer-Ereignisse: oberhalb, unterhalb oder als Kind, mit Ablagelinie. Beim Überfahren zeigt eine feine
  senkrechte Linie, zu welcher Seite eine Ebene gehört. Mit dem Finger öffnet langes Drücken das Zeilenmenü,
  wer danach weiterzieht, verschiebt die Seite; kurzes Wischen rollt wie gewohnt.
  Aus der Leiste hinaus in den Text gezogen, wird eine Seite oder Notiz dort ein Wiki-Link: Linie und
  Ablegen kommen vom Editor (`linkZiehen`), wie beim Ziehen im Text. Eine überlagernde Leiste weicht dabei zur Seite.
  Mit Tabs öffnen Mittelklick und Cmd- bzw. Strg-Klick eine Seite in einem neuen Tab.
-->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { Knoten } from '../../kern/vertrag';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { T } from '../../texte/huelle';
  import {
    ablageArt, ablageOhneWirkung, ablageZiel, ausrueckZiel, ebenenSpanne, einrueckZiel, linkEintrag, reihenSchritt, sichtbareZeilen, tastaturSchritt,
    tippsuche, type AblageArt, type AblageZiel, type Zeile,
  } from '../logik/baum';
  import type { LinkEintrag, ZiehVorgang } from '../../editor/vertrag';
  import { anzeige } from '../zustand/anzeige.svelte';
  import { ueberlagerteLeisteSchliessen } from '../zustand/flaechen';
  import { sitzung } from '../zustand/sitzung.svelte';
  import * as aktion from '../dienste/aktionen';
  import { inNeuemTab, klickWillNeuenTab } from '../dienste/tabs.svelte';
  import { Langdruck } from '../../editor/langdruck';
  import BaumZeile from './BaumZeile.svelte';
  import { ausgeblendet as handschriftAusgeblendet } from '../handschrift/dienst';

  interface Props {
    knoten: Knoten[];
    /** Rollfeld, in dem der Baum steht (für Rollen am Rand beim Ziehen). */
    rollfeld: HTMLElement | null;
    beschriftung?: string;
  }

  let { knoten, rollfeld, beschriftung = T.baum.beschriftung }: Props = $props();

  let baumEl: HTMLDivElement;
  // Weggewischte Handschrift wartet auf den Papierkorb (Rückgängig): Sie steht schon nicht mehr im Baum.
  const zeilen = $derived(sichtbareZeilen(knoten, sitzung.aufgeklappt).filter((z) => !handschriftAusgeblendet(z.knoten.id)));
  const aktivPfad = $derived(aktion.sichtbareSeite());
  let fokusId = $state<string | null>(null);
  const fokusZeile = $derived(zeilen.find((z) => z.knoten.id === fokusId) ?? zeilen.find((z) => istAktiv(z.knoten)) ?? zeilen[0]);

  function istAktiv(k: Knoten): boolean {
    return aktion.istSeiteVon(k, aktivPfad);
  }

  function fokussieren(id: string): void {
    fokusId = id;
    queueMicrotask(() => baumEl?.querySelector<HTMLElement>(`[data-knoten-id="${CSS.escape(id)}"]`)?.focus());
  }

  // ---------- Tastatur ----------

  let puffer = '';
  let pufferZeit: ReturnType<typeof setTimeout> | undefined;

  function tasten(e: KeyboardEvent): void {
    if (sitzung.umbenennenId || e.target instanceof HTMLInputElement) return;
    const zeile = fokusZeile;
    if (!zeile) return;
    const id = zeile.knoten.id;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      void aktion.knotenOeffnen(zeile.knoten);
      return;
    }
    if (e.key === 'F2') {
      e.preventDefault();
      if (arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben) sitzung.umbenennenId = id;
      return;
    }
    if (e.key === 'Delete') {
      e.preventDefault();
      if (arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben) void aktion.inPapierkorb(id);
      return;
    }
    if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      void inReiheVerschieben(zeile, e.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    if (e.key === 'Tab' && !e.altKey && !e.metaKey && !e.ctrlKey && arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben) {
      const ziel = e.shiftKey ? ausrueckZiel(zeile, knoten) : einrueckZiel(zeile, knoten);
      if (ziel) {
        e.preventDefault();
        void umordnen(zeile, ziel);
      }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const schritt = tastaturSchritt(zeilen, id, e.key);
    if (schritt) {
      e.preventDefault();
      if (schritt.art === 'fokus') fokussieren(schritt.id);
      else if (schritt.art === 'aufklappen') sitzung.aufgeklappt.add(schritt.id);
      else if (schritt.art === 'zuklappen') sitzung.aufgeklappt.delete(schritt.id);
      else schritt.ids.forEach((x) => sitzung.aufgeklappt.add(x));
      return;
    }
    if (e.key.length === 1 && /\S/.test(e.key)) {
      e.preventDefault();
      puffer += e.key;
      clearTimeout(pufferZeit);
      pufferZeit = setTimeout(() => (puffer = ''), 500);
      const treffer = tippsuche(zeilen, id, puffer);
      if (treffer) fokussieren(treffer);
    }
  }

  /** Tab und Umschalt+Tab: eine Ebene tiefer oder höher; der Fokus bleibt auf der Zeile. */
  async function umordnen(zeile: Zeile, ziel: AblageZiel): Promise<void> {
    const neu = await aktion.verschieben(zeile.knoten.id, ziel.elternId, ziel.index);
    if (neu) fokussieren(arbeitsbereich.knoten(neu)?.id ?? neu);
  }

  // ---------- Ebenenlinie ----------

  let ueberId = $state<string | null>(null);

  function ueberfahren(e: PointerEvent): void {
    if (e.pointerType === 'touch') return;
    ueberId = (e.target as HTMLElement).closest<HTMLElement>('[data-knoten-id]')?.dataset.knotenId ?? null;
  }

  const ebenenLinie = $derived.by(() => {
    if (!ueberId || ziehen?.aktiv || !baumEl) return null;
    const spanne = ebenenSpanne(zeilen, ueberId);
    if (!spanne) return null;
    const von = baumEl.querySelector<HTMLElement>(`[data-knoten-id="${CSS.escape(spanne.vonId)}"]`);
    const bis = baumEl.querySelector<HTMLElement>(`[data-knoten-id="${CSS.escape(spanne.bisId)}"]`);
    if (!von || !bis) return null;
    return { oben: von.offsetTop, hoehe: bis.offsetTop + bis.offsetHeight - von.offsetTop, elternEbene: spanne.ebene - 1 };
  });

  /** Alt+Pfeil: eine Stelle höher oder tiefer in der Reihe; der Fokus bleibt auf der Zeile. */
  async function inReiheVerschieben(zeile: Zeile, richtung: -1 | 1): Promise<void> {
    const ziel = reihenSchritt(zeile, richtung);
    if (!ziel || !arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben) return;
    if (await aktion.verschieben(zeile.knoten.id, ziel.elternId, ziel.index)) fokussieren(zeile.knoten.id);
  }

  // ---------- Zeilenmenü ----------

  /** Zeile, deren Menü offen ist (Knopf, Rechtsklick, langes Drücken). */
  let menueId = $state<string | null>(null);

  function zeileVon(ziel: EventTarget | null): Zeile | undefined {
    const el = (ziel as HTMLElement | null)?.closest<HTMLElement>('[data-knoten-id]');
    return el ? zeilen.find((z) => z.knoten.id === el.dataset.knotenId) : undefined;
  }

  function kontextmenue(e: MouseEvent): void {
    if (sitzung.umbenennenId || (e.target as HTMLElement).closest('input')) return;
    const zeile = zeileVon(e.target);
    if (!zeile) return;
    e.preventDefault();
    fokusId = zeile.knoten.id;
    menueId = zeile.knoten.id;
  }

  // ---------- Ziehen ----------

  interface Ziehen {
    id: string;
    titel: string;
    eltern: string | null;
    /** Was die Zeile im Text als Wiki-Link wäre; null, wenn sie keinen ergibt. */
    eintrag: LinkEintrag | null;
    startX: number;
    startY: number;
    aktiv: boolean;
    x: number;
    y: number;
    ziel: { zeile: Zeile; art: AblageArt; ablage: AblageZiel | null } | null;
    /** Über dem Text, wo der Link landen kann (Linie des Editors). */
    imText: boolean;
  }

  let ziehen = $state<Ziehen | null>(null);
  /** Ziehen in den Text, sobald der Zeiger die Leiste verlässt; der Editor zeigt die Linie und legt ab. */
  let textZug: ZiehVorgang | null = null;
  /** Klicks und nachgereichte Mausereignisse des Geräts öffnen nichts: nach dem Ziehen und vom Halten an. */
  let klickSperre = false;
  let sperrZeit: ReturnType<typeof setTimeout> | undefined;
  let aufklappZeit: ReturnType<typeof setTimeout> | undefined;
  let rollZeit: number | undefined;

  const linie = $derived.by(() => {
    const z = ziehen?.ziel;
    if (!ziehen?.aktiv || !z || z.art === 'kind' || !baumEl) return null;
    const el = baumEl.querySelector<HTMLElement>(`[data-knoten-id="${CSS.escape(z.zeile.knoten.id)}"]`);
    if (!el) return null;
    const oben = z.art === 'oberhalb' ? el.offsetTop - 1 : el.offsetTop + el.offsetHeight + 1;
    return { oben, ebene: z.zeile.ebene, gesperrt: !z.ablage };
  });

  /** Schild unter dem Zeiger: was beim Loslassen passiert. */
  const ziehSchild = $derived.by(() => {
    const z = ziehen?.ziel;
    if (!ziehen?.aktiv) return '';
    if (ziehen.imText) return T.baum.ziehenAlsLink(ziehen.titel || T.baum.ohneTitel);
    if (!z) return ziehen.titel || T.baum.ohneTitel;
    if (!z.ablage) return T.baum.ziehenGesperrt;
    const titel = z.zeile.name || T.baum.ohneTitel;
    if (z.art === 'kind') return T.baum.ziehenUnter(titel);
    return z.art === 'oberhalb' ? T.baum.ziehenVor(titel) : T.baum.ziehenNach(titel);
  });

  /** Sperrt Klicks; `freiNachMs` gibt sie danach frei, ohne Angabe bleibt die Sperre bis zum nächsten Aufruf mit Frist. */
  function klickSperren(freiNachMs?: number): void {
    clearTimeout(sperrZeit);
    klickSperre = true;
    sperrZeit = freiNachMs === undefined ? undefined : setTimeout(() => (klickSperre = false), freiNachMs);
  }

  function ziehenVorbereiten(zeile: Zeile, x: number, y: number): void {
    ziehen = {
      id: zeile.knoten.id, titel: zeile.name, eltern: zeile.elternId, eintrag: linkEintrag(zeile.knoten),
      startX: x, startY: y, aktiv: false, x, y, ziel: null, imText: false,
    };
  }

  function zeigerRunter(e: PointerEvent): void {
    if (e.button !== 0 || sitzung.umbenennenId) return;
    const ziel = e.target as HTMLElement;
    if (ziel.closest('button, input')) return;
    const zeile = zeileVon(ziel);
    if (!zeile) return;
    if (e.pointerType === 'touch') {
      beruehrungRunter(zeile, e);
      return;
    }
    if (!arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben) return;
    ziehenVorbereiten(zeile, e.clientX, e.clientY);
    window.addEventListener('pointermove', zeigerBewegt);
    window.addEventListener('pointerup', zeigerHoch);
    window.addEventListener('keydown', ziehenTasten, true);
  }

  // Finger: langes Drücken öffnet das Menü und hält die Seite zum Ziehen bereit; Bewegung davor ist Rollen.
  const druck = new Langdruck(() => {
    const zeile = druckZeile;
    if (!zeile) return;
    // Wie bei `langdruckAnbinden` ab dem Halten, nicht erst beim Loslassen: So hängt sie nicht daran, ob das Gerät
    // touchend vor oder nach pointerup meldet.
    klickSperren();
    fokusId = zeile.knoten.id;
    menueId = zeile.knoten.id;
    if (arbeitsbereich.zustand.bereich?.faehigkeiten.schreiben) ziehenVorbereiten(zeile, druckStart.x, druckStart.y);
  });
  let druckZeile: Zeile | null = null;
  let druckStart = { x: 0, y: 0 };

  function beruehrungRunter(zeile: Zeile, e: PointerEvent): void {
    druckZeile = zeile;
    druckStart = { x: e.clientX, y: e.clientY };
    druck.runter(e.clientX, e.clientY);
    window.addEventListener('pointermove', beruehrungBewegt);
    window.addEventListener('pointerup', beruehrungHoch);
    window.addEventListener('pointercancel', beruehrungEnde);
  }

  function beruehrungBewegt(e: PointerEvent): void {
    const bewegung = druck.bewegt(e.clientX, e.clientY);
    if (bewegung === 'abgebrochen') {
      beruehrungEnde();
      return;
    }
    if (bewegung === 'gezogen' && ziehen) {
      menueId = null;
      ziehenBewegen(e.clientX, e.clientY);
    }
  }

  function beruehrungHoch(): void {
    if (ziehen?.aktiv) zeigerHoch();
    beruehrungEnde();
  }

  function beruehrungEnde(): void {
    // Die Sperre seit dem Halten läuft erst kurz nach dem Loslassen oder Abbrechen aus: Manche Geräte senden danach noch
    // einen Klick, der die Seite öffnen würde.
    if (druck.gehalten) klickSperren(400);
    druck.abbrechen();
    druckZeile = null;
    window.removeEventListener('pointermove', beruehrungBewegt);
    window.removeEventListener('pointerup', beruehrungHoch);
    window.removeEventListener('pointercancel', beruehrungEnde);
    if (ziehen) ziehenBeenden();
  }

  /** Nach dem Halten rollt die Leiste nicht mehr mit, der Finger zieht die Seite. */
  function beruehrungRollen(e: TouchEvent): void {
    if (druck.gehalten) e.preventDefault();
  }

  /**
   * Nach dem Halten oder Ziehen keine nachgereichten Mausereignisse des Geräts (wie bei `langdruckAnbinden`): Hält der
   * Finger kürzer, als das Gerät selbst lange Berührungen zählt, wertet es sie als Tippen, und dessen mousedown zöge den
   * Fokus aus dem eben geöffneten Menü auf die Zeile. Esc und Pfeiltasten gingen dann am Menü vorbei. Die
   * Sperre gilt schon ab dem Halten, also auch, wenn touchend vor pointerup kommt.
   */
  function beruehrungFingerHoch(e: TouchEvent): void {
    if (klickSperre && e.cancelable) e.preventDefault();
  }

  function zielBestimmen(x: number, y: number): Ziehen['ziel'] {
    if (!ziehen) return null;
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-knoten-id]');
    if (!el || !baumEl.contains(el)) return null;
    const zeile = zeilen.find((z) => z.knoten.id === el.dataset.knotenId);
    if (!zeile) return null;
    const r = el.getBoundingClientRect();
    const art = ablageArt((y - r.top) / r.height, zeile);
    return { zeile, art, ablage: ablageZiel(knoten, ziehen.id, zeile, art) };
  }

  function aufklappenPlanen(ziel: Ziehen['ziel']): void {
    clearTimeout(aufklappZeit);
    if (!ziel || ziel.art !== 'kind' || !ziel.zeile.hatKinder || ziel.zeile.offen) return;
    const id = ziel.zeile.knoten.id;
    aufklappZeit = setTimeout(() => {
      if (ziehen?.ziel?.zeile.knoten.id === id) sitzung.aufgeklappt.add(id);
    }, 500);
  }

  function amRandRollen(y: number): void {
    if (rollZeit) cancelAnimationFrame(rollZeit);
    if (!rollfeld || !ziehen?.aktiv) return;
    const r = rollfeld.getBoundingClientRect();
    const zone = Math.min(48, r.height / 5);
    const schritt = y < r.top + zone ? -8 : y > r.bottom - zone ? 8 : 0;
    if (!schritt) return;
    const rollen = () => {
      rollfeld.scrollTop += schritt;
      rollZeit = requestAnimationFrame(rollen);
    };
    rollZeit = requestAnimationFrame(rollen);
  }

  function zeigerBewegt(e: PointerEvent): void {
    if (!ziehen) return;
    if (!ziehen.aktiv && Math.hypot(e.clientX - ziehen.startX, e.clientY - ziehen.startY) < 5) return;
    ziehenBewegen(e.clientX, e.clientY);
  }

  /** Liegt der Punkt in der Seitenleiste (dort ordnet der Baum um), nicht über dem Text? */
  function inDerLeiste(x: number, y: number): boolean {
    const r = baumEl.closest('aside')?.getBoundingClientRect();
    return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  /** Über dem Text: Linie des Editors für den Link; liefert, ob er dort landen kann. */
  function inDenText(x: number, y: number): boolean {
    const eintrag = ziehen?.eintrag;
    if (!eintrag) return false;
    textZug ??= sitzung.editor?.linkZiehen?.(eintrag) ?? null;
    return textZug?.bewegen(x, y) ?? false;
  }

  function textVerlassen(): void {
    textZug?.beenden(false);
    textZug = null;
  }

  function ziehenBewegen(x: number, y: number): void {
    if (!ziehen) return;
    ziehen.aktiv = true;
    ziehen.x = x;
    ziehen.y = y;
    // Außerhalb der Leiste gilt der Text. Eine überlagernde Leiste macht ihn frei, sobald ein Link aus ihr hinaus kommt.
    const draussen = sitzung.leisteWeicht || !inDerLeiste(x, y);
    ziehen.imText = draussen && inDenText(x, y);
    if (draussen && textZug && anzeige.leisteUeberlagert) sitzung.leisteWeicht = true;
    if (ziehen.imText) {
      ziehen.ziel = null;
      clearTimeout(aufklappZeit);
      if (rollZeit) cancelAnimationFrame(rollZeit);
      return;
    }
    if (!sitzung.leisteWeicht) textVerlassen();
    const ziel = zielBestimmen(x, y);
    const vorher = ziehen.ziel;
    ziehen.ziel = ziel;
    if (vorher?.zeile.knoten.id !== ziel?.zeile.knoten.id || vorher?.art !== ziel?.art) aufklappenPlanen(ziel);
    amRandRollen(y);
  }

  function ziehenBeenden(): void {
    window.removeEventListener('pointermove', zeigerBewegt);
    window.removeEventListener('pointerup', zeigerHoch);
    window.removeEventListener('keydown', ziehenTasten, true);
    clearTimeout(aufklappZeit);
    if (rollZeit) cancelAnimationFrame(rollZeit);
    textVerlassen();
    sitzung.leisteWeicht = false;
    ziehen = null;
  }

  function zeigerHoch(): void {
    const z = ziehen;
    if (z?.aktiv) {
      klickSperren(0);
      const ablage = z.ziel?.ablage;
      if (z.imText) {
        const abgelegt = textZug?.beenden(true) ?? false;
        textZug = null;
        // Der Link steht im Text: Eine überlagernde Leiste gibt ihn frei.
        if (abgelegt) ueberlagerteLeisteSchliessen();
      } else if (ablage && !ablageOhneWirkung(knoten, z.id, z.eltern, ablage)) void aktion.verschieben(z.id, ablage.elternId, ablage.index);
    }
    ziehenBeenden();
  }

  function ziehenTasten(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || !ziehen) return;
    e.preventDefault();
    e.stopPropagation();
    ziehenBeenden();
  }

  function geklickteZeile(e: MouseEvent): Zeile | undefined {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-knoten-id]');
    if (!el || (e.target as HTMLElement).closest('button, input')) return undefined;
    return zeilen.find((z) => z.knoten.id === el.dataset.knotenId);
  }

  function klick(e: MouseEvent): void {
    if (klickSperre) return;
    const zeile = geklickteZeile(e);
    if (!zeile) return;
    fokusId = zeile.knoten.id;
    if (klickWillNeuenTab(e) && aktion.oeffnetAlsSeite(zeile.knoten)) {
      void inNeuemTab(aktion.seitenPfadVon(zeile.knoten));
      return;
    }
    void aktion.knotenOeffnen(zeile.knoten);
  }

  /** Mittelklick: Seite in einem neuen Tab. */
  function mittelklick(e: MouseEvent): void {
    if (e.button !== 1 || !klickWillNeuenTab(e)) return;
    const zeile = geklickteZeile(e);
    if (!zeile || !aktion.oeffnetAlsSeite(zeile.knoten)) return;
    e.preventDefault();
    void inNeuemTab(aktion.seitenPfadVon(zeile.knoten));
  }

  // Neu angelegte Zeile ins Bild holen (sie leuchtet kurz).
  $effect(() => {
    const id = sitzung.hervorgehoben;
    if (!id) return;
    queueMicrotask(() => baumEl?.querySelector<HTMLElement>(`[data-knoten-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }));
  });

  onDestroy(() => {
    beruehrungEnde();
    ziehenBeenden();
  });

  // Fingerzug und Fingerheben brauchen nicht passive Lauscher, sonst lassen sich Rollen und Mausereignisse nicht anhalten.
  $effect(() => {
    const el = baumEl;
    el.addEventListener('touchmove', beruehrungRollen, { passive: false });
    el.addEventListener('touchend', beruehrungFingerHoch, { passive: false });
    return () => {
      el.removeEventListener('touchmove', beruehrungRollen);
      el.removeEventListener('touchend', beruehrungFingerHoch);
    };
  });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events (Tastatur über das Baummuster in "tasten") -->
<div
  bind:this={baumEl}
  class="baum"
  role="tree"
  tabindex="-1"
  aria-label={beschriftung}
  onkeydown={tasten}
  onpointerdown={zeigerRunter}
  onpointerover={ueberfahren}
  onpointerleave={() => (ueberId = null)}
  oncontextmenu={kontextmenue}
  onclick={klick}
  onauxclick={mittelklick}
  onmousedown={(e) => e.button === 1 && klickWillNeuenTab(e) && e.preventDefault()}
>
  {#if ebenenLinie}
    <div class="ebenenlinie" aria-hidden="true" style:top="{ebenenLinie.oben}px" style:height="{ebenenLinie.hoehe}px"
      style:left="calc({ebenenLinie.elternEbene - 1}rem + var(--kt-abstand-1) + 0.625rem)"></div>
  {/if}
  {#each zeilen as zeile (zeile.knoten.id)}
    <BaumZeile
      {zeile}
      aktiv={istAktiv(zeile.knoten)}
      fokus={fokusZeile?.knoten.id === zeile.knoten.id}
      gezogen={!!ziehen?.aktiv && ziehen.id === zeile.knoten.id}
      neu={sitzung.hervorgehoben === zeile.knoten.id}
      kindZiel={ziehen?.aktiv && ziehen.ziel?.art === 'kind' && ziehen.ziel.zeile.knoten.id === zeile.knoten.id
        ? ziehen.ziel.ablage ? 'erlaubt' : 'gesperrt'
        : null}
      menueOffen={menueId === zeile.knoten.id}
      onmenue={(offen) => (menueId = offen ? zeile.knoten.id : null)}
      onfokus={(id) => (fokusId = id)}
    />
  {/each}
  {#if linie}
    <div class="ablagelinie" class:gesperrt={linie.gesperrt} style:top="{linie.oben}px" style:left="calc({linie.ebene - 1}rem + var(--kt-abstand-2))"></div>
  {/if}
</div>

{#if ziehen?.aktiv}
  <div class="kt-schwebend vorschau" class:gesperrt={!!ziehen.ziel && !ziehen.ziel.ablage} style:left="{ziehen.x + 12}px" style:top="{ziehen.y + 8}px" aria-hidden="true">{ziehSchild}</div>
{/if}

<style>
  .baum {
    position: relative;
  }
  .ebenenlinie {
    position: absolute;
    width: 1px;
    background: var(--kt-linie);
    pointer-events: none;
  }
  .ablagelinie {
    position: absolute;
    right: var(--kt-abstand-2);
    height: 2px;
    margin-top: -1px;
    background: var(--kt-ablage-linie);
    pointer-events: none;
  }
  .ablagelinie::before {
    content: '';
    position: absolute;
    left: -0.25rem;
    top: -0.2rem;
    width: 0.4rem;
    height: 0.4rem;
    border-radius: 50%;
    border: 2px solid var(--kt-ablage-linie);
    background: var(--kt-flaeche-leiste);
  }
  .ablagelinie.gesperrt, .ablagelinie.gesperrt::before {
    background: var(--kt-gefahr);
    border-color: var(--kt-gefahr);
  }
  .vorschau {
    position: fixed;
    z-index: 70;
    max-width: 16rem;
    padding: var(--kt-abstand-1) var(--kt-abstand-3);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.8rem;
    font-weight: 500;
    pointer-events: none;
  }
  .vorschau.gesperrt { color: var(--kt-gefahr); }
</style>
