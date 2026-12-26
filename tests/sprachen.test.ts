/**
 * Mehrsprachigkeit: Kataloge, Formatierer, Wahl der Sprache, Menü und Schnittstelle in src/texte.
 *
 * 1. Jede Sprache hat genau die Schlüssel des Deutschen.
 * 2. Jeder Schlüssel im Katalog wird in src/texte benutzt, jeder benutzte steht im Katalog; kein Wortlaut mehr im Code
 *    (das Werkzeug tools/sprachen/herausziehen.mjs findet nichts umzustellen).
 * 3. ICU gültig in jeder Sprache, dieselben Platzhalter mit derselben Art und denselben Fällen.
 * 4. Die Werte, die die Schnittstelle übergibt, sind genau die Platzhalter der Nachricht.
 * 5. Nur gerade Zeichen in jeder Sprache; im Englischen keine deutschen Buchstaben und Wörter, kein "please".
 * 6. Kein sichtbarer Text mehr im Code außerhalb von src/texte und src/sprachen (Markup, Attribute, Zeichenketten),
 *    bis auf die begründeten Ausnahmen unten.
 * 7. Hilfe: jede deutsche Seite gibt es in jeder Sprache, mit denselben deckt- und anker-Kommentaren und demselben
 *    Vorspann bis auf den Titel; jeder Wiki-Link führt in der eigenen Sprache zur selben Seite und zum selben Abschnitt.
 *    Im Code (Codespannen, Codeblöcke) stehen erfundene Namen in der Sprache der Seite (tools/sprachen/code-woerter.ts).
 * 8. Eine Zahl vor einem Wort steht in jeder Sprache in einer Mehrzahlregel ("1 Wort", "2 Wörter").
 * 9. Die Befehlsleiste findet Befehle über die Suchwörter der Sprache.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import ts from 'typescript';
import { KATALOGE, katalog, katalogeLaden, type Katalog } from '../src/sprachen/katalog';
import { EIGENER_FORMATIERER, platzhalter, textSchuetzen, zerlegen, type Teil } from '../src/sprachen/nachricht';
import { ausBrowser, EINSTELLUNGEN_SCHLUESSEL, SPRACHEN, sprache, spracheZu } from '../src/sprachen/sprachen';
import { istSkizze, istZeichnung } from '../src/editor/erweiterungen/medien/dateiarten';
import { liste } from '../src/sprachen/format';
import { menueAufbauen, befehlsPunkte, type MenuePunkt, type Untermenue } from '../src/oberflaeche/tauri/menue';
import type { Befehl } from '../src/kern/befehle';
import { TAURI_TEXTE } from '../src/texte/tauri';
import { hilfeQuellenIn } from '../src/inhalte/hilfe/index';
import { deutscheCodeWoerter, wortschatz } from '../tools/sprachen/code-woerter';
import { abdeckungDerDatei } from '../src/oberflaeche/hilfe/logik';
import { linksPruefen } from '../tools/sprachen/hilfe-links';

// Die App lädt nur die Sprache der Sitzung; die Prüfungen vergleichen alle Sprachen.
for (const s of SPRACHEN) await katalogeLaden(s);

const quellen = import.meta.glob('../src/texte/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const DE = KATALOGE.de;
const bereiche = Object.keys(DE).sort();

function aufbau(nachricht: string): Record<string, string> {
  const aus: Record<string, string> = {};
  const besuchen = (teile: readonly Teil[]) => {
    for (const t of teile) {
      if (t.art === 'wert') aus[t.name] ??= 'wert';
      if (t.art === 'mehrzahl' || t.art === 'auswahl') {
        const faelle = Object.keys(t.faelle).filter((f) => t.art === 'auswahl' || f.startsWith('=')).sort();
        aus[t.name] = `${t.art}:${faelle.join(',')}`;
        for (const f of Object.values(t.faelle)) besuchen(f);
      }
    }
  };
  besuchen(zerlegen(nachricht));
  return aus;
}

/** Alle Aufrufe m('schluessel', { ... }) und ml('schluessel') einer Datei mit den Namen der übergebenen Werte. */
function aufrufe(quelle: string): { schluessel: string; werte: string[] | null; liste: boolean }[] {
  const sf = ts.createSourceFile('t.ts', quelle, ts.ScriptTarget.Latest, true);
  const aus: { schluessel: string; werte: string[] | null; liste: boolean }[] = [];
  const besuchen = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ['m', 'ml'].includes(n.expression.text) && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) {
      const zweites = n.arguments[1];
      const werte = !zweites ? [] : ts.isObjectLiteralExpression(zweites) ? zweites.properties.map((p) => p.name?.getText(sf) ?? '') : null;
      aus.push({ schluessel: n.arguments[0].text, werte, liste: n.expression.text === 'ml' });
    }
    ts.forEachChild(n, besuchen);
  };
  besuchen(sf);
  return aus;
}

