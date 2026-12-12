/**
 * Nachrichten im ICU-Format: Platzhalter `{name}`, Mehrzahl `{n, plural, =0 {...} one {# Blatt} other {# Blätter}}`
 * und Auswahl `{art, select, ja {...} other {...}}`. Eine schmale eigene Umsetzung hinter der Schnittstelle
 * `NachrichtenFormatierer`; sie lässt sich gegen ein Paket wie intl-messageformat tauschen, ohne dass sich Kataloge oder
 * Aufrufer ändern.
 *
 * Abweichung vom vollen ICU mit Absicht: Werte erscheinen so, wie sie übergeben werden (`String(wert)`), auch `#`. Zahlen
 * mit Tausenderpunkt oder Komma formatiert der Aufrufer selbst (`zahl()` in `format.ts`), damit ein Satz nie anders
 * aussieht als vor der Umstellung auf Kataloge.
 *
 * Anführungszeichen wie in ICU: Ein Apostroph schützt nur, wenn danach `{`, `}`, `#` (in der Mehrzahl) oder ein zweiter
 * Apostroph folgt; `''` ist ein Apostroph. "Don't" bleibt also, wie es ist.
 */

export type NachrichtenWert = string | number | boolean | null | undefined;
export type NachrichtenWerte = Readonly<Record<string, NachrichtenWert>>;

/** Teil einer zerlegten Nachricht. */
export type Teil =
  | { art: 'text'; text: string }
  | { art: 'wert'; name: string }
  | { art: 'raute' }
  | { art: 'mehrzahl'; name: string; faelle: Readonly<Record<string, readonly Teil[]>> }
  | { art: 'auswahl'; name: string; faelle: Readonly<Record<string, readonly Teil[]>> };

export class NachrichtenFehler extends Error {}

/** Was ein Formatierer können muss; `sprache` ist eine BCP-47-Kennung wie "de" oder "en". */
export interface NachrichtenFormatierer {
  formatieren(nachricht: string, werte: NachrichtenWerte | undefined, sprache: string): string;
}

const MEHRZAHL_KATEGORIEN = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);

/** Zerlegt eine Nachricht; wirft `NachrichtenFehler` mit Stelle, wenn sie kein gültiges ICU ist. */
export function zerlegen(nachricht: string): Teil[] {
  let i = 0;

  function fehler(was: string): never {
    throw new NachrichtenFehler(`${was} an Stelle ${i} in "${nachricht}"`);
  }

  function leerzeichen(): void {
    while (i < nachricht.length && /\s/.test(nachricht[i])) i++;
  }

  function name(): string {
    leerzeichen();
    const anfang = i;
    while (i < nachricht.length && /[\p{L}\p{N}_]/u.test(nachricht[i])) i++;
    if (i === anfang) fehler('Name erwartet');
    const n = nachricht.slice(anfang, i);
    leerzeichen();
    return n;
  }

  /** Liest Teile bis zum Ende oder bis zur schließenden Klammer der umgebenden Mehrzahl oder Auswahl. */
  function teile(inMehrzahl: boolean, verschachtelt: boolean): Teil[] {
    const aus: Teil[] = [];
    let text = '';
    const textAbschliessen = () => {
      if (text) aus.push({ art: 'text', text });
      text = '';
    };
    while (i < nachricht.length) {
      const z = nachricht[i];
      if (z === "'") {
        const folgt = nachricht[i + 1];
        if (folgt === "'") {
          text += "'";
          i += 2;
        } else if (folgt === '{' || folgt === '}' || (inMehrzahl && folgt === '#') || folgt === '|') {
          // Geschützt bis zum nächsten einzelnen Apostroph; '' darin ist ein Apostroph.
          i += 1;
          while (i < nachricht.length) {
            if (nachricht[i] === "'") {
              if (nachricht[i + 1] === "'") {
                text += "'";
                i += 2;
                continue;
              }
              i += 1;
              break;
            }
            text += nachricht[i++];
          }
        } else {
          text += "'";
          i += 1;
        }
      } else if (z === '{') {
        textAbschliessen();
        i += 1;
        aus.push(argument());
      } else if (z === '}') {
        if (!verschachtelt) fehler('Schließende Klammer ohne öffnende');
        break;
      } else if (z === '#' && inMehrzahl) {
        textAbschliessen();
        aus.push({ art: 'raute' });
        i += 1;
      } else {
        text += z;
        i += 1;
      }
    }
    textAbschliessen();
    return aus;
  }

  function faelle(mehrzahl: boolean): Record<string, Teil[]> {
    const f: Record<string, Teil[]> = {};
    leerzeichen();
    while (i < nachricht.length && nachricht[i] !== '}') {
      const anfang = i;
      if (nachricht[i] === '=') i++;
      while (i < nachricht.length && /[\p{L}\p{N}_-]/u.test(nachricht[i])) i++;
      const schluessel = nachricht.slice(anfang, i);
      if (!schluessel || schluessel === '=') fehler('Fall erwartet');
      if (mehrzahl && !schluessel.startsWith('=') && !MEHRZAHL_KATEGORIEN.has(schluessel)) fehler(`Unbekannte Mehrzahl-Kategorie "${schluessel}"`);
      if (schluessel in f) fehler(`Fall "${schluessel}" doppelt`);
      leerzeichen();
      if (nachricht[i] !== '{') fehler('"{" nach dem Fall erwartet');
      i += 1;
      f[schluessel] = teile(mehrzahl, true);
      if (nachricht[i] !== '}') fehler('"}" am Ende des Falls erwartet');
      i += 1;
      leerzeichen();
    }
    if (!('other' in f)) fehler('Fall "other" fehlt');
    return f;
  }

  function argument(): Teil {
    const n = name();
    if (nachricht[i] === '}') {
      i += 1;
      return { art: 'wert', name: n };
    }
    if (nachricht[i] !== ',') fehler('"," oder "}" erwartet');
    i += 1;
    const typ = name();
    if (nachricht[i] !== ',') fehler('"," nach dem Typ erwartet');
    i += 1;
    if (typ !== 'plural' && typ !== 'select') fehler(`Typ "${typ}" gibt es hier nicht, nur plural und select`);
    const f = faelle(typ === 'plural');
    if (nachricht[i] !== '}') fehler('"}" am Ende erwartet');
    i += 1;
    return typ === 'plural' ? { art: 'mehrzahl', name: n, faelle: f } : { art: 'auswahl', name: n, faelle: f };
  }

  const aus = teile(false, false);
  if (i < nachricht.length) fehler('Unerwartetes Ende');
  return aus;
}

