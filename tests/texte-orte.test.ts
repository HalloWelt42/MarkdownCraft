/**
 * der Ort beim Namen. Sichtbare Texte sagen "in diesem Browser", "auf diesem Rechner", "Ordner auf dem
 * Rechner" oder "auf allen Geräten", nie "auf diesem Gerät"; was je Plattform verschieden ist, kommt aus einer Tabelle
 * (`src/texte/orte.ts`). "Gerät" bleibt nur, wo ein Gerät gemeint ist (andere Geräte, Anmeldung der App als Gerät).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ermittleUmgebung, jeUmgebung } from '../src/kern/umgebung';
import { LOKAL_NAME, ORT, ORT_TEXTE, SPEICHER_ORT } from '../src/texte/orte';
import { T } from '../src/texte/huelle';
import { ABLAGE_TEXTE, ANBINDUNG_TEXTE, DOKUMENT_MELDUNGEN, fehlerMeldung, ZU_GROSS_TEXTE } from '../src/texte/kern';
import { TAURI_TEXTE } from '../src/texte/tauri';
import * as editorBasis from '../src/texte/editor-basis';
import * as editorBloecke from '../src/texte/editor-bloecke';
import * as editorMedien from '../src/texte/editor-medien';
import * as editorMenues from '../src/texte/editor-menues';
import * as werkstatt from '../src/texte/formel-werkstatt';

/** Alle Zeichenketten eines Textbaums; Funktionen werden mit Platzhaltern aufgerufen. */
function zeichenketten(wert: unknown, aus: string[] = []): string[] {
  if (typeof wert === 'string') aus.push(wert);
  else if (typeof wert === 'function') {
    try {
      const args = Array.from({ length: wert.length }, () => 'X');
      zeichenketten(wert(...args), aus);
    } catch {
      /* Platzhalter passt nicht: dieser Text bleibt außen vor */
    }
  } else if (wert && typeof wert === 'object') for (const w of Object.values(wert)) zeichenketten(w, aus);
  return aus;
}

const ARTEN = ['nicht_gefunden', 'keine_berechtigung', 'konflikt', 'existiert_schon', 'ablage_voll', 'zu_gross', 'ungueltiger_name', 'abgebrochen', 'bereich_weg', 'unbekannt'] as const;
const SICHTBAR = zeichenketten([T, ABLAGE_TEXTE, ANBINDUNG_TEXTE, DOKUMENT_MELDUNGEN, TAURI_TEXTE, editorBasis, editorBloecke, editorMedien, editorMenues, werkstatt, ZU_GROSS_TEXTE, ARTEN.map((a) => fehlerMeldung(a))]);

/** Wendungen, die den Ort verschleiern ("Gerät" als Rechner oder Browser, "lokal" als Ort). */
const VERSCHLEIERT = [/diese[mns]? Gerät/i, /auf dem Gerät/i, /aufs Gerät/i, /im Gerät/i, /\blokal(e[nmrs]?)?\b/];

/** Das Handbuch des Betriebs gibt es nur im Repo des Hauses, nicht im öffentlichen. */
const HANDBUCH = existsSync('docs/handbuch.md') ? ['docs/handbuch.md'] : [];

