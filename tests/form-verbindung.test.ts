/** Enden von Linien aneinanderhängen, mitziehen und wieder lösen. */
import { describe, expect, it } from 'vitest';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { formAus, formNeu, type Form, type OffeneForm, type Ort } from '../src/handschrift/formen/modell';
import { endeAnlegen, istVerbunden, loesen, mitziehen, mitziehenAlle, partner } from '../src/handschrift/formen/verbindung';
import { neuesBlatt } from '../src/handschrift/modell';

const linie = (a: Ort, b: Ort, extra: Partial<OffeneForm> = {}): OffeneForm =>
  ({ ...(formAus({ art: 'linie', a, b }, { farbe: 'text', staerke: 3, fuellung: false, beginn: 1 }) as OffeneForm), ...extra });

describe('Enden verbinden', () => {
  const eins = linie({ x: 0, y: 0 }, { x: 100, y: 0 });
  const zwei = linie({ x: 200, y: 50 }, { x: 104, y: 3 });

  it('ein gezogenes Ende rastet am nahen Ende einer anderen Linie ein und hängt dann an ihr', () => {
    const neu = endeAnlegen(zwei, 'b', [eins, zwei], 10);
    expect(neu.b).toEqual({ x: 100, y: 0 });
    expect(neu.enden).toEqual({ b: { id: eins.id, ende: 'b' } });
    expect(istVerbunden(neu, [eins, neu])).toBe(true);
    expect(istVerbunden(eins, [eins, neu])).toBe(true);
    expect(istVerbunden(eins, [eins, neu], 'a')).toBe(false);
  });

  it('zu weit weg rastet nichts ein', () => {
    expect(endeAnlegen(zwei, 'b', [eins, zwei], 3)).toBe(zwei);
  });

  it('bewegt sich das Ende der einen Linie, zieht das verbundene Ende der anderen mit, in beide Richtungen', () => {
    const zweiV = endeAnlegen(zwei, 'b', [eins, zwei], 10);
    const formen: Form[] = [eins, zweiV];
    // Die Linie, an der gehängt wurde, bewegt sich
    const einsNeu = { ...eins, b: { x: 120, y: 10 } };
    const paare = mitziehen(eins, einsNeu, formen);
    expect(paare).toHaveLength(1);
    expect((paare[0][1] as OffeneForm).b).toEqual({ x: 120, y: 10 });
    expect((paare[0][1] as OffeneForm).a).toEqual({ x: 200, y: 50 });
    // Die Linie, die gehängt wurde, bewegt sich
    const zweiNeu = { ...zweiV, b: { x: 90, y: -5 } };
    const zurueck = mitziehen(zweiV, zweiNeu, formen);
    expect((zurueck[0][1] as OffeneForm).b).toEqual({ x: 90, y: -5 });
    expect(zurueck[0][1].id).toBe(eins.id);
  });

  it('ein unbewegtes Ende zieht nichts mit, ebenso Formen in derselben Auswahl', () => {
    const zweiV = endeAnlegen(zwei, 'b', [eins, zwei], 10);
    const formen: Form[] = [eins, zweiV];
    expect(mitziehen(eins, { ...eins, a: { x: -10, y: 0 } }, formen)).toEqual([]);
    const einsNeu = { ...eins, b: { x: 120, y: 10 } };
    expect(mitziehenAlle([[eins, einsNeu], [zweiV, zweiV]], formen)).toEqual([]);
  });

  it('Lösen trennt die Verbindungen in beide Richtungen', () => {
    const zweiV = endeAnlegen(zwei, 'b', [eins, zwei], 10);
    const formen: Form[] = [eins, zweiV];
    const vonEins = loesen(eins, formen);
    expect(vonEins).toHaveLength(1);
    expect((vonEins[0][1] as OffeneForm).enden).toBeUndefined();
    const vonZwei = loesen(zweiV, formen);
    expect((vonZwei[0][1] as OffeneForm).enden).toBeUndefined();
    expect(partner(eins, 'b', [eins, vonZwei[0][1]])).toEqual([]);
  });

  it('eine Kennung, die es nicht gibt, bindet nichts; eine Kopie hängt an nichts', () => {
    const lose = { ...zwei, enden: { b: { id: 'f-weg', ende: 'a' as const } } };
    expect(istVerbunden(lose, [eins, lose])).toBe(false);
    expect((formNeu(endeAnlegen(zwei, 'b', [eins, zwei], 10)) as OffeneForm).enden).toBeUndefined();
  });

  it('die Verbindung steht in der Datei und kommt gleich zurück', () => {
    const zweiV = endeAnlegen(zwei, 'b', [eins, zwei], 10);
    const b = { ...neuesBlatt(), formen: [eins, zweiV] };
    const text = blattSchreiben(b);
    expect(text).toContain(`kt:enden="b:${eins.id}:b"`);
    const r = blattLesen(text);
    if (!r.ok) throw new Error(r.grund);
    expect((r.blatt.formen[1] as OffeneForm).enden).toEqual({ b: { id: eins.id, ende: 'b' } });
    expect(blattSchreiben(r.blatt)).toBe(text);
  });
});
