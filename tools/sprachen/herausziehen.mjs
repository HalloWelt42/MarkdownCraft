#!/usr/bin/env node
/**
 * Zieht die Texte aus `src/texte/*.ts` in die deutschen Kataloge `src/sprachen/de/<bereich>.json` und schreibt die
 * Dateien in `src/texte` so um, dass sie nur noch die typisierte Schnittstelle sind:
 *
 *   ordnerOeffnen: 'Ordner öffnen'                      ->  ordnerOeffnen: m('T.start.ordnerOeffnen')
 *   gespeichertAls: (name) => `Gespeichert als "${name}"` ->  gespeichertAls: (name) => m('T.einzel.gespeichertAls', { name })
 *   (n) => (n === 1 ? '1 Blatt' : `${n} Blätter`)       ->  {n, plural, one {# Blatt} other {# Blätter}}
 *
 * Das Werkzeug ist wiederholbar und arbeitet auf jedem Stand: auf dem alten (nur Wortlaut im Code), auf dem
 * umgestellten (nur `m(...)`) und auf Mischungen, etwa wenn ein anderer Zweig neue Texte in der alten Form ergänzt hat.
 * Was es nicht selbst umstellen kann (Logik in Blöcken, Hilfsfunktionen), steht von Hand in `handarbeit.mjs`; ändert
 * sich die Quelle einer solchen Stelle, meldet das Werkzeug sie, statt still Falsches zu schreiben.
 *
 * Aufruf:
 *   node tools/sprachen/herausziehen.mjs            umstellen und Kataloge schreiben
 *   node tools/sprachen/herausziehen.mjs --pruefen  nur prüfen: Fehler und offene Umstellungen melden, nichts schreiben
 *   node tools/sprachen/herausziehen.mjs --proben <datei>  zusätzlich Probenwerte je Textfunktion schreiben (für abzug)
 *   node tools/sprachen/herausziehen.mjs --vorlage <datei> für jede offene Stelle einen Eintrag für handarbeit.mjs
 *                                                          (Quelle ausgefüllt, Code und Wortlaut leer) schreiben
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { HANDARBEIT } from './handarbeit.mjs';

const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.resolve(HIER, '../..');
const TEXTE = path.join(WURZEL, 'src/texte');
const DE = path.join(WURZEL, 'src/sprachen/de');
const HINWEISE = path.join(HIER, 'hinweise');

const argumente = process.argv.slice(2);
const NUR_PRUEFEN = argumente.includes('--pruefen');
const PROBEN_DATEI = argumente.includes('--proben') ? argumente[argumente.indexOf('--proben') + 1] : null;
const VORLAGE_DATEI = argumente.includes('--vorlage') ? argumente[argumente.indexOf('--vorlage') + 1] : null;

/** Kennzeichnet ein Stück Text, das ICU wörtlich wiedergibt (wie `textSchuetzen` in src/sprachen/nachricht.ts). */
function schuetzen(text, inMehrzahl = false) {
  const besonders = (z) => z === '{' || z === '}' || (inMehrzahl && z === '#');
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

const hatBuchstaben = (s) => /\p{L}/u.test(s);
const normal = (s) => s.replace(/\s+/g, ' ').trim();

class Unpassend extends Error {}

function konfiguration() {
  const datei = ts.findConfigFile(WURZEL, ts.sys.fileExists, 'tsconfig.json');
  const roh = ts.readConfigFile(datei, ts.sys.readFile);
  return ts.parseJsonConfigFileContent(roh.config, ts.sys, WURZEL).options;
}

const dateien = fs.readdirSync(TEXTE).filter((d) => d.endsWith('.ts')).sort().map((d) => path.join(TEXTE, d));
const programm = ts.createProgram(dateien, konfiguration());
const pruefer = programm.getTypeChecker();

const fehler = [];
/** Stellen ohne Handarbeit: Schlüssel und Quelle, für `--vorlage`. */
const offen = [];
const proben = {};
const genutzteHandarbeit = new Set();
let geaendert = 0;

/** Eine Datei aus src/texte: Werte ablaufen, Katalog und Hinweise sammeln, Umstellungen anwenden. */
function bearbeiten(datei) {
  const sf = programm.getSourceFile(datei);
  const text = sf.getFullText();
  const bereich = path.basename(datei, '.ts');
  const katalogDatei = path.join(DE, `${bereich}.json`);
  const bisher = fs.existsSync(katalogDatei) ? JSON.parse(fs.readFileSync(katalogDatei, 'utf8')) : {};
  const katalog = {};
  const hinweise = {};
  const aenderungen = [];
  let letzterImport = null;
  /** Der Katalog-Kopf eines früheren Laufs, falls es ihn schon gibt. */
  let kopfAlt = null;

  const ort = (knoten) => {
    const { line } = sf.getLineAndCharacterOfPosition(knoten.getStart(sf));
    return `src/texte/${bereich}.ts:${line + 1}`;
  };
  const ersetzen = (knoten, neu) => aenderungen.push({ von: knoten.getStart(sf), bis: knoten.end, neu });
  const eintragen = (schluessel, wert, knoten) => {
    if (schluessel in katalog && JSON.stringify(katalog[schluessel]) !== JSON.stringify(wert)) {
      fehler.push(`${ort(knoten)} ${schluessel}: zwei verschiedene Texte unter demselben Schlüssel`);
    }
    katalog[schluessel] = wert;
  };

  /** Kommentare direkt über einem Knoten (JSDoc und //), ohne Zeichen der Kommentarform. */
  function kommentar(knoten) {
    const bereiche = ts.getLeadingCommentRanges(text, knoten.getFullStart()) ?? [];
    return bereiche
      .map((b) => text.slice(b.pos, b.end))
      .map((k) => k.replace(/^\/\*\*?|\*\/$/g, '').replace(/^\s*\*\s?/gm, '').replace(/^\s*\/\/\s?/gm, ''))
      .map(normal)
      .filter(Boolean)
      .join(' ');
  }

  function hinweisMerken(schluessel, umfeld) {
    const h = umfeld.filter(Boolean).join(' | ');
    if (h) hinweise[schluessel] = h.length > 600 ? `${h.slice(0, 597)}...` : h;
  }

  const istTextLiteral = (k) => ts.isStringLiteral(k) || ts.isNoSubstitutionTemplateLiteral(k);
  const enthaeltText = (k) => {
    let ja = false;
    const besuchen = (n) => {
      if (ja) return;
      if (istTextLiteral(n) && hatBuchstaben(n.text) && !istImportOderTyp(n)) ja = true;
      else if (ts.isTemplateExpression(n) && [n.head, ...n.templateSpans.map((s) => s.literal)].some((t) => hatBuchstaben(t.text))) ja = true;
      else ts.forEachChild(n, besuchen);
    };
    besuchen(k);
    return ja;
  };
  const istImportOderTyp = (n) => {
    for (let p = n.parent; p; p = p.parent) {
      if (ts.isImportDeclaration(p) || ts.isTypeNode(p) || ts.isExportDeclaration(p)) return true;
      // Vergleiche mit festen Werten sind Code, kein Text ("f.art === 'ellipse'").
      if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(p.operatorToken.kind)) return true;
      if (ts.isCaseClause(p) && p.expression === n) return true;
      if (ts.isElementAccessExpression(p) && p.argumentExpression === n) return true;
    }
    return false;
  };
  const istMAufruf = (k) =>
    ts.isCallExpression(k) && ts.isIdentifier(k.expression) && ['m', 'ml'].includes(k.expression.text) && k.arguments.length >= 1 && ts.isStringLiteral(k.arguments[0]);

  /** Werte des umgestellten Stands: `m('schluessel')` liest seinen Wortlaut aus dem bisherigen Katalog. */
  function mAufrufUebernehmen(k) {
    const schluessel = k.arguments[0].text;
    if (!(schluessel in bisher)) fehler.push(`${ort(k)} ${schluessel}: steht im Code, aber nicht in src/sprachen/de/${bereich}.json`);
    else eintragen(schluessel, bisher[schluessel], k);
  }

  function mAufrufeIn(k) {
    const besuchen = (n) => {
      if (istMAufruf(n)) mAufrufUebernehmen(n);
      ts.forEachChild(n, besuchen);
    };
    besuchen(k);
  }

  function handarbeitAnwenden(schluessel, knoten, umfeld, aussen = null) {
    const h = HANDARBEIT[schluessel];
    genutzteHandarbeit.add(schluessel);
    const jetzt = normal(knoten.getText(sf));
    if (h.code !== undefined && jetzt === normal(h.code)) {
      mAufrufeIn(knoten);
    } else if (jetzt === normal(h.quelle)) {
      // Entfernen nimmt den Kommentar davor mit.
      if (h.code === '') aenderungen.push({ von: knoten.getFullStart(), bis: knoten.end, neu: '' });
      else if (h.code !== undefined) ersetzen(aussen ?? knoten, h.code);
      for (const [s, w] of Object.entries(h.de ?? {})) {
        eintragen(s, w, knoten);
      }
    } else {
      fehler.push(`${ort(knoten)} ${schluessel}: Die Quelle hat sich geändert, die Handarbeit passt nicht mehr.\n  Jetzt:   ${jetzt}\n  Bekannt: ${normal(h.quelle)}`);
      return;
    }
    for (const s of Object.keys(h.de ?? {})) hinweisMerken(s, [...umfeld, h.hinweise?.[s]]);
  }

  /** Ein Wert in einem Textbaum unter `pfad`; `params` sind die Parameter der umgebenden Textfunktion. */
  function wert(knoten, pfad, params, umfeld) {
    // Klammern um einen Text fallen mit ihm weg: (n === 1 ? ... : ...) wird m(...), nicht (m(...)).
    const aussen = ts.isParenthesizedExpression(knoten) ? knoten : null;
    while (ts.isAsExpression(knoten) || ts.isSatisfiesExpression(knoten) || ts.isParenthesizedExpression(knoten) || ts.isTypeAssertionExpression(knoten)) {
      knoten = knoten.expression;
    }
    const handSchluessel = `${bereich}:${pfad}`;
    const hand = HANDARBEIT[handSchluessel];
    const istFunktion = ts.isArrowFunction(knoten) || ts.isFunctionExpression(knoten);
    if (hand && istFunktion) probenMerken(handSchluessel, knoten);
    // Bei einer Textfunktion gilt die Handarbeit der ganzen Funktion oder nur ihrem Rumpf (dann weiter unten).
    const passt = (h) => [h.quelle, h.code].some((t) => t !== undefined && normal(t) === normal(knoten.getText(sf)));
    if (hand && (!istFunktion || passt(hand))) return handarbeitAnwenden(handSchluessel, knoten, umfeld, aussen);
    if (istMAufruf(knoten)) {
      mAufrufUebernehmen(knoten);
      hinweisMerken(knoten.arguments[0].text, umfeld);
      return;
    }
    if (istTextLiteral(knoten)) {
      if (!hatBuchstaben(knoten.text)) return;
      eintragen(pfad, schuetzen(knoten.text), knoten);
      hinweisMerken(pfad, umfeld);
      return ersetzen(aussen ?? knoten, `m('${pfad}')`);
    }
    if (ts.isObjectLiteralExpression(knoten)) {
      // Hinweise je Gruppe einmal (unter dem Pfad der Gruppe), je Text nur der eigene; die Übersetzung liest alle Stufen.
      hinweisMerken(pfad, umfeld);
      for (const p of knoten.properties) {
        if (ts.isPropertyAssignment(p) && !ts.isComputedPropertyName(p.name)) {
          const name = ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) || ts.isNumericLiteral(p.name) ? p.name.text : p.name.getText(sf);
          wert(p.initializer, `${pfad}.${name}`, params, [kommentar(p)]);
        } else if (enthaeltText(p)) {
          fehler.push(`${ort(p)} ${pfad}: Eintrag dieser Art kann das Werkzeug nicht umstellen`);
        }
      }
      return;
    }
    if (ts.isArrayLiteralExpression(knoten)) {
      const alleText = knoten.elements.length > 0 && knoten.elements.every(istTextLiteral);
      // Ein Tupel nur, wenn ein angegebener Typ es verlangt (BAUSTEIN_TEXTE: [name, suchwoerter]); unter `as const`
      // ist jede Liste ein Tupel, gemeint sind dort aber Listen von Suchwörtern.
      const tupel = mitTypangabe(knoten) && pruefer.isTupleType(pruefer.getContextualType(knoten) ?? pruefer.getTypeAtLocation(knoten));
      if (alleText && !tupel) {
        if (!knoten.elements.some((e) => hatBuchstaben(e.text))) return;
        eintragen(pfad, knoten.elements.map((e) => e.text), knoten);
        hinweisMerken(pfad, [...umfeld, 'Liste von Suchwörtern, kleingeschrieben']);
        return ersetzen(knoten, `ml('${pfad}')`);
      }
      knoten.elements.forEach((e, i) => wert(e, `${pfad}.${i}`, params, umfeld));
      return;
    }
    if (ts.isArrowFunction(knoten) || ts.isFunctionExpression(knoten)) {
      probenMerken(`${bereich}:${pfad}`, knoten);
      const innen = new Map(params);
      for (const p of knoten.parameters) if (ts.isIdentifier(p.name)) innen.set(p.name.text, parameterArt(p));
      if (ts.isBlock(knoten.body)) {
        if (enthaeltText(knoten.body)) {
          fehler.push(`${ort(knoten)} ${pfad}: Textfunktion mit Block, bitte in handarbeit.mjs umstellen\n  ${normal(knoten.getText(sf)).slice(0, 400)}`);
          offen.push({ schluessel: `${bereich}:${pfad}`, quelle: knoten.getText(sf) });
        }
        else mAufrufeIn(knoten.body);
        return;
      }
      return wert(knoten.body, pfad, innen, umfeld);
    }
    if (ts.isTemplateExpression(knoten) || ts.isConditionalExpression(knoten) || (ts.isBinaryExpression(knoten) && knoten.operatorToken.kind === ts.SyntaxKind.BarBarToken)) {
      if (!enthaeltText(knoten)) return mAufrufeIn(knoten);
      try {
        const n = new Nachricht(params, sf);
        const icu = n.ausdruck(knoten, null);
        eintragen(pfad, icu, knoten);
        hinweisMerken(pfad, umfeld);
        return ersetzen(aussen ?? knoten, n.aufruf(pfad));
      } catch (e) {
        if (!(e instanceof Unpassend)) throw e;
        fehler.push(`${ort(knoten)} ${pfad}: ${e.message}\n  ${normal(knoten.getText(sf)).slice(0, 400)}`);
        offen.push({ schluessel: `${bereich}:${pfad}`, quelle: knoten.getText(sf) });
        return;
      }
    }
    if (enthaeltText(knoten)) {
      fehler.push(`${ort(knoten)} ${pfad}: Text in einem Ausdruck, den das Werkzeug nicht umstellen kann\n  ${normal(knoten.getText(sf)).slice(0, 300)}`);
      offen.push({ schluessel: `${bereich}:${pfad}`, quelle: knoten.getText(sf) });
    } else mAufrufeIn(knoten);
  }

  for (const anweisung of sf.statements) {
    if (ts.isImportDeclaration(anweisung)) {
      const quelle = anweisung.moduleSpecifier.text;
      // Der Kopf entsteht unten neu; Kommentare vor dem Import (etwa der der Datei) bleiben stehen.
      if (quelle.startsWith('../sprachen/')) aenderungen.push({ von: anweisung.getStart(sf), bis: anweisung.end, neu: '' });
      else letzterImport = anweisung;
    } else if (ts.isVariableStatement(anweisung)) {
      const umfeld = [kommentar(anweisung)];
      for (const d of anweisung.declarationList.declarations) {
        if (ts.isObjectBindingPattern(d.name) && d.initializer && ts.isCallExpression(d.initializer) && d.initializer.expression.getText(sf) === 'katalog') {
          aenderungen.push({ von: anweisung.getFullStart(), bis: anweisung.end, neu: '' });
          kopfAlt = anweisung;
          continue;
        }
        if (!d.initializer || !ts.isIdentifier(d.name)) continue;
        wert(d.initializer, d.name.text, new Map(), umfeld);
      }
    } else if (ts.isFunctionDeclaration(anweisung) && anweisung.name) {
      const schluessel = `${bereich}:function ${anweisung.name.text}`;
      if (anweisung.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) probenMerken(`${bereich}:${anweisung.name.text}`, anweisung);
      if (HANDARBEIT[schluessel]) handarbeitAnwenden(schluessel, anweisung, [kommentar(anweisung)]);
      else if (enthaeltText(anweisung)) {
        fehler.push(`${ort(anweisung)} function ${anweisung.name.text}: enthält Text, bitte in handarbeit.mjs umstellen`);
        offen.push({ schluessel, quelle: anweisung.getText(sf) });
      }
      else mAufrufeIn(anweisung);
    }
  }

  // Ergebnis: Umstellungen von hinten nach vorn, der Kopf mit dem Katalog hinter den Importen.
  const kopfMarke = '\u0000KOPF\u0000';
  if (Object.keys(katalog).length) {
    const erste = sf.statements.find((a) => a !== kopfAlt && !(ts.isImportDeclaration(a) && a.moduleSpecifier.text.startsWith('../sprachen/')));
    const sprachImport = sf.statements.find((a) => ts.isImportDeclaration(a) && a.moduleSpecifier.text.startsWith('../sprachen/'));
    const anker = letzterImport ? letzterImport.end : sprachImport ? sprachImport.getStart(sf) : erste ? ankerOhneImport(text, erste, sf) : text.length;
    aenderungen.push({ von: anker, bis: anker, neu: kopfMarke });
  }
  let neu = text;
  for (const a of [...aenderungen].sort((x, y) => y.von - x.von || (x.neu === kopfMarke ? 1 : -1))) neu = neu.slice(0, a.von) + a.neu + neu.slice(a.bis);
  if (neu.includes(kopfMarke)) neu = kopfEinsetzen(neu, bereich, kopfMarke);

  if (neu !== text) {
    geaendert++;
    if (!NUR_PRUEFEN) fs.writeFileSync(datei, neu);
  }
  const katalogText = `${JSON.stringify(katalog, null, 2)}\n`;
  const hinweisText = `${JSON.stringify(hinweise, null, 2)}\n`;
  if (!NUR_PRUEFEN) {
    fs.mkdirSync(DE, { recursive: true });
    fs.mkdirSync(HINWEISE, { recursive: true });
    if (Object.keys(katalog).length) fs.writeFileSync(katalogDatei, katalogText);
    else if (fs.existsSync(katalogDatei)) fs.rmSync(katalogDatei);
    fs.writeFileSync(path.join(HINWEISE, `${bereich}.json`), hinweisText);
  } else if (fs.existsSync(katalogDatei) ? fs.readFileSync(katalogDatei, 'utf8') !== katalogText : Object.keys(katalog).length) {
    geaendert++;
  }
}