describe('Ort beim Namen: Plattform', () => {
  it('der Speicher heißt im Browser "Dieser Browser", in der App "Dieser Rechner"', () => {
    expect(ORT_TEXTE.browser.name).toBe('Dieser Browser');
    expect(ORT_TEXTE.tauri.name).toBe('Dieser Rechner');
    expect(ORT_TEXTE.browser.hier).toBe('in diesem Browser');
    expect(ORT_TEXTE.tauri.hier).toBe('auf diesem Rechner');
    expect(ORT_TEXTE.tauri.allesBleibt).toBe('Deine Texte liegen auf diesem Rechner. Ein Konto oder Server brauchst du nicht.');
    expect(SPEICHER_ORT).toEqual({ lokal: 'Nur hier', zentral: 'Auf allen Geräten' });
  });

  it('die Texte nehmen die Plattform, auf der MarkdownCraft läuft (in den Tests: Browser)', () => {
    expect(ermittleUmgebung()).toBe('browser');
    expect(jeUmgebung({ browser: 1, tauri: 2 })).toBe(1);
    expect(jeUmgebung({ browser: 1, tauri: 2 }, 'tauri')).toBe(2);
    expect(ORT).toBe(ORT_TEXTE.browser);
    expect(ABLAGE_TEXTE.lokalName).toBe(LOKAL_NAME);
    expect(LOKAL_NAME).toBe(ORT.name);
    expect(ABLAGE_TEXTE.lokalOrt).toBe(SPEICHER_ORT.lokal);
    expect(T.app.lokal).toBe(ORT.allesBleibt);
    expect(T.speicher.getrennt).toBe('Nicht erreichbar, deine Änderungen sind in diesem Browser gesichert');
    expect(T.speichern.wartetTitel).toContain('Deine Änderungen sind in diesem Browser gesichert');
    expect(fehlerMeldung('bereich_weg')).toContain('Deine Änderung bleibt in diesem Browser gesichert');
  });

  it('Ordner und Dateien liegen auf dem Rechner, Cloud und NAS auf allen Geräten', () => {
    expect(T.speichern.orte.ordner).toBe('Ordner auf dem Rechner');
    expect(T.speichern.alsDatei).toBe('Als Datei auf dem Rechner');
    expect(T.speichern.inOrdner).toBe('In einen Ordner auf dem Rechner');
    expect(T.einzel.alsDateiText).toBe('Neue Datei auf diesem Rechner');
    expect(T.speichern.zentralText).toBe('Über den Sync-Dienst, auf allen Geräten');
    expect(T.einstellungen.ablageZentral('Cloud')).toBe('Cloud, auf allen Geräten');
  });
});

describe('Ort beim Namen: kein "dieses Gerät" mehr', () => {
  it('in keinem sichtbaren Text der App', () => {
    expect(SICHTBAR.length).toBeGreaterThan(800); // alle Textdateien, nicht nur ein Teil
    const treffer = SICHTBAR.filter((s) => VERSCHLEIERT.some((m) => m.test(s)));
    expect(treffer).toEqual([]);
  });

  it('"Gerät" nur, wo ein Gerät gemeint ist', () => {
    // "unter Geräte" ist die Seite Geräte der Cloud, dort entsteht der Code.
    const erlaubt = [/allen Geräten/, /anderen Gerät/, /Gerätename/, /Gerät "?X/, /das Gerät ist getrennt/, /Trenn das Gerät/, /unter Geräte\b/];
    const uebrig = SICHTBAR.filter((s) => /gerät/i.test(s) && !erlaubt.some((m) => m.test(s)));
    expect(uebrig).toEqual([]);
  });

  it('in keiner Seite der Hilfe und nicht im Handbuch', () => {
    const ordner = 'src/inhalte/hilfe';
    const dateien = [...readdirSync(ordner).filter((d) => d.endsWith('.md')).map((d) => join(ordner, d)), ...HANDBUCH];
    const treffer = dateien.flatMap((d) =>
      readFileSync(d, 'utf-8')
        .split('\n')
        .filter((z) => /diese[mns]? Gerät|auf dem Gerät|aufs Gerät|im Gerät/i.test(z) || /nur lokal|lokale[nr]? (Ordner|Speicher)/.test(z))
        .map((z) => `${d}: ${z}`),
    );
    expect(treffer).toEqual([]);
  });
});

describe('Der Speicher heißt beim Namen, nie "Lokal"', () => {
  it('in keinem sichtbaren Text der App', () => {
    expect(SICHTBAR.filter((s) => /\bLokal\b/.test(s))).toEqual([]);
  });

  it('in keiner Seite der Hilfe und nicht im Handbuch', () => {
    const ordner = 'src/inhalte/hilfe';
    const dateien = [...readdirSync(ordner).filter((d) => d.endsWith('.md')).map((d) => join(ordner, d)), ...HANDBUCH];
    const treffer = dateien.flatMap((d) =>
      readFileSync(d, 'utf-8')
        .split('\n')
        .filter((z) => /\bLokal\b/.test(z))
        .map((z) => `${d}: ${z}`),
    );
    expect(treffer).toEqual([]);
  });
});

describe('Info in den Einstellungen', () => {
  it('nennt den Speicherort nur für einen offenen Bereich und behauptet nie "ohne Server"', () => {
    const dialog = readFileSync('src/oberflaeche/dialoge/Einstellungen.svelte', 'utf-8');
    expect(dialog).toContain('const art = arbeitsbereich.zustand.bereich?.art;');
    expect(dialog).not.toContain('?? ablage.art');
    expect(dialog).toContain('{#if ablageOrt}');
    expect(T.einstellungen.infoText).not.toMatch(/ohne Server/);
  });
});
