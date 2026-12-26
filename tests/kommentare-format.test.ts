import { describe, expect, it } from 'vitest';
import { aenderungAnwenden } from '../src/kern/kommentare/aenderungen';
import { kommentareLesen, kommentareText, LEERER_TEXT, mitKommentaren, type KommentarDatei } from '../src/kern/kommentare/format';
import { faedenBilden, istKommentarKennung, neueKommentarKennung, type Kommentar } from '../src/kern/kommentare/modell';

function gelesen(text: string): KommentarDatei {
  const g = kommentareLesen(text);
  if (g.art !== 'gelesen') throw new Error('unlesbar');
  return g.datei;
}

const BEISPIEL = [
  '{"fassung": 1',
  ',"k-a1": {"anker": {"zitat": "Hund", "vorher": "Der ", "nachher": " bellt.", "stelle": 4}, "autor": "iPad", "erstellt": "2026-12-04T10:00:00.000Z", "text": "Welcher Hund?"}',
  ',"k-b2": {"zu": "k-a1", "autor": "Mac", "erstellt": "2026-12-04T10:05:00.000Z", "text": "Der vom Nachbarn.\\nGanz sicher."}',
  '}',
  '',
].join('\n');

describe('Kommentare: Datei', () => {
  it('liest Kommentare, Antworten und Anker', () => {
    const d = gelesen(BEISPIEL);
    expect(d.fassung).toBe(1);
    expect(d.kommentare.map((k) => k.id)).toEqual(['k-a1', 'k-b2']);
    expect(d.kommentare[0].anker).toEqual({ zitat: 'Hund', vorher: 'Der ', nachher: ' bellt.', stelle: 4 });
    expect(d.kommentare[1].zu).toBe('k-a1');
    expect(d.kommentare[1].text).toBe('Der vom Nachbarn.\nGanz sicher.');
  });

  it('ergibt gelesen und geschrieben Zeichen für Zeichen sich selbst', () => {
    expect(kommentareText(gelesen(BEISPIEL))).toBe(BEISPIEL);
    expect(kommentareText(gelesen(LEERER_TEXT))).toBe(LEERER_TEXT);
  });

  it('behält eigenwillige Schreibweise unveränderter Zeilen', () => {
    const text = BEISPIEL.replace('{"zu": "k-a1", "autor"', '{"zu":"k-a1",  "autor"');
    const d = gelesen(text);
    expect(kommentareText(d)).toBe(text);
    const neu = mitKommentaren(d, aenderungAnwenden(d.kommentare, { art: 'text', id: 'k-a1', text: 'Welcher?', geaendert: 'x', vorher: d.kommentare[0] }));
    const zeilen = kommentareText(neu).split('\n');
    expect(zeilen[2]).toContain('{"zu":"k-a1",  "autor"');
    expect(zeilen[1]).toContain('"geaendert": "x", "text": "Welcher?"');
  });

  it('ändert beim Bearbeiten nur die Zeile dieses Kommentars', () => {
    const d = gelesen(BEISPIEL);
    const k = d.kommentare[1];
    const neu = kommentareText(mitKommentaren(d, aenderungAnwenden(d.kommentare, { art: 'erledigt', id: 'k-a1', erledigt: { von: 'Mac', am: 'y' }, vorher: d.kommentare[0] })));
    const alt = BEISPIEL.split('\n');
    const jetzt = neu.split('\n');
    expect(jetzt.length).toBe(alt.length);
    expect(jetzt.filter((z, i) => z !== alt[i])).toHaveLength(1);
    expect(jetzt[1]).toContain('"erledigt": {"von": "Mac", "am": "y"}');
    expect(k.text).toBe('Der vom Nachbarn.\nGanz sicher.');
  });

  it('bewahrt unbekannte Angaben, auch in Anker und Erledigt', () => {
    const text = [
      '{"fassung": 1, "zusatz": {"a": [1, 2]}',
      ',"k-a1": {"farbe": "rot", "anker": {"zitat": "x", "vorher": "", "nachher": "", "stelle": 0, "block": 3}, "autor": "A", "erstellt": "t", "erledigt": {"von": "B", "am": "u", "grund": "fertig"}, "text": "a", "z": null}',
      ',"x-fremd": {"text": "kein Kommentar"}',
      '}',
      '',
    ].join('\n');
    const d = gelesen(text);
    expect(d.kopf).toEqual({ zusatz: { a: [1, 2] }, 'x-fremd': { text: 'kein Kommentar' } });
    const geaendert = mitKommentaren(d, aenderungAnwenden(d.kommentare, { art: 'text', id: 'k-a1', text: 'b', geaendert: 'v', vorher: d.kommentare[0] }));
    const wieder = JSON.parse(kommentareText(geaendert));
    expect(wieder.zusatz).toEqual({ a: [1, 2] });
    expect(wieder['x-fremd']).toEqual({ text: 'kein Kommentar' });
    expect(Object.keys(wieder['k-a1'])).toEqual(['farbe', 'anker', 'autor', 'erstellt', 'geaendert', 'erledigt', 'text', 'z']);
    expect(wieder['k-a1'].anker.block).toBe(3);
    expect(wieder['k-a1'].erledigt.grund).toBe('fertig');
    expect(wieder['k-a1'].text).toBe('b');
  });

  it('nimmt Erledigt wieder heraus', () => {
    const d = gelesen(BEISPIEL.replace('"text": "Welcher Hund?"', '"erledigt": {"von": "A", "am": "t"}, "text": "Welcher Hund?"'));
    const neu = aenderungAnwenden(d.kommentare, { art: 'erledigt', id: 'k-a1', erledigt: null, vorher: d.kommentare[0] });
    expect(kommentareText(mitKommentaren(d, neu))).toBe(BEISPIEL);
  });

  it('liest auch eingerücktes JSON und schreibt es in Zeilenform', () => {
    const roh = JSON.parse(BEISPIEL);
    const d = gelesen(JSON.stringify(roh, null, 2));
    expect(d.kommentare).toHaveLength(2);
    expect(kommentareText(d)).toBe(BEISPIEL);
  });

  it('erkennt Unlesbares und neuere Versionen', () => {
    expect(kommentareLesen('{"fassung": 1,').art).toBe('unlesbar');
    expect(kommentareLesen('[1, 2]').art).toBe('unlesbar');
    const neuer = kommentareLesen('{"fassung": 2\n,"k-a": {"autor": "A", "erstellt": "t", "text": "x"}\n}\n');
    expect(neuer.art === 'gelesen' && neuer.nurLesen).toBe(true);
  });

  it('lässt Einträge ohne Text oder mit falscher Antwort im Kopf stehen', () => {
    const d = gelesen('{"fassung": 1\n,"k-a": {"autor": "A"}\n,"k-b": {"zu": 3, "text": "x"}\n}\n');
    expect(d.kommentare).toEqual([]);
    expect(Object.keys(d.kopf)).toEqual(['k-a', 'k-b']);
  });

  it('vergibt Kennungen, die als Kommentar gelten', () => {
    const id = neueKommentarKennung();
    expect(istKommentarKennung(id)).toBe(true);
    expect(id).not.toBe(neueKommentarKennung());
    expect(istKommentarKennung('fassung')).toBe(false);
  });
});

