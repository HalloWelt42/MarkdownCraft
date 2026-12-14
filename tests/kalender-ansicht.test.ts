/**
 * Notizkalender: Ansichten, Aufbau der Doppelseiten, gezeichnetes Papier, Wahl der Werkzeuge, Kennwort,
 * Suche, Erinnerungen und Handschrift zu Termin.
 */
import { describe, expect, it } from 'vitest';
import { kalenderNeu, kalenderVorgabe, tageMitEintraegen, zeitraum, type Eintrag, type KalenderAngaben } from '../src/kalender/angaben';
import { ansichtVon, bezugstag, doppelseiteFuerAnsicht, imKalender } from '../src/kalender/ansicht';
import { DOPPELSEITE, doppelseitenAufbau, SEITE, tagesfelder } from '../src/kalender/aufbau';
import { doppelseitenSvg, TELEFON_SCHRIFT, type KalenderWorte } from '../src/kalender/bild';
import { erinnerungsfenster, faellig } from '../src/kalender/erinnern';
import { feiertageVon } from '../src/kalender/feiertage';
import { abdruckBilden, kennwortPasst } from '../src/kalender/kennwort';
import { terminAusText } from '../src/kalender/schrift';
import { doppelseiten } from '../src/kalender/seiten';
import { eintraegeSuchen } from '../src/kalender/suche';
import { KALENDER_EINSTELLUNG_VORGABE, kalenderEinstellungLesen } from '../src/kalender/wahl';

const e = (x: Partial<Eintrag>): Eintrag => ({ art: 'termin', tag: '2027-03-04', text: 'Probe', geaendert: 1, ...x });

function mit(eintraege: Record<string, Eintrag>, wahl: Partial<Parameters<typeof kalenderNeu>[0]> = {}): KalenderAngaben {
  return kalenderNeu({ ...kalenderVorgabe(2027), ...wahl }, eintraege);
}

const W: KalenderWorte = {
  monate: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  tage: ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'],
  tageKurz: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'],
  woche: (n) => `Woche ${n}`,
  feiertag: Object.fromEntries(
    ['neujahr', 'dreikoenige', 'frauentag', 'karfreitag', 'ostersonntag', 'ostermontag', 'arbeit', 'himmelfahrt', 'pfingstsonntag', 'pfingstmontag', 'fronleichnam', 'mariaHimmelfahrt', 'kindertag', 'einheit', 'reformation', 'allerheiligen', 'busstag', 'heiligabend', 'weihnachten1', 'weihnachten2', 'silvester'].map((k) => [k, `F:${k}`]),
  ) as KalenderWorte['feiertag'],
  notizen: 'Notizen', ziele: 'Ziele', gewohnheiten: 'Gewohnheiten', gewohnheit: 'Gewohnheit', rueckblickMonat: 'Rückblick', rueckblickWoche: 'Rückblick der Woche',
  tippenOeffnet: 'Tippen öffnet', monateVonBis: (von: string, bis: string) => `${von} bis ${bis}`, monateUnterstrichen: (s: string) => `${s}, unterstrichen`,
  geburtstageIm: (m) => `Geburtstage im ${m}`, feiertage: 'Feiertage', keine: 'Keine',
};

describe('Ansichten', () => {
  const k = mit({});
  const seiten = doppelseiten(k);

  it('findet zu jedem Tag Jahr, Monat und Woche', () => {
    const woche = doppelseiteFuerAnsicht(seiten, 'woche', '2027-03-04');
    const monat = doppelseiteFuerAnsicht(seiten, 'monat', '2027-03-04');
    const jahr = doppelseiteFuerAnsicht(seiten, 'jahr', '2027-03-04');
    expect(woche && ansichtVon(woche)).toBe('woche');
    expect(monat?.schluessel).toBe('monat-2027-03');
    expect(jahr && ansichtVon(jahr)).toBe('jahr');
  });

  it('bezieht die erste Woche auf den Kalender, auch wenn sie im Vorjahr beginnt', () => {
    const erste = doppelseiteFuerAnsicht(seiten, 'woche', '2027-01-01')!;
    const t = bezugstag(erste, k, '2026-12-14');
    expect(imKalender(k, '2027-01-01')).toBe(true);
    expect(imKalender(k, '2026-12-28')).toBe(false);
    expect(t >= '2026-12-28' && t <= '2027-01-03').toBe(true);
    const { von } = zeitraum(k);
    expect(t < von ? von : t).toBe('2027-01-01');
  });
});