const quelleZu = (bereich: string) => quellen[`../src/texte/${bereich}.ts`] ?? '';

describe('Kataloge', () => {
  it('es gibt Kataloge für jede Datei in src/texte mit Texten, in jeder Sprache', () => {
    expect(bereiche.length).toBeGreaterThanOrEqual(10);
    for (const s of SPRACHEN) expect(Object.keys(KATALOGE[s] ?? {}).sort(), s).toEqual(bereiche);
  });

  it('1. jede Sprache hat genau die Schlüssel des Deutschen', () => {
    for (const s of SPRACHEN) {
      for (const b of bereiche) {
        const k = KATALOGE[s][b] as Katalog;
        expect({ sprache: s, bereich: b, fehlt: Object.keys(DE[b]).filter((x) => !(x in k)) }).toEqual({ sprache: s, bereich: b, fehlt: [] });
        expect({ sprache: s, bereich: b, zuViel: Object.keys(k).filter((x) => !(x in DE[b])) }).toEqual({ sprache: s, bereich: b, zuViel: [] });
      }
    }
  });

  it('2. jeder Schlüssel wird in src/texte benutzt und jeder benutzte steht im Katalog', () => {
    for (const b of bereiche) {
      const benutzt = new Set(aufrufe(quelleZu(b)).map((a) => a.schluessel));
      expect({ b, unbenutzt: Object.keys(DE[b]).filter((k) => !benutzt.has(k)) }).toEqual({ b, unbenutzt: [] });
      expect({ b, ohneEintrag: [...benutzt].filter((k) => !(k in DE[b])) }).toEqual({ b, ohneEintrag: [] });
    }
  });

  it('2. kein Wortlaut mehr im Code von src/texte (herausziehen.mjs --pruefen ist grün)', () => {
    const lauf = spawnSync('node', ['tools/sprachen/herausziehen.mjs', '--pruefen'], { encoding: 'utf-8' });
    expect(lauf.stderr + lauf.stdout).toContain('Alle Texte stehen in den Katalogen.');
    expect(lauf.status).toBe(0);
  }, 60_000);

  it('3. ICU gültig, gleiche Platzhalter, Fälle der Auswahl und feste Fälle der Mehrzahl in jeder Sprache', () => {
    const fehler: string[] = [];
    for (const s of SPRACHEN) {
      for (const b of bereiche) {
        for (const [k, de] of Object.entries(DE[b])) {
          const wert = KATALOGE[s][b]?.[k];
          if (typeof de !== 'string') {
            if (!Array.isArray(wert) || wert.length === 0) fehler.push(`${s} ${b}:${k} ist keine Liste`);
            continue;
          }
          try {
            if (typeof wert !== 'string') throw new Error('kein Text');
            const [a, e] = [aufbau(de), aufbau(wert)];
            // Feste Fälle der Mehrzahl (=0) muss das Englische haben; mehr darf es haben.
            for (const [n, art] of Object.entries(a)) {
              const ok = art.startsWith('mehrzahl') ? e[n]?.startsWith('mehrzahl') && art.slice(9).split(',').filter(Boolean).every((f) => e[n].includes(f)) : e[n] === art;
              if (!ok) fehler.push(`${s} ${b}:${k} {${n}} ${art} statt ${e[n]}`);
            }
            if (Object.keys(e).some((n) => !(n in a))) fehler.push(`${s} ${b}:${k} hat Platzhalter, die es im Deutschen nicht gibt`);
          } catch (x) {
            fehler.push(`${s} ${b}:${k} ${(x as Error).message}`);
          }
        }
      }
    }
    expect(fehler).toEqual([]);
  });

  it('4. die Schnittstelle übergibt genau die Platzhalter der Nachricht', () => {
    const fehler: string[] = [];
    for (const b of bereiche) {
      for (const a of aufrufe(quelleZu(b))) {
        const de = DE[b][a.schluessel];
        if (a.liste) {
          if (!Array.isArray(de)) fehler.push(`${b}:${a.schluessel} ml() auf einen Text`);
          continue;
        }
        if (typeof de !== 'string' || a.werte === null) continue;
        const erwartet = [...platzhalter(zerlegen(de)).keys()].sort();
        if (JSON.stringify([...a.werte].sort()) !== JSON.stringify(erwartet)) fehler.push(`${b}:${a.schluessel} übergibt ${a.werte} statt ${erwartet}`);
      }
    }
    expect(fehler).toEqual([]);
  });

  it('5. nur gerade Zeichen in jeder Sprache; im Englischen keine deutschen Buchstaben und Wörter, kein "please"', () => {
    const typografisch = /[–—‘’‚“”„×…]/;
    // Namen eigener Apps bleiben in jeder Sprache stehen; tools/sprachen/uebersetzen.py liest dieselbe Liste.
    const eigennamen = JSON.parse(readFileSync('tools/sprachen/eigennamen.json', 'utf-8')) as string[];
    const ohneNamen = (t: string) => eigennamen.reduce((rest, name) => rest.replaceAll(name, ''), t);
    const fehler: string[] = [];
    for (const s of SPRACHEN) {
      for (const b of bereiche) {
        for (const [k, w] of Object.entries(KATALOGE[s][b] ?? {})) {
          const texte = Array.isArray(w) ? w : [w as string];
          for (const t of texte) {
            if (typografisch.test(t)) fehler.push(`${s} ${b}:${k} typografisch: ${t}`);
            if (s === 'en' && /[äöüÄÖÜß]|\b(und|oder|nicht|bitte|Seite|Datei|Ordner)\b/.test(ohneNamen(t))) fehler.push(`en ${b}:${k} deutsch: ${t}`);
            if (s === 'en' && /\bplease\b/i.test(t)) fehler.push(`en ${b}:${k} ohne "please": ${t}`);
          }
        }
      }
    }
    expect(fehler).toEqual([]);
  });
});

