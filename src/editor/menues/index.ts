/**
 * Bedienwege des Editors: Slash-Menü, Blasenmenü, Link-Fenster mit Seitensuche ("[[", "@", Mod+K),
 * Vorschläge beim Schreiben, Vorschaukarte, Ziehgriff mit Blockmenü, Kontextmenü, Tastenkürzel, Suchen und Ersetzen.
 * Die Hülle platziert zusätzlich `Werkzeugleiste.svelte` und `SuchenErsetzen.svelte`.
 */
import type { EditorKontext, ErweiterungsPaket, SlashEintrag } from '../vertrag';
import { Begriffserkennung } from './begriffserkennung';
import { Blase } from './blase';
import { EinfuegenWahlErweiterung } from './einfuegen';
import { Fokuswache } from './fokuswache';
import { Griff } from './griff';
import { Kontextmenue } from './kontextmenue';
import { Links } from './link';
import { Seitenlinks } from './seitenlinks';
import { Slash } from './slash';
import { Suchen } from './suchen';
import { SprachBedienung } from './sprache';
import { Tastatur } from './tastatur';
import './menues.css';

export { FREIGEGEBENE_KUERZEL } from './tastatur';
export { FORMAT_AKTIONEN, alsBefehl, einfuegeAktionen, type EditorAktion } from './befehle';
export { default as Werkzeugleiste } from './Werkzeugleiste.svelte';
export { default as SuchenErsetzen } from './SuchenErsetzen.svelte';

export function menuePaket(kontext: EditorKontext, slash: SlashEintrag[]): ErweiterungsPaket {
  return {
    erweiterungen: [
      Tastatur,
      Slash.configure({ eintraege: slash, kontext }),
      Links.configure({ kontext }),
      Seitenlinks.configure({ kontext }),
      Begriffserkennung.configure({ kontext }),
      Blase,
      EinfuegenWahlErweiterung,
      Griff.configure({ kontext }),
      Kontextmenue.configure({ kontext }),
      Fokuswache,
      Suchen,
      SprachBedienung.configure({ kontext }),
    ],
    slash: [],
  };
}
