/**
 * Rechte der Befehle: Jeder Befehl, den die Oberfläche aufruft, muss in Rust angemeldet, im Manifest
 * (`build.rs`) genannt und in den Rechten des Hauptfensters (`capabilities/main.json`) erlaubt sein. Fehlt etwa
 * `allow-beenden-angenommen`, lehnt Tauri den Aufruf ab, und die App beendete nach der Frist ohne Sichern. Dazu müssen
 * Ereignis und Menüpunkt des Beendens auf beiden Seiten gleich heißen.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BEENDEN_EREIGNIS, BEENDEN_MENUEPUNKT } from '../src/oberflaeche/tauri/beenden';

// Wie die übrigen Prüfungen: Pfade vom Projektordner aus, in dem vitest läuft.
const lesen = (pfad: string) => readFileSync(pfad, 'utf-8');

/** Befehle in `generate_handler![...]` von `lib.rs`. */
function angemeldet(): string[] {
  const liste = /generate_handler!\[([\s\S]*?)\]/.exec(lesen('src-tauri/src/lib.rs'))?.[1] ?? '';
  return [...liste.matchAll(/befehle::(\w+)/g)].map((m) => m[1]);
}

/** Befehle in `BEFEHLE` von `build.rs`. */
function imManifest(): string[] {
  const liste = /const BEFEHLE[^=]*=\s*&\[([\s\S]*?)\];/.exec(lesen('src-tauri/build.rs'))?.[1] ?? '';
  return [...liste.matchAll(/"(\w+)"/g)].map((m) => m[1]);
}

function erlaubt(): string[] {
  return (JSON.parse(lesen('src-tauri/capabilities/main.json')) as { permissions: (string | { identifier: string })[] }).permissions
    .map((r) => (typeof r === 'string' ? r : r.identifier));
}

function dateien(ordner: string): string[] {
  return readdirSync(ordner).flatMap((name) => {
    const pfad = join(ordner, name);
    if (statSync(pfad).isDirectory()) return dateien(pfad);
    return /\.(ts|svelte)$/.test(name) ? [pfad] : [];
  });
}

/** Befehle, die die Oberfläche aufruft: `aufrufen('x')`, `befehl('x')`, `invoke('x')`, auch `aufrufen(a ? 'x' : 'y')`. */
function aufgerufen(): string[] {
  const namen = new Set<string>();
  for (const datei of dateien('src')) {
    const text = lesen(datei);
    for (const m of text.matchAll(/\b(?:aufrufen|befehl|invoke)(?:<[^>()]*>)?\(\s*([^,)]+)/g)) {
      for (const n of m[1].matchAll(/'([a-z]+(?:_[a-z]+)+)'/g)) namen.add(n[1]);
    }
  }
  return [...namen].sort();
}

const recht = (befehl: string) => `allow-${befehl.replaceAll('_', '-')}`;

describe('Rechte der Befehle', () => {
  it('findet die Aufrufe der Oberfläche, auch die Antworten aufs Beenden', () => {
    expect(aufgerufen()).toEqual(expect.arrayContaining(['beenden_angenommen', 'beenden_bereit', 'beenden_abgelehnt', 'app_neustart', 'bereich_lesen']));
  });

  it('jeder Befehl, den die Oberfläche aufruft, ist in Rust angemeldet', () => {
    expect(aufgerufen().filter((b) => !angemeldet().includes(b))).toEqual([]);
  });

  it('jeder angemeldete Befehl steht im Manifest und ist dem Hauptfenster erlaubt', () => {
    const manifest = imManifest();
    const rechte = erlaubt();
    expect(angemeldet().length).toBeGreaterThan(40);
    expect(angemeldet().filter((b) => !manifest.includes(b))).toEqual([]);
    expect(angemeldet().filter((b) => !rechte.includes(recht(b)))).toEqual([]);
  });

  it('kein Recht ohne Befehl', () => {
    const befehle = new Set(angemeldet().map(recht));
    expect(erlaubt().filter((r) => r.startsWith('allow-') && !befehle.has(r))).toEqual([]);
  });

  it('Ereignis und Menüpunkt des Beendens heißen auf beiden Seiten gleich', () => {
    const rust = lesen('src-tauri/src/beenden.rs');
    expect(rust).toContain(`pub const EREIGNIS_BEENDEN: &str = "${BEENDEN_EREIGNIS}";`);
    expect(rust).toContain(`pub const MENUEPUNKT_BEENDEN: &str = "${BEENDEN_MENUEPUNKT}";`);
  });
});