describe('Formatierer (eigene Umsetzung hinter NachrichtenFormatierer)', () => {
  const f = (n: string, w?: Record<string, string | number | boolean>, s = 'de') => EIGENER_FORMATIERER.formatieren(n, w, s);

  it('setzt Werte, Mehrzahl mit festen Fällen und Auswahl ein', () => {
    const blaetter = '{n, plural, =0 {Leer} one {# Blatt} other {# Blätter}}';
    expect([0, 1, 2, 1500].map((n) => f(blaetter, { n }))).toEqual(['Leer', '1 Blatt', '2 Blätter', '1500 Blätter']);
    expect(f('{hat, select, true {Mit "{name}"} other {Ohne}}', { hat: true, name: 'A' })).toBe('Mit "A"');
    expect(f('{hat, select, true {Mit} other {Ohne}}', { hat: false })).toBe('Ohne');
    expect(f('{n, plural, one {# sheet} other {# sheets}}', { n: 1 }, 'en')).toBe('1 sheet');
  });

  it('schützt Klammern und Apostrophe wie ICU', () => {
    for (const text of ["Ein Wert in {}", "eine } oder {", "Don't", "''", "a'{b", "x # y"]) {
      expect(f(textSchuetzen(text))).toBe(text);
      expect(f(`{n, plural, other {${textSchuetzen(text, true)}}}`, { n: 2 })).toBe(text);
    }
    expect(f("it's {name}", { name: 'A' }, 'en')).toBe("it's A");
  });

  it('meldet ungültige Nachrichten', () => {
    for (const falsch of ['{n, plural, one {x}}', '{n, number}', 'a } b', '{n, plural, eins {x} other {y}}']) expect(() => zerlegen(falsch)).toThrow();
  });

  it('Listen in der Sprache der Sitzung', () => {
    expect(liste(['A', 'B', 'C'])).toBe('A, B und C');
    expect(liste(['A', 'B'], 'oder')).toBe('A oder B');
  });
});