describe('Aufbau und Papier', () => {
  const k = mit({ z: e({ tag: '2027-03-04', von: '09:30', text: 'Zahnarzt' }) }, { gewohnheiten: true, rueckblick: true });
  const seiten = doppelseiten(k);
  const { von, bis } = zeitraum(k);
  const daten = { worte: W, feiertage: feiertageVon(von, bis, 'bund'), heute: '2027-03-04', markiert: tageMitEintraegen(k, von, bis), geburtstage: () => [] };

  it('legt eine Woche als sieben Tagesfelder auf zwei Seiten, Montag links, Sonntag rechts', () => {
    const d = doppelseiteFuerAnsicht(seiten, 'woche', '2027-03-04')!;
    const a = doppelseitenAufbau(d, k, '2027');
    const tage = tagesfelder(a);
    expect(tage).toHaveLength(7);
    expect(a.links.felder.some((f) => f.tag === '2027-03-01')).toBe(true);
    expect(a.rechts.felder.some((f) => f.tag === '2027-03-07')).toBe(true);
    for (const f of tage) expect(f.x + f.b).toBeLessThanOrEqual(DOPPELSEITE.breite);
  });

  it('zeichnet jede Doppelseite ohne kaputte Zahlen, mit dem Feiertag rechts im Kopf des Tags (Entwurf)', () => {
    for (const d of seiten.slice(0, 12)) {
      const svg = doppelseitenSvg(doppelseitenAufbau(d, k, '2027'), daten);
      expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    }
    const ostern = doppelseiteFuerAnsicht(seiten, 'woche', '2027-03-29')!;
    const a = doppelseitenAufbau(ostern, k, '2027');
    const svg = doppelseitenSvg(a, daten);
    const feld = tagesfelder(a).find((f) => f.tag === '2027-03-29')!;
    expect(svg).toContain('F:ostermontag');
    expect(svg).toMatch(new RegExp(`x="${feld.x + feld.b}" y="[\\d.]+" font-size="[\\d.]+" text-anchor="end"[^>]*>F:ostermontag`));
    expect(SEITE.breite * 2).toBe(DOPPELSEITE.breite);
  });

  it('druckt am Telefon eine Stufe größer und fetter, ohne Angabe wie bisher', () => {
    const a = doppelseitenAufbau(seiten[3], k, '2027');
    const groessen = (svg: string) => [...svg.matchAll(/font-size="([\d.]+)"/g)].map((m) => +m[1]);
    const normal = doppelseitenSvg(a, daten);
    const telefon = doppelseitenSvg(a, { ...daten, schrift: TELEFON_SCHRIFT });
    expect(groessen(telefon)).toHaveLength(groessen(normal).length);
    groessen(telefon).forEach((g, i) => expect(g).toBeCloseTo(groessen(normal)[i] * TELEFON_SCHRIFT.faktor, 0));
    expect(normal).not.toContain('font-weight:700');
    expect(telefon).toContain('font-weight:700');
    expect(telefon).not.toMatch(/style="font-family:inherit;fill:[^;"]+"/);
  });
});

describe('Wahl der Werkzeuge', () => {
  it('liest Gespeichertes, Unbekanntes gilt als Vorgabe', () => {
    expect(kalenderEinstellungLesen(null)).toEqual(KALENDER_EINSTELLUNG_VORGABE);
    const g = kalenderEinstellungLesen({ werkzeug: 'marker', tinte: 'farbe-rot', marker: 'quatsch', mitteilung: true, kennwort: { salz: 'a', abdruck: 'b', runden: 0 } });
    expect(g.werkzeug).toBe('marker');
    expect(g.tinte).toBe('farbe-rot');
    expect(g.marker).toBe(KALENDER_EINSTELLUNG_VORGABE.marker);
    expect(g.mitteilung).toBe(true);
    expect(g.kennwort).toBeNull();
  });
});

