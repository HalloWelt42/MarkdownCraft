/**
 * Schlanker EditorKontext für die Hilfe: nur lesen. Links springen innerhalb der Hilfe (Abschnitt, andere
 * Hilfe-Seite, `[[Titel#Abschnitt]]`), externe Adressen öffnen in einem neuen Fenster. Anlegen und Speichern
 * gibt es nicht; Anhänge kommen aus `src/inhalte/hilfe/assets/`. Die Unterseiten einer Kapitelseite sind die Seiten
 * ihres Kapitels, so zeigt `<!-- kt:unterseiten -->` dort dieselbe Liste wie die Navigation.
 */
import { hilfeAnhang } from '../../inhalte/hilfe/index';
import type { EditorKontext, SeitenTreffer } from '../../editor/vertrag';
import { einstellungen } from '../../kern/einstellungen.svelte';
import type { LinkZiel } from '../../kern/vertrag';
import { T } from '../../texte/huelle';
import { vorschauText } from '../logik/text';
import { anzeige, beiSchemaWechsel } from '../zustand/anzeige.svelte';
import { melden } from '../zustand/meldungen.svelte';
import { imMalbuch } from './malbuch';
import { hilfeGliederung, hilfeOeffnen, hilfeSeite, hilfeSeiten } from './zustand.svelte';
import { hilfeSuchen, hilfeZielAufloesen } from './logik';
import { mitgelieferteZeichnung } from '../tauri/zeichnung';
import { externOeffnen } from '../dienste/extern';

const ENDUNG = '.md';

function pfadVon(datei: string): string {
  return `${datei}${ENDUNG}`;
}

function dateiVon(pfad: string): string {
  return pfad.endsWith(ENDUNG) ? pfad.slice(0, -ENDUNG.length) : pfad;
}

/** Adresse außerhalb der App (`https:`, `mailto:`, `//`); `#anker` und Dateinamen sind Ziele in der Hilfe. */
function istFremd(ziel: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(ziel) || ziel.startsWith('//');
}

function treffer(datei: string): SeitenTreffer | null {
  const seite = hilfeSeite(datei);
  return seite ? { titel: seite.titel, pfad: pfadVon(seite.datei), ort: T.hilfe.titel } : null;
}

/** Kontext für die angezeigte Hilfe-Seite `datei`. */
export function hilfeKontext(datei: string): EditorKontext {
  const aufloesen = (ziel: string) => hilfeZielAufloesen(hilfeSeiten(), ziel, datei);

  return {
    seitenPfad: () => pfadVon(datei),
    anhangSpeichern: () => Promise.reject(new Error(T.hilfe.nurLesen)),
    anhangSchreiben: () => Promise.reject(new Error(T.hilfe.nurLesen)),
    anhangLesen: async (verweis) => {
      const adresse = hilfeAnhang(verweis);
      if (!adresse) return null;
      try {
        return new Uint8Array(await (await fetch(adresse)).arrayBuffer());
      } catch {
        return null;
      }
    },
    anzeigeUrl: async (verweis) => (istFremd(verweis) ? verweis : hilfeAnhang(verweis)),

    seitenSuchen: (anfrage) => {
      const passend = anfrage.trim() ? hilfeSuchen(hilfeSeiten(), anfrage).map((t) => t.seite.datei) : hilfeSeiten().map((s) => s.datei);
      return [...new Set(passend)].map(treffer).filter((t): t is SeitenTreffer => !!t);
    },
    linkAufSeite: (pfad, anker) => `${pfad}${anker ? `#${anker}` : ''}`,

    linkOeffnen(href: string): void {
      if (istFremd(href)) {
        externOeffnen(href);
        return;
      }
      const ziel = aufloesen(href);
      if (ziel) hilfeOeffnen(ziel.datei, ziel.anker);
      else melden(T.hilfe.zielFehlt(href), 'fehler');
    },

    linkAufloesen(text: string): LinkZiel {
      if (istFremd(text)) return { art: 'extern', adresse: text };
      const ziel = aufloesen(text);
      return ziel ? { art: 'seite', pfad: pfadVon(ziel.datei), ...(ziel.anker ? { anker: ziel.anker } : {}) } : { art: 'fehlt', ziel: text };
    },

    async seitenVorschau(text: string) {
      const ziel = aufloesen(text);
      const seite = ziel ? hilfeSeite(ziel.datei) : undefined;
      if (!ziel || !seite) return null;
      const abschnitt = ziel.anker ? seite.abschnitte.find((a) => a.anker === ziel.anker) : undefined;
      return {
        titel: abschnitt ? `${seite.titel} / ${abschnitt.titel}` : seite.titel,
        ort: imMalbuch(seite.datei) ? T.malbuch.titel : T.hilfe.titel,
        text: abschnitt ? abschnitt.text.slice(0, 220) : vorschauText(seite.inhalt),
      };
    },

    abschnitte: (pfad) => (hilfeSeite(dateiVon(pfad))?.abschnitte ?? []).map((a) => ({ text: a.titel, anker: a.anker, ebene: a.ebene })),

    seiteAnlegen: async () => null,
    seitenAnlegbar: () => false,
    unterseiten: () => (hilfeGliederung().find((k) => k.seite.datei === datei)?.unterseiten ?? [])
      .map((s) => treffer(s.datei))
      .filter((t): t is SeitenTreffer => !!t),
    melden: (text, art = 'info') => melden(text, art),
    dunkel: () => anzeige.dunkel,
    zeichnungQuelle: () => einstellungen.zeichnungQuelle,
    zeichnungMitgeliefert: () => mitgelieferteZeichnung(),
    beiSchemaWechsel,
    begriffeErkennen: () => [],
  };
}