describe('Wahl der Sprache', () => {
  afterEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  it('nimmt die erste angebotene Sprache des Browsers, sonst Englisch', () => {
    expect(ausBrowser(['fr-FR', 'de-AT', 'en'])).toBe('de');
    expect(ausBrowser(['en-GB', 'de'])).toBe('en');
    expect(ausBrowser(['fr', 'it'])).toBe('en');
    expect(ausBrowser([])).toBe('en');
    expect(spracheZu('de', ['en-US'])).toBe('de');
    expect(spracheZu('system', ['de-CH'])).toBe('de');
  });

  it('die gespeicherte Wahl gilt beim nächsten Laden für alle Texte', async () => {
    localStorage.setItem(EINSTELLUNGEN_SCHLUESSEL, JSON.stringify({ sprache: 'en' }));
    vi.resetModules();
    const { T } = await import('../src/texte/huelle');
    const { sprache } = await import('../src/sprachen/sprachen');
    expect(sprache()).toBe('en');
    expect(T.start.ordnerOeffnen).toBe(KATALOGE.en.huelle['T.start.ordnerOeffnen']);
    expect(T.start.ordnerOeffnen).not.toBe(DE.huelle['T.start.ordnerOeffnen']);
  });

  it('fehlt ein Text in einer Sprache, gilt der deutsche; ein unbekannter Schlüssel ist ein Fehler', () => {
    const en = katalog('huelle', 'en');
    expect(() => en.m('gibt.es.nicht')).toThrow();
    expect(katalog('huelle', 'de').m('T.start.ordnerOeffnen')).toBe('Ordner öffnen');
  });
});

describe('Sprache im nativen Menü', () => {
  const b = (id: string, extra: Partial<Befehl> = {}): Befehl => ({ id, titel: id, gruppe: 'ansicht', ausfuehren: () => {}, ...extra });
  const register = [b('ansicht.schema.system'), b('ansicht.schema.hell'), ...['system', 'de', 'en'].map((s) => b(`ansicht.sprache.${s}`, { an: () => s === 'de', kurz: s }))];

  it('Ansicht > Darstellung > Sprache: System zuerst, dann jede Sprache mit Haken', () => {
    const leiste = menueAufbauen({ befehle: register, plattform: 'mac', kuerzel: () => null, zuletzt: [] });
    const unter = (punkte: MenuePunkt[], titel: string) => punkte.find((p): p is Untermenue => p.art === 'unter' && p.titel === titel)!;
    const sprache = unter(unter(unter(leiste, TAURI_TEXTE.menue.ansicht).punkte, TAURI_TEXTE.menue.darstellung).punkte, TAURI_TEXTE.menue.sprache);
    const punkte = befehlsPunkte(sprache.punkte);
    expect(punkte.map((p) => p.id)).toEqual(['ansicht.sprache.system', 'ansicht.sprache.de', 'ansicht.sprache.en']);
    expect(punkte.every((p) => p.schalter)).toBe(true);
  });
});

/**
 * Ausnahmen von Prüfung 6, je Datei oder Datei und Text, mit Grund. Meldungen in `throw new Error(...)` und
 * `super(...)` gelten als Entwicklermeldungen und zählen ohnehin nicht.
 */
