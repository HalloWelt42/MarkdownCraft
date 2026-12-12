/**
 * Druckansicht (Stufe 0): Seitenbild, Aufbereiter des Abzugs, Kontext mit Ladezähler, Fertig-Prüfung.
 * Was Auslegung braucht (Einpassen, Seiten), misst der Prüflauf im Browser.
 */
import { describe, expect, it } from 'vitest';
import type { EditorKontext } from '../src/editor/vertrag';
import { RAENDER, satzbreiteEm, seitenRegel, seitenzahlInhalt, SEITENBILD_VORGABE } from '../src/kern/seitenbild';
import { seitenbildAus, VORGABEN } from '../src/kern/einstellungen.svelte';
import {
  bedienungEntfernen, fussnotenAufbereiten, fussnotenLesen, kopfzeilenWiederholen, pixelInGeviert, verweiseAufbereiten,
  verzeichnisseAufbereiten,
} from '../src/oberflaeche/druck/aufbereiten';
import { druckKontext } from '../src/oberflaeche/druck/kontext';
import { allesDa } from '../src/oberflaeche/druck/fertig';

function wurzel(html: string): HTMLElement {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
}

const FUSSNOTEN = {
  titel: 'Fußnoten',
  zurFussnote: (n: number) => `Fußnote ${n}`,
  zurueck: (n: number) => `Zurück ${n}`,
  inline: (md: string) => md.replace(/\*(.+?)\*/g, '<em>$1</em>'),
};

describe('Seitenbild', () => {
  it('ist Vorgabe der Einstellungen', () => {
    expect(seitenbildAus(VORGABEN)).toEqual(SEITENBILD_VORGABE);
  });

  it('macht aus der Vorlage einen CSS-Inhalt mit Seitenzählern', () => {
    expect(seitenzahlInhalt('Seite {seite} von {gesamt}')).toBe('"Seite " counter(page) " von " counter(pages)');
    expect(seitenzahlInhalt('{seite}/{gesamt}')).toBe('counter(page) "/" counter(pages)');
    expect(seitenzahlInhalt('S. "{seite}"')).toBe('"S. \\"" counter(page) "\\""');
  });

  it('setzt Ränder immer und die Seitenzahl nur auf Wunsch', () => {
    const angaben = { seitenzahlVorlage: 'Seite {seite} von {gesamt}', schrift: "'Barlow', sans-serif" };
    const mit = seitenRegel({ ...SEITENBILD_VORGABE, raender: 'normal', seitenzahlen: true }, angaben);
    const r = RAENDER.normal;
    expect(mit).toContain(`margin: ${r.oben}mm ${r.seiten}mm ${r.unten}mm ${r.seiten}mm;`);
    expect(mit).toContain('@bottom-center { content: "Seite " counter(page) " von " counter(pages);');
    expect(mit).toContain('font-size: 9pt');
    const ohne = seitenRegel({ ...SEITENBILD_VORGABE, raender: 'schmal', seitenzahlen: false }, angaben);
    expect(ohne).toBe(`@page { margin: ${RAENDER.schmal.oben}mm ${RAENDER.schmal.seiten}mm ${RAENDER.schmal.unten}mm ${RAENDER.schmal.seiten}mm; }`);
  });

  it('misst die Satzbreite in Geviert der Druckschrift', () => {
    // A4 mit 42 mm Buchrand: 126 mm = 357,17 pt, bei 11 pt rund 32,5 Geviert
    expect(satzbreiteEm({ ...SEITENBILD_VORGABE, raender: 'normal', seitenzahlen: true })).toBeCloseTo((126 * 72) / 25.4 / 11, 5);
    expect(satzbreiteEm({ ...SEITENBILD_VORGABE, raender: 'breit', seitenzahlen: true })).toBeLessThan(satzbreiteEm({ ...SEITENBILD_VORGABE, raender: 'schmal', seitenzahlen: true }));
  });
});