/** Steht der Wert in einer Konstanten mit angegebenem Typ (`const X: Record<...> = ...`)? */
function mitTypangabe(knoten) {
  for (let p = knoten.parent; p; p = p.parent) if (ts.isVariableDeclaration(p)) return !!p.type;
  return false;
}

/** Datei ohne Import: hinter den Kommentar der Datei, nicht zwischen eine Funktion und ihren Kommentar. */
function ankerOhneImport(text, erste, sf) {
  const kommentare = ts.getLeadingCommentRanges(text, erste.getFullStart()) ?? [];
  if (!kommentare.length) return erste.getStart(sf);
  const nachErstem = text.slice(kommentare[0].end, (kommentare[1]?.pos ?? erste.getStart(sf)));
  return kommentare.length > 1 || /\n\s*\n/.test(nachErstem) ? kommentare[0].end : erste.getStart(sf);
}

function kopfEinsetzen(neu, bereich, marke) {
  const [davorRoh, rumpfRoh] = neu.split(marke);
  const rumpf = rumpfRoh.replace(/^\s*/, '');
  const nutzt = (name) => new RegExp(`(?<![\\w.])${name}\\(`).test(rumpf);
  const formate = ['zahl', 'liste', 'vergleichen', 'datum', 'uhrzeit', 'zeitpunkt'].filter(nutzt);
  const zeilen = [`import { katalog } from '../sprachen/katalog';`];
  if (formate.length) zeilen.push(`import { ${formate.join(', ')} } from '../sprachen/format';`);
  if (nutzt('sprache')) zeilen.push(`import { sprache } from '../sprachen/sprachen';`);
  const namen = ['m', 'ml'].filter(nutzt);
  zeilen.push(`\n/** Wortlaut aus den Katalogen src/sprachen/<sprache>/${bereich}.json (tools/sprachen/herausziehen.mjs). */`);
  zeilen.push(`const { ${namen.join(', ')} } = katalog('${bereich}');`);
  // Steht vor dem Kopf nur ein Kommentar (Datei ohne andere Importe), bleibt er oben.
  const davor = davorRoh.replace(/\s*$/, '');
  return `${davor}${davor ? '\n' : ''}${zeilen.join('\n')}\n\n${rumpf}`;
}

