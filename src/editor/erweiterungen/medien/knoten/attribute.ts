/**
 * Attribute der Medienknoten mit ihrer HTML-Form (data-kt-*), damit Kopieren und Einfügen im Editor
 * verlustfrei bleibt. Die Titelteile (Breite, Höhe, Ausrichtung, Unterschrift, Unbekanntes) tragen alle
 * Knoten in Bild-Schreibweise, auch wenn sie nicht jeden Teil anzeigen: nichts geht beim Speichern verloren.
 */
import type { Attribute } from '@tiptap/core';
import { AUSRICHTUNGEN, STANDARD_AUSRICHTUNG, type Ausrichtung, type MedienTitel } from '../medientitel';

function datenName(name: string): string {
  return `data-kt-${name}`;
}

export function textAttribut(name: string, vorgabe: string | null = null): Attribute {
  return {
    default: vorgabe,
    parseHTML: (el) => el.getAttribute(datenName(name)) ?? vorgabe,
    renderHTML: (attrs) => (attrs[name] == null || attrs[name] === '' ? {} : { [datenName(name)]: String(attrs[name]) }),
  };
}

export function zahlAttribut(name: string): Attribute {
  return {
    default: null,
    parseHTML: (el) => {
      const wert = Number(el.getAttribute(datenName(name)));
      return Number.isFinite(wert) && wert > 0 ? wert : null;
    },
    renderHTML: (attrs) => (attrs[name] == null ? {} : { [datenName(name)]: String(attrs[name]) }),
  };
}

export function listenAttribut(name: string): Attribute {
  return {
    default: [],
    parseHTML: (el) => {
      try {
        const wert: unknown = JSON.parse(el.getAttribute(datenName(name)) ?? '[]');
        return Array.isArray(wert) ? wert.filter((teil): teil is string => typeof teil === 'string') : [];
      } catch {
        return [];
      }
    },
    renderHTML: (attrs) => (Array.isArray(attrs[name]) && attrs[name].length > 0 ? { [datenName(name)]: JSON.stringify(attrs[name]) } : {}),
  };
}

function ausrichtungAttribut(): Attribute {
  return {
    default: STANDARD_AUSRICHTUNG,
    parseHTML: (el) => {
      const wert = el.getAttribute('data-kt-ausrichtung');
      return (AUSRICHTUNGEN as readonly string[]).includes(wert ?? '') ? wert : STANDARD_AUSRICHTUNG;
    },
    renderHTML: (attrs) => ({ 'data-kt-ausrichtung': attrs.ausrichtung }),
  };
}

/** Titelteile als Attribute (für Bild, Video, Audio, PDF). */
export function titelAttribute(): Record<string, Attribute> {
  return {
    breite: zahlAttribut('breite'),
    hoehe: zahlAttribut('hoehe'),
    ausrichtung: ausrichtungAttribut(),
    unterschrift: textAttribut('unterschrift'),
    weitere: listenAttribut('weitere'),
  };
}

export interface TitelAttribute {
  breite: number | null;
  hoehe: number | null;
  ausrichtung: Ausrichtung;
  unterschrift: string | null;
  weitere: string[];
}

export function titelAusAttributen(attrs: Record<string, unknown>): MedienTitel {
  return {
    breite: typeof attrs.breite === 'number' ? attrs.breite : null,
    hoehe: typeof attrs.hoehe === 'number' ? attrs.hoehe : null,
    ausrichtung: (AUSRICHTUNGEN as readonly unknown[]).includes(attrs.ausrichtung) ? (attrs.ausrichtung as Ausrichtung) : STANDARD_AUSRICHTUNG,
    unterschrift: typeof attrs.unterschrift === 'string' && attrs.unterschrift ? attrs.unterschrift : null,
    weitere: Array.isArray(attrs.weitere) ? attrs.weitere.filter((teil): teil is string => typeof teil === 'string') : [],
  };
}

export function attributeAusTitel(titel: MedienTitel): TitelAttribute {
  return { ...titel, weitere: [...titel.weitere] };
}
