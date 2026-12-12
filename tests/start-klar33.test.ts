/**
 * ein Papierkorb je Speicher auf der Startseite (unter Lokal mit den Gruppen "Bereiche" und "Dokumente"),
 * Reiter der Einstellungen am Telefon nur als Symbole mit Überschrift, Tasten der Bereichszeilen mit der Maus erst beim
 * Überfahren oder bei Fokus.
 */
import { readFileSync } from 'node:fs';
import { compile } from 'svelte/compiler';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync, mount, unmount } from 'svelte';
import PapierkorbBlock from '../src/oberflaeche/start/PapierkorbBlock.svelte';
import { papierkorbAnzahl, papierkorbGruppen, type PapierkorbGruppe } from '../src/oberflaeche/start/papierkorb';
import { T } from '../src/texte/huelle';

const P = T.bereichPapierkorb;
const quelle = (pfad: string) => readFileSync(`src/oberflaeche/${pfad}`, 'utf-8');

function gruppe(id: string, titel: string | undefined, namen: string[], extra: Partial<PapierkorbGruppe> = {}): PapierkorbGruppe {
  return {
    id,
    titel,
    zeilen: namen.map((n) => ({ id: `${id}-${n}`, name: n, angabe: '1 KB' })),
    gesperrt: false,
    wiederherstellenText: P.wiederherstellen,
    onwiederherstellen: () => undefined,
    ...extra,
  };
}