/** Alle Namen der Werte einer zerlegten Nachricht mit ihrer Art (für Prüfungen der Kataloge). */
export function platzhalter(teile: readonly Teil[], aus = new Map<string, 'wert' | 'mehrzahl' | 'auswahl'>()): Map<string, 'wert' | 'mehrzahl' | 'auswahl'> {
  for (const t of teile) {
    if (t.art === 'wert') {
      if (!aus.has(t.name)) aus.set(t.name, 'wert');
    } else if (t.art === 'mehrzahl' || t.art === 'auswahl') {
      aus.set(t.name, t.art);
      for (const f of Object.values(t.faelle)) platzhalter(f, aus);
    }
  }
  return aus;
}

const regelnJeSprache = new Map<string, Intl.PluralRules>();

function mehrzahlKategorie(sprache: string, n: number): string {
  let regeln = regelnJeSprache.get(sprache);
  if (!regeln) {
    regeln = new Intl.PluralRules(sprache);
    regelnJeSprache.set(sprache, regeln);
  }
  return regeln.select(n);
}

function ausgeben(teile: readonly Teil[], werte: NachrichtenWerte | undefined, sprache: string, raute: string | null): string {
  let aus = '';
  for (const t of teile) {
    switch (t.art) {
      case 'text':
        aus += t.text;
        break;
      case 'raute':
        aus += raute ?? '#';
        break;
      case 'wert':
        aus += String(werte?.[t.name] ?? '');
        break;
      case 'mehrzahl': {
        const n = Number(werte?.[t.name] ?? 0);
        const fall = t.faelle[`=${n}`] ?? t.faelle[mehrzahlKategorie(sprache, n)] ?? t.faelle.other;
        aus += ausgeben(fall, werte, sprache, String(werte?.[t.name] ?? n));
        break;
      }
      case 'auswahl': {
        const wert = String(werte?.[t.name] ?? '');
        aus += ausgeben(t.faelle[wert] ?? t.faelle.other, werte, sprache, raute);
        break;
      }
    }
  }
  return aus;
}

const zerlegt = new Map<string, Teil[]>();

/** Die eigene Umsetzung; zerlegte Nachrichten werden je Wortlaut einmal gemerkt. */
export const EIGENER_FORMATIERER: NachrichtenFormatierer = {
  formatieren(nachricht, werte, sprache) {
    let teile = zerlegt.get(nachricht);
    if (!teile) {
      teile = zerlegen(nachricht);
      zerlegt.set(nachricht, teile);
    }
    return ausgeben(teile, werte, sprache, null);
  },
};

/**
 * Schreibt festen Text so, dass ihn ICU unverändert wiedergibt: `{`, `}` und (in einer Mehrzahl) `#` geschützt, ein
 * Apostroph vor einem dieser Zeichen oder einem zweiten Apostroph verdoppelt.
 */
export function textSchuetzen(text: string, inMehrzahl = false): string {
  const besonders = (z: string | undefined) => z === '{' || z === '}' || (inMehrzahl && z === '#');
  let aus = '';
  for (let i = 0; i < text.length; i++) {
    const z = text[i];
    const folgt = text[i + 1];
    if (besonders(z)) {
      // Eine Folge besonderer Zeichen in einem Schutz: '{}', nicht '{''}' (das wäre ein Apostroph darin).
      let folge = z;
      while (besonders(text[i + 1])) folge += text[++i];
      aus += `'${folge}'`;
    } else if (z === "'" && (folgt === undefined || folgt === "'" || folgt === '|' || besonders(folgt))) aus += "''";
    else aus += z;
  }
  return aus;
}
