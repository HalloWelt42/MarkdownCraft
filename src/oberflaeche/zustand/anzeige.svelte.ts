/**
 * Zustand der Anzeige, den mehrere Teile brauchen: System hell/dunkel, aktives Schema, Aufteilung der
 * Arbeitsfläche je Fensterbreite, Berührung statt Zeiger und der sichtbare Bereich neben der
 * Bildschirmtastatur.
 */
import { einstellungen, wirksameSchrift } from '../../kern/einstellungen.svelte';
import type { SchemaId } from '../../themen/schemata';
import { aufteilungBerechnen, leisteHoechstens, sichtbarerBereich, type Aufteilung } from '../logik/aufteilung';
import { kommentareMoeglich } from './kommentarseite';
import { einzelModus } from './modus';
import { fokusWirkt } from './schreibansicht';

/** Grenzen der Seitenleistenbreite in rem (Ziehen am Rand, Pfeiltasten, Einstellungen). */
export const LEISTE_BREITE = { min: 13, max: 35, schritt: 0.5 } as const;

/** Hält die Breite in den Grenzen; `hoechstens` begrenzt zusätzlich (etwa damit die Leiste fest bleibt). */
export function leisteBreiteBegrenzen(rem: number, hoechstens: number = LEISTE_BREITE.max): number {
  const max = Math.max(LEISTE_BREITE.min, Math.min(LEISTE_BREITE.max, hoechstens));
  return Math.min(max, Math.max(LEISTE_BREITE.min, rem));
}

/** Primärer Zeiger ist ein Finger (Telefon, Tablet): kein Überfahren, größere Tippziele. */
const BERUEHRUNG = '(pointer: coarse)';
const DUNKEL = '(prefers-color-scheme: dark)';

class Anzeige {
  systemDunkel = $state(false);
  dunkel = $state(false);
  schema = $state<SchemaId>('hell');
  /** Breite des Fensters (Layout-Viewport, ändert sich beim Zoomen nicht) in CSS-Pixeln. */
  breite = $state(typeof document === 'undefined' ? 1280 : document.documentElement.clientWidth || 1280);
  beruehrung = $state(false);
  /** Höhe der Bildschirmtastatur in CSS-Pixeln (0 ohne Tastatur). */
  tastatur = $state(0);

  readonly aufteilung: Aufteilung = $derived(
    aufteilungBerechnen({
      breitePx: this.breite,
      remPx: wirksameSchrift(),
      leisteRem: einstellungen.leisteBreite,
      // Ohne Seitenleiste (Einzeldatei-Modus, Fokus) hat der Kopf die ganze Breite, im Fokus auch ohne Kommentare.
      leisteOffen: einstellungen.leisteOffen && !einzelModus() && !fokusWirkt(),
      kommentareOffen: einstellungen.kommentareOffen && kommentareMoeglich() && !fokusWirkt(),
    }),
  );

  /** Seitenleiste als Überlagerung (Telefon, Tablet hoch, große Schrift). */
  get leisteUeberlagert(): boolean {
    return this.aufteilung.leiste === 'ueberlagert';
  }

  get gliederungUeberlagert(): boolean {
    return this.aufteilung.gliederung === 'ueberlagert';
  }

  get kommentareUeberlagert(): boolean {
    return this.aufteilung.kommentare === 'ueberlagert';
  }

  /** Am Telefon (schlanker Kopf) stehen die Kommentare als Leiste unten statt als Spalte rechts. */
  get kommentareUnten(): boolean {
    return this.aufteilung.kopf === 'schlank';
  }

  /** Größte Leistenbreite in rem, bei der die Leiste fest bleibt. */
  get leisteHoechstens(): number {
    return leisteHoechstens(this.breite, wirksameSchrift());
  }
}

export const anzeige = new Anzeige();

/**
 * Sichtbare Höhe als CSS-Variablen auf der Wurzel: `--kt-sichtbar-hoehe` (ohne Tastatur) und
 * `--kt-tastatur`. Ohne Visual Viewport oder beim Zoomen bleiben sie leer, die Regeln greifen dann auf
 * die volle Höhe zurück.
 */
function sichtbarSetzen(): void {
  const wurzel = document.documentElement;
  const ansicht = window.visualViewport ?? null;
  const bereich = sichtbarerBereich(wurzel.clientHeight || window.innerHeight, ansicht);
  anzeige.tastatur = bereich.tastatur;
  if (bereich.tastatur > 0) {
    wurzel.style.setProperty('--kt-sichtbar-hoehe', `${bereich.hoehe}px`);
    wurzel.style.setProperty('--kt-tastatur', `${bereich.tastatur}px`);
    // Safari schiebt die ganze Seite unter die Tastatur; der Kopf soll stehen bleiben, nur der Inhalt rollt.
    if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0);
  } else {
    wurzel.style.removeProperty('--kt-sichtbar-hoehe');
    wurzel.style.removeProperty('--kt-tastatur');
  }
}

/** Verfolgt System-Farbschema, Fensterbreite, Zeigerart und Bildschirmtastatur live; liefert die Abmeldung. */
export function anzeigeVerfolgen(): () => void {
  const dunkel = window.matchMedia(DUNKEL);
  const beruehrung = window.matchMedia(BERUEHRUNG);
  const setzen = () => {
    anzeige.systemDunkel = dunkel.matches;
    anzeige.beruehrung = beruehrung.matches;
  };
  const groesse = () => {
    anzeige.breite = document.documentElement.clientWidth || window.innerWidth;
    sichtbarSetzen();
  };
  const ansicht = window.visualViewport;
  setzen();
  groesse();
  dunkel.addEventListener('change', setzen);
  beruehrung.addEventListener('change', setzen);
  window.addEventListener('resize', groesse);
  ansicht?.addEventListener('resize', sichtbarSetzen);
  ansicht?.addEventListener('scroll', sichtbarSetzen);
  return () => {
    dunkel.removeEventListener('change', setzen);
    beruehrung.removeEventListener('change', setzen);
    window.removeEventListener('resize', groesse);
    ansicht?.removeEventListener('resize', sichtbarSetzen);
    ansicht?.removeEventListener('scroll', sichtbarSetzen);
  };
}

/** Rückruf bei jedem Wechsel des Farbschemas (nicht beim Anmelden); liefert die Abmeldung. */
export function beiSchemaWechsel(rueckruf: () => void): () => void {
  let erstes = true;
  return $effect.root(() => {
    $effect(() => {
      void anzeige.schema;
      void anzeige.dunkel;
      if (erstes) {
        erstes = false;
        return;
      }
      rueckruf();
    });
  });
}