/** Art eines Parameters für die Nachricht: Zahl (Mehrzahl), Wahrheitswert (Auswahl) oder anderes. */
function parameterArt(p) {
  const typ = pruefer.getTypeAtLocation(p);
  const ohneUndefiniert = typ.isUnion() ? typ.types.filter((t) => !(t.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null))) : [typ];
  if (ohneUndefiniert.every((t) => t.flags & ts.TypeFlags.NumberLike)) return 'zahl';
  if (ohneUndefiniert.every((t) => t.flags & ts.TypeFlags.BooleanLike)) return 'wahr';
  return 'anderes';
}

/**
 * Baut aus einem Ausdruck eine ICU-Nachricht. Erlaubt sind Text, Parameter, einfache Konstanten (`ORT.hier`),
 * Zahlen mit `toLocaleString` (werden `zahl()`), `p === k ? ... : ...` mit Zahl `p` (Mehrzahl), `p ? a : b` und
 * `p || 'x'` (Auswahl). Alles andere ist Handarbeit.
 */
class Nachricht {
  constructor(params, sf) {
    this.params = params;
    this.sf = sf;
    this.werte = new Map();
  }

  binden(name, code) {
    const bisher = this.werte.get(name);
    if (bisher !== undefined && bisher !== code) throw new Unpassend(`zwei verschiedene Werte für {${name}}`);
    this.werte.set(name, code);
    return name;
  }

