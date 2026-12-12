import { describe, expect, it } from 'vitest';
import { ankerAus, ankerFinden, ankerVeraltet } from '../src/kern/kommentare/anker';

const TEXT = 'Der Hund bellt laut im Hof. Die Katze schläft auf dem warmen Dach.\nDer Hund schläft im Haus.';

function bereich(text: string, stueck: string, ab = 0) {
  const von = text.indexOf(stueck, ab);
  return { von, bis: von + stueck.length };
}

describe('Kommentare: Anker', () => {
  it('nimmt Ausschnitt, Umgebung und Stelle', () => {
    const { von, bis } = bereich(TEXT, 'Katze');
    const a = ankerAus(TEXT, von, bis);
    expect(a.zitat).toBe('Katze');
    expect(a.vorher).toBe('Der Hund bellt laut im Hof. Die ');
    expect(a.nachher).toBe(TEXT.slice(bis, bis + 32));
    expect(a.nachher).toHaveLength(32);
    expect(a.stelle).toBe(von);
  });

  it('findet die Stelle nach Änderungen davor wieder', () => {
    const a = ankerAus(TEXT, ...Object.values(bereich(TEXT, 'Katze')) as [number, number]);
    const neu = 'Ganz neuer Anfang.\n' + TEXT;
    expect(ankerFinden(a, neu)).toEqual(bereich(neu, 'Katze'));
  });

  it('wählt unter gleichen Ausschnitten den mit passender Umgebung', () => {
    const zweiter = bereich(TEXT, 'Hund', 10);
    const a = ankerAus(TEXT, zweiter.von, zweiter.bis);
    const neu = TEXT.replace('Der Hund bellt', 'Der Hund knurrt');
    expect(ankerFinden(a, neu)).toEqual(bereich(neu, 'Hund', 10));
    const vertauscht = 'Der Hund schläft im Haus.\n' + TEXT.split('\n')[0];
    expect(ankerFinden(a, vertauscht)).toEqual({ von: 4, bis: 8 });
  });

  it('nimmt bei Gleichstand die nächste Fundstelle zur alten Stelle', () => {
    const text = 'xx ab xx ab xx ab xx';
    const a = { zitat: 'ab', vorher: 'zzzz', nachher: 'qqqq', stelle: 9 };
    expect(ankerFinden(a, text)).toBeNull();
    const lang = { zitat: 'abcdefghij', vorher: 'zzzz', nachher: 'qqqq', stelle: 17 };
    const t = 'abcdefghij ... abcdefghij ... abcdefghij';
    expect(ankerFinden(lang, t)).toEqual({ von: 15, bis: 25 });
  });

  it('findet einen geänderten Ausschnitt über seine Umgebung', () => {
    const { von, bis } = bereich(TEXT, 'schläft auf dem warmen');
    const a = ankerAus(TEXT, von, bis);
    const neu = TEXT.replace('schläft auf dem warmen', 'döst auf dem heißen');
    expect(ankerFinden(a, neu)).toEqual(bereich(neu, 'döst auf dem heißen'));
  });

  it('findet einen Ausschnitt am Anfang und am Ende über den Rand', () => {
    const anfang = ankerAus(TEXT, 0, 3);
    const neu = 'Ein' + TEXT.slice(3);
    expect(ankerFinden(anfang, neu)).toEqual({ von: 0, bis: 3 });
    const ende = ankerAus(TEXT, TEXT.length - 5, TEXT.length);
    const neuEnde = TEXT.slice(0, -5) + 'Stall.';
    expect(ankerFinden(ende, neuEnde)).toEqual({ von: TEXT.length - 5, bis: neuEnde.length });
  });

  it('meldet eine ganz gelöschte Stelle als nicht gefunden', () => {
    const { von, bis } = bereich(TEXT, 'Die Katze schläft auf dem warmen Dach.');
    const a = ankerAus(TEXT, von, bis);
    expect(ankerFinden(a, TEXT.replace(' Die Katze schläft auf dem warmen Dach.', ''))).toBeNull();
    expect(ankerFinden(a, 'Etwas ganz anderes.')).toBeNull();
    expect(ankerFinden({ ...a, zitat: '' }, TEXT)).toBeNull();
  });

  it('hängt einen kurzen Ausschnitt ohne passende Umgebung nicht an ein gleiches Wort', () => {
    const { von, bis } = bereich(TEXT, 'Hof');
    const a = ankerAus(TEXT, von, bis);
    expect(ankerFinden(a, 'Ganz anderer Text mit Hof darin.')).toBeNull();
    expect(ankerFinden(a, TEXT.replace('im Hof.', 'im Hof!'))).toEqual(bereich(TEXT, 'Hof'));
  });

  it('schreibt den Anker nur bei echten Änderungen neu', () => {
    const { von, bis } = bereich(TEXT, 'Katze');
    const a = ankerAus(TEXT, von, bis);
    const leicht = TEXT.replace('Hof.', 'Hof!');
    const b = bereich(leicht, 'Katze');
    expect(ankerVeraltet(a, ankerAus(leicht, b.von, b.bis))).toBe(false);
    expect(ankerVeraltet(a, { ...a, zitat: 'Kater' })).toBe(true);
    expect(ankerVeraltet(a, { ...a, vorher: 'ganz anders', nachher: 'auch anders' })).toBe(true);
  });
});
