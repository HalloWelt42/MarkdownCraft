/**
 * Deutsche Wörter im Code der übersetzten Hilfe: Codespannen und Codeblöcke zeigen, was man tippt
 * (`[[Projects/Alpha]]`, `/2 columns`, `[Text](Folder/Page.md)`). Erfundene Namen darin gehören in die Sprache der Seite.
 *
 * Ein Wort im Code gilt als deutsch, wenn es deutsche Buchstaben hat oder im Fließtext der deutschen Seiten und Kataloge
 * vorkommt, aber nirgends im Fließtext und in den Katalogen der Zielsprache. Wörter, die beide Sprachen teilen
 * (`Status`, `Alpha`, `Text`), fallen damit von selbst heraus. Kennungen des Dateiformats sind ausgenommen
 * (`FORMAT_KENNUNGEN`): Sie heißen in jeder Sprache gleich.
 */
import type { HilfeQuelle } from '../../src/inhalte/hilfe/index';

/** Kennungen des Dateiformats und der App, die in jeder Sprache gleich geschrieben werden. */
export const FORMAT_KENNUNGEN: readonly RegExp[] = [
  /<!--\s*(deckt|anker|bild)\s*:[^>]*-->/g, // Vermerke der Hilfe
  /<!--\s*\/?kt:[^>]*-->/g, // Marken im Markdown samt Werten, etwa <!-- kt:mark gruen --> oder <!-- kt:offen -->
  /\.klartext\/[\w/-]*/g, // Ablage der App im Bereich, etwa .klartext/kommentare/
  /~handschrift\b/g, // Bereich Handschrift in Wiki-Links
  /:{3,}[\w-]+(?:[ \t]+[\w-]+)*/g, // Blöcke samt Angaben, etwa ::::spalten gleich
  /\.handschrift\.svg\b/g,
  /\bmarkdowncraft-sicherung-/g, // Dateiname der Gesamtsicherung (src/sicherung/sichern.ts)
  /https?:\/\/\S+/g, // Adressen bleiben beim Übersetzen Byte für Byte (tools/sprachen/hilfe_uebersetzen.py)
  /(?:\.\.\.|\/api\/v\d+)\/programme\/[\w/<>-]*(?:\?\w+=)?/g, // Pfade der Schnittstelle für Programme
  /^fassung$/g, // Feld der Antwort der Schnittstelle für Programme (src/inhalte/hilfe/arbeitsbereiche.md)
  /^abschnitte$/g,
  /^bloecke$/g, // Blöcke einer Seite für Kommentare
  /^seite$/g, // Kommentar an der ganzen Seite
  /^seite_lesen$/g, // Werkzeug des MCP
  /^vorschau$/g, // Feld der Anfrage beim Umbenennen und Verschieben über den Programmweg
  /"\w+"\s*:/g, // Felder in JSON
  /\/~[\w-]+(?:\/[\w-]+)?/g, // Adressen der App, etwa /~einstellungen/editor oder /~begriffe
  /\/lokal\//g, // Adresse eines Bereichs im Browser
  /\?ansicht=\w+/g, // Ansicht in der Adresse
  /~tonnotizen\b|"tonnotiz"/g, // Verweis auf eine Tonnotiz
  /"anhang"|^anhang$/g, // Schlüsselwort eines Anhangs im Titel des Links
  /^\|\s*Begriff\s*\|\s*Ziel\s*\|\s*Varianten\s*\|\s*Beschreibung\s*\|(?:\s*Mappe\s*\|)?$/g, // Kopfzeile der Begriffe-Datei, Spalte Mappe (docs/FORMAT.md)
];

/** Einzelne Buchstaben (`Mod+O`, `H~2~O`) sind keine Wörter. */
const MINDESTLAENGE = 2;

const ZAUN = /^\s{0,3}(`{3,}|~{3,})/;
const CODESPANNE = /(`+)(?!`)(.+?)(?<!`)\1(?!`)/g;
const WORT = /[A-Za-zÄÖÜäöüß]+/g;
const DEUTSCHE_BUCHSTABEN = /[ÄÖÜäöüß]/;

export interface CodeStelle {
  datei: string;
  zeile: number;
  code: string;
  woerter: string[];
}

/** Zerlegt eine Seite in Fließtext und Code (Codespannen und Inhalt von Codeblöcken), je Zeile. */
export function codeUndText(text: string): { text: string; code: { zeile: number; code: string }[] } {
  const fliess: string[] = [];
  const code: { zeile: number; code: string }[] = [];
  let imZaun = false;
  text.split('\n').forEach((zeile, i) => {
    if (ZAUN.test(zeile)) {
      imZaun = !imZaun;
      return;
    }
    if (imZaun) {
      code.push({ zeile: i + 1, code: zeile });
      return;
    }
    // Codespannen mit beliebig langer Backtick-Folge (```` ```mermaid ```` hat vier).
    for (const m of zeile.matchAll(CODESPANNE)) code.push({ zeile: i + 1, code: m[2] });
    // Kennungen zählen nicht zum Wortschatz: `<!-- deckt: slash:zeichnung -->` macht "zeichnung" nicht englisch.
    fliess.push(FORMAT_KENNUNGEN.reduce((t, k) => t.replace(k, ' '), zeile.replace(CODESPANNE, ' ')));
  });
  return { text: fliess.join('\n'), code };
}

/** Kleingeschriebene Wörter eines Textes. */
export function woerter(text: string): Set<string> {
  return new Set([...text.matchAll(WORT)].map((m) => m[0].toLowerCase()));
}

/** Wortschatz einer Sprache: Fließtext ihrer Hilfe und Wortlaut ihrer Kataloge. */
export function wortschatz(seiten: readonly HilfeQuelle[], katalogTexte: readonly string[]): Set<string> {
  const alle = new Set<string>();
  for (const q of seiten) for (const w of woerter(codeUndText(q.text).text)) alle.add(w);
  // Namen der Platzhalter (`{spalten}`) sind Code, kein Wortlaut.
  for (const t of katalogTexte) for (const w of woerter(t.replace(/\{\s*\w+/g, ' '))) alle.add(w);
  return alle;
}

/** Stellen im Code der Seiten `ziel`, an denen deutsche Wörter stehen. */
export function deutscheCodeWoerter(ziel: readonly HilfeQuelle[], deutsch: ReadonlySet<string>, eigen: ReadonlySet<string>): CodeStelle[] {
  const aus: CodeStelle[] = [];
  for (const q of ziel) {
    for (const { zeile, code } of codeUndText(q.text).code) {
      const ohneKennungen = FORMAT_KENNUNGEN.reduce((t, k) => t.replace(k, ' '), code);
      const funde = [...ohneKennungen.matchAll(WORT)]
        .map((m) => m[0])
        .filter((w) => w.length >= MINDESTLAENGE)
        .filter((w) => DEUTSCHE_BUCHSTABEN.test(w) || (deutsch.has(w.toLowerCase()) && !eigen.has(w.toLowerCase())));
      if (funde.length) aus.push({ datei: q.datei, zeile, code: code.trim(), woerter: [...new Set(funde)] });
    }
  }
  return aus;
}