  aufruf(pfad) {
    if (!this.werte.size) return `m('${pfad}')`;
    const teile = [...this.werte].map(([n, c]) => (n === c ? n : `${n}: ${c}`));
    return `m('${pfad}', { ${teile.join(', ')} })`;
  }

  ausdruck(k, mehrzahl) {
    while (ts.isParenthesizedExpression(k)) k = k.expression;
    if (ts.isStringLiteral(k) || ts.isNoSubstitutionTemplateLiteral(k)) return schuetzen(k.text, !!mehrzahl);
    if (ts.isTemplateExpression(k)) {
      let aus = schuetzen(k.head.text, !!mehrzahl);
      for (const s of k.templateSpans) aus += this.teil(s.expression, mehrzahl) + schuetzen(s.literal.text, !!mehrzahl);
      return aus;
    }
    if (ts.isConditionalExpression(k) || (ts.isBinaryExpression(k) && k.operatorToken.kind === ts.SyntaxKind.BarBarToken)) return this.bedingung(k, mehrzahl);
    return this.teil(k, mehrzahl);
  }

  teil(k, mehrzahl) {
    while (ts.isParenthesizedExpression(k)) k = k.expression;
    if (ts.isIdentifier(k) && this.params.has(k.text)) {
      if (mehrzahl === k.text) return '#';
      return `{${this.binden(k.text, k.text)}}`;
    }
    if (ts.isConditionalExpression(k) || (ts.isBinaryExpression(k) && k.operatorToken.kind === ts.SyntaxKind.BarBarToken)) return this.bedingung(k, mehrzahl);
    if (ts.isTemplateExpression(k) || ts.isStringLiteral(k) || ts.isNoSubstitutionTemplateLiteral(k)) return this.ausdruck(k, mehrzahl);
    // Konstante oder Eigenschaft einer Konstante ohne Parameter: ORT.hier, LOKAL, SPEICHER_ORT.lokal
    if ((ts.isIdentifier(k) || ts.isPropertyAccessExpression(k)) && this.kette(k) && !this.params.has(this.wurzel(k))) {
      const letzter = ts.isIdentifier(k) ? k.text : k.name.text;
      const name = /^[A-Z_]+$/.test(letzter) ? letzter.toLowerCase() : letzter;
      return `{${this.binden(name, k.getText(this.sf))}}`;
    }
    // Zahl in der Schreibweise der Sprache: n.toLocaleString('de-DE', {...}) -> zahl(n, {...})
    if (ts.isCallExpression(k) && ts.isPropertyAccessExpression(k.expression) && k.expression.name.text === 'toLocaleString' && ts.isIdentifier(k.expression.expression) && this.params.has(k.expression.expression.text)) {
      const p = k.expression.expression.text;
      const optionen = k.arguments[1] ? `, ${k.arguments[1].getText(this.sf)}` : '';
      return `{${this.binden(`${p}Zahl`, `zahl(${p}${optionen})`)}}`;
    }
    throw new Unpassend('Ausdruck im Text, den das Werkzeug nicht umstellen kann');
  }

