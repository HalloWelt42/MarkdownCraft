/** Ein Kalender für alle Bereiche: welche Jahre die Übersicht zeigt und wie ein fehlendes Jahr entsteht. */
import { describe, expect, it } from 'vitest';
import { eintragLesen, folgejahr, kalenderNeu, kalenderVorgabe, type KalenderAngaben } from '../src/kalender/angaben';
import { angabenFuerJahr, jahreDerUebersicht } from '../src/kalender/bereich';

const kal = (jahr: number, mehr: Partial<KalenderAngaben> = {}): KalenderAngaben => ({ ...kalenderNeu(kalenderVorgabe(jahr)), ...mehr });

describe('jahreDerUebersicht', () => {
  it('zeigt ohne Kalender das laufende Jahr', () => {
    expect(jahreDerUebersicht([], new Date(2026, 4, 3))).toEqual([2026]);
  });

  it('nimmt ab Oktober das nächste Jahr dazu', () => {
    expect(jahreDerUebersicht([], new Date(2026, 8, 30))).toEqual([2026]);
    expect(jahreDerUebersicht([], new Date(2026, 9, 1))).toEqual([2026, 2027]);
  });

  it('stellt alte Kalender davor, ältere zuerst', () => {
    expect(jahreDerUebersicht([kal(2027), kal(2024)], new Date(2026, 11, 14))).toEqual([2024, 2026, 2027]);
  });
});

describe('angabenFuerJahr', () => {
  it('übernimmt beim Folgejahr Einstellungen und Geburtstage', () => {
    const vorjahr = kal(2026, {
      umschlag: kal(2026).umschlag === 'rot' ? 'blau' : 'rot',
      eintraege: { a: { art: 'geburtstag', text: 'Oma', tag: '2026-03-04', geaendert: 1 } },
    });
    const neu = angabenFuerJahr(2027, [vorjahr], 5);
    expect(neu.jahr).toBe(2027);
    expect(neu.umschlag).toBe(vorjahr.umschlag);
    expect(Object.values(neu.eintraege).map((e) => e.tag)).toEqual(['2027-03-04']);
  });

  it('nimmt ohne Vorjahr die Einstellungen des jüngsten Kalenders, ohne Einträge und ohne Schulferien', () => {
    const alt = kal(2024, { aufbau: 'monat', schulferien: true, eintraege: { a: { art: 'termin', text: 'x', tag: '2024-01-02', geaendert: 1 } } });
    const neu = angabenFuerJahr(2026, [alt], 5);
    expect(neu.jahr).toBe(2026);
    expect(neu.aufbau).toBe('monat');
    expect(neu.schulferien).toBe(false);
    expect(neu.eintraege).toEqual({});
  });

  it('nimmt ohne Kalender die Vorgaben', () => {
    expect(angabenFuerJahr(2026, [], 5)).toEqual(kalenderNeu(kalenderVorgabe(2026)));
  });
});

describe('Ort von Mitschrift und Mappe', () => {
  const ort = { bereich: 'b1', name: 'Notizen' };

  it('bleibt beim Lesen erhalten, wenn es Mitschrift oder Mappe gibt', () => {
    expect(eintragLesen({ art: 'termin', tag: '2026-12-14', text: 'x', geaendert: 1, mappe: 'Projekt', ort })?.ort).toEqual(ort);
  });

  it('fällt ohne Mitschrift und Mappe weg, ebenso ohne Bereich', () => {
    expect(eintragLesen({ art: 'termin', tag: '2026-12-14', text: 'x', geaendert: 1, ort })?.ort).toBeUndefined();
    expect(eintragLesen({ art: 'termin', tag: '2026-12-14', text: 'x', geaendert: 1, mappe: 'P', ort: { name: 'n' } })?.ort).toBeUndefined();
  });

  it('wandert nicht ins neue Jahr', () => {
    const k = kal(2026, { eintraege: { a: { art: 'geburtstag', text: 'Oma', tag: '2026-03-04', geaendert: 1, mappe: 'P', ort } } });
    expect(Object.values(folgejahr(k, 5).eintraege)[0].ort).toBeUndefined();
  });
});