describe('Kommentare: Änderungen und Fäden', () => {
  const wurzel: Kommentar = { id: 'k-1', anker: { zitat: 'a', vorher: '', nachher: '', stelle: 0 }, autor: 'A', erstellt: '1', text: 'eins' };
  const antwort: Kommentar = { id: 'k-2', zu: 'k-1', autor: 'B', erstellt: '2', text: 'zwei' };

  it('legt neu an, aber nie doppelt', () => {
    const eins = aenderungAnwenden([], { art: 'neu', kommentar: wurzel });
    expect(aenderungAnwenden(eins, { art: 'neu', kommentar: wurzel })).toHaveLength(1);
  });

  it('löscht genau die genannten Kommentare', () => {
    expect(aenderungAnwenden([wurzel, antwort], { art: 'loeschen', ids: ['k-1', 'k-2'] })).toEqual([]);
    expect(aenderungAnwenden([wurzel, antwort], { art: 'loeschen', ids: ['k-2'] })).toEqual([wurzel]);
    // Eine Antwort, die die Rückfrage nicht zeigte, bleibt als Faden ohne ersten Kommentar.
    expect(aenderungAnwenden([wurzel, antwort], { art: 'loeschen', ids: ['k-1'] })).toEqual([antwort]);
  });

  it('bringt einen anderswo gelöschten Kommentar beim Bearbeiten zurück', () => {
    const neu = aenderungAnwenden([], { art: 'text', id: 'k-1', text: 'neu', geaendert: '3', vorher: wurzel });
    expect(neu).toEqual([{ ...wurzel, text: 'neu', geaendert: '3' }]);
  });

  it('setzt eine neue Stelle nur, solange es den Kommentar gibt', () => {
    const anker = { zitat: 'b', vorher: '', nachher: '', stelle: 1 };
    expect(aenderungAnwenden([], { art: 'anker', id: 'k-1', anker })).toEqual([]);
    expect(aenderungAnwenden([wurzel], { art: 'anker', id: 'k-1', anker })[0].anker).toEqual(anker);
  });

  it('bildet Fäden, auch ohne ersten Kommentar', () => {
    const spaet: Kommentar = { ...antwort, id: 'k-3', erstellt: '0' };
    expect(faedenBilden([wurzel, antwort, spaet]).map((f) => [f.id, f.antworten.map((k) => k.id)])).toEqual([['k-1', ['k-3', 'k-2']]]);
    const ohne = faedenBilden([antwort]);
    expect(ohne).toEqual([{ id: 'k-1', wurzel: null, antworten: [antwort] }]);
  });

  it('liest Anker an Blöcken und an der ganzen Seite und behält Unbekanntes beim neuen Anker', () => {
    const text = [
      '{"fassung": 1',
      ',"k-c3": {"anker": {"block": {"art": "mermaid-neu", "nr": 2, "auszug": "x", "abdruck": "00000001", "punkt": "A"}}, "autor": "Mac", "erstellt": "2026-12-15T10:00:00.000Z", "text": "Neuere Version"}',
      ',"k-d4": {"anker": {"block": {"art": "diagramm", "nr": 1, "auszug": "flowchart LR", "abdruck": "3f9a0c12", "punkt": "A"}}, "autor": "Mac", "erstellt": "2026-12-15T10:01:00.000Z", "text": "Pfeil fehlt"}',
      ',"k-e5": {"anker": {"seite": true}, "autor": "iPad", "erstellt": "2026-12-15T10:02:00.000Z", "text": "Gliederung?"}',
      '}',
      '',
    ].join('\n');
    const d = gelesen(text);
    expect(d.kommentare[0].anker).toEqual({ block: { art: 'mermaid-neu', nr: 2, auszug: 'x', abdruck: '00000001' } });
    expect(d.kommentare[1].anker).toEqual({ block: { art: 'diagramm', nr: 1, auszug: 'flowchart LR', abdruck: '3f9a0c12' } });
    expect(d.kommentare[2].anker).toEqual({ seite: true });
    expect(kommentareText(d)).toBe(text);
    const k = { ...d.kommentare[1], anker: { block: { art: 'diagramm' as const, nr: 1, auszug: 'flowchart TD', abdruck: 'aaaa0000' } } };
    const zeile = kommentareText(mitKommentaren(d, [d.kommentare[0], k, d.kommentare[2]])).split('\n')[2];
    expect(JSON.parse(zeile.slice(1).replace(/^"k-d4": /, ''))).toMatchObject({ anker: { block: { abdruck: 'aaaa0000', auszug: 'flowchart TD', punkt: 'A' } } });
  });
});