  kette(k) {
    if (ts.isIdentifier(k)) return true;
    return ts.isPropertyAccessExpression(k) && this.kette(k.expression);
  }

  wurzel(k) {
    return ts.isIdentifier(k) ? k.text : this.wurzel(k.expression);
  }

  /** `p === 1 ? a : p === 0 ? b : c` mit Zahl p wird Mehrzahl, sonst Auswahl nach einem Parameter. */
  bedingung(k, mehrzahl) {
    if (ts.isBinaryExpression(k)) {
      // p || 'Ersatz'
      if (!ts.isIdentifier(k.left) || !this.params.has(k.left.text)) throw new Unpassend('"||" nur mit einem Parameter links');
      const name = this.binden(`hat${gross(k.left.text)}`, `Boolean(${k.left.text})`);
      return `{${name}, select, true {${this.teil(k.left, mehrzahl)}} other {${this.ausdruck(k.right, mehrzahl)}}}`;
    }
    const vergleich = this.zahlVergleich(k.condition);
    if (vergleich) {
      const p = vergleich.p;
      const faelle = [];
      let rest = k;
      for (;;) {
        const v = ts.isConditionalExpression(rest) ? this.zahlVergleich(rest.condition) : null;
        if (!v || v.p !== p) break;
        faelle.push([v.k === 1 ? 'one' : `=${v.k}`, this.mehrzahlFall(rest.whenTrue, p, v.k === 1)]);
        rest = rest.whenFalse;
        while (ts.isParenthesizedExpression(rest)) rest = rest.expression;
      }
      faelle.push(['other', this.ausdruck(rest, p)]);
      this.binden(p, p);
      return `{${p}, plural, ${faelle.map(([f, t]) => `${f} {${t}}`).join(' ')}}`;
    }
    let bedingung = k.condition;
    let jaZweig = k.whenTrue;
    let neinZweig = k.whenFalse;
    while (ts.isParenthesizedExpression(bedingung)) bedingung = bedingung.expression;
    if (ts.isPrefixUnaryExpression(bedingung) && bedingung.operator === ts.SyntaxKind.ExclamationToken) {
      bedingung = bedingung.operand;
      [jaZweig, neinZweig] = [neinZweig, jaZweig];
    }
    if (ts.isIdentifier(bedingung) && this.params.has(bedingung.text)) {
      const p = bedingung.text;
      const name = this.params.get(p) === 'wahr' ? this.binden(p, p) : this.binden(`hat${gross(p)}`, `Boolean(${p})`);
      return `{${name}, select, true {${this.ausdruck(jaZweig, mehrzahl)}} other {${this.ausdruck(neinZweig, mehrzahl)}}}`;
    }
    throw new Unpassend('Bedingung, die keine Mehrzahl und keine einfache Auswahl ist');
  }