const AUSNAHMEN: { datei: RegExp; text?: RegExp; grund: string }[] = [
  { datei: /^src\/handschrift\/(pruefstand|proben)\//, grund: 'Messplatz der Handschrift für die Entwicklung, deutsch wie seine Berichte' },
  { datei: /(^|\/)vite-[\w-]+\.ts$/, grund: 'Bauschritte, melden nur beim Bauen' },
  {
    datei: /^src\/integration\/einbettung\/anbieter\.ts$/,
    text: /^(youtube|yt|vimeo|dailymotion|loom|spotify|soundcloud|figma|canva|framer|miro|excalidraw|whimsical|google (sheets|docs|drive|slides|forms)|g(sheets|docs|drive|slides|forms)|airtable|onedrive|office|excel|word|pitch|typeform|tally|openstreetmap|osm|codepen|codesandbox|stackblitz|jsfiddle|iframe|html|css|javascript|podcast|audio|video|design|whiteboard|mindmap|cloud|code|sandbox|board|map)$/,
    grund: 'Namen und Kürzel der Anbieter und Fachwörter, die in jeder Sprache gleich sind',
  },
  { datei: /^src\/vorrat\/dienst\//, grund: 'Service Worker, Gründe landen nur im Protokoll' },
  { datei: /^src\/ablage\/zentral-umbauten\.ts$/, text: /^kein Baum im Gerät$/, grund: 'Grund im Protokoll der Umbauten' },
  { datei: /^src\/editor\/menues\/SuchenErsetzen\.svelte$/, text: /^(Aa|ab)$/, grund: 'Zeichen auf den Schaltern Groß und klein sowie ganzes Wort' },
  { datei: /^src\/oberflaeche\/dialoge\/Schnellsuche\.svelte$/, text: /^Esc$/, grund: 'Name der Taste' },
  { datei: /^src\/oberflaeche\/dialoge\/PdfExport\.svelte$/, text: /beschriftung: string/, grund: 'Parameter eines Snippets, kein Text' },
  { datei: /^src\/(kern|editor\/menues)\/suche\.ts$/, text: /^, [öüß]: $/, grund: 'Tabelle der Umlaute, kein Text' },
  { datei: /^src\/markdown\/schachtelung\.ts$/, text: /ist\.zeichen/, grund: 'Code zwischen zwei Zeichenketten' },
  { datei: /^src\/oberflaeche\/(dienste\/export|druck\/aufbereiten)\.ts$/, text: /^button, \.kt-nicht-drucken/, grund: 'CSS-Auswahl' },
];

const DEUTSCH = /[äöüÄÖÜß]|\b(der|die|das|und|nicht|ist|du|dein|eine?n?|mit|auf|für|noch|Seite|Datei|Ordner|öffnen|löschen)\b/;
const LITERAL = /'((?:[^'\\\n]|\\.){3,})'|"((?:[^"\\\n]|\\.){3,})"|`((?:[^`\\]|\\.){3,})`/g;
const ATTRIBUT = /\b(title|aria-label|placeholder|alt|label)="([^"{]*[A-Za-zÄÖÜäöü][^"{]*)"/g;
const ENTWICKLERMELDUNG = /(new \w*(Error|Fehler)\(|super\(|\bfehler\()\s*$/;
/** Klassenlisten: nur kleine Wörter mit Bindestrich, eingeschobene Ausdrücke zählen nicht. */
const klassen = (t: string) => t.split(/\s+/).filter(Boolean).every((w) => /^[a-z][a-z0-9-]*$/.test(w)) && t.includes('-');

function quellDateien(ordner: string): string[] {
  return readdirSync(ordner).flatMap((name) => {
    const pfad = `${ordner}/${name}`;
    if (statSync(pfad).isDirectory()) return quellDateien(pfad);
    return /\.(ts|svelte)$/.test(name) && !/\.d\.ts$/.test(name) ? [pfad] : [];
  });
}

function ohneKommentare(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1').replace(/<!--[\s\S]*?-->/g, '');
}

describe('6. kein sichtbarer Text im Code', () => {
  it('Markup, Attribute und Zeichenketten außerhalb von src/texte und src/sprachen tragen keinen Wortlaut', () => {
    const funde: string[] = [];
    const melden = (datei: string, art: string, text: string) => {
      if (AUSNAHMEN.some((a) => a.datei.test(datei) && (!a.text || a.text.test(text)))) return;
      funde.push(`${art} ${datei}: ${text.slice(0, 90)}`);
    };
    for (const datei of quellDateien('src')) {
      if (/^src\/(texte|sprachen)\//.test(datei)) continue;
      const text = ohneKommentare(readFileSync(datei, 'utf-8'));
      if (datei.endsWith('.svelte')) {
        const markup = text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
        // Ein Ausdruck in einem Attribut (`() => document.querySelector<HTMLElement>(...)`) ist kein Text zwischen Tags.
        for (const m of markup.matchAll(/>([^<>{}]*[A-Za-zÄÖÜäöüß]{2,}[^<>{}]*)</g)) if (m[1].trim() && !/^[\w$]+(\.[\w$]+)+$/.test(m[1].trim())) melden(datei, 'Markup', m[1].trim());
        for (const m of markup.matchAll(ATTRIBUT)) melden(datei, 'Attribut', m[2]);
      }
      // Suchwörter sind Wortlaut, auch einzelne Wörter: Sie kommen aus dem Katalog der Sprache.
      for (const liste of text.matchAll(/suchwoerter:\s*\[([^\]]*)\]/g)) {
        // Kennungen in Vergleichen (`s.art === 'dunkel'`) sind keine Suchwörter.
        for (const w of liste[1].matchAll(/(?<![=!]==\s*)'([^']+)'/g)) melden(datei, 'Suchwort', w[1]);
      }
      for (const m of text.matchAll(LITERAL)) {
        const roh = m[1] ?? m[2] ?? m[3];
        const ohneAusdruecke = roh.replace(/\$\{[^}]*\}?/g, ' ').replace(/\{[^}]*\}/g, ' ');
        if (!/ /.test(roh) || !DEUTSCH.test(ohneAusdruecke) || /^(fa-|\.\.?\/|@)/.test(roh) || klassen(ohneAusdruecke)) continue;
        if (ENTWICKLERMELDUNG.test(text.slice(Math.max(0, m.index - 40), m.index))) continue;
        melden(datei, 'Text', roh);
      }
    }
    expect(funde).toEqual([]);
  });
});

describe('7. Hilfe in jeder Sprache', () => {
  const de = hilfeQuellenIn('de');
  const vorspann = (text: string) => (/^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? '').split('\n').filter((z) => !z.startsWith('title:'));
  const vermerke = (text: string) => [...abdeckungDerDatei(text), ...[...text.matchAll(/<!--\s*anker\s*:\s*([\w-]+)\s*-->/g)].map((m) => `anker:${m[1]}`)];

  it('die Prüfung der Links trägt: Deutsch gegen sich selbst ist fehlerfrei', () => {
    expect(linksPruefen(de, de)).toEqual([]);
  });

  for (const s of SPRACHEN.filter((x) => x !== 'de')) {
    it(`${s}: jede Seite übersetzt, mit gleichen Vermerken, gleichem Vorspann und Links in der eigenen Sprache`, () => {
      const ziel = new Map(hilfeQuellenIn(s).map((q) => [q.datei, q.text]));
      expect(de.map((q) => q.datei).filter((d) => !ziel.has(d))).toEqual([]);
      for (const q of de) {
        const text = ziel.get(q.datei) ?? '';
        expect(vermerke(text), q.datei).toEqual(vermerke(q.text));
        expect(vorspann(text), q.datei).toEqual(vorspann(q.text));
      }
      expect(linksPruefen(de, hilfeQuellenIn(s))).toEqual([]);
    });

    it(`${s}: im Code der Hilfe stehen keine deutschen Wörter (Kennungen des Formats ausgenommen)`, () => {
      const texte = (spr: string) => Object.values(KATALOGE[spr] ?? {}).flatMap((k) => Object.values(k).flat());
      const deutsch = wortschatz(de, texte('de'));
      const eigen = wortschatz(hilfeQuellenIn(s), texte(s));
      expect(deutscheCodeWoerter(hilfeQuellenIn(s), deutsch, eigen).map((f) => `${f.datei}:${f.zeile} ${f.woerter.join(', ')} | ${f.code}`)).toEqual([]);
    });
  }
});

/**
 * Platzhalter, die eine Zahl tragen, je Schlüssel: Werte aus Parametern vom Typ `number`, direkt oder über `zahl(...)`
 * formatiert (`{ nZahl: zahl(n), n }`).
 */
function zahlPlatzhalter(quelle: string): Map<string, Set<string>> {
  const sf = ts.createSourceFile('t.ts', quelle, ts.ScriptTarget.Latest, true);
  const aus = new Map<string, Set<string>>();
  const zahlen: Set<string>[] = [];
  const besuchen = (n: ts.Node) => {
    const funktion = ts.isArrowFunction(n) || ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n);
    if (funktion) {
      const zahl = (p: ts.ParameterDeclaration) => p.type?.getText(sf) === 'number' || (!!p.initializer && ts.isNumericLiteral(p.initializer));
      zahlen.push(new Set(n.parameters.filter(zahl).map((p) => p.name.getText(sf))));
    }
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'm' && ts.isStringLiteral(n.arguments[0] ?? n) && n.arguments[1] && ts.isObjectLiteralExpression(n.arguments[1])) {
      const bekannt = new Set(zahlen.flatMap((z) => [...z]));
      const namen = new Set<string>();
      for (const e of n.arguments[1].properties) {
        if (ts.isShorthandPropertyAssignment(e) && bekannt.has(e.name.text)) namen.add(e.name.text);
        if (ts.isPropertyAssignment(e)) {
          const w = e.initializer;
          const quellname = ts.isIdentifier(w) ? w.text : ts.isCallExpression(w) && w.expression.getText(sf) === 'zahl' && w.arguments[0] && ts.isIdentifier(w.arguments[0]) ? w.arguments[0].text : '';
          if (bekannt.has(quellname)) namen.add(e.name.getText(sf));
        }
      }
      if (namen.size) aus.set((n.arguments[0] as ts.StringLiteral).text, namen);
    }
    ts.forEachChild(n, besuchen);
    if (funktion) zahlen.pop();
  };
  besuchen(sf);
  return aus;
}

