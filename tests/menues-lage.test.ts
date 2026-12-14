import { describe, expect, it } from 'vitest';
import { berechneLage, platzieren } from '../src/editor/menues/lage';
import { adresseAus, linkVorschlaege } from '../src/editor/menues/links';
import { seitenAnfrage } from '../src/editor/menues/seitenlinks';
import type { EditorKontext, SeitenTreffer } from '../src/editor/vertrag';

const FENSTER = { breite: 800, hoehe: 600 };
const anker = (left: number, top: number) => ({ left, top, right: left + 10, bottom: top + 20 });

describe('Lage schwebender Elemente', () => {
  it('unter dem Anker, wenn Platz ist', () => {
    const lage = berechneLage(anker(100, 100), { breite: 200, hoehe: 150 }, FENSTER);
    expect(lage).toMatchObject({ x: 100, y: 124, seite: 'unten' });
  });
  it('klappt nach oben, wenn unten kein Platz ist', () => {
    const lage = berechneLage(anker(100, 500), { breite: 200, hoehe: 150 }, FENSTER);
    expect(lage.seite).toBe('oben');
    expect(lage.y + 150).toBeLessThanOrEqual(500);
  });
  it('bleibt rechts im Bild', () => {
    const lage = berechneLage(anker(750, 100), { breite: 200, hoehe: 100 }, FENSTER);
    expect(lage.x).toBe(800 - 8 - 200);
  });
  describe('lässt den Block frei, zu dem das Menü gehört', () => {
    const ueberdeckt = (l: { y: number }, hoehe: number, block: { top: number; bottom: number }) => l.y < block.bottom && l.y + hoehe > block.top;
    it('unter dem ganzen Block statt unter dem Griff', () => {
      const block = { left: 60, top: 100, right: 700, bottom: 260 };
      const ohne = berechneLage(anker(30, 100), { breite: 220, hoehe: 200 }, FENSTER);
      expect(ueberdeckt(ohne, 200, block)).toBe(true);
      const lage = berechneLage(anker(30, 100), { breite: 220, hoehe: 200 }, FENSTER, { freilassen: block });
      expect(lage).toMatchObject({ seite: 'unten', y: 264 });
    });
    it('klappt über den Block, nicht über seine erste Zeile (iPad quer, Block unten)', () => {
      const block = { left: 60, top: 380, right: 700, bottom: 470 };
      const lage = berechneLage(anker(30, 380), { breite: 220, hoehe: 260 }, FENSTER, { freilassen: block });
      expect(lage.seite).toBe('oben');
      expect(ueberdeckt(lage, Math.min(260, lage.maxHoehe), block)).toBe(false);
    });
    it('rollt lieber in sich, als den Block zu verdecken', () => {
      const block = { left: 60, top: 200, right: 700, bottom: 380 };
      const lage = berechneLage(anker(30, 200), { breite: 220, hoehe: 400 }, FENSTER, { freilassen: block });
      expect(lage.maxHoehe).toBeGreaterThanOrEqual(160);
      expect(ueberdeckt(lage, lage.maxHoehe, block)).toBe(false);
    });
    it('neben dem Griff einer Tabellenzeile weicht es unter die Zeile aus', () => {
      const zeile = { left: 60, top: 200, right: 700, bottom: 240 };
      const neben = berechneLage(anker(30, 200), { breite: 220, hoehe: 200 }, FENSTER, { seite: 'rechts' });
      expect(ueberdeckt(neben, 200, zeile)).toBe(true);
      const lage = berechneLage(anker(30, 200), { breite: 220, hoehe: 200 }, FENSTER, { seite: 'rechts', freilassen: zeile });
      expect(lage).toMatchObject({ seite: 'unten', y: 244 });
    });
    it('bleibt daneben, wo es die Fläche nicht trifft', () => {
      const lage = berechneLage(anker(30, 200), { breite: 220, hoehe: 200 }, FENSTER, { seite: 'rechts', freilassen: { left: 400, top: 0, right: 700, bottom: 600 } });
      expect(lage.seite).toBe('rechts');
    });
    it('gilt wieder der Anker, wenn der Block fast den ganzen Bildschirm füllt', () => {
      const block = { left: 60, top: 40, right: 700, bottom: 560 };
      const lage = berechneLage(anker(30, 40), { breite: 220, hoehe: 200 }, FENSTER, { freilassen: block });
      expect(lage).toMatchObject({ seite: 'unten', y: 64 });
    });
  });
  it('begrenzt die Höhe, wenn nirgends Platz ist', () => {
    const lage = berechneLage(anker(100, 300), { breite: 200, hoehe: 900 }, FENSTER);
    expect(lage.maxHoehe).toBeLessThan(600);
    expect(lage.y).toBeGreaterThanOrEqual(8);
  });
  it('ragt nie unter den Bereich, auch wenn der Anker darunter liegt (Schreibmarke unter den Meldungen)', () => {
    const bereich = { breite: 390, hoehe: 409 };
    const lage = berechneLage(anker(20, 487), { breite: 300, hoehe: 600 }, bereich);
    expect(lage.seite).toBe('oben');
    expect(lage.maxHoehe).toBe(409 - 4 - 8);
    expect(lage.y + lage.maxHoehe).toBeLessThanOrEqual(409 - 4);
    expect(lage.y).toBeGreaterThanOrEqual(0);
  });
});

