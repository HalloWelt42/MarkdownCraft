/**
 * Alle Texte der App in normalem Deutsch, so, wie man es einem Kollegen sagt. Hier stehen die Regeln, die
 * sich prüfen lassen: keine Semikolons, nur gerade Zeichen (kein Gedankenstrich, keine typografischen
 * Anführungszeichen, kein Malzeichen), keine Etiketten mit Doppelpunkt vor einem Satz, keine gestelzten Wörter,
 * kein tun oder machen, kein "bitte", kein "ging nicht" und kein "nicht (mehr)", "noch einmal" statt "erneut", die
 * kurze Befehlsform ("Wähl") und keine der Wendungen, die die Gegenprüfung gefunden hat. Ob ein Satz
 * natürlich klingt, prüft der Test nicht, nur, dass keine der bekannten Wendungen zurückkommt.
 */
import { describe, expect, it } from 'vitest';
import { T } from '../src/texte/huelle';
import { ABLAGE_TEXTE, ANBINDUNG_TEXTE, DOKUMENT_MELDUNGEN, fehlerMeldung, ZU_GROSS_TEXTE } from '../src/texte/kern';
import { TAURI_TEXTE } from '../src/texte/tauri';
import { TEXTE_PDF } from '../src/texte/pdf';
import { ORT_TEXTE, SPEICHER_ORT } from '../src/texte/orte';
import * as editorBasis from '../src/texte/editor-basis';
import * as editorBloecke from '../src/texte/editor-bloecke';
import * as editorMedien from '../src/texte/editor-medien';
import * as editorMenues from '../src/texte/editor-menues';
import { TEXTE_WERKSTATT } from '../src/texte/formel-werkstatt';
import * as codeEditor from '../src/texte/code-editor';
import { hilfeQuellen } from '../src/inhalte/hilfe/index';

/** Alle Zeichenketten eines Textbaums mit Pfad; Funktionen werden mit Platzhaltern aufgerufen. */
function texte(wert: unknown, pfad: string, aus: [string, string][] = []): [string, string][] {
  if (typeof wert === 'string') aus.push([pfad, wert]);
  else if (typeof wert === 'function') {
    for (const platzhalter of ['X', 2]) {
      try {
        texte(wert(...Array.from({ length: wert.length }, () => platzhalter)), `${pfad}()`, aus);
      } catch {
        /* Platzhalter passt nicht: dieser Aufruf bleibt außen vor */
      }
    }
  } else if (wert && typeof wert === 'object') for (const [k, w] of Object.entries(wert)) texte(w, `${pfad}.${k}`, aus);
  return aus;
}

const ARTEN = ['nicht_gefunden', 'keine_berechtigung', 'konflikt', 'existiert_schon', 'ablage_voll', 'zu_gross', 'ungueltiger_name', 'abgebrochen', 'bereich_weg', 'unbekannt'] as const;

/** Nie zu sehen: Mit diesem Satz misst die App die Breite eines Zeichens. */
const UNSICHTBAR = new Set(['T.seitenbreite.messprobe']);
/** Name des Menüs im System (macOS), technisch vorgegeben. */
const SYSTEMNAMEN = new Set(['TAURI_TEXTE.menue.ablage']);

const ALLE = [
  ...texte(T, 'T'),
  ...texte(ABLAGE_TEXTE, 'ABLAGE_TEXTE'),
  ...texte(ANBINDUNG_TEXTE, 'ANBINDUNG_TEXTE'),
  ...texte(DOKUMENT_MELDUNGEN, 'DOKUMENT_MELDUNGEN'),
  ...texte(ARTEN.map((a) => fehlerMeldung(a)), 'fehlerMeldung'),
  ...texte(ZU_GROSS_TEXTE, 'ZU_GROSS_TEXTE'),
  ...texte(TAURI_TEXTE, 'TAURI_TEXTE'),
  ...texte(TEXTE_PDF, 'TEXTE_PDF'),
  ...texte(ORT_TEXTE, 'ORT_TEXTE'),
  ...texte(SPEICHER_ORT, 'SPEICHER_ORT'),
  ...texte(editorBasis, 'editorBasis'),
  ...texte(editorBloecke, 'editorBloecke'),
  ...texte(editorMedien, 'editorMedien'),
  ...texte(editorMenues, 'editorMenues'),
  ...texte(TEXTE_WERKSTATT, 'TEXTE_WERKSTATT'),
  ...texte(codeEditor, 'codeEditor'),
].filter(([pfad]) => !UNSICHTBAR.has(pfad) && !SYSTEMNAMEN.has(pfad));

