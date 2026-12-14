/**
 * Kern des Notizkalenders: Tage und Kalenderwochen, Feiertage je Land, die Kalenderdatei mit Einträgen und
 * Wiederholungen, die Folge der Doppelseiten und das Fortsetzen ins Folgejahr.
 */
import { describe, expect, it } from 'vitest';
import { abstand, heute, istTag, kalenderwoche, monatsRaster, montagDer, plus, wochentag } from '../src/kalender/datum';
import { feiertage, feiertageVon, ostersonntag } from '../src/kalender/feiertage';
import {
  eintraegeAm, faelltAuf, folgejahr, fortsetzenAb, jahrName, kalenderLesen, kalenderNeu, kalenderSchreiben,
  kalenderVorgabe, kalenderZusammenfuehren, monateVon, tageMitEintraegen, zeitraum, type Eintrag,
} from '../src/kalender/angaben';
import { doppelseiteFuer, doppelseiten, schluesselAus, seitenDatei } from '../src/kalender/seiten';

const e = (x: Partial<Eintrag> & Pick<Eintrag, 'tag'>): Eintrag => ({ art: 'termin', text: 'x', geaendert: 1, ...x });

describe('Tage', () => {
  it('prüft und rechnet über Monats-, Jahres- und Schaltjahrgrenzen', () => {
    expect(istTag('2028-02-29')).toBe(true);
    expect(istTag('2027-02-29')).toBe(false);
    expect(istTag('2027-13-01')).toBe(false);
    expect(plus('2027-12-31', 1)).toBe('2028-01-01');
    expect(plus('2028-03-01', -1)).toBe('2028-02-29');
    // Sommerzeit verschluckt keinen Tag.
    expect(abstand('2027-03-27', '2027-03-29')).toBe(2);
    expect(heute(new Date(2026, 11, 14, 23, 59))).toBe('2026-12-14');
  });
  it('kennt Wochentag, Montag und Kalenderwoche nach ISO', () => {
    expect(wochentag('2026-12-14')).toBe(0);
    expect(wochentag('2026-12-20')).toBe(6);
    expect(montagDer('2026-12-20')).toBe('2026-12-14');
    expect(kalenderwoche('2026-12-14')).toEqual({ jahr: 2026, woche: 51 });
    expect(kalenderwoche('2027-01-01')).toEqual({ jahr: 2026, woche: 53 });
    expect(kalenderwoche('2027-01-04')).toEqual({ jahr: 2027, woche: 1 });
    expect(kalenderwoche('2024-12-30')).toEqual({ jahr: 2025, woche: 1 });
  });
  it('legt einen Monat in Wochen von Montag bis Sonntag', () => {
    const r = monatsRaster('2027-02');
    expect(r[0][0]).toBe('2027-02-01');
    expect(r).toHaveLength(4);
    expect(monatsRaster('2026-12')[0][0]).toBe('2026-11-30');
  });
});

describe('Feiertage', () => {
  it('rechnet Ostern', () => {
    expect(ostersonntag(2026)).toBe('2026-04-05');
    expect(ostersonntag(2027)).toBe('2027-03-28');
    expect(ostersonntag(2038)).toBe('2038-04-25');
  });
  it('unterscheidet freie Tage je Land und leise Tage', () => {
    const bund = feiertage(2027, 'bund');
    expect(bund.get('2027-03-26')).toEqual({ kennung: 'karfreitag', frei: true });
    expect(bund.get('2027-12-24')).toEqual({ kennung: 'heiligabend', frei: false });
    expect(bund.has('2027-01-06')).toBe(false);
    expect(feiertage(2027, 'BY').get('2027-01-06')?.frei).toBe(true);
    expect(feiertage(2027, 'SN').get('2027-11-17')).toEqual({ kennung: 'busstag', frei: true });
    expect(feiertage(2026, 'SN').get('2026-11-18')?.kennung).toBe('busstag');
    expect(feiertage(2027, 'BB').get('2027-03-28')?.frei).toBe(true);
    expect(feiertage(2027, 'NW').get('2027-05-27')?.kennung).toBe('fronleichnam');
  });
  it('nimmt im Schuljahr beide Kalenderjahre', () => {
    const f = feiertageVon('2027-08-01', '2028-07-31', 'bund');
    expect(f.has('2027-10-03')).toBe(true);
    expect(f.has('2028-04-17')).toBe(true);
    expect(f.has('2027-01-01')).toBe(false);
  });
});