/** Einheiten und Abkürzungen hinter einer Zahl, die sich nicht beugen. */
const EINHEIT = /^(pt|dpi|px|Pixel|ms|s|KB|MB|GB|TB|rem|em|x)$/;

/** Zahl-Platzhalter, auf den unmittelbar ein Wort folgt: [Platzhalter, Wort]. */
function zahlVorWort(text: string, namen: ReadonlySet<string>): [string, string][] {
  return [...namen].flatMap((name) => [...text.matchAll(new RegExp(`\\{${name}\\}\\s+([A-Za-zÄÖÜäöüß]+)`, 'g'))].map((m): [string, string] => [name, m[1]]));
}

describe('8. Zahlen mit Mehrzahl', () => {
  // Im Deutschen ist ein großgeschriebenes Wort hinter einer Zahl ein gezähltes Hauptwort ("3 Dateien"): Es gehört in
  // eine Mehrzahlregel. Zählt das Deutsche mit einer Mehrzahlregel, tut es jede andere Sprache auch.
  it('eine Zahl vor einem gezählten Hauptwort steht in jeder Sprache in einer Mehrzahlregel', () => {
    const fehler: string[] = [];
    const mehrzahl = (text: string, name: string) => new RegExp(`\\{${name},\\s*plural`).test(text);
    for (const b of bereiche) {
      for (const [schluessel, namen] of zahlPlatzhalter(quelleZu(b))) {
        const de = DE[b]?.[schluessel];
        if (typeof de !== 'string') continue;
        for (const [name, wort] of zahlVorWort(de, namen)) {
          if (/^[A-ZÄÖÜ]/.test(wort) && !EINHEIT.test(wort)) fehler.push(`de ${b}:${schluessel}: {${name}} ${wort}`);
        }
        for (const s of SPRACHEN.filter((x) => x !== 'de')) {
          const text = KATALOGE[s][b]?.[schluessel];
          if (typeof text !== 'string') continue;
          for (const name of namen) if (mehrzahl(de, name) && !mehrzahl(text, name)) fehler.push(`${s} ${b}:${schluessel}: {${name}} ohne Mehrzahlregel`);
        }
      }
    }
    expect(fehler).toEqual([]);
  });

  it('Dativ und Mehrzahl im Deutschen: "mit einer weiteren Datei", "1 Baustein", "1 von 3 Dateien fehlt"', async () => {
    const { T } = await import('../src/texte/huelle');
    expect(T.handschrift.stapelText(0, 1)).toContain('mit einer weiteren Datei');
    expect(T.handschrift.stapelText(0, 3)).toContain('mit 3 weiteren Dateien');
    expect(T.einstellungen.lizenzAnzahl(1)).toBe('1 Baustein');
    expect(T.einstellungen.lizenzAnzahl(12)).toBe('12 Bausteine');
    expect(T.speichern.teilweise(1, 3)).toContain('1 von 3 Dateien fehlt');
    expect(T.speichern.teilweise(2, 3)).toContain('2 von 3 Dateien fehlen');
    expect(T.schreibfeld.gewaehlt(1)).toBe('1 Wort gewählt');
  });
});

