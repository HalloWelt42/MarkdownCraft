/**
 * Seitensymbol am Titel und im Seitenbaum. Setzen und Entfernen ändern nur die eine Angabe (Rundlauf exakt):
 * `icon` im Vorspann einer Markdown-Seite, `symbol` im Kopf einer Handschrift-Notiz und in `heft.json`. Der Kern liest
 * die Symbole von Notizen und Heften in den Baum und schreibt sie über `symbolSetzen`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OrdnerArbeitsbereich, FAEHIGKEITEN_ORDNER } from '../src/ablage/gemeinsam';
import { blattLesen, blattSchreiben, KOPF_BYTES, kopfSymbolLesen, kopfSymbolSetzen, nurSymbolAnders } from '../src/handschrift/format/svg';
import { heftLesen, heftNeu, heftSchreiben, heftSymbolSetzen, HEFT_VORGABE } from '../src/handschrift/heft';
import { neuesBlatt, symbolAus } from '../src/handschrift/modell';
import { handschriftZusammenfuehren } from '../src/handschrift/zusammenfuehren';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { seitenMeta, symbolImVorspannSetzen } from '../src/kern/seitenbaum';
import { symbolAusDatei, symbolDatei, symbolInTextSetzen } from '../src/kern/seitensymbol';
import { dateiAnalysieren } from '../src/kern/suche';
import { EmojiRaster, emojiAbschnitte, emojiAuswahl } from '../src/editor/erweiterungen/medien/bedienung/emoji-auswahl';
import { emojiBenutzt, emojiSuchen, emojiZuletzt, EMOJI_ZULETZT } from '../src/editor/erweiterungen/medien/emoji-daten';
import type { Arbeitsbereich } from '../src/ablage/schnittstelle';
import { attrappe, adressenAttrappe } from './ablage-attrappe';
import { papierAusDatei } from '../src/handschrift/papier/papier';

describe('Vorspann: icon setzen und entfernen', () => {
  const rundlauf = (text: string, symbol = '🧭') => {
    const mit = symbolImVorspannSetzen(text, symbol)!;
    expect(seitenMeta(mit).symbol).toBe(symbol);
    expect(symbolImVorspannSetzen(mit, null)).toBe(text);
    return mit;
  };

  it('ohne Vorspann entsteht einer und verschwindet wieder', () => {
    expect(rundlauf('# Titel\n\nText\n')).toBe('---\nicon: 🧭\n---\n# Titel\n\nText\n');
    expect(rundlauf('')).toBe('---\nicon: 🧭\n---\n');
    // Eine Trennlinie am Anfang bleibt Trennlinie.
    rundlauf('---\n\nText nach Linie\n');
  });

  it('vorhandener Vorspann bekommt die Zeile am Ende, sonst bleibt alles', () => {
    const text = '---\ntitle: "Ein: Titel"\ntags:\n  - eins\n# Kommentar\n---\nText\n';
    expect(rundlauf(text)).toBe('---\ntitle: "Ein: Titel"\ntags:\n  - eins\n# Kommentar\nicon: 🧭\n---\nText\n');
    rundlauf('---\ntitle: T\n...\nText\n');
    rundlauf('---\ntitle: T\n---');
  });

  it('BOM und CRLF bleiben', () => {
    const text = '﻿---\r\ntitle: T\r\n---\r\nText\r\n';
    expect(rundlauf(text)).toBe('﻿---\r\ntitle: T\r\nicon: 🧭\r\n---\r\nText\r\n');
    expect(rundlauf('﻿Text\r\n')).toBe('﻿---\r\nicon: 🧭\r\n---\r\nText\r\n');
  });

  it('ändert einen vorhandenen Wert in seiner Schreibweise', () => {
    expect(symbolImVorspannSetzen('---\nicon: "📘"\ntitle: T\n---\n', '🚀')).toBe('---\nicon: "🚀"\ntitle: T\n---\n');
    expect(symbolImVorspannSetzen("---\nicon:   '📘'  \n---\n", '🚀')).toBe("---\nicon:   '🚀'  \n---\n");
    expect(symbolImVorspannSetzen('---\nicon:\n---\n', '🚀')).toBe('---\nicon: 🚀\n---\n');
    expect(symbolImVorspannSetzen('---\nicon: 📘\n---\n', '📘')).toBe('---\nicon: 📘\n---\n');
  });

  it('Kommentare bleiben, auch hinter einem Wert in Anführungszeichen', () => {
    expect(seitenMeta('---\nicon: 📘 # Buch\n---\n').symbol).toBe('📘');
    expect(seitenMeta('---\nicon: "📘" # Buch\n---\n').symbol).toBe('📘');
    expect(seitenMeta("---\nicon: '📘'   # Buch\n---\n").symbol).toBe('📘');
    expect(seitenMeta('---\nicon: # noch keins\n---\nText').symbol).toBeUndefined();
    expect(symbolImVorspannSetzen('---\nicon: 📘 # Buch\n---\n', '🚀')).toBe('---\nicon: 🚀 # Buch\n---\n');
    expect(symbolImVorspannSetzen('---\nicon: "📘"  # Buch\n---\n', '🚀')).toBe('---\nicon: "🚀"  # Buch\n---\n');
    expect(symbolImVorspannSetzen("---\nicon:\t'📘' #B\r\n---\r\n", '🚀')).toBe("---\nicon:\t'🚀' #B\r\n---\r\n");
    expect(symbolImVorspannSetzen('---\nicon: # noch keins\n---\n', '🚀')).toBe('---\nicon: 🚀 # noch keins\n---\n');
    // Kommentarzeilen und andere Felder bleiben beim Setzen und Entfernen unberührt
    const text = '---\n# Kopf der Seite\ntitle: T # Titel\ntags: [a, b]\n---\nText\n';
    expect(rundlauf(text)).toBe('---\n# Kopf der Seite\ntitle: T # Titel\ntags: [a, b]\nicon: 🧭\n---\nText\n');
  });

  it('Anführungszeichen, wo YAML sie braucht, und ihr Inhalt wörtlich', () => {
    expect(rundlauf('# T\n', '*️⃣')).toBe('---\nicon: "*️⃣"\n---\n# T\n');
    expect(rundlauf('# T\n', '#️⃣')).toBe('---\nicon: "#️⃣"\n---\n# T\n');
    expect(rundlauf('---\ntitle: T\n---\n', '🧭')).toBe('---\ntitle: T\nicon: 🧭\n---\n');
    expect(seitenMeta(symbolImVorspannSetzen("---\nicon: 'a'\n---\n", "it's")!)).toMatchObject({ symbol: "it's" });
    expect(symbolImVorspannSetzen("---\nicon: 'a'\n---\n", "it's")).toBe("---\nicon: 'it''s'\n---\n");
    expect(seitenMeta(symbolImVorspannSetzen('---\nicon: "a"\n---\n', 'x"y')!)).toMatchObject({ symbol: 'x"y' });
  });

  it('nur icon auf oberster Ebene zählt, Felder mit ähnlichem Namen bleiben', () => {
    const text = '---\nicons: viele\nmeta:\n  icon: 🐟\n---\nText\n';
    expect(seitenMeta(text).symbol).toBeUndefined();
    expect(rundlauf(text)).toBe('---\nicons: viele\nmeta:\n  icon: 🐟\nicon: 🧭\n---\nText\n');
    // Doppelt ist kein gültiges YAML: kein Symbol, und ändern lässt es sich nur im Quelltext.
    const doppelt = '---\nicon: 📘\nicon: 📗\n---\n';
    expect(seitenMeta(doppelt).symbol).toBeUndefined();
    expect(symbolImVorspannSetzen(doppelt, '🚀')).toBeNull();
  });

  it('Entfernen nimmt die Zeile heraus, ein Vorspann mit anderem bleibt', () => {
    expect(symbolImVorspannSetzen('---\ntitle: T\nicon: 📘\nx: 1\n---\nText', null)).toBe('---\ntitle: T\nx: 1\n---\nText');
    expect(symbolImVorspannSetzen('---\nicon: 📘\n---\nText', null)).toBe('Text');
    expect(symbolImVorspannSetzen('Text', null)).toBe('Text');
  });
});

describe('Handschrift: symbol im Kopf', () => {
  it('Setzen ohne DOM ergibt dieselbe Datei wie das Schreiben des Blatts mit Symbol', () => {
    const ohne = blattSchreiben(neuesBlatt());
    const mit = kopfSymbolSetzen(ohne, '✏️');
    expect(mit).toBe(blattSchreiben({ ...neuesBlatt(), symbol: '✏️' }));
    expect(kopfSymbolLesen(mit!)).toBe('✏️');
    const gelesen = blattLesen(mit!);
    expect(gelesen.ok && gelesen.blatt.symbol).toBe('✏️');
    expect(gelesen.ok && blattSchreiben(gelesen.blatt)).toBe(mit);
    expect(kopfSymbolSetzen(mit!, null)).toBe(ohne);
  });

  it('erkennt ein Blatt, das nur im Symbol abweicht (Schreibseite behält dann ihren Verlauf)', () => {
    const blatt = neuesBlatt();
    const gelesen = blattLesen(kopfSymbolSetzen(blattSchreiben(blatt), '🎨')!);
    if (!gelesen.ok) throw new Error('unlesbar');
    expect(nurSymbolAnders(blatt, gelesen.blatt)).toBe(true);
    expect(nurSymbolAnders(gelesen.blatt, blatt)).toBe(true);
    expect(nurSymbolAnders(blatt, blatt)).toBe(true);
    expect(nurSymbolAnders(blatt, { ...gelesen.blatt, papier: papierAusDatei({ art: 'kariert', zeilenhoehe: 72 }) })).toBe(false);
    expect(nurSymbolAnders(blatt, { ...gelesen.blatt, hoehe: blatt.hoehe + 100 })).toBe(false);
  });

  it('ohne lesbaren Kopf gibt es nichts zu setzen', () => {
    expect(kopfSymbolSetzen('<svg xmlns="http://www.w3.org/2000/svg"/>', '✏️')).toBeNull();
    expect(kopfSymbolLesen('<svg/>')).toBeUndefined();
  });

  it('nur schlichte Symbole gelten', () => {
    expect(symbolAus(' 🧭 ')).toBe('🧭');
    expect(symbolAus('')).toBeUndefined();
    expect(symbolAus(3)).toBeUndefined();
    expect(symbolAus('zu lang für ein Symbol')).toBeUndefined();
  });

  it('in die Suche kommt nichts aus der Datei; das Symbol liest der Kern aus dem Kopf', () => {
    const text = kopfSymbolSetzen(blattSchreiben(neuesBlatt()), '✏️')!;
    const a = dateiAnalysieren('Handschrift/Blatt.handschrift.svg', text);
    expect(a.klartext).toBe('');
    expect(a.roh).toBe('');
    expect(symbolAusDatei('Handschrift/Blatt.handschrift.svg', text)).toBe('✏️');
  });

  it('der Kopf steht in den ersten KOPF_BYTES, auch mit dem längsten Symbol und größtem Blatt', () => {
    const symbol = '🧭'.repeat(16);
    expect(symbolAus(symbol)).toBe(symbol);
    const text = blattSchreiben({ ...neuesBlatt(), symbol, breite: 99999.99, hoehe: 99999.99, fest: true });
    const bytes = new TextEncoder().encode(text);
    const ende = new TextEncoder().encode(text.slice(0, text.indexOf('</kt:kopf>') + '</kt:kopf>'.length)).length;
    expect(ende).toBeLessThan(KOPF_BYTES / 4);
    // Ein Anfang, der mitten in einem Zeichen endet, liest das Symbol trotzdem.
    const anfang = new TextDecoder().decode(bytes.subarray(0, ende + 1), { stream: true });
    expect(kopfSymbolLesen(anfang)).toBe(symbol);
  });

  it('der Kopf lässt unbekannte Angaben stehen und ändert sonst kein Zeichen', () => {
    const ohne = blattSchreiben(neuesBlatt()).replace('"kanaele"', '"neu":{"a":[1,2]},"kanaele"');
    const mit = kopfSymbolSetzen(ohne, '🧪')!;
    expect(mit).toContain('"neu":{"a":[1,2]}');
    expect(mit.replace(',"symbol":"🧪"', '')).toBe(ohne);
    expect(kopfSymbolSetzen(mit, null)).toBe(ohne);
    expect(kopfSymbolSetzen(mit, '🧪')).toBe(mit);
  });

  it('Zusammenführen behält ein hier geändertes Symbol, sonst gilt das der Datei', () => {
    const basis = blattSchreiben(neuesBlatt());
    const hier = blattSchreiben({ ...neuesBlatt(), symbol: '🌱' });
    const dort = blattSchreiben({ ...neuesBlatt(), symbol: '🍂' });
    expect(kopfSymbolLesen(handschriftZusammenfuehren(basis, hier, basis)!)).toBe('🌱');
    expect(kopfSymbolLesen(handschriftZusammenfuehren(basis, basis, dort)!)).toBe('🍂');
  });
});

describe('Heft: symbol in heft.json', () => {
  it('Setzen und Entfernen ergeben wieder die Datei', () => {
    const ohne = heftSchreiben(heftNeu(HEFT_VORGABE, ['seite-a.handschrift.svg']));
    const mit = heftSymbolSetzen(ohne, '📒')!;
    const wieder = heftLesen(mit);
    expect(wieder.ok && wieder.heft.symbol).toBe('📒');
    expect(wieder.ok && wieder.heft.fremd).toEqual({});
    // Dieselbe Datei wie beim Schreiben eines Hefts mit Symbol
    expect(wieder.ok && heftSchreiben(wieder.heft)).toBe(mit);
    expect(symbolInTextSetzen('Handschrift/Heft/heft.json', mit, null)).toBe(ohne);
    expect(symbolInTextSetzen('Handschrift/Heft/heft.json', 'kein json', '📒')).toBeNull();
    expect(symbolInTextSetzen('Handschrift/Heft/heft.json', '[1]', '📒')).toBeNull();
  });

  it('unbekannte Angaben und Werte bleiben mit Wert und Stelle', () => {
    const fremd = '{\n  "fassung": 2,\n  "format": "b5",\n  "lage": "schraeg",\n  "papier": { "art": "millimeter" },\n  "seiten": ["x.handschrift.svg", 3],\n  "farbe": "rot"\n}\n';
    const mit = heftSymbolSetzen(fremd, '📒')!;
    const roh = JSON.parse(mit) as Record<string, unknown>;
    expect(Object.keys(roh)).toEqual(['fassung', 'format', 'lage', 'papier', 'symbol', 'seiten', 'farbe']);
    expect(roh).toMatchObject({ fassung: 2, format: 'b5', lage: 'schraeg', papier: { art: 'millimeter' }, seiten: ['x.handschrift.svg', 3], farbe: 'rot', symbol: '📒' });
    const geaendert = heftSymbolSetzen(mit, '📐')!;
    expect(geaendert).toBe(mit.replace('📒', '📐'));
    expect(JSON.parse(heftSymbolSetzen(geaendert, null)!)).toEqual(JSON.parse(fremd));
    expect(heftSymbolSetzen(mit, '📒')).toBe(mit);
    expect(heftSymbolSetzen(fremd, null)).toBe(fremd);
  });
});

describe('Wo das Symbol steht', () => {
  it('Markdown, Notiz und Heft tragen eins, wörtlicher Text und Stapel nicht', () => {
    expect(symbolDatei({ id: 'a.md', art: 'seite', titel: 'a', datei: 'a.md', kinder: [] })).toBe('a.md');
    expect(symbolDatei({ id: 'H/b.handschrift.svg', art: 'seite', titel: 'b', datei: 'H/b.handschrift.svg', kinder: [] })).toBe('H/b.handschrift.svg');
    expect(symbolDatei({ id: 'H/Heft', art: 'seite', titel: 'Heft', ordner: 'H/Heft', heft: true, kinder: [] })).toBe('H/Heft/heft.json');
    expect(symbolDatei({ id: 'c.txt', art: 'seite', titel: 'c', datei: 'c.txt', kinder: [] })).toBeUndefined();
    expect(symbolDatei({ id: 'H/Stapel', art: 'seite', titel: 'Stapel', ordner: 'H/Stapel', kinder: [] })).toBeUndefined();
  });
});

describe('Kern: Symbole im Baum', () => {
  beforeEach(() => {
    zuruecksetzen();
  });

  async function mit(dateien: Record<string, string>) {
    const fs = await attrappe(dateien).bereit();
    const bereich = new OrdnerArbeitsbereich({
      id: `b-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
      beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
    });
    const kern = new ArbeitsbereichKern(new EreignisBus<KernEreignisse>());
    await kern.oeffnen(bereich);
    await kern.symboleGeladen();
    return { kern, bereich };
  }

  const NOTIZ = 'Handschrift/Einkauf.handschrift.svg';
  const HEFT = 'Handschrift/Mathe';
  const HEFT_JSON = `${HEFT}/heft.json`;

  function bestand(): Record<string, string> {
    return {
      'Start.md': '---\ntitle: Start\n---\n# Start\n',
      [NOTIZ]: kopfSymbolSetzen(blattSchreiben(neuesBlatt()), '🛒')!,
      [HEFT_JSON]: heftSchreiben(heftNeu(HEFT_VORGABE, ['seite-a.handschrift.svg'])),
      [`${HEFT}/seite-a.handschrift.svg`]: blattSchreiben(neuesBlatt()),
    };
  }

  it('der Baum wartet nicht auf die Symbole; von einer Notiz kommt nur der Anfang mit dem Kopf', async () => {
    const fs = await attrappe(bestand()).bereit();
    const echt = new OrdnerArbeitsbereich({
      id: `b-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
      beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
    });
    const ganz: string[] = [];
    const anfaenge: [string, number][] = [];
    let freigeben = () => {};
    const gehalten = new Promise<void>((ok) => (freigeben = ok));
    const bereich = new Proxy(echt, {
      get(ziel, name, empfaenger) {
        if (name === 'leseText') return (pfad: string) => (ganz.push(pfad), ziel.leseText(pfad));
        if (name === 'leseAnfang') return async (pfad: string, bytes: number) => (anfaenge.push([pfad, bytes]), await gehalten, ziel.leseAnfang(pfad, bytes));
        const wert = Reflect.get(ziel, name, empfaenger) as unknown;
        return typeof wert === 'function' ? wert.bind(ziel) : wert;
      },
    }) as Arbeitsbereich;
    const kern = new ArbeitsbereichKern(new EreignisBus<KernEreignisse>());
    await kern.oeffnen(bereich);
    // Baum steht, ohne dass ein Kopf gelesen ist
    expect(kern.zustand.laedt).toBe(false);
    expect(kern.knoten(NOTIZ)?.titel).toBe('Einkauf');
    expect(kern.knoten(NOTIZ)?.symbol).toBeUndefined();
    freigeben();
    await kern.symboleGeladen();
    expect(kern.knoten(NOTIZ)?.symbol).toBe('🛒');
    expect(anfaenge).toEqual([[NOTIZ, KOPF_BYTES]]);
    // Keine Notiz und keine Seite eines Hefts ganz gelesen; heft.json ist klein und kommt ganz.
    expect(ganz.filter((p) => p.endsWith('.handschrift.svg'))).toEqual([]);
    expect(ganz).toContain(HEFT_JSON);
    // Unverändert: Neuladen liest keinen Kopf noch einmal
    await kern.neuLaden();
    await kern.symboleGeladen();
    expect(anfaenge).toHaveLength(1);
  });

  it('eine Notiz, die beim Nachladen gespeichert wird, behält den neueren Stand', async () => {
    const fs = await attrappe(bestand()).bereit();
    const echt = new OrdnerArbeitsbereich({
      id: `b-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
      beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
    });
    let freigeben = () => {};
    const gehalten = new Promise<void>((ok) => (freigeben = ok));
    const bereich = new Proxy(echt, {
      get(ziel, name, empfaenger) {
        if (name === 'leseAnfang') return async (pfad: string, bytes: number) => (await gehalten, ziel.leseAnfang(pfad, bytes));
        const wert = Reflect.get(ziel, name, empfaenger) as unknown;
        return typeof wert === 'function' ? wert.bind(ziel) : wert;
      },
    }) as Arbeitsbereich;
    const bus = new EreignisBus<KernEreignisse>();
    const kern = new ArbeitsbereichKern(bus);
    await kern.oeffnen(bereich);
    const neu = kopfSymbolSetzen(blattSchreiben(neuesBlatt()), '🥕')!;
    const w = await echt.schreibeText(NOTIZ, neu);
    if (!w.ok) throw new Error('nicht geschrieben');
    await bus.senden('gespeichert', { pfad: NOTIZ, text: neu, fassung: w.wert });
    expect(kern.knoten(NOTIZ)?.symbol).toBe('🥕');
    freigeben();
    await kern.symboleGeladen();
    expect(kern.knoten(NOTIZ)?.symbol).toBe('🥕');
  });

  it('liest das Symbol einer Notiz beim Öffnen', async () => {
    const { kern } = await mit(bestand());
    expect(kern.knoten(NOTIZ)?.symbol).toBe('🛒');
    expect(kern.knoten(NOTIZ)?.titel).toBe('Einkauf');
  });

  it('setzt Symbole von Seite, Notiz und Heft in ihren Dateien, der Baum folgt sofort', async () => {
    const { kern, bereich } = await mit(bestand());
    const lesen = async (pfad: string) => {
      const r = await bereich.leseText(pfad);
      if (!r.ok) throw new Error(pfad);
      return r.wert.text;
    };

    expect((await kern.symbolSetzen('Start.md', '🏠')).ok).toBe(true);
    expect(await lesen('Start.md')).toBe('---\ntitle: Start\nicon: 🏠\n---\n# Start\n');
    expect(kern.knoten('Start.md')?.symbol).toBe('🏠');

    expect((await kern.symbolSetzen(NOTIZ, null)).ok).toBe(true);
    expect(await lesen(NOTIZ)).toBe(blattSchreiben(neuesBlatt()));
    expect(kern.knoten(NOTIZ)?.symbol).toBeUndefined();

    expect((await kern.symbolSetzen(HEFT, '📐')).ok).toBe(true);
    expect(kern.knoten(HEFT)?.symbol).toBe('📐');
    const h = heftLesen(await lesen(HEFT_JSON));
    expect(h.ok && h.heft.symbol).toBe('📐');
    expect(h.ok && h.heft.seiten).toEqual(['seite-a.handschrift.svg']);

    // Nach dem Neuladen steht das Symbol wieder aus der Datei im Baum; heft.json kommt nicht in die Suche.
    await kern.neuLaden();
    expect(kern.knoten(HEFT)?.symbol).toBe('📐');
    expect(kern.suchen('fassung')).toEqual([]);
  });
});

describe('Emoji: zuletzt gewählt', () => {
  beforeEach(() => localStorage.clear());

  it('stehen ohne Anfrage vorn, neuestes zuerst, ohne Doppel', () => {
    expect(emojiAbschnitte('', emojiSuchen(''))).toHaveLength(1);
    emojiBenutzt('🎉');
    emojiBenutzt('👍');
    emojiBenutzt('🎉');
    expect(emojiZuletzt().map((e) => e.emoji)).toEqual(['🎉', '👍']);
    const abschnitte = emojiAbschnitte('', emojiSuchen(''));
    expect(abschnitte[0].eintraege.map((e) => e.emoji)).toEqual(['🎉', '👍']);
    expect(emojiAbschnitte('tada', emojiSuchen('tada'))).toHaveLength(1);
    for (let i = 0; i < 20; i++) emojiBenutzt(String.fromCodePoint(0x1f600 + i));
    expect(emojiZuletzt()).toHaveLength(EMOJI_ZULETZT);
  });

  it('Pfeile wandern im Raster über Abschnitte in derselben Spalte', () => {
    const raster = new EmojiRaster(false);
    const alle = emojiSuchen('', 20);
    const gewaehlt: string[] = [];
    raster.zeigen([{ titel: 'Zuletzt', eintraege: alle.slice(0, 3) }, { eintraege: alle }], (e) => gewaehlt.push(e.emoji ?? ''));
    const jetzt = () => raster.element.querySelector('.gewaehlt')?.textContent;
    const taste = (key: string) => raster.taste(new KeyboardEvent('keydown', { key }));
    taste('ArrowRight');
    taste('ArrowRight');
    taste('ArrowDown');
    expect(jetzt()).toBe(alle[2].emoji);
    taste('ArrowDown');
    expect(jetzt()).toBe(alle[10].emoji);
    taste('ArrowDown');
    expect(jetzt()).toBe(alle[18].emoji);
    // Unten gibt es keine Reihe mehr: bleibt stehen.
    taste('ArrowDown');
    expect(jetzt()).toBe(alle[18].emoji);
    taste('ArrowUp');
    expect(jetzt()).toBe(alle[10].emoji);
    taste('ArrowUp');
    taste('ArrowUp');
    expect(raster.element.querySelector('.kt-emoji-gruppe .gewaehlt')).toBe(raster.element.querySelectorAll('.kt-emoji-eintrag')[2]);
    taste('Enter');
    expect(gewaehlt).toEqual([alle[2].emoji]);
    expect(raster.element.querySelectorAll('.kt-emoji-abschnitt')).toHaveLength(1);
  });
});

describe('Emoji im Editor: gemeinsame Lage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(window, 'visualViewport');
  });

  it('bleibt über der Bildschirmtastatur und folgt, wenn sie aufgeht', () => {
    // Raster 300 x 200, Fenster 800 x 900; die Tastatur lässt erst 900, dann 400 Pixel sichtbar.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 300, bottom: 200, width: 300, height: 200, toJSON: () => ({}) } as DOMRect);
    const sicht = Object.assign(new EventTarget(), { offsetLeft: 0, offsetTop: 0, width: 800, height: 900 });
    Object.defineProperty(window, 'visualViewport', { value: sicht, configurable: true });
    const marke = { left: 100, top: 300, right: 101, bottom: 320 } as DOMRect;
    const r = emojiAuswahl();
    r.onStart({ query: '', items: emojiSuchen(''), clientRect: () => marke, command: () => {} } as never);
    const el = document.querySelector<HTMLElement>('.kt-emoji-auswahl')!;
    expect(el.style.top).toBe('324px');
    sicht.height = 400;
    sicht.dispatchEvent(new Event('resize'));
    // Unten kein Platz mehr: über der Schreibmarke
    expect(parseFloat(el.style.top) + 200).toBeLessThanOrEqual(300);
    r.onExit();
    expect(document.querySelector('.kt-emoji-auswahl')).toBeNull();
  });
});