describe('Kalenderdatei', () => {
  it('schreibt und liest sich verlustfrei, Unbekanntes bleibt', () => {
    const k = kalenderNeu({ ...kalenderVorgabe(2027), land: 'BY' }, {
      'e-1': e({ tag: '2027-03-01', von: '09:30', ende: '10:00', farbe: 'blau', erinnern: 'stunde' }),
      'e-2': e({ tag: '2027-03-02', art: 'ganztag', text: 'Umzug', mappe: 'Projekte/Umzug' }),
    });
    k.fremd = { neuesFeld: [1, 2] };
    const r = kalenderLesen(kalenderSchreiben(k));
    expect(r.ok && r.kalender).toEqual(k);
  });
  it('verwirft Kaputtes und setzt Vorgaben', () => {
    expect(kalenderLesen('{}').ok).toBe(false);
    expect(kalenderLesen('kein json').ok).toBe(false);
    const r = kalenderLesen(JSON.stringify({ jahr: 2027, aufbau: 'quatsch', notizseiten: 7, eintraege: { a: { art: 'termin', tag: '2027-02-30' }, b: { art: 'sticker', tag: '2027-02-01' }, c: { art: 'aufgabe', tag: '2027-02-01', ende: '10:00', mappe: '  ' } } }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.kalender.aufbau).toBe('woche');
    expect(r.kalender.notizseiten).toBe(8);
    expect(Object.keys(r.kalender.eintraege)).toEqual(['c']);
    expect(r.kalender.eintraege.c.ende).toBeUndefined();
    expect(r.kalender.eintraege.c.mappe).toBeUndefined();
  });
  it('führt zwei Geräte Eintrag für Eintrag zusammen', () => {
    const basis = kalenderNeu(kalenderVorgabe(2027), { a: e({ tag: '2027-01-05', text: 'alt' }) });
    const eigen = kalenderNeu(kalenderVorgabe(2027), { a: e({ tag: '2027-01-05', text: 'neu' }), b: e({ tag: '2027-01-06' }) });
    const fremd = kalenderNeu(kalenderVorgabe(2027), { a: e({ tag: '2027-01-05', text: 'alt' }), c: e({ tag: '2027-01-07' }) });
    const z = kalenderZusammenfuehren(kalenderSchreiben(basis), kalenderSchreiben(eigen), kalenderSchreiben(fremd));
    const r = kalenderLesen(z ?? '');
    expect(r.ok && Object.keys(r.kalender.eintraege).sort()).toEqual(['a', 'b', 'c']);
    expect(r.ok && r.kalender.eintraege.a.text).toBe('neu');
  });
  it('nennt Zeitraum und Namen, auch im Schuljahr', () => {
    expect(zeitraum({ jahr: 2027, beginn: 'januar' })).toEqual({ von: '2027-01-01', bis: '2027-12-31' });
    expect(zeitraum({ jahr: 2027, beginn: 'august' })).toEqual({ von: '2027-08-01', bis: '2028-07-31' });
    expect(jahrName({ jahr: 2027, beginn: 'august' })).toBe('2027/28');
    expect(jahrName({ jahr: 2099, beginn: 'august' })).toBe('2099/00');
    expect(monateVon({ jahr: 2027, beginn: 'august' })[11]).toBe('2028-07');
  });
});

describe('Einträge an einem Tag', () => {
  it('wiederholt wöchentlich, monatlich (am Monatsende) und jährlich', () => {
    expect(faelltAuf(e({ tag: '2027-01-04', wiederholung: 'woche' }), '2027-03-01')).toBe(true);
    expect(faelltAuf(e({ tag: '2027-01-04', wiederholung: 'woche' }), '2026-12-28')).toBe(false);
    expect(faelltAuf(e({ tag: '2027-01-31', wiederholung: 'monat' }), '2027-02-28')).toBe(true);
    expect(faelltAuf(e({ tag: '2027-01-31', wiederholung: 'monat' }), '2027-04-30')).toBe(true);
    expect(faelltAuf(e({ tag: '2024-02-29', art: 'geburtstag' }), '2027-02-28')).toBe(true);
    expect(faelltAuf(e({ tag: '2027-07-01', art: 'ganztag', bis: '2027-07-10' }), '2027-07-10')).toBe(true);
    expect(faelltAuf(e({ tag: '2027-07-01', art: 'ganztag', bis: '2027-07-10' }), '2027-07-11')).toBe(false);
  });
  it('ordnet Geburtstage, Ganztägiges, Termine nach Zeit, Aufgaben', () => {
    const k = { eintraege: {
      a: e({ tag: '2027-05-03', art: 'aufgabe' }), t2: e({ tag: '2027-05-03', von: '14:00' }), t1: e({ tag: '2027-05-03', von: '08:00' }),
      g: e({ tag: '2000-05-03', art: 'geburtstag' }), z: e({ tag: '2027-05-01', art: 'ganztag', bis: '2027-05-05' }),
    } };
    expect(eintraegeAm(k, '2027-05-03').map((x) => x.id)).toEqual(['g', 'z', 't1', 't2', 'a']);
    expect([...tageMitEintraegen(k, '2027-05-01', '2027-05-31')].sort().slice(0, 3)).toEqual(['2027-05-01', '2027-05-02', '2027-05-03']);
  });
});

describe('Doppelseiten', () => {
  it('folgen dem Aufbau Woche: Jahr, je Monat Monatsseite und Wochen, Notizen', () => {
    const s = doppelseiten({ ...kalenderVorgabe(2027) });
    expect(s[0].schluessel).toBe('jahr');
    expect(s[1].schluessel).toBe('monat-2027-01');
    // Die Woche ab dem 28. Dezember 2026 trägt den 1. Januar: sie steht vorne im Januar.
    expect(s[2].schluessel).toBe('woche-2026-12-28');
    expect(s.filter((d) => d.art === 'woche')).toHaveLength(53);
    expect(s.filter((d) => d.art === 'notizen')).toHaveLength(12);
    expect(s[s.length - 1].seiten).toEqual([2 * s.length - 1, 2 * s.length]);
    expect(new Set(s.map((d) => d.schluessel)).size).toBe(s.length);
  });
  it('kennen den Aufbau Tag, Monat und Jahr', () => {
    const tage = doppelseiten({ ...kalenderVorgabe(2027), aufbau: 'tag', monatsseiten: false, jahresuebersicht: false, notizseiten: 0 });
    expect(tage).toHaveLength(183);
    expect(tage[0].schluessel).toBe('tage-2027-01-01');
    const monat = doppelseiten({ ...kalenderVorgabe(2027), aufbau: 'monat', monatsseiten: false, notizseiten: 0 });
    expect(monat.map((d) => d.art)).toEqual(['jahr', ...Array(12).fill('monat')]);
    const jahr = doppelseiten({ ...kalenderVorgabe(2027), aufbau: 'jahr', jahresuebersicht: false, notizseiten: 4 });
    expect(jahr.map((d) => d.schluessel)).toEqual(['jahr', 'notizen-01', 'notizen-02']);
    const gew = doppelseiten({ ...kalenderVorgabe(2027), gewohnheiten: true });
    expect(gew[2].schluessel).toBe('gewohnheiten-2027-01');
  });
  it('findet die Doppelseite eines Tags und den Schlüssel einer Datei', () => {
    const s = doppelseiten(kalenderVorgabe(2027));
    expect(doppelseiteFuer(s, '2027-03-10')?.schluessel).toBe('woche-2027-03-08');
    expect(doppelseiteFuer(s, '2030-01-01')?.schluessel).toBe('woche-2027-12-27');
    expect(schluesselAus(`Kalender/Kalender 2027/${seitenDatei('woche-2027-03-08')}`)).toBe('woche-2027-03-08');
    expect(schluesselAus('Kalender/Kalender 2027/Einkauf.handschrift.svg')).toBeUndefined();
  });
});

describe('Fortsetzen', () => {
  it('beginnt drei Monate vor dem Ende', () => {
    expect(fortsetzenAb({ jahr: 2027, beginn: 'januar' })).toBe('2027-10-01');
    expect(fortsetzenAb({ jahr: 2027, beginn: 'august' })).toBe('2028-05-01');
  });
  it('nimmt Geburtstage und Jährliches mit, keine Ferien und keine Termine', () => {
    const k = kalenderNeu(kalenderVorgabe(2027), {
      g: e({ tag: '2027-02-28', art: 'geburtstag', text: 'Oma' }), j: e({ tag: '2027-06-01', wiederholung: 'jahr', text: 'Jahrestag', mappe: 'Feste/Jahrestag 2027' }),
      t: e({ tag: '2027-06-02' }), f: e({ tag: '2027-07-01', art: 'ganztag', bis: '2027-08-10', herkunft: 'ferien' }),
    });
    const n = folgejahr(k, 5);
    expect(n.jahr).toBe(2028);
    const liste = Object.values(n.eintraege).map((x) => `${x.text} ${x.tag} ${x.herkunft}`).sort();
    expect(liste).toEqual(['Jahrestag 2028-06-01 vorjahr', 'Oma 2028-02-28 vorjahr']);
    // Eine Mappe gehört zu dem einen Tag, sie wandert nicht ins neue Jahr.
    expect(Object.values(n.eintraege).some((x) => x.mappe)).toBe(false);
  });
});
