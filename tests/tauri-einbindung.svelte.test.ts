/**
 * Einbindung der App: Einbettungen eingerichteter Anbindungen (Meldung an die Rust-Seite, Neustart-Hinweis),
 * mitgelieferte Zeichnungs-Anwendung unter eigenem Schema und die Sicherheitsregeln aus `tauri.conf.json`.
 */
import { readFileSync } from 'node:fs';
import { flushSync } from 'svelte';
import { describe, expect, it } from 'vitest';
import { gut } from '../src/ablage/schnittstelle';
import { TauriAblage, type TauriAufrufe } from '../src/ablage/tauri';
import type { AnbindungZustand, DienstZustand } from '../src/kern/anbindungen.svelte';
import { einbettHerkuenfte, einbettungen, einbettungenBeobachten } from '../src/oberflaeche/tauri/einbettungen.svelte';
import { mitgelieferteZeichnung, ZEICHNUNG_SCHEMA } from '../src/oberflaeche/tauri/zeichnung';
import { befundLampe, codeNormal, codeVollstaendig, herkunftVon, kartenLampe, kartenZustand, pruefBefund } from '../src/oberflaeche/tauri/sync';
import type { ZugangStand } from '../src/oberflaeche/tauri/zugang.svelte';
import { ZEICHNUNG_ORDNER } from '../src/integration/zeichnung/ort';

function anbindung(id: string, adresse: string, eingerichtet = true, extern = false): AnbindungZustand {
  return { id, name: id, eingerichtet, erreichbar: true, bereit: true, adresse, letztePruefung: null, meldung: '', extern, karten: null };
}

const konfiguration = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf-8')) as {
  app: { security: { csp: string } };
  bundle: { resources: Record<string, string> };
};

function quellen(csp: string, name: string): string[] {
  const anweisung = csp.split(';').map((a) => a.trim().split(/\s+/)).find((a) => a[0] === name);
  return anweisung ? anweisung.slice(1) : [];
}

