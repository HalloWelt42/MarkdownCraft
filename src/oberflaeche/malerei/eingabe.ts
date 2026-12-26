/**
 * Zeiger der Malfläche: vom DOM zu `MalGesten`, dazu Pinselkreis und die Abwehr der Browsergesten.
 *
 * Stift und Finger arbeiten wie auf dem Tablet. Die Maus hat ihre eigenen Wege: Rad zoomt, rechte Taste öffnet das
 * Schnellmenü, mittlere Taste oder Leertaste bewegt das Blatt, Umschalt und Alt wirken je nach Werkzeug (`Studio`).
 */
import { zeigerArt } from '../../handschrift/eingabe/zeiger';
import { stiftwinkel } from '../../handschrift/rohpunkt';
import type { MalGesten } from '../../malerei/eingabe/gesten';
import { MALEREI } from '../../malerei/vorgaben';
import type { MalZeiger, Ort, Studio } from './studio.svelte';

const E = MALEREI.eingabe;

function neigungAus(hoehe: number): number {
  const n = 1 - hoehe / (Math.PI / 2);
  return Math.min(1, Math.max(0, (n - E.neigungAb) / (E.neigungVoll - E.neigungAb)));
}

/** Ein Rad mit Rasten rollt nur senkrecht und in ganzen Stufen, ein Trackpad liefert feine Werte in beide Richtungen. */
function istRad(e: WheelEvent): boolean {
  if (e.deltaMode !== WheelEvent.DOM_DELTA_PIXEL) return true;
  const stufe = Math.abs((e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY ?? 0);
  return e.deltaX === 0 && stufe >= 120 && stufe % 120 === 0 && Math.abs(e.deltaY) * 3 !== stufe;
}

/** Hängt die Fläche an; `schwebt` meldet den Ort eines Zeigers ohne Berührung (Maus, Stift über dem Schirm). */
export function eingabeAnbinden(el: HTMLElement, studio: Studio, gesten: MalGesten, schwebt: (p: Ort | null) => void): () => void {
  const abmelden: (() => void)[] = [];
  /** Mit der mittleren Maustaste oder gehaltener Leertaste bewegt die Maus das Blatt. */
  let schieben: { id: number; ort: Ort } | null = null;
  let leertaste = false;
  /** Finger auf der Fläche; ihre Gesten rechnet `gesten`. */
  const finger = new Set<number>();
  let mausDruck: number = E.druckOhneMessung;
  let mausZuletzt: { x: number; y: number; t: number } | null = null;
  /** Druck der Maus aus ihrem Tempo, geglättet. */
  const druckAusTempo = (p: Ort, t: number): number => {
    if (!studio.wahl.maus.druck) return E.druckOhneMessung;
    const v = mausZuletzt;
    if (v && t > v.t) {
      const tempo = Math.min(1, Math.hypot(p.x - v.x, p.y - v.y) / (t - v.t) / E.maus.tempoVoll);
      mausDruck += (E.maus.druckMax - tempo * (E.maus.druckMax - E.maus.druckMin) - mausDruck) * E.maus.traegheit;
    }
    mausZuletzt = { ...p, t };
    return mausDruck;
  };

  const zeiger = (e: PointerEvent, id = e.pointerId): MalZeiger => {
    // Rahmen je Ereignis: Dreht sich das Gerät mitten im Strich, stimmen die Punkte.
    const r = el.getBoundingClientRect();
    const art = zeigerArt(e.pointerType);
    const w = art === 'stift' ? stiftwinkel(e) : { azimut: 0, hoehe: Math.PI / 2 };
    const ort = { x: e.clientX - r.left, y: e.clientY - r.top };
    return {
      id, art, ...ort, zeit: e.timeStamp, breite: e.width || 0, hoehe: e.height || 0,
      druck: art === 'stift' ? e.pressure : art === 'maus' && e.buttons & 1 ? druckAusTempo(ort, e.timeStamp) : E.druckOhneMessung, neigung: neigungAus(w.hoehe), azimut: w.azimut,
      umschalt: e.shiftKey, alt: e.altKey,
    };
  };
  const an = (ziel: EventTarget, name: string, fn: (e: never) => void, passiv = false) => {
    ziel.addEventListener(name, fn as EventListener, { passive: passiv });
    abmelden.push(() => ziel.removeEventListener(name, fn as EventListener));
  };

  an(el, 'pointerdown', (e: PointerEvent) => {
    e.preventDefault();
    el.focus({ preventScroll: true });
    mausZuletzt = null;
    mausDruck = E.maus.druckMin;
    const z = zeiger(e);
    studio.mitMaus = z.art === 'maus';
    if (z.art === 'finger') finger.add(e.pointerId);
    if (z.art === 'maus' && (e.button === 1 || leertaste)) schieben = { id: e.pointerId, ort: z };
    // Auf dem Mac ist Ctrl mit der linken Taste ein Rechtsklick.
    else if ((z.art === 'maus' && (e.button !== 0 || e.ctrlKey)) || !gesten.runter(z)) return;
    schwebt(null);
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Zeiger schon weg: ohne Fangen weiter.
    }
  });
  an(el, 'pointermove', (e: PointerEvent) => {
    const z = zeiger(e);
    if (schieben?.id === e.pointerId) {
      // Mit Leertaste oder mittlerer Taste ist es Absicht: Das geht auch bei festgestellter Ansicht.
      studio.wenden(schieben.ort, z, 1, 0);
      schieben.ort = z;
      return;
    }
    if (z.art !== 'finger' && !gesten.stiftMalt) {
      schwebt(z);
      studio.konstruktion.schweben(z);
      if (studio.werkzeug === 'messen') studio.messen.schweben(z);
    }
    // Kennung vom äußeren Ereignis: Zusammengefasste tragen in manchen Fassungen von iPadOS eine falsche.
    studio.zusammen = (e.getCoalescedEvents?.() ?? []).map((q) => zeiger(q, e.pointerId));
    gesten.bewegung(z);
    studio.zusammen = [];
  }, true);
  an(el, 'pointerup', (e: PointerEvent) => {
    finger.delete(e.pointerId);
    if (schieben?.id === e.pointerId) schieben = null;
    else gesten.hoch(zeiger(e));
  }, true);
  an(el, 'pointercancel', (e: PointerEvent) => {
    finger.delete(e.pointerId);
    schieben = null;
    gesten.abbruch(zeiger(e));
  }, true);
  an(el, 'pointerleave', () => {
    schwebt(null);
    studio.konstruktion.schweben(null);
    studio.messen.schweben(null);
  }, true);
  an(el, 'wheel', (e: WheelEvent) => {
    e.preventDefault();
    const r = el.getBoundingClientRect();
    const ort = { x: e.clientX - r.left, y: e.clientY - r.top };
    const zeile = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : 32;
    const [dx, dy] = [e.deltaX * zeile, e.deltaY * zeile];
    const art = studio.wahl.maus.rad;
    const zoomen = (zoom: number): void => studio.bewegen({ von: ort, nach: ort, zoom, drehung: 0 });
    // Kneifen auf dem Trackpad kommt als Rad mit Ctrl.
    if (e.ctrlKey || e.metaKey) zoomen(Math.exp(-dy * (istRad(e) ? E.rad.zoomJePixel : E.rad.kneifJePixel)));
    else if (e.altKey) studio.groesseStufen(dy + dx < 0 ? 1 : -1);
    else if (!e.shiftKey && (art === 'zoomen' || (art === 'auto' && istRad(e)))) zoomen(Math.exp(-Math.max(-240, Math.min(240, dy)) * E.rad.zoomJePixel));
    // Umschalt rollt quer; manche Browser vertauschen die Achsen dafür schon selbst.
    else if (e.shiftKey && !dx) studio.bewegen({ von: ort, nach: { x: ort.x - dy, y: ort.y }, zoom: 1, drehung: 0 });
    else studio.bewegen({ von: ort, nach: { x: ort.x - dx, y: ort.y - dy }, zoom: 1, drehung: 0 });
  });
  // WebKit (Safari, App am Mac) meldet das Kneifen auf dem Trackpad nicht als Rad, sondern als eigene Geste.
  let kneif = 1;
  an(el, 'gesturestart', () => (kneif = 1));
  an(el, 'gesturechange', (e: MouseEvent & { scale: number }) => {
    e.preventDefault();
    if (finger.size || !(e.scale > 0)) return;
    const r = el.getBoundingClientRect();
    const ort = { x: e.clientX - r.left, y: e.clientY - r.top };
    studio.bewegen({ von: ort, nach: ort, zoom: e.scale / kneif, drehung: 0 });
    kneif = e.scale;
  });
  // Nur wenn die Taste nicht gerade einen Knopf oder ein Feld bedient.
  const frei = (z: EventTarget | null): boolean => z === el || z === document.body;
  const greifen = (an: boolean): void => {
    leertaste = an;
    el.classList.toggle('greift', an);
  };
  an(window, 'keydown', (e: KeyboardEvent) => {
    if (e.code !== 'Space' || !frei(e.target)) return;
    e.preventDefault();
    if (!leertaste) greifen(true);
  });
  an(window, 'blur', () => greifen(false), true);
  an(window, 'keyup', (e: KeyboardEvent) => {
    if (e.code === 'Space') greifen(false);
  }, true);
  an(el, 'contextmenu', (e: MouseEvent) => {
    if (!studio.mitMaus || studio.malt) return;
    const r = el.getBoundingClientRect();
    studio.feld = null;
    studio.schnellmenue = { x: e.clientX - r.left, y: e.clientY - r.top };
  });
  // Keine Lupe, Auswahl, Handschrifterkennung oder Zoom des Browsers.
  for (const name of ['touchstart', 'touchmove', 'contextmenu', 'selectstart', 'gesturestart', 'dblclick']) an(el, name, (e: Event) => e.preventDefault());
  return () => abmelden.forEach((ab) => ab());
}
