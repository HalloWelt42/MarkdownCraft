/**
 * Wiki-Links der übersetzten Hilfe: Beim Übersetzen bleiben Ziele auf echte Hilfeseiten deutsch
 * (`[[Seiten ordnen#papierkorb|Trash]]`). Danach schreibt `linksUmschreiben` sie über eine Tabelle auf Titel und Anker
 * der Zielsprache um (`[[Organizing pages#trash|Trash]]`). Die Tabelle entsteht aus den Seiten beider Sprachen: Titel je
 * Datei, Anker je Abschnitt in derselben Reihenfolge. `linksPruefen` stellt fest, dass jeder Link der Zielsprache dorthin
 * führt, wohin sein deutsches Gegenstück führt (Prüfung 7 in tests/sprachen.test.ts).
 */
import type { HilfeQuelle } from '../../src/inhalte/hilfe/index';
import { hilfeSeitenBauen, hilfeZielAufloesen, type HilfeSeite, type HilfeZiel } from '../../src/oberflaeche/hilfe/logik';

const WIKI = /(!?\[\[)([^\]|]*?)((?:\|[^\]]*)?\]\])/g;
const ZAUN = /^\s{0,3}(`{3,}|~{3,})\s*([\w-]*)/;

/** Ruft `je` für jeden Wiki-Link außerhalb von Code (Beispiele zählen mit, Codespannen nicht) und ersetzt sein Ziel. */
function wikiLinks(text: string, je: (ziel: string) => string): string {
  let zaun: { zeichen: string; beispiel: boolean } | null = null;
  return text
    .split('\n')
    .map((zeile) => {
      const z = ZAUN.exec(zeile);
      if (z && !zaun) {
        zaun = { zeichen: z[1], beispiel: z[2] === 'beispiel' };
        return zeile;
      }
      if (z && zaun && z[1][0] === zaun.zeichen[0] && z[1].length >= zaun.zeichen.length && !z[2]) {
        zaun = null;
        return zeile;
      }
      if (zaun && !zaun.beispiel) return zeile;
      return zeile
        .split(/(`[^`]*`)/)
        .map((teil) => (teil.startsWith('`') ? teil : teil.replace(WIKI, (_, a: string, ziel: string, b: string) => `${a}${je(ziel)}${b}`)))
        .join('');
    })
    .join('\n');
}

/** Alle Ziele der Wiki-Links eines Texts in ihrer Reihenfolge. */
export function wikiZiele(text: string): string[] {
  const aus: string[] = [];
  wikiLinks(text, (ziel) => (aus.push(ziel), ziel));
  return aus;
}

const echtesZiel = (ziel: string) => !ziel.trim().startsWith('~');

interface Tabelle {
  /** Seite der Zielsprache je Datei. */
  seiten: Map<string, HilfeSeite>;
  /** Je Datei: deutscher Anker nach Anker der Zielsprache. */
  anker: Map<string, Map<string, string>>;
}

function tabelle(de: HilfeSeite[], ziel: HilfeSeite[]): Tabelle {
  const seiten = new Map(ziel.map((s) => [s.datei, s]));
  const anker = new Map<string, Map<string, string>>();
  for (const s of de) {
    const z = seiten.get(s.datei);
    if (!z || z.abschnitte.length !== s.abschnitte.length) continue;
    anker.set(s.datei, new Map(s.abschnitte.map((a, i) => [a.anker, z.abschnitte[i].anker])));
  }
  return { seiten, anker };
}

/**
 * Schreibt die Wiki-Links jeder Seite der Zielsprache um; zurück kommen die geänderten Texte und die Links, die sich
 * nicht umschreiben ließen (Seite mit anderer Zahl von Abschnitten oder unbekannter Anker).
 */
export function linksUmschreiben(deQuellen: HilfeQuelle[], zielQuellen: HilfeQuelle[]): { texte: Map<string, string>; fehler: string[] } {
  const de = hilfeSeitenBauen(deQuellen);
  const t = tabelle(de, hilfeSeitenBauen(zielQuellen));
  const texte = new Map<string, string>();
  const fehler: string[] = [];
  for (const q of zielQuellen) {
    const neu = wikiLinks(q.text, (roh) => {
      if (!echtesZiel(roh)) return roh;
      const treffer = hilfeZielAufloesen(de, roh, q.datei);
      if (!treffer) return roh;
      const seite = t.seiten.get(treffer.datei);
      const raute = roh.indexOf('#');
      const seitenTeil = raute < 0 ? roh : roh.slice(0, raute);
      // Ein Dateiname bleibt Dateiname, ein Titel wird der Titel der Zielsprache.
      const neueSeite = !seitenTeil ? '' : seitenTeil.trim() === treffer.datei || !seite ? seitenTeil : seite.titel;
      if (!treffer.anker) return neueSeite;
      const anker = t.anker.get(treffer.datei)?.get(treffer.anker);
      if (!anker) {
        fehler.push(`${q.datei}: [[${roh}]] (Anker ${treffer.anker} ohne Gegenstück)`);
        return roh;
      }
      return `${neueSeite}#${anker}`;
    });
    if (neu !== q.text) texte.set(q.datei, neu);
  }
  return { texte, fehler };
}

const gleich = (a: HilfeZiel | null, b: HilfeZiel | null) => !!a && !!b && a.datei === b.datei && (a.anker ?? '') === (b.anker ?? '');

/**
 * Prüft, dass jede Seite der Zielsprache dieselben Wiki-Links hat wie die deutsche und jeder auf echte Hilfeseiten
 * dorthin führt, wohin sein deutsches Gegenstück führt: dieselbe Datei und der Abschnitt an derselben Stelle.
 */
export function linksPruefen(deQuellen: HilfeQuelle[], zielQuellen: HilfeQuelle[]): string[] {
  const de = hilfeSeitenBauen(deQuellen);
  const ziel = hilfeSeitenBauen(zielQuellen);
  const t = tabelle(de, ziel);
  const fehler: string[] = [];
  const zielTexte = new Map(zielQuellen.map((q) => [q.datei, q.text]));
  for (const q of deQuellen) {
    const text = zielTexte.get(q.datei);
    if (text === undefined) continue;
    const [a, b] = [wikiZiele(q.text), wikiZiele(text)];
    if (a.length !== b.length) {
      fehler.push(`${q.datei}: ${b.length} Wiki-Links statt ${a.length}`);
      continue;
    }
    a.forEach((roh, i) => {
      if (!echtesZiel(roh)) return;
      const soll = hilfeZielAufloesen(de, roh, q.datei);
      if (!soll) return;
      const erwartet: HilfeZiel = { datei: soll.datei, ...(soll.anker ? { anker: t.anker.get(soll.datei)?.get(soll.anker) ?? `?${soll.anker}` } : {}) };
      const ist = hilfeZielAufloesen(ziel, b[i], q.datei);
      const abschnitt = !ist?.anker || !!ziel.find((s) => s.datei === ist.datei)?.abschnitte.some((x) => x.anker === ist.anker);
      if (!gleich(ist, erwartet) || !abschnitt) fehler.push(`${q.datei}: [[${b[i]}]] führt nicht wie [[${roh}]] nach ${erwartet.datei}#${erwartet.anker ?? ''}`);
    });
  }
  return fehler;
}