describe('9. Suchwörter der Befehle je Sprache', () => {
  afterEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  async function finden(sprache: string, anfrage: string): Promise<string[]> {
    localStorage.setItem(EINSTELLUNGEN_SCHLUESSEL, JSON.stringify({ sprache }));
    vi.resetModules();
    const { huellenBefehle } = await import('../src/oberflaeche/befehle');
    const { bewertung } = await import('../src/oberflaeche/logik/palette');
    // Gefunden heißt: Titel oder Suchwörter passen; ob der Befehl gerade geht (offene Seite), ist hier gleich.
    return huellenBefehle().filter((b) => bewertung(b.titel, b.suchwoerter ?? [], anfrage) > 0).map((b) => b.id);
  }

  it('Englisch: "export", "dark", "trash" und "delete" finden die passenden Befehle', async () => {
    expect(await finden('en', 'export')).toEqual(expect.arrayContaining(['datei.exportPdf', 'datei.exportPng', 'datei.exportHtml', 'datei.exportZip']));
    expect(await finden('en', 'dark')).toEqual(expect.arrayContaining(['ansicht.schema.dunkel']));
    expect(await finden('en', 'trash')).toContain('datei.papierkorb');
    expect(await finden('en', 'delete')).toContain('datei.papierkorb');
  });

  it('Deutsch wie bisher: "löschen", "dunkel", "zip" finden die passenden Befehle', async () => {
    expect(await finden('de', 'löschen')).toContain('datei.papierkorb');
    expect(await finden('de', 'dunkel')).toContain('ansicht.schema.dunkel');
    expect(await finden('de', 'zip')).toContain('datei.exportZip');
  });

  it('die Sprachwahl findet man mit dem Wort jeder Sprache', async () => {
    for (const s of SPRACHEN) {
      expect(await finden(s, 'sprache')).toContain('ansicht.sprache.system');
      expect(await finden(s, 'language')).toContain('ansicht.sprache.system');
    }
  });
});