  /** Zweig einer Mehrzahl; im Fall "one" wird die einzelne 1 im Text zu `#`. */
  mehrzahlFall(k, p, eins) {
    const t = this.ausdruck(k, p);
    if (!eins) return t;
    const einsen = t.match(/(?<![\d.,{])1(?![\d.,}])/g) ?? [];
    return einsen.length === 1 ? t.replace(/(?<![\d.,{])1(?![\d.,}])/, '#') : t;
  }

  zahlVergleich(c) {
    while (ts.isParenthesizedExpression(c)) c = c.expression;
    if (!ts.isBinaryExpression(c) || c.operatorToken.kind !== ts.SyntaxKind.EqualsEqualsEqualsToken) return null;
    const [a, b] = ts.isNumericLiteral(c.right) ? [c.left, c.right] : [c.right, c.left];
    if (!ts.isIdentifier(a) || !ts.isNumericLiteral(b) || this.params.get(a.text) !== 'zahl') return null;
    return { p: a.text, k: Number(b.text) };
  }
}

function gross(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Proben: Werte je Parameter aus den Typen, damit `abzug` jede Textfunktion in allen Fällen aufruft.

function probenMerken(schluessel, fn) {
  const listen = fn.parameters.map((p) => probenwerte(pruefer.getTypeAtLocation(p), 0, p.questionToken || p.initializer));
  if (!listen.length) {
    proben[schluessel] = [[]];
    return;
  }
  const basis = listen.map((l) => l[0]);
  const aus = [basis];
  listen.forEach((l, i) => l.slice(1).forEach((w) => aus.push(basis.map((b, j) => (j === i ? w : b)))));
  if (listen.reduce((n, l) => n * l.length, 1) <= 64) {
    const kreuz = (i) => (i === listen.length ? [[]] : listen[i].flatMap((w) => kreuz(i + 1).map((r) => [w, ...r])));
    aus.push(...kreuz(0));
  }
  const gesehen = new Set();
  proben[schluessel] = aus.filter((a) => {
    const s = JSON.stringify(a);
    return gesehen.has(s) ? false : (gesehen.add(s), true);
  });
}

const UNDEFINIERT = { $undefiniert: true };

function probenwerte(typ, tiefe, optional) {
  const aus = [];
  const dazu = (w) => {
    if (!aus.some((a) => JSON.stringify(a) === JSON.stringify(w))) aus.push(w);
  };
  const einzeln = (t) => {
    const f = t.flags;
    if (f & ts.TypeFlags.StringLiteral) return [t.value];
    if (f & ts.TypeFlags.NumberLiteral) return [t.value];
    if (f & ts.TypeFlags.BooleanLiteral) return [pruefer.typeToString(t) === 'true'];
    if (f & ts.TypeFlags.Undefined || f & ts.TypeFlags.Void) return [UNDEFINIERT];
    if (f & ts.TypeFlags.Null) return [null];
    if (f & ts.TypeFlags.String) return ['X', ''];
    if (f & ts.TypeFlags.Number) return [2, 1, 0, 1500];
    if (f & ts.TypeFlags.Boolean) return [true, false];
    if (f & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) return ['X'];
    if (t.symbol?.name === 'Date') return [{ $datum: '2026-12-02T09:05:00' }];
    if (pruefer.isArrayType(t) || pruefer.isTupleType(t)) {
      const elemente = pruefer.isTupleType(t) ? pruefer.getTypeArguments(t) : [pruefer.getTypeArguments(t)[0]];
      if (pruefer.isTupleType(t)) return [elemente.map((e) => probenwerte(e, tiefe + 1)[0])];
      const w = probenwerte(elemente[0], tiefe + 1);
      const nimm = (i) => (typeof w[0] === 'string' && w[0] === 'X' ? ['A', 'B', 'C'][i] : w[i % w.length]);
      return [[nimm(0), nimm(1), nimm(2)], [], [nimm(0)], [nimm(0), nimm(1)]];
    }
    if (t.getCallSignatures().length) return [];
    const felder = t.getProperties();
    if (felder.length && tiefe < 3) {
      const je = felder.map((s) => [s.name, probenwerte(pruefer.getTypeOfSymbol(s), tiefe + 1, s.flags & ts.SymbolFlags.Optional)]);
      const basis = Object.fromEntries(je.map(([n, w]) => [n, w[0]]));
      const varianten = [basis];
      for (const [n, w] of je) for (const v of w.slice(1, 4)) varianten.push({ ...basis, [n]: v });
      return varianten.slice(0, 16);
    }
    return ['X'];
  };
  for (const t of typ.isUnion() ? typ.types : [typ]) for (const w of einzeln(t)) dazu(w);
  if (optional) dazu(UNDEFINIERT);
  // Ein Typ aus Literalen und string: zuerst die Literale, damit jeder Fall drankommt.
  return aus.length ? aus : ['X'];
}

// Erst hier, wenn alle Klassen und Konstanten stehen.
for (const datei of dateien) bearbeiten(datei);

for (const [schluessel, h] of Object.entries(HANDARBEIT)) {
  // Entfernte Hilfsfunktionen (code: '') fehlen im umgestellten Stand mit Absicht.
  if (!genutzteHandarbeit.has(schluessel) && h.code !== '') fehler.push(`${schluessel}: steht in handarbeit.mjs, kommt im Code aber nicht mehr vor`);
}

if (PROBEN_DATEI) {
  fs.mkdirSync(path.dirname(PROBEN_DATEI), { recursive: true });
  fs.writeFileSync(PROBEN_DATEI, JSON.stringify(proben, null, 1));
}

if (VORLAGE_DATEI) {
  const eintraege = offen.map(({ schluessel, quelle }) => `  '${schluessel}': {\n    quelle: ${JSON.stringify(quelle)},\n    code: '',\n    de: {},\n  },`);
  fs.writeFileSync(VORLAGE_DATEI, `${eintraege.join('\n')}\n`);
}

if (fehler.length) {
  console.error(`\n${fehler.length} Stelle(n) brauchen Handarbeit (tools/sprachen/handarbeit.mjs):\n`);
  for (const f of fehler) console.error(`- ${f}\n`);
  process.exit(1);
}
if (NUR_PRUEFEN && geaendert) {
  console.error(`${geaendert} Datei(en) sind nicht umgestellt; node tools/sprachen/herausziehen.mjs stellt sie um.`);
  process.exit(1);
}
console.log(NUR_PRUEFEN ? 'Alle Texte stehen in den Katalogen.' : `Fertig: ${dateien.length} Dateien, ${geaendert} geändert.`);