describe('Einbettungen eingerichteter Anbindungen', () => {
  it('nimmt nur eingerichtete Anbindungen mit vollständiger Adresse, als Herkunft und ohne Doppel', () => {
    expect(
      einbettHerkuenfte([
        anbindung('filme', 'https://filme.test/start?x=1'),
        anbindung('filme2', 'https://filme.test/andere'),
        anbindung('radio', 'http://radio.test:8080'),
        anbindung('aus', 'https://aus.test', false),
        anbindung('code', ''),
        anbindung('kaputt', 'kein-link'),
        anbindung('skript', 'javascript:alert(1)'),
        // Außerhalb des Heimnetzes spricht nur der Sync-Dienst: nie eingebettet
        anbindung('karte', 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', true, true),
      ]),
    ).toEqual(['http://radio.test:8080', 'https://filme.test']);
  });

  it('meldet erst verbunden und nur bei geänderter Liste; der Stand zeigt den nötigen Neustart', async () => {
    const gemeldet: string[][] = [];
    const quelle = $state<{ dienst: DienstZustand; liste: AnbindungZustand[] }>({ dienst: 'unbekannt', liste: [anbindung('filme', 'https://filme.test')] });
    const abmelden = einbettungenBeobachten(
      { einbettungenMelden: async (h) => (gemeldet.push(h), gut({ neustartNoetig: h.includes('https://neu.test') })) },
      quelle,
    );
    flushSync();
    expect(gemeldet).toEqual([]);
    quelle.dienst = 'verbunden';
    flushSync();
    quelle.liste = [anbindung('filme', 'https://filme.test/anders')];
    flushSync();
    expect(gemeldet).toEqual([['https://filme.test']]);
    quelle.liste = [...quelle.liste, anbindung('neu', 'https://neu.test')];
    flushSync();
    await new Promise((fertig) => setTimeout(fertig, 0));
    expect(gemeldet.at(-1)).toEqual(['https://filme.test', 'https://neu.test']);
    expect(einbettungen.neustartNoetig).toBe(true);
    quelle.dienst = 'getrennt';
    quelle.liste = [];
    flushSync();
    expect(gemeldet).toHaveLength(2);
    abmelden();
  });

  it('ruft den Befehl der Rust-Seite mit der Liste auf', async () => {
    const aufrufe: { befehl: string; argumente?: unknown }[] = [];
    const attrappe: TauriAufrufe = {
      aufrufen: async <T,>(befehl: string, argumente?: unknown) => (aufrufe.push({ befehl, argumente }), { neustartNoetig: false } as T),
      hoeren: async () => () => undefined,
      dateiAdresse: (p) => p,
    };
    const r = await new TauriAblage(attrappe).einbettungenMelden(['https://filme.test']);
    expect(r).toEqual({ ok: true, wert: { neustartNoetig: false } });
    expect(aufrufe).toEqual([{ befehl: 'einbettungen_melden', argumente: { herkuenfte: ['https://filme.test'] } }]);
  });
});

describe('Mitgelieferte Zeichnungs-Anwendung', () => {
  it('hat in der App eine feste Adresse unter dem eigenen Schema, im Browser keine', () => {
    const umwandeln = (pfad: string, schema?: string) => `${schema}://localhost/${pfad}`;
    expect(mitgelieferteZeichnung('tauri', umwandeln)).toBe('zeichnung://localhost/');
    expect(mitgelieferteZeichnung('tauri', (p, s) => `http://${s}.localhost/${p}`)).toBe('http://zeichnung.localhost/');
    expect(mitgelieferteZeichnung('browser', umwandeln)).toBeNull();
  });

  it('Schema, Ordner der Ressource und Quelle im Repository passen zusammen', () => {
    const rust = readFileSync('src-tauri/src/zeichnung.rs', 'utf-8');
    expect(rust).toContain(`pub const SCHEMA: &str = "${ZEICHNUNG_SCHEMA}";`);
    expect(rust).toContain(`pub const ORDNER: &str = "${ZEICHNUNG_ORDNER}";`);
    expect(konfiguration.bundle.resources[`../vendor/${ZEICHNUNG_ORDNER}/`]).toBe(`${ZEICHNUNG_ORDNER}/`);
  });
});

describe('Sicherheitsregeln der App', () => {
  const csp = konfiguration.app.security.csp;

  it('Bilder und Medien per https, eingebettete Seiten und Verbindungen nur aus eigenen Quellen', () => {
    expect(quellen(csp, 'img-src')).toContain('https:');
    expect(quellen(csp, 'media-src')).toContain('https:');
    expect(quellen(csp, 'frame-src')).toEqual(expect.arrayContaining(["'self'", 'asset:']));
    for (const name of ['frame-src', 'connect-src', 'script-src', 'default-src']) {
      expect(quellen(csp, name).filter((q) => ['https:', 'http:', '*'].includes(q))).toEqual([]);
    }
  });

  it('die Vorbelegung ist ein eigener Ordner der Ressourcen, die Datei selbst steht nicht im Repository', () => {
    expect(konfiguration.bundle.resources['vorbelegung/']).toBe('vorbelegung/');
    const ignoriert = readFileSync('src-tauri/.gitignore', 'utf-8');
    expect(ignoriert).toContain('/vorbelegung/');
  });
});

describe('Karte Cloud', () => {
  it('Prüfen erkennt vertauschte Adressen in beiden Feldern', () => {
    expect(pruefBefund('syncDienst', 'sync_dienst')).toBe('passt');
    expect(pruefBefund('syncDienst', 'verbinden')).toBe('verbinden');
    expect(pruefBefund('syncDienst', 'cloud')).toBe('vertauscht');
    expect(pruefBefund('cloud', 'cloud')).toBe('passt');
    expect(pruefBefund('cloud', 'verbinden')).toBe('vertauscht');
    expect(pruefBefund('cloud', 'sync_dienst')).toBe('vertauscht');
    expect(pruefBefund('cloud', 'fremd')).toBe('fremd');
    expect(pruefBefund('syncDienst', 'nicht_erreichbar')).toBe('nicht');
    expect(['passt', 'verbinden', 'vertauscht', 'fremd', 'nicht'].map((b) => befundLampe(b as never))).toEqual(['gruen', 'gelb', 'rot', 'rot', 'rot']);
  });

  it('der Kopf zeigt verbunden, nicht erreichbar, neu verbinden oder nicht verbunden', () => {
    const stand = (teil: Partial<ZugangStand>): ZugangStand => ({ verfuegbar: true, noetig: false, ungueltig: false, rechner: '', vertrauen: { quelle: 'system', unlesbar: false }, ...teil });
    expect(kartenZustand(stand({ konto: 'anna' }), 'verbunden')).toBe('verbunden');
    expect(kartenZustand(stand({ konto: 'anna' }), 'unbekannt')).toBe('verbunden');
    expect(kartenZustand(stand({ konto: 'anna' }), 'getrennt')).toBe('getrennt');
    expect(kartenZustand(stand({ noetig: true, ungueltig: true }), 'getrennt')).toBe('neu');
    expect(kartenZustand(stand({ noetig: true }), 'getrennt'), 'nie verbunden: kein "neu verbinden"').toBe('aus');
    expect(kartenZustand(stand({}), 'verbunden')).toBe('aus');
    expect(kartenZustand(null, 'unbekannt')).toBe('aus');
    expect(['verbunden', 'getrennt', 'neu', 'aus'].map((z) => kartenLampe(z as never))).toEqual(['gruen', 'rot', 'gelb', 'grau']);
  });

  it('der Code wird wie in der Cloud gelesen: acht Zeichen, Leerzeichen und Striche egal', () => {
    expect(codeNormal(' abcd efgh ')).toBe('ABCDEFGH');
    expect(codeNormal('ABCD-EFGH')).toBe('ABCDEFGH');
    expect(codeVollstaendig('abcd efgh')).toBe(true);
    expect(codeVollstaendig('ABCDEFG')).toBe(false);
    expect(codeVollstaendig('ABCDEFGHI')).toBe(false);
  });

  it('Herkunft einer gespeicherten Adresse wirft nie, auch bei relativer Vorbelegung', () => {
    expect(herkunftVon('https://markdowncraft.example/api/v1')).toBe('https://markdowncraft.example');
    expect(herkunftVon('/')).toBeUndefined();
    expect(herkunftVon('ftp://x')).toBeUndefined();
    expect(herkunftVon(undefined)).toBeUndefined();
  });
});
