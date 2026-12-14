/** Bestand der Übersicht aus dem Seitenbaum, Gestaltung der Mappen. */
import { describe, expect, it } from 'vitest';
import type { Knoten } from '../src/kern/vertrag';
import { bestandBilden, nachZeit, passt, zeitGruppe } from '../src/uebersicht/bestand';
import { farbWert, umschlagLesen, umschlagSchreiben, UMSCHLAG_VORGABE } from '../src/uebersicht/umschlag';

const seite = (datei: string, titel: string, kinder: Knoten[] = [], ordner?: string): Knoten =>
  ({ id: datei, art: 'seite', titel, datei, kinder, ...(ordner ? { ordner } : {}) });
const ordner = (pfad: string, titel: string, kinder: Knoten[], extra: Partial<Knoten> = {}): Knoten =>
  ({ id: pfad, art: 'seite', titel, ordner: pfad, kinder, ...extra });

const baum: Knoten[] = [
  seite('Einkauf.md', 'Einkauf'),
  ordner('Mathe', 'Mathe', [
    seite('Mathe/Brüche.md', 'Brüche'),
    ordner('Mathe/Mitschriften', 'Mitschriften', [seite('Mathe/Mitschriften/Stunde 1.handschrift.svg', 'Stunde 1')]),
    ordner('Mathe/Tests', 'Tests', [ordner('Mathe/Tests/Test 1', 'Test 1', [], { mappe: true })]),
  ]),
  ordner('Rezepte', 'Rezepte', [seite('Rezepte/Kuchen.md', 'Kuchen', [seite('Rezepte/Kuchen/Boden.md', 'Boden')], 'Rezepte/Kuchen')]),
  ordner('Handschrift', 'Handschrift', [seite('Handschrift/Notiz.handschrift.svg', 'Notiz'), ordner('Handschrift/Heft', 'Heft', [seite('Handschrift/Heft/1.handschrift.svg', '1')], { heft: true })]),
  ordner('Scans', 'Scans', [ordner('Scans/Brief', 'Brief', [], { mappe: true })]),
];
const zeiten: Record<string, number> = { 'Einkauf.md': 5, 'Mathe/Brüche.md': 9, 'Scans/Brief': 7 };

describe('Bestand der Übersicht', () => {
  const b = bestandBilden(baum, (p) => zeiten[p]);

  it('Ordner oben sind Mappen, Handschrift und Scans nicht', () => {
    expect(b.mappen.map((m) => m.pfad)).toEqual(['Mathe', 'Rezepte']);
  });

  it('Unterordner einer Mappe sind Register; Unterseiten einer Seite bleiben bei ihr', () => {
    expect(b.mappen[0].register.map((r) => r.titel)).toEqual(['Mitschriften', 'Tests']);
    expect(b.mappen[0].register[0].id).toBe('Mathe/Mitschriften');
    expect(b.mappen[1].register.map((r) => r.titel)).toEqual(['Kuchen']);
    const boden = b.dokumente.find((d) => d.titel === 'Boden');
    expect(boden).toMatchObject({ mappe: 'Rezepte', register: 'Kuchen' });
  });

  it('Arten: Markdown, Handschrift, Heft als ein Dokument, Scanmappe als ein Dokument', () => {
    const art = Object.fromEntries(b.dokumente.map((d) => [d.titel, [d.art, d.oeffnen.wie, d.mappe ?? '-']]));
    expect(art['Einkauf']).toEqual(['markdown', 'seite', '-']);
    expect(art['Stunde 1']).toEqual(['handschrift', 'seite', 'Mathe']);
    expect(art['Test 1']).toEqual(['scan', 'scan', 'Mathe']);
    expect(art['Heft']).toEqual(['handschrift', 'heft', '-']);
    expect(art['Brief']).toEqual(['scan', 'scan', '-']);
    expect(art['1']).toBeUndefined();
  });

  it('nach Zeit: neueste zuerst, ohne Zeit am Ende', () => {
    const titel = [...b.dokumente].sort(nachZeit).map((d) => d.titel);
    expect(titel.slice(0, 3)).toEqual(['Brüche', 'Brief', 'Einkauf']);
  });

  it('Suche über alle Wörter im Titel', () => {
    expect(passt({ ...b.dokumente[0], titel: 'Brüche kürzen' }, 'kürz BRÜ')).toBe(true);
    expect(passt({ ...b.dokumente[0], titel: 'Brüche' }, 'Test')).toBe(false);
  });

  it('Zeitgruppen', () => {
    const jetzt = new Date(2026, 11, 14, 12).getTime();
    expect(zeitGruppe(new Date(2026, 11, 14, 8).getTime(), jetzt)).toBe('heute');
    expect(zeitGruppe(new Date(2026, 11, 13, 8).getTime(), jetzt)).toBe('gestern');
    expect(zeitGruppe(new Date(2026, 11, 10).getTime(), jetzt)).toBe('woche');
    expect(zeitGruppe(new Date(2026, 10, 20).getTime(), jetzt)).toBe('monat');
    expect(zeitGruppe(new Date(2026, 0, 1).getTime(), jetzt)).toBe('aelter');
    expect(zeitGruppe(undefined, jetzt)).toBe('unbekannt');
  });
});

describe('Umschlag einer Mappe', () => {
  it('liest und schreibt die Gestaltung genau so zurück', () => {
    const text = umschlagSchreiben({ zweck: 'schule', farbe: 'tuerkis', umschlag: 'karton', symbol: 'fa-solid fa-flask', regal: 'Schule 2026/27', etikett: ['Klasse 8b'], archiv: true });
    const u = umschlagLesen(text);
    expect(u).toEqual({ zweck: 'schule', farbe: 'tuerkis', umschlag: 'karton', symbol: 'fa-solid fa-flask', regal: 'Schule 2026/27', etikett: ['Klasse 8b'], archiv: true });
    expect(umschlagSchreiben(u)).toBe(text);
  });

  it('Unlesbares und Fremdes wird Vorgabe', () => {
    expect(umschlagLesen('kein json')).toEqual(UMSCHLAG_VORGABE);
    const u = umschlagLesen(JSON.stringify({ zweck: 'quatsch', farbe: 'javascript:alert(1)', symbol: '<b>', umschlag: 'stein' }));
    expect(u).toMatchObject({ zweck: 'frei', farbe: 'grau', umschlag: 'glatt', symbol: 'fa-regular fa-folder' });
  });

  it('Farben: Kennung, eigener Wert, Unbekanntes grau', () => {
    expect(farbWert('rot')).toBe('#d6453d');
    expect(farbWert('#123abc')).toBe('#123abc');
    expect(farbWert('quatsch')).toBe('#6f7782');
  });
});

describe('Adresse der Übersicht', () => {
  it('Übersicht und Mappe hin und zurück', async () => {
    const { adresseBilden, adresseLesen } = await import('../src/oberflaeche/logik/adresse');
    const oben = { art: 'uebersicht', speicher: 'lokal', bereich: 'b1' } as const;
    const mappe = { art: 'uebersicht', speicher: 'lokal', bereich: 'b1', mappe: 'Schule/Mathe 8b' } as const;
    for (const ort of [oben, mappe]) {
      const adr = adresseBilden(ort);
      expect(adr).toContain('~uebersicht');
      const u = new URL(adr, 'http://x');
      expect(adresseLesen(u.pathname, u.search, u.hash)).toEqual(ort);
    }
  });
});
