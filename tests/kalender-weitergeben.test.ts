import { describe, expect, it } from 'vitest';
import { kalenderNeu, kalenderVorgabe, type Eintrag, type KalenderAngaben } from '../src/kalender/angaben';
import { ferienEintragen, termineAlsIcs } from '../src/kalender/weitergeben';

function mit(eintraege: Record<string, Eintrag>): KalenderAngaben {
  return kalenderNeu(kalenderVorgabe(2027), eintraege);
}

const e = (x: Partial<Eintrag>): Eintrag => ({ art: 'termin', tag: '2027-03-04', text: 'Probe', geaendert: 1, ...x });

describe('Schulferien eintragen', () => {
  it('ersetzt frühere Ferien und lässt alles andere stehen', () => {
    let n = 0;
    const k = mit({ a: e({ text: 'Zahnarzt' }), alt: e({ art: 'ganztag', herkunft: 'ferien', text: 'Alt' }) });
    const neu = ferienEintragen(k, [{ name: 'Osterferien', von: '2027-03-22', bis: '2027-04-03' }, { name: 'Brückentag', von: '2027-05-07', bis: '2027-05-07' }], 5, () => `f${++n}`);
    expect(Object.keys(neu.eintraege).sort()).toEqual(['a', 'f1', 'f2']);
    expect(neu.eintraege.f1).toMatchObject({ art: 'ganztag', tag: '2027-03-22', bis: '2027-04-03', herkunft: 'ferien', text: 'Osterferien' });
    expect(neu.eintraege.f2.bis).toBeUndefined();
    expect(k.eintraege.alt).toBeDefined();
  });
});

describe('Termine als Kalenderdatei', () => {
  const k = mit({
    t: e({ von: '09:30', ende: '10:15', text: 'Elternabend, Raum 3; bitte pünktlich' }),
    g: e({ art: 'geburtstag', tag: '2027-06-12', text: 'Oma' }),
    w: e({ art: 'ganztag', tag: '2027-07-01', bis: '2027-07-03', text: 'Ausflug' }),
    a: e({ art: 'aufgabe', tag: '2027-02-01', text: 'Steuer', erledigt: true }),
    s: e({ art: 'sticker', sticker: 'reise' }),
    f: e({ art: 'ganztag', herkunft: 'ferien', text: 'Sommerferien' }),
    r: e({ von: '18:00', text: 'Chor', wiederholung: 'woche' }),
  });
  const { text, anzahl } = termineAlsIcs(k, 'Kalender 2027', 'kalender-2027', Date.UTC(2026, 11, 14, 8, 0, 0));

  it('nimmt getippte Einträge, aber keine Sticker und keine Ferien', () => {
    expect(anzahl).toBe(5);
    expect(text).not.toContain('Sommerferien');
    expect(text.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('schreibt Zeiten, Ganztägiges, Geburtstage und Aufgaben nach RFC 5545', () => {
    expect(text).toContain('DTSTART:20270304T093000\r\nDTEND:20270304T101500');
    expect(text).toContain('SUMMARY:Elternabend\\, Raum 3\\; bitte pünktlich');
    expect(text).toContain('DTSTART;VALUE=DATE:20270612\r\nDTEND;VALUE=DATE:20270613\r\nRRULE:FREQ=YEARLY');
    expect(text).toContain('DTSTART;VALUE=DATE:20270701\r\nDTEND;VALUE=DATE:20270704');
    expect(text).toContain('BEGIN:VTODO');
    expect(text).toContain('STATUS:COMPLETED');
    expect(text).toContain('RRULE:FREQ=WEEKLY');
    expect(text).toContain('UID:t@kalender-2027');
    expect(text).toContain('DTSTAMP:20261214T080000Z');
  });

  it('faltet lange Zeilen ohne ein Zeichen zu teilen', () => {
    const lang = mit({ x: e({ text: 'Ü'.repeat(120) }) });
    const zeilen = termineAlsIcs(lang, 'K', 'k', 0).text.split('\r\n');
    for (const z of zeilen) expect(new TextEncoder().encode(z).length).toBeLessThanOrEqual(75);
    const zusammen = termineAlsIcs(lang, 'K', 'k', 0).text.replace(/\r\n /g, '');
    expect(zusammen).toContain(`SUMMARY:${'Ü'.repeat(120)}`);
  });
});