describe('Aufbereiter des Abzugs', () => {
  it('macht Verzeichniseinträge zu Sprüngen bzw. Text', () => {
    const w = wurzel(`<nav class="kt-verzeichnis"><button class="kt-verzeichnis-eintrag" data-ebene="2" data-anker="tabellen">Tabellen</button>
      <button class="kt-verzeichnis-eintrag">Unterseite</button></nav>`);
    verzeichnisseAufbereiten(w);
    const sprung = w.querySelector('a.kt-verzeichnis-eintrag') as HTMLAnchorElement;
    expect(sprung.getAttribute('href')).toBe('#tabellen');
    expect(sprung.dataset.ebene).toBe('2');
    expect(sprung.textContent).toBe('Tabellen');
    expect(w.querySelector('span.kt-verzeichnis-eintrag')?.textContent).toBe('Unterseite');
    expect(w.querySelector('button')).toBeNull();
  });

  it('entfernt Bedienung, behält Symbol und Titel der Hinweisbox als Text', () => {
    const w = wurzel(`<div class="kt-hinweisbox"><button class="kt-hinweis-symbol" disabled><i class="fa-solid fa-lightbulb"></i></button>
      <div class="kt-hinweis-kopf"><input class="kt-hinweis-titel"></div><button class="kt-block-werkzeuge">x</button></div>
      <ul data-type="taskList"><li><input type="checkbox" checked></li></ul><div class="kt-nicht-drucken">weg</div>`);
    (w.querySelector('input.kt-hinweis-titel') as HTMLInputElement).value = 'Mit Titel';
    bedienungEntfernen(w);
    expect(w.querySelector('span.kt-hinweis-symbol i.fa-lightbulb')).not.toBeNull();
    expect(w.querySelector('span.kt-hinweis-titel')?.textContent).toBe('Mit Titel');
    expect(w.querySelector('button')).toBeNull();
    expect(w.textContent).not.toContain('weg');
    const kaestchen = w.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(kaestchen.checked).toBe(true);
    expect(kaestchen.disabled).toBe(true);
  });

  it('lässt Anker und Adressen stehen und macht andere Seiten zu Text', () => {
    const w = wurzel(`<p><a href="#tabellen">Sprung</a> <a href="https://example.org/a" target="_blank">extern</a>
      <a href="Nebenseite" data-schreibweise="wiki" data-wiki-ziel="Nebenseite">Nebenseite</a>
      <a href="x" data-schreibweise="wiki" data-wiki-ziel="Diese Seite#Abschnitt Zwei">hier</a>
      <a href="../Seite.md">relativ</a></p>`);
    const gefragt: [string, boolean][] = [];
    verweiseAufbereiten(w, (href, wiki) => {
      gefragt.push([href, wiki]);
      if (/^https?:/.test(href)) return href;
      if (href === 'Diese Seite#Abschnitt Zwei') return '#abschnitt-zwei';
      return null;
    });
    const links = [...w.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('target')]);
    expect(links).toEqual([
      ['Sprung', '#tabellen', null],
      ['extern', 'https://example.org/a', null],
      ['hier', '#abschnitt-zwei', null],
    ]);
    expect([...w.querySelectorAll('span.kt-druck-verweis')].map((s) => s.textContent)).toEqual(['Nebenseite', 'relativ']);
    expect(gefragt).toContainEqual(['Nebenseite', true]);
    expect(gefragt.some(([h]) => h === '#tabellen')).toBe(false);
  });

  it('liest Fußnoten nur aus Rohblöcken, die ganz aus Definitionen bestehen', () => {
    expect(fussnotenLesen('[^a]: Erste.\n[^b]: Zweite\n    geht weiter.')).toEqual([
      { id: 'a', text: 'Erste.' },
      { id: 'b', text: 'Zweite geht weiter.' },
    ]);
    expect(fussnotenLesen('<custom>[^a]: x</custom>')).toBeNull();
    expect(fussnotenLesen('[^a]: x\nTerm\n: Definition')).toBeNull();
  });

  it('setzt Fußnoten als Endnoten mit Marke und Rücksprung', () => {
    const w = wurzel(`<p>Eins<span class="kt-rohtext" data-rohtext="">[^erste]</span> und zwei[^zweite], wieder[^erste].</p>
      <pre><code>[^erste] bleibt im Code</code></pre>
      <div class="kt-rohblock"><span class="kt-rohblock-hinweis">Roh</span><pre class="kt-rohblock-text">[^erste]: Text *eins*.</pre></div>
      <div class="kt-rohblock"><pre class="kt-rohblock-text">[^zweite]: Text zwei.\n[^dritte]: ungenannt.</pre></div>
      <div class="kt-rohblock"><pre class="kt-rohblock-text">&lt;fremd&gt;</pre></div>`);
    fussnotenAufbereiten(w, FUSSNOTEN);
    const marken = [...w.querySelectorAll('sup.kt-fussnote-marke')];
    expect(marken.map((m) => m.textContent)).toEqual(['1', '2', '1']);
    expect(marken.map((m) => m.id)).toEqual(['kt-fussnote-marke-1', 'kt-fussnote-marke-2', '']);
    expect(marken[0].querySelector('a')?.getAttribute('href')).toBe('#kt-fussnote-1');
    expect(w.querySelector('p')?.textContent).toBe('Eins1 und zwei2, wieder1.');
    expect(w.querySelector('pre code')?.textContent).toBe('[^erste] bleibt im Code');
    expect(w.querySelectorAll('.kt-rohblock')).toHaveLength(1);
    const noten = [...w.querySelectorAll('.kt-fussnoten li')];
    expect(w.querySelector('.kt-fussnoten h2')?.textContent).toBe('Fußnoten');
    expect(noten.map((n) => [n.id, n.querySelector('.kt-fussnote-nummer')?.textContent, n.querySelector('.kt-fussnote-text')?.innerHTML])).toEqual([
      ['kt-fussnote-1', '1', 'Text <em>eins</em>.'],
      ['kt-fussnote-2', '2', 'Text zwei.'],
      ['kt-fussnote-3', '3', 'ungenannt.'],
    ]);
    expect(noten[0].querySelector('a.kt-fussnote-nummer')?.getAttribute('href')).toBe('#kt-fussnote-marke-1');
    // Ungenannt: keine Stelle, kein Rücksprung
    expect(noten[2].querySelector('a')).toBeNull();
  });

  it('ändert nichts ohne Fußnoten', () => {
    const html = '<p>Text mit [^x] ohne Definition.</p>';
    const w = wurzel(html);
    fussnotenAufbereiten(w, FUSSNOTEN);
    expect(w.innerHTML).toBe(html);
  });

  it('legt eine Kopfzeile aus th in den thead, damit sie sich wiederholt', () => {
    const w = wurzel(`<table><tbody><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></tbody></table>
      <table><tbody><tr><td>kein</td><th>Kopf</th></tr></tbody></table>`);
    kopfzeilenWiederholen(w);
    const [erste, zweite] = w.querySelectorAll('table');
    expect(erste.tHead?.rows[0].textContent).toBe('AB');
    expect(erste.tBodies[0].rows).toHaveLength(1);
    expect(zweite.tHead).toBeNull();
  });

  it('rechnet Pixelmaße im Stil in Geviert der Schrift um, damit sie mit der Druckschrift gehen', () => {
    const w = wurzel(`<table style="min-width: 816px; font-size: 16px"><colgroup><col style="width: 120px"><col style="min-width: 48px">
      </colgroup></table><img style="width: 50%; height: 32px; border-width: 2px">`);
    w.style.fontSize = '16px';
    document.body.append(w);
    try {
      expect(pixelInGeviert(w)).toBe(4);
      const [col1, col2] = w.querySelectorAll('col');
      expect(w.querySelector('table')?.style.minWidth).toBe('51em');
      expect(col1.style.width).toBe('7.5em');
      expect(col2.style.minWidth).toBe('3em');
      const bild = w.querySelector('img') as HTMLImageElement;
      expect(bild.style.width).toBe('50%');
      expect(bild.style.height).toBe('2em');
      expect(bild.style.borderWidth).toBe('2px');
    } finally {
      w.remove();
    }
  });
});