describe('Kennwort', () => {
  it('speichert nur einen Abdruck und erkennt das richtige Kennwort', async () => {
    const a = await abdruckBilden('geheim', 1000);
    expect(JSON.stringify(a)).not.toContain('geheim');
    expect(await kennwortPasst('geheim', a)).toBe(true);
    expect(await kennwortPasst('Geheim', a)).toBe(false);
    const b = await abdruckBilden('geheim', 1000);
    expect(b.salz).not.toBe(a.salz);
  });
});

describe('Suche', () => {
  const k = mit({
    b: e({ tag: '2027-05-02', text: 'Zahnarzt Kontrolle' }),
    a: e({ tag: '2027-02-10', von: '08:00', text: 'zahnarzt' }),
    c: e({ tag: '2027-01-01', text: 'Friseur' }),
  });

  it('findet ohne Groß und Klein, nach Tag sortiert', () => {
    expect(eintraegeSuchen(k, 'ZAHN').map((t) => t.id)).toEqual(['a', 'b']);
    expect(eintraegeSuchen(k, '   ')).toEqual([]);
    expect(eintraegeSuchen(k, 'Bäcker')).toEqual([]);
  });
});

describe('Erinnerungen', () => {
  const k = mit({
    m: e({ tag: '2027-03-04', text: 'Müll', erinnern: 'morgen' }),
    s: e({ tag: '2027-03-04', von: '14:00', text: 'Zahnarzt', erinnern: 'stunde' }),
    w: e({ tag: '2027-02-25', von: '18:00', text: 'Chor', erinnern: 'morgen', wiederholung: 'woche' }),
    o: e({ tag: '2027-03-04', von: '10:00', text: 'Ohne' }),
  });
  const um = (h: number, mi = 0) => new Date(2027, 2, 4, h, mi);

  it('erinnert am Morgen ab acht und eine Stunde vor der Uhrzeit', () => {
    expect(faellig(k, um(7, 59), new Set()).map((f) => f.id)).toEqual([]);
    expect(faellig(k, um(8), new Set()).map((f) => f.id).sort()).toEqual(['m', 'w']);
    expect(faellig(k, um(12, 59), new Set()).map((f) => f.id).sort()).toEqual(['m', 'w']);
    expect(faellig(k, um(13, 5), new Set()).map((f) => f.id).sort()).toEqual(['m', 's', 'w']);
    expect(faellig(k, um(14, 0), new Set()).map((f) => f.id).sort()).toEqual(['m', 'w']);
  });

  it('erinnert je Tag nur einmal und an wiederholten Tagen neu', () => {
    const schon = new Set(faellig(k, um(9), new Set()).map((f) => f.kennung));
    expect(faellig(k, um(10), schon)).toEqual([]);
    expect(faellig(k, new Date(2027, 2, 11, 9), schon).map((f) => f.id)).toEqual(['w']);
  });

  it('kennt kein Fenster ohne Erinnerung oder ohne Uhrzeit bei "eine Stunde vorher"', () => {
    expect(erinnerungsfenster(e({ erinnern: undefined }), '2027-03-04')).toBeNull();
    expect(erinnerungsfenster(e({ erinnern: 'stunde', von: undefined }), '2027-03-04')).toBeNull();
  });
});

describe('Handschrift zu Termin', () => {
  it('nimmt eine Uhrzeit heraus und lässt den Text', () => {
    expect(terminAusText('14 Uhr Zahnarzt')).toEqual({ text: 'Zahnarzt', von: '14:00' });
    expect(terminAusText('Zahnarzt um 9.15')).toEqual({ text: 'Zahnarzt', von: '09:15' });
    expect(terminAusText('Elternabend 19:30 h, Raum 3')).toEqual({ text: 'Elternabend, Raum 3', von: '19:30' });
    expect(terminAusText('  Milch\nkaufen ')).toEqual({ text: 'Milch kaufen' });
    expect(terminAusText('Seite 25 lesen')).toEqual({ text: 'Seite 25 lesen' });
  });
});