describe('10. Namen neuer Skizzen und Zeichnungen', () => {
  const stamm = (s: string, art: 'skizze' | 'zeichnung') => KATALOGE[s]['editor-medien']?.[`TEXTE_MEDIEN.dateiname.${art}`] as string;

  it('der Stamm ist in jeder Sprache ein kleines Wort aus a bis z, je Art verschieden', () => {
    for (const s of SPRACHEN) {
      for (const art of ['skizze', 'zeichnung'] as const) expect(stamm(s, art), `${s}: ${art}`).toMatch(/^[a-z]+$/);
      expect(stamm(s, 'skizze'), s).not.toBe(stamm(s, 'zeichnung'));
    }
  });

  it('erkannt wird an der Endung: Namen aus jeder Sprache, auch vorhandene deutsche, bleiben Skizze und Zeichnung', () => {
    for (const s of SPRACHEN) {
      expect(istSkizze(`assets/${stamm(s, 'skizze')}-1a2b3c4d.excalidraw.svg`), s).toBe(true);
      expect(istZeichnung(`assets/${stamm(s, 'zeichnung')}-5e6f7a8b.drawio.svg`), s).toBe(true);
      expect(istSkizze(`assets/${stamm(s, 'zeichnung')}-5e6f7a8b.drawio.svg`), s).toBe(false);
    }
  });

  it('eine neue Datei bekommt den Stamm der Sprache der Sitzung', async () => {
    const { neueSkizze, neueZeichnung } = await import('../src/editor/erweiterungen/medien/editoren');
    const s = sprache();
    expect(neueSkizze()).toMatch(new RegExp(`^${stamm(s, 'skizze')}-[0-9a-f]{8}\\.excalidraw\\.svg$`));
    expect(neueZeichnung()).toMatch(new RegExp(`^${stamm(s, 'zeichnung')}-[0-9a-f]{8}\\.drawio\\.svg$`));
  });
});