/** Regeln innerhalb eines `@media <bedingung> { ... }` (eine Ebene tief). */
/** Gewicht (Spezifität) eines einfachen Selektors: Kennungen, Klassen/Attribute/Pseudoklassen, Elemente; :where() zählt nicht. */
function gewicht(selektor: string): [number, number, number] {
  const ohne = selektor.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, '');
  const ids = (ohne.match(/#[\w-]+/g) ?? []).length;
  const klassen = (ohne.match(/\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+/g) ?? []).length;
  const elemente = (ohne.replace(/#[\w-]+|\.[\w-]+|\[[^\]]*\]|::?[\w-]+(\([^)]*\))?/g, ' ').match(/[a-z][\w-]*/gi) ?? []).length;
  return [ids, klassen, elemente];
}
const vergleich = (a: number[], b: number[]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

function medienRegeln(css: string, bedingung: string): string {
  const teile: string[] = [];
  for (let start = css.indexOf(`@media ${bedingung} {`); start >= 0; start = css.indexOf(`@media ${bedingung} {`, start + 1)) {
    let tiefe = 1;
    let i = start + `@media ${bedingung} {`.length;
    const anfang = i;
    for (; i < css.length && tiefe > 0; i++) {
      if (css[i] === '{') tiefe++;
      else if (css[i] === '}') tiefe--;
    }
    teile.push(css.slice(anfang, i - 1));
  }
  return teile.join('\n');
}

let ziel: HTMLElement | null = null;
let komponente: ReturnType<typeof mount> | null = null;

function zeigen(gruppen: PapierkorbGruppe[]): HTMLElement {
  ziel = document.createElement('div');
  document.body.append(ziel);
  komponente = mount(PapierkorbBlock, { target: ziel, props: { titel: P.papierkorb, gruppen } });
  flushSync();
  return ziel;
}

afterEach(() => {
  if (komponente) unmount(komponente);
  ziel?.remove();
  komponente = null;
  ziel = null;
});

describe('Ein Papierkorb je Speicher (Logik)', () => {
  it('nur Gruppen mit Inhalt, in der gegebenen Reihenfolge; die Zahl zählt alle Einträge', () => {
    const gruppen = [gruppe('bereiche', 'Bereiche', []), gruppe('dokumente', 'Dokumente', ['a.md', 'b.md'])];
    expect(papierkorbGruppen(gruppen).map((g) => g.id)).toEqual(['dokumente']);
    expect(papierkorbAnzahl(papierkorbGruppen(gruppen))).toBe(2);
    expect(papierkorbGruppen([gruppe('bereiche', undefined, [])])).toEqual([]);
  });
});

describe('Ein Papierkorb je Speicher (Anzeige)', () => {
  it('Lokal: ein Block "Papierkorb (n)" mit den Gruppen Bereiche und Dokumente, je eigenes Leeren', () => {
    const geleert: string[] = [];
    const zurueck: string[] = [];
    const el = zeigen([
      gruppe('bereiche', P.gruppen.bereiche, ['Notizen'], {
        leerenText: P.leeren,
        onleeren: () => geleert.push('bereiche'),
        onwiederherstellen: (id) => zurueck.push(id),
      }),
      gruppe('dokumente', P.gruppen.dokumente, ['a.md', 'b.md'], {
        wiederherstellenText: T.imBrowser.wiederherstellen,
        leerenText: T.imBrowser.leeren,
        onleeren: () => geleert.push('dokumente'),
      }),
    ]);
    const schalter = el.querySelector<HTMLButtonElement>('.korb-schalter');
    expect(schalter?.textContent?.trim()).toBe('Papierkorb (3)');
    expect(schalter?.getAttribute('aria-expanded')).toBe('false');
    schalter?.click();
    flushSync();
    expect([...el.querySelectorAll('.gruppen-titel')].map((h) => h.textContent)).toEqual(['Bereiche', 'Dokumente']);
    expect(el.querySelectorAll('li')).toHaveLength(3);
    const leeren = [...el.querySelectorAll<HTMLButtonElement>('.gruppe > button.weg')];
    expect(leeren.map((b) => b.getAttribute('aria-label'))).toEqual([`${P.leeren}: Bereiche`, `${T.imBrowser.leeren}: Dokumente`]);
    leeren[1].click();
    el.querySelector<HTMLButtonElement>('[aria-label="Wiederherstellen: Notizen"]')?.click();
    expect(geleert).toEqual(['dokumente']);
    expect(zurueck).toEqual(['bereiche-Notizen']);
  });

  it('eine leere Gruppe fehlt ganz, ein leerer Papierkorb zeigt nichts', () => {
    const el = zeigen([gruppe('bereiche', P.gruppen.bereiche, []), gruppe('dokumente', P.gruppen.dokumente, ['a.md'])]);
    el.querySelector<HTMLButtonElement>('.korb-schalter')?.click();
    flushSync();
    expect([...el.querySelectorAll('.gruppen-titel')].map((h) => h.textContent)).toEqual(['Dokumente']);
    unmount(komponente!);
    komponente = null;
    const leer = zeigen([gruppe('bereiche', P.gruppen.bereiche, []), gruppe('dokumente', P.gruppen.dokumente, [])]);
    expect(leer.querySelector('.korb-schalter')).toBeNull();
  });

  it('andere Speicher: eine Gruppe nur mit Bereichen, ohne Unterüberschrift und ohne Leeren', () => {
    const el = zeigen([gruppe('bereiche', undefined, ['Notizen', 'Projekt'], { gesperrt: true })]);
    el.querySelector<HTMLButtonElement>('.korb-schalter')?.click();
    flushSync();
    expect(el.querySelector('.gruppen-titel')).toBeNull();
    expect(el.querySelector('.gruppe > button.weg')).toBeNull();
    expect([...el.querySelectorAll<HTMLButtonElement>('li button')].every((b) => b.disabled)).toBe(true);
  });

  it('die Startseite hat je Speicher genau einen Papierkorb, die Liste "Im Browser" keinen eigenen', () => {
    const start = quelle('start/Startseite.svelte');
    expect(start.match(/<PapierkorbBlock /g)).toHaveLength(1);
    // Eine Liste je Speicher: keine eigene Liste "Im Browser" mehr.
    expect(start.match(/<StartListe /g)).toHaveLength(1);
    expect(start).not.toContain('imBrowser.liste.length > 0');
    expect(start).toContain('T.bereichPapierkorb.gruppen.bereiche');
    expect(start).toContain('T.bereichPapierkorb.gruppen.dokumente');
    expect(start).toContain('papierkorbLeeren(sp, korb)');
    expect(start).toContain('imBrowser.leeren()');
    expect('papierkorb' in T.imBrowser).toBe(false);
  });
});

describe('Einstellungen am Telefon', () => {
  const dialog = quelle('dialoge/Einstellungen.svelte');
  const schmal = medienRegeln(dialog, '(max-width: 48rem)');

  it('Reiter tragen ihren Namen als aria-label und title, der offene Reiter steht als Überschrift', () => {
    expect(dialog).toContain('aria-label={tabTitel(t.id)}');
    expect(dialog).toContain('title={tabTitel(t.id)}');
    expect(dialog).toContain('<h3 class="reiter-titel">{tabTitel(aktiv)}</h3>');
    expect(dialog).toMatch(/\.reiter-titel \{ display: none; \}/);
    expect(schmal).toMatch(/\.reiter-titel \{ display: block;/);
  });

  it('schmal nur Symbole, alle acht gleich breit in einer Reihe, ohne Lücken und ohne Überstand', () => {
    expect(schmal).toMatch(/\.tab-name \{ display: none; \}/);
    expect(schmal).toMatch(/\.tab \{ flex: 1 1 0; [^}]*min-width: 0; min-height: 44px/);
    expect(schmal).toMatch(/gap: 0;/);
    // Die Reihe nutzt den Rand des Dialogs mit; es bleibt nur der Rand des Hintergrunds (0,5 rem je Seite).
    // Gemessen im Prüfbrowser: bei 375 px je 45 px, bei 360 px je 43 px, nichts rollt.
    expect(schmal).toContain('margin: 0 calc(-1 * var(--kt-abstand-5))');
    const verfuegbar = 390 - 2 * 0.5 * 26 - 2;
    expect(verfuegbar / 8).toBeGreaterThanOrEqual(44);
  });
});

describe('Tasten der Bereichszeilen', () => {
  // Seit stehen die Zeilen in der Liste je Speicher, ihre Handlungen im beschrifteten Menü "Mehr".
  const start = quelle('start/StartListe.svelte');
  const maus = medienRegeln(start, '(hover: hover) and (pointer: fine)');

  it('eine beschriftete Taste "Mehr" je Zeile, ohne eigene Regel für Nebenwerkzeuge', () => {
    expect(start.match(/<span class="tasten">/g)).toHaveLength(1);
    expect(start).toContain('<span>{T.start.mehr}</span>');
    const zeilen = start.slice(start.indexOf('<ul class="bereiche">'), start.indexOf('</ul>'));
    expect(zeilen).not.toContain('kt-nebenwerkzeug');
    expect(zeilen).not.toContain('kt-symbolknopf');
  });

  it('mit der Maus erst beim Überfahren oder bei Fokus, über dem Zeilenende (nichts verschiebt sich)', () => {
    expect(maus).toMatch(/\.tasten \{[^}]*position: absolute;[^}]*opacity: 0;/);
    expect(maus).toContain(".zeile:hover .tasten, .zeile:focus-within .tasten, .tasten:has([aria-expanded='true']) { opacity: 1; }");
    expect(maus).toContain("[data-dichte='dicht']");
    // Ohne diese Bedingung (Finger) gilt nur die Grundregel: immer sichtbar, im Fluss, in der Spalte "Mehr".
    expect(start).toMatch(/\n {2}\.tasten \{ display: flex; grid-column: mehr;/);
  });

  it('unter den Tasten scheint nichts angeschnitten durch, die Tasten bleiben in der Zeile', () => {
    expect(maus).toMatch(/html:not\(\[data-dichte='dicht'\]\)\)? ?\.zeile:is\(:hover, :focus-within\):has\(\.tasten > \*\) \.fortsetzen :is\(\.art, \.wann\) \{\s*visibility: hidden;/);
    expect(maus).toMatch(/background: linear-gradient\(to right, transparent, var\(--tasten-flaeche\)/);
    expect(maus).toContain('.fortsetzen:focus-visible + .tasten { --tasten-flaeche: var(--kt-flaeche-aktiv); }');
    expect(maus).toContain('.bereiche .tasten .mehr { max-height: 100%; }');
  });

  it('wird es eng, behält der Name einen Mindestplatz und der Ort kürzt, statt unter die Tasten zu laufen', () => {
    // Seit eine Tabelle: Der Mindestplatz steht an der Spalte des Namens; Ort und Zeit ragen nie über den
    // Speicher, sie kürzen mit Auslassung.
    // Die Zeit hat eine eigene Spalte und wächst vor Name und Ort; in deren Spalte bekommt der Ort, was er braucht,
    // solange dem Namen sein Mindestplatz bleibt.
    expect(start).toContain('[name-start] minmax(min(var(--start-name-min), var(--start-name-anteil)), 1fr)');
    expect(start).toContain('[name-end zeit-start] minmax(0, max-content)');
    expect(start).toContain('grid-template-columns: minmax(0, 1fr) fit-content(calc(100% - var(--start-name-min)));');
    expect(start).toMatch(/\n {2}\.art, \.wann \{[^}]*min-width: 0;[^}]*max-width: 100%;[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;/);
  });

  it('die Zeit steht kurz in der Zeile, voll im Titel und im Namen der Zeile für den Bildschirmleser', () => {
    expect(start).toContain('<span class="wann" title={zeitTitel(e)}>{zeitKurz(e)}</span>');
    expect(start).toContain('<button class="fortsetzen" disabled={beschaeftigt} aria-label={zeilenName(e)} ');
    expect(start).toContain("return [e.name, angabe(e), zeitTitel(e)].filter(Boolean).join(', ');");
    // Kein Titel an der Taste (er käme als Beschreibung doppelt), kein absolut gesetzter Text in der Zeile.
    expect(start).not.toMatch(/<button class="fortsetzen"[^>]*title=/);
    expect(start).not.toContain('kt-unsichtbar');
  });
});

describe('Maße der Fluchten an einer Stelle', () => {
  const seite = quelle('start/Startseite.svelte');
  const liste = quelle('start/StartListe.svelte');
  const korb = quelle('start/PapierkorbBlock.svelte');

  it('die Taste ganz rechts ist einmal beschrieben und in Liste und Papierkorb dieselbe', () => {
    expect(seite).toContain(':where(.speicher) :global(.kt-knopf.start-randtaste) { font-size: 0.8rem; padding: 0 var(--start-rand) 0 var(--kt-abstand-2); border-inline-width: 0; }');
    for (const q of [liste, korb]) {
      expect(q).toContain('start-randtaste');
      expect(q).not.toContain('border-inline-width');
    }
  });

  it('Mindestplatz und Umbruchbreite sind benannte Maße, Namensfeld und Titel folgen der Textachse ohne Ausnahme', () => {
    expect(seite).toContain('--start-name-min: 6em;');
    expect(seite).toContain('--start-name-anteil: 40%;');
    expect(seite).toContain('--start-umbruch: 8rem;');
    expect(`${liste}${korb}`).not.toMatch(/[^.\d](6em|40%|8rem)/);
    expect(korb).toContain('flex: 1 1 var(--start-umbruch);');
    expect(seite).toContain('.namenszeile { display: flex; flex-wrap: wrap; gap: var(--kt-abstand-2); padding-left: var(--start-textachse); }');
    expect(seite).not.toMatch(/\.neu-bereich \.gruppe-titel \{[^}]*padding-left/);
  });

  it('je Zustand wirkt eine Regel eindeutig: Grundregel über dem Knopf, Regeln der Maus über der Grundregel', () => {
    // Übersetzt, wie im Browser: Svelte hängt die Bereichsklasse an, teils in :where() ohne Gewicht.
    const css = (datei: string) => (compile(quelle(datei), { filename: datei, css: 'external' }).css?.code ?? '').replace(/\/\*[\s\S]*?\*\//g, '');
    const grund = /([^{}]*\.start-randtaste)\s*\{/.exec(css('start/Startseite.svelte'))?.[1].trim() ?? '';
    const maus = medienRegeln(css('start/StartListe.svelte'), '(hover: hover) and (pointer: fine)');
    const mausMehr = [...maus.matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(',')).map((x) => x.trim()).filter((x) => /\.mehr\b/.test(x));
    expect(grund).not.toBe('');
    expect(mausMehr.length).toBeGreaterThan(0);
    expect(vergleich(gewicht(grund), gewicht('.kt-knopf'))).toBeGreaterThan(0);
    expect(vergleich(gewicht(grund), gewicht('.kt-knopf.flach'))).toBeGreaterThanOrEqual(0);
    for (const x of mausMehr) expect(vergleich(gewicht(x), gewicht(grund)), x).toBeGreaterThan(0);
  });

  it('ein langer Name des Speichers bricht um', () => {
    expect(seite).toMatch(/\n {2}\.text \{[^}]*min-width: 0;[^}]*overflow-wrap: anywhere;/);
  });
});

describe('Darstellung am Telefon mit größter Schrift', () => {
  it('Wahlreihen und Schriftgröße brechen um, der Regler der Leistenbreite gibt nach', () => {
    const wahl = quelle('leiste/DarstellungsWahl.svelte');
    expect(wahl).toMatch(/\.voll \{ display: flex; flex-wrap: wrap; width: 100%; \}/);
    expect(wahl).toMatch(/\.groesse \{\s*display: flex;\s*flex-wrap: wrap;/);
    const dialog = quelle('dialoge/Einstellungen.svelte');
    expect(dialog).toMatch(/\.zahl input\[type='range'\] \{ flex: 0 1 9rem; width: 9rem; min-width: 0;/);
    expect(dialog).toMatch(/\.zahl \{[^}]*max-width: 100%;/);
  });
});