/**
 * Rollende Liste wie im Browser: Ohne Höchsthöhe ist sie so hoch wie ihr Inhalt und rollt nicht (der Rollstand fällt
 * auf 0), mit Höchsthöhe rollt sie bis ans Ende ihres Inhalts.
 */
function rollendeListe(inhalt: number, hoechst: number) {
  let rollen = 0;
  const hoehe = () => (liste.style.maxHeight ? Math.min(inhalt, parseFloat(liste.style.maxHeight)) : inhalt);
  const liste = {
    style: { maxHeight: `${hoechst}px`, position: '', left: '', top: '' },
    get scrollTop() {
      return Math.min(rollen, inhalt - hoehe());
    },
    set scrollTop(wert: number) {
      rollen = Math.max(0, Math.min(wert, inhalt - hoehe()));
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 200, bottom: hoehe(), width: 200, height: hoehe() }),
  };
  Object.defineProperty(liste.style, 'maxHeight', {
    get: () => wert,
    set: (neu: string) => {
      wert = neu;
      if (!neu) rollen = 0;
    },
  });
  let wert = `${hoechst}px`;
  return liste;
}

describe('Lage langer Listen beim Rollen', () => {
  it('Neusetzen der Lage behält den Rollstand (Einfügen-Menü lässt sich bis zum Ende rollen)', () => {
    // Gegenprüfung: Jedes Rollen setzt die Lage neu; die Messung nahm die Höchsthöhe weg, der Rollstand fiel
    // auf 0, und "Status" am Ende des Menüs blieb unter dem Fensterrand.
    const liste = rollendeListe(1400, 500);
    liste.scrollTop = 600;
    platzieren(liste as unknown as HTMLElement, anker(100, 40));
    expect(liste.style.maxHeight).not.toBe('');
    expect(liste.scrollTop).toBe(600);
  });
  it('eine kurze Liste verliert eine alte Höchsthöhe', () => {
    const liste = rollendeListe(100, 50);
    platzieren(liste as unknown as HTMLElement, anker(100, 40));
    expect(liste.style.maxHeight).toBe('');
  });
});

describe('Adressen und Seitenlinks', () => {
  it('erkennt Adressen', () => {
    expect(adresseAus('https://beispiel.de/x')).toBe('https://beispiel.de/x');
    expect(adresseAus('beispiel.de')).toBe('https://beispiel.de');
    expect(adresseAus('www.beispiel.de/pfad?a=1')).toBe('https://www.beispiel.de/pfad?a=1');
    expect(adresseAus('../Ordner/Seite.md#anker')).toBe('../Ordner/Seite.md#anker');
    expect(adresseAus('#abschnitt')).toBe('#abschnitt');
    expect(adresseAus('mailto:a@b.example')).toBe('mailto:a@b.example');
  });
  it('Text mit Leerzeichen oder ohne Punkt ist keine Adresse', () => {
    expect(adresseAus('Meine Seite')).toBeNull();
    expect(adresseAus('Projekte')).toBeNull();
  });
  it('schließende Klammern gehören nicht zur Anfrage', () => {
    expect(seitenAnfrage('Plan]]')).toBe('Plan');
    expect(seitenAnfrage('Plan')).toBe('Plan');
  });

  const seiten: SeitenTreffer[] = [
    { titel: 'Plan', pfad: 'Plan.md', ort: '' },
    { titel: 'Planung 2027', pfad: 'Projekte/Planung 2027.md', ort: 'Projekte' },
  ];
  const kontext = { seitenSuchen: (a: string) => seiten.filter((s) => s.titel.toLowerCase().includes(a.toLowerCase())) } as unknown as EditorKontext;

  it('Seiten und "Seite anlegen"', () => {
    const v = linkVorschlaege('plan', kontext);
    expect(v.map((x) => x.art)).toEqual(['seite', 'seite']);
    const neu = linkVorschlaege('Neue Idee', kontext);
    expect(neu).toEqual([{ art: 'anlegen', titel: 'Neue Idee' }]);
  });
  it('Adresse zuerst, ohne "Seite anlegen"', () => {
    expect(linkVorschlaege('beispiel.de', kontext)).toEqual([{ art: 'adresse', href: 'https://beispiel.de' }]);
  });
});