/** Ein Satz endet mit Punkt oder enthält einen. */
const istSatz = (s: string) => s.endsWith('.') || s.includes('. ');

function treffer(pruefung: (s: string) => boolean): string[] {
  return ALLE.filter(([, s]) => pruefung(s)).map(([pfad, s]) => `${pfad}: ${s}`);
}

/** Zeilen der Hilfe außerhalb von Codeblöcken (dort stehen Beispiele, wie sie in einer Datei stehen). */
function hilfeProsa(): { datei: string; zeile: string }[] {
  return hilfeQuellen().flatMap((q) => {
    let imCode = false;
    return q.text.split('\n').flatMap((zeile) => {
      if (/^\s*(```|~~~)/.test(zeile)) {
        imCode = !imCode;
        return [];
      }
      return imCode ? [] : [{ datei: q.datei, zeile }];
    });
  });
}

describe('Texte in normalem Deutsch', () => {
  it('prüft alle Textdateien, nicht nur einen Teil', () => {
    expect(ALLE.length).toBeGreaterThan(1500);
  });

  it('kein Semikolon', () => {
    expect(treffer((s) => s.includes(';'))).toEqual([]);
  });

  it('nur gerade Zeichen: kein Gedankenstrich, keine typografischen Anführungszeichen, kein Malzeichen, auch in der Hilfe', () => {
    const typografisch = /[\u2013\u2014\u2018\u2019\u201a\u201c\u201d\u201e\u00d7]/;
    expect(treffer((s) => typografisch.test(s))).toEqual([]);
    expect(hilfeQuellen().flatMap((q) => q.text.split('\n').filter((z) => typografisch.test(z)).map((z) => `${q.datei}: ${z}`))).toEqual([]);
  });

  it('kein Etikett mit Doppelpunkt vor einem Satz ("Aus: gespeichert wird ...")', () => {
    expect(treffer((s) => istSatz(s) && /^[^.]{1,30}: /.test(s))).toEqual([]);
    expect(treffer((s) => /^(Aus|Ohne Netz|Belegt|Zeit überschritten|Zu viel Ausgabe|Sync-Dienst): /.test(s))).toEqual([]);
  });

  it('auch in der Hilfe kein Etikett mit Doppelpunkt ("Was ins ZIP kommt:", "Tipp: ..."), nur ganze Sätze', () => {
    const etikett = [/^(Was|Wie|Wo|Wann|Welche[rs]?|Wer|Warum|Wozu|Womit|Wohin)\b[^.,]*:$/, /^(- |\d+\. )?\**[A-ZÄÖÜ][a-zäöüß]+\**:\**( |$)/];
    expect(hilfeProsa().filter(({ zeile }) => etikett.some((r) => r.test(zeile))).map(({ datei, zeile }) => `${datei}: ${zeile}`)).toEqual([]);
  });

  it('keine gestelzten Wörter und kein tun oder machen', () => {
    const gestelzt = /\b(Fassung|Ablage|vorbelegt|bereitsteh\w*|übergeordnet\w*|vorhält|tun|tust|tut|machen|macht|machst|mach)\b/i;
    expect(treffer((s) => gestelzt.test(s))).toEqual([]);
  });

  it('kein "Bitte" mit Infinitiv vorn, kein "ging nicht", kein "fehlgeschlagen", kein "nicht (mehr)"', () => {
    expect(treffer((s) => /(^|\. )Bitte\b/.test(s))).toEqual([]);
    expect(treffer((s) => /ging nicht|fehlgeschlagen|nicht möglich|nicht \(mehr\)/i.test(s))).toEqual([]);
  });

  it('keine Taste und kein Ding, das von selbst handelt', () => {
    const handelt = /\b(Loslassen öffnet|Weiterschreiben (legt|übernimmt)|Pause setzt|Klick sortiert|Tab nimmt|Lesen schützt|Aktualisieren holt|Änderungen warten|verschwindet|Verschwindet)\b/;
    expect(treffer((s) => handelt.test(s))).toEqual([]);
  });

  it('kein "bitte", "noch einmal" statt "noch mal" oder "erneut", kurze Befehlsform wie überall ("Wähl", "Leg")', () => {
    expect(treffer((s) => /\bbitte\b/i.test(s))).toEqual([]);
    expect(treffer((s) => istSatz(s) && /\b(noch mal|erneut)\b/i.test(s))).toEqual([]);
    expect(treffer((s) => /\b(Wähle|wähle|Lege|lege)\b/.test(s))).toEqual([]);
  });

  it('keine Wendungen aus der Gegenprüfung, die keiner so sagt', () => {
    const schief =
      /Taste im Kopf|in seinem Speicher|Das geht so nicht|Papierkorb des Systems\. Diese|bringt deine Version|nach einer Pause wird|ist nicht erstellt|wurde abgebrochen\. Die Ausgabe|deshalb wurde abgebrochen|Dessen Stand|zum Ändern einfach|Schreib weiter, um|Ohne Netz wird vorbereitet|Der Speicher ist (nicht )?dauerhaft|Die Seite ist unverändert, versuch/;
    expect(treffer((s) => schief.test(s))).toEqual([]);
  });

  it('der Bereich kommt in den Papierkorb: Meldungen dazu reden nicht von Löschen', () => {
    expect(T.bereichPapierkorb.veraltet).not.toMatch(/gelöscht/);
    expect(T.bereichPapierkorb.ungesendet).toMatch(/in den Papierkorb legen/);
    expect(T.bereichPapierkorb.ungesendet).toMatch(/^In diesem Browser /);
  });

  it('Version statt Fassung, Standard statt Vorgabe, wie in der Wortliste', () => {
    expect(T.einstellungen.lizenzQuelltext).toBe('Quelltext dieser Version');
    expect(TAURI_TEXTE.erweitert.standard).toBe('Standard');
    expect(T.speichern.wieVorgabe('aus')).toBe('Standard (aus)');
  });

  it('kein "geht hinaus": Änderungen werden gesendet, wie in der Wortliste, auch in der Hilfe', () => {
    const hinaus = /\bgeh(t|en)\b[^.]*?\bhinaus\b|hinausgeh/i;
    expect(treffer((s) => hinaus.test(s))).toEqual([]);
    expect(hilfeQuellen().flatMap((q) => q.text.split('\n').filter((z) => hinaus.test(z)).map((z) => `${q.datei}: ${z}`))).toEqual([]);
  });

  it('Wartendes beim vorigen Sync-Dienst wird gesendet, wie in der Wortliste, und geht nicht "hinaus"', () => {
    for (const anzahl of [1, 3]) {
      const satz = T.dienstwechsel.wartetBeiVoriger(anzahl, 'markdowncraft.example.org');
      expect(satz).not.toMatch(/hinaus/);
      expect(satz).toMatch(/sendet sie, sobald diese Adresse wieder gilt\.$/);
    }
  });

  it('die Rückfrage vor dem Zurücksetzen nennt alle Tabs, die es betrifft', () => {
    for (const tab of [T.einstellungen.tabs.darstellung, T.einstellungen.tabs.editor, T.einstellungen.tabs.speichern, T.einstellungen.tabs.dateien, T.einstellungen.tabs.drucken]) {
      expect(T.einstellungen.zuruecksetzenText).toContain(tab);
    }
  });

  it('beim Ablegen in der App nennt die Meldung genau die Endungen, die die App öffnet', () => {
    // Die App öffnet beim Ablegen, was in tauri.conf.json unter fileAssociations steht (md, markdown, txt), und die
    // Handschrift-Notiz mit ihrer Endung aus zwei Teilen (MEHRTEILIGE_ENDUNGEN in uebergabe.rs).
    expect(TAURI_TEXTE.ablegen.nichtOeffenbar).toBe('Du kannst Ordner und Dateien mit .md, .markdown, .txt oder .handschrift.svg öffnen. Bilder und andere Dateien ziehst du in eine offene Seite.');
  });
});