describe('Kontext der Druckansicht', () => {
  const basis = {
    anzeigeUrl: async (v: string) => `blob:${v}`,
    anhangLesen: async () => null,
    dunkel: () => true,
    melden: () => {
      throw new Error('Werkbank meldet nicht');
    },
    beiSchemaWechsel: () => () => undefined,
    codeAusfuehren: { sprachen: () => ['python'], ausfuehren: async () => ({}) },
  } as unknown as EditorKontext;

  it('zeichnet hell und sofort, meldet nichts und zählt offene Ladungen', async () => {
    const zaehler = { offen: 0 };
    const k = druckKontext(basis, zaehler);
    expect(k.druck).toBe(true);
    expect(k.dunkel()).toBe(false);
    expect(k.beiSchemaWechsel).toBeUndefined();
    expect(k.codeAusfuehren).toBeUndefined();
    expect(() => k.melden('x')).not.toThrow();
    const laden = k.anzeigeUrl('bild.png');
    expect(zaehler.offen).toBe(1);
    expect(await laden).toBe('blob:bild.png');
    expect(zaehler.offen).toBe(0);
  });

  it('holt keine Vorschauen, liest nur abgelegte', async () => {
    const gelesen: string[] = [];
    const mitAblage = {
      ...basis,
      vorschauen: { lesen: async (_art: string, adresse: string) => (gelesen.push(adresse), null), kannHolen: () => true, holen: async () => { throw new Error('nie'); } },
    } as unknown as EditorKontext;
    const k = druckKontext(mitAblage, { offen: 0 });
    expect(k.vorschauen?.kannHolen('seite')).toBe(false);
    expect(await k.vorschauen?.lesen('seite', 'https://example.org')).toBeNull();
    expect(gelesen).toEqual(['https://example.org']);
  });
});

describe('Fertig zum Drucken', () => {
  it('wartet auf beschäftigte Blöcke und offene Ladungen', () => {
    const w = wurzel('<div class="kt-quelltext-grafik" aria-busy="true"></div>');
    expect(allesDa(w, () => 0)).toBe(false);
    w.firstElementChild?.removeAttribute('aria-busy');
    expect(allesDa(w, () => 1)).toBe(false);
    expect(allesDa(w, () => 0)).toBe(true);
  });

  it('lädt träge Bilder sofort', () => {
    const w = wurzel('<img loading="lazy" alt="">');
    allesDa(w, () => 0);
    expect(w.querySelector('img')?.getAttribute('loading')).toBe('eager');
  });
});
