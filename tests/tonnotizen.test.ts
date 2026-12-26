/**
 *, Tonnotizen: Schreibweise in der Seite, Text aus Abschnitten, Verweise beim Verschieben, Adresse, Block im
 * Editor und das Nachreichen von Aufnahmen, die auf dem Gerät liegen geblieben sind.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TonnotizAnbindung, TonnotizStand } from '../src/editor/vertrag';
import { medienPaket } from '../src/editor/erweiterungen/medien';
import { AnbindungsFehler, anbindungen } from '../src/kern/anbindungen.svelte';
import { linksAnpassen } from '../src/kern/links';
import { adresseBilden, adresseLesen, ortAusZustand } from '../src/oberflaeche/logik/adresse';
import { tondienst } from '../src/oberflaeche/tonnotizen/dienst';
import { geraet, type GeraeteAufnahme } from '../src/oberflaeche/tonnotizen/geraet';
import { tonnotizen } from '../src/oberflaeche/tonnotizen/notizen.svelte';
import { OrdnerSuche } from '../src/oberflaeche/tonnotizen/ordnerSuche.svelte';
import { TEXTE_TON as T } from '../src/texte/tonnotizen';
import {
  absaetzeAus, alsMarkdown, balken, dauerZiffern, ordnerFinden, ordnerMitInhalt, ordnerSortieren, saetzeAus, seiteAus, tonnotizAus, tonnotizKennung, tonnotizZeile, tonnotizenImText, type TonAbschnitt, type Tonnotiz,
} from '../src/tonnotizen/modell';
import { editorBauen, kontextAttrappe, rundlauf, warten } from './medien-hilfen';

const ID = '0f8b1c1e-3a52-4d0e-9b77-2f6a1c0d9e10';
const ZEILE = `[Regal ausmessen](~tonnotizen/${ID} "tonnotiz")`;

const abschnitt = (start: number, ende: number, text: string, sprecher: string | null = null): TonAbschnitt => ({ start, ende, text, sprecher });
const notiz = (mehr: Partial<Tonnotiz> = {}): Tonnotiz => ({
  id: ID, name: 'Regal ausmessen', ordner: '', art: 'ton', dauer: 42, aufgenommen: null, mitText: true, anfang: '', verwendet: [], arbeit: null, ...mehr,
});

describe('Ordner', () => {
  it('nennt nur wirklich leere Ordner leer', () => {
    const o = (ordner: string, anzahl: number) => ({ ordner, anzahl });
    const alle = [o('', 3), o('REKO', 0), o('REKO/2026', 0), o('REKO/2026/01_Januar', 1), o('REKO/2026/02_Februar', 0), o('REKO 2', 0), o('Haus', 2), o('Haus/Keller', 1)];
    expect(ordnerMitInhalt(alle).map((x) => x.ordner)).toEqual(['REKO/2026/01_Januar', 'REKO/2026/02_Februar', 'REKO 2', 'Haus', 'Haus/Keller']);
    // Sind die Unterordner weg, wird der äußere selbst löschbar.
    expect(ordnerMitInhalt([o('REKO', 0)])).toEqual([o('REKO', 0)]);
  });
});

describe('Ordnerliste', () => {
  const o = (ordner: string, anzahl: number) => ({ ordner, anzahl });
  const alle = [o('Haus', 2), o('REKO/2026/10_Oktober', 1), o('REKO/2026/2_Februar', 5), o('Äpfel', 2)];
  const namen = (l: { ordner: string }[]) => l.map((x) => x.ordner);

  it('sortiert nach Name mit Zahlen und Umlauten und nach Anzahl', () => {
    expect(namen(ordnerSortieren(alle, 'name'))).toEqual(['Äpfel', 'Haus', 'REKO/2026/2_Februar', 'REKO/2026/10_Oktober']);
    expect(namen(ordnerSortieren(alle, 'nameAb'))).toEqual(['REKO/2026/10_Oktober', 'REKO/2026/2_Februar', 'Haus', 'Äpfel']);
    expect(namen(ordnerSortieren(alle, 'anzahl'))).toEqual(['REKO/2026/2_Februar', 'Äpfel', 'Haus', 'REKO/2026/10_Oktober']);
  });

  it('findet über den Namen und über Treffer in den Notizen', () => {
    expect(namen(ordnerFinden(alle, 'reko okt', null))).toEqual(['REKO/2026/10_Oktober']);
    expect(namen(ordnerFinden(alle, 'regal', new Map([['Haus', 1]])))).toEqual(['Haus']);
    expect(ordnerFinden(alle, ' ', null)).toHaveLength(4);
  });

  it('zählt Treffer über alle Schübe je Ordner', async () => {
    const seite = (ab: number, n: number) => ({ gesamt: 201, alle: 300, ordner: alle, eintraege: Array.from({ length: n }, (_, i) => notiz({ id: `${ab + i}`, ordner: ab ? 'Äpfel' : 'Haus' })) });
    const rufe = vi.spyOn(tondienst, 'liste').mockResolvedValueOnce(seite(0, 200)).mockResolvedValueOnce(seite(200, 1));
    const s = new OrdnerSuche();
    await s.laden('regal');
    expect(rufe).toHaveBeenCalledTimes(2);
    expect([...(s.treffer ?? [])]).toEqual([['Haus', 200], ['Äpfel', 1]]);
    rufe.mockRestore();
  });
});

describe('Schreibweise', () => {
  const ed = editorBauen();

  it('kommt unverändert zurück, auch zwischen Text und mit Klammern im Namen', () => {
    for (const md of [ZEILE, `Davor\n\n${ZEILE}\n\nDanach`, tonnotizZeile({ id: ID, name: 'Maße [neu]' })]) {
      expect(rundlauf(ed, md)).toBe(md);
      expect(rundlauf(ed, rundlauf(ed, md))).toBe(md);
    }
  });

  it('wird ein Block, im Fließtext und ohne gültige Kennung bleibt es ein Link', () => {
    const arten = (md: string) => {
      ed.commands.setContent(md, { contentType: 'markdown' });
      const namen: string[] = [];
      ed.state.doc.descendants((k) => void namen.push(k.type.name));
      return namen;
    };
    expect(arten(ZEILE)).toContain('tonnotiz');
    expect(arten(`Hör ${ZEILE} an`)).not.toContain('tonnotiz');
    expect(arten('[X](~tonnotizen/abc "tonnotiz")')).not.toContain('tonnotiz');
  });

  it('findet Kennungen im Text ohne Doppel', () => {
    expect(tonnotizenImText(`${ZEILE}\n\n${ZEILE}`)).toEqual([ID]);
    expect(tonnotizenImText('nichts')).toEqual([]);
    expect(tonnotizKennung(`~tonnotizen/${ID}/x`)).toBeNull();
  });

  it('bleibt beim Verschieben der Seite, wie es ist', () => {
    const text = `${ZEILE}\n\n![a](assets/a.png)`;
    const neu = linksAnpassen(text, { altBasis: 'Ordner/Seite.md', neuBasis: 'Anders/Tief/Seite.md', umzug: () => null });
    expect(neu.text).toContain(ZEILE);
  });
});

describe('Text aus der Notiz', () => {
  it('beginnt nach einer Pause und bei anderem Sprecher einen Absatz', () => {
    expect(absaetzeAus([abschnitt(0, 2, 'Eins.'), abschnitt(2.1, 4, 'Zwei.'), abschnitt(6, 8, 'Drei.')])).toEqual(['Eins. Zwei.', 'Drei.']);
    expect(absaetzeAus([abschnitt(0, 2, 'Hallo.', 'A'), abschnitt(2, 3, 'Ja.', 'B')])).toEqual(['A: Hallo.', 'B: Ja.']);
    expect(absaetzeAus([])).toEqual([]);
  });

  it('zerlegt in Sätze für Aufgaben', () => {
    expect(saetzeAus([abschnitt(0, 2, 'Bretter kaufen. Dübel'), abschnitt(2, 4, 'holen.')], 'de')).toEqual(['Bretter kaufen.', 'Dübel holen.']);
  });

  it('macht aus Gesprochenem kein Markdown', () => {
    expect(alsMarkdown('1. Punkt *wichtig*')).toBe('1\\. Punkt \\*wichtig\\*');
    expect(alsMarkdown('# Rauten')).toBe('\\# Rauten');
    const seite = seiteAus(notiz(), [abschnitt(0, 1, '- kein Punkt')]);
    expect(seite).toBe(`${ZEILE}\n\n\\- kein Punkt\n`);
  });

  it('schreibt Dauern und fasst die Welle zusammen', () => {
    expect([0, 59.9, 61, 3725].map(dauerZiffern)).toEqual(['00:00', '00:59', '01:01', '1:02:05']);
    expect(balken([1, 9, 2, 4], 2)).toEqual([9, 4]);
    expect(balken([5], 3)).toEqual([5, 5, 5]);
  });

  it('lehnt eine Antwort ohne Kennung ab', () => {
    expect(() => tonnotizAus({ name: 'x' })).toThrow();
    expect(tonnotizAus({ id: ID.toUpperCase(), auftrag: { fortschritt: 0.5 } })).toMatchObject({ id: ID, mitText: false, arbeit: { fortschritt: 0.5 } });
  });

  it('zeigt die Aufnahmezeit, nicht den letzten Eingriff an der Datei', () => {
    const roh = { id: ID, name: 'Regal', geaendert_am: '2026-12-25T07:30:41Z' };
    expect(tonnotizAus({ ...roh, aufgenommen_am: '2026-10-30T10:28:00Z' }).aufgenommen?.toISOString()).toBe('2026-10-30T10:28:00.000Z');
    expect(tonnotizAus({ ...roh, aufgenommen_am: null }).aufgenommen?.toISOString()).toBe('2026-12-25T07:30:41.000Z');
  });
});

describe('Adresse', () => {
  it('Liste und einzelne Notiz im Rundlauf', () => {
    for (const ort of [{ art: 'tonnotizen', speicher: 'nas', bereich: 'b' }, { art: 'tonnotizen', speicher: 'nas', bereich: 'b', id: ID }] as const) {
      const u = new URL(adresseBilden(ort), 'https://markdowncraft.test');
      expect(adresseLesen(u.pathname, u.search, u.hash)).toEqual(ort);
    }
    expect(adresseBilden({ art: 'tonnotizen', speicher: 'nas', bereich: 'b' })).toBe('/nas/b/~tonnotizen');
    expect(ortAusZustand).toBeTypeOf('function');
  });
});

describe('Block in der Seite', () => {
  function anbindung(stand: () => Promise<TonnotizStand | null>, mehr: Partial<TonnotizAnbindung> = {}): TonnotizAnbindung {
    return {
      bereit: () => true, aufnehmenMoeglich: () => true, holen: stand, beiAenderung: () => () => undefined, aufnehmen: async () => ({ id: ID, name: 'Neu' }),
      weiterAufnehmen: () => undefined, waehlen: async () => null, oeffnen: () => undefined, umbenennen: async (_id, name) => name, ...mehr,
    };
  }

  it('zeigt den Namen der Notiz und sagt, wenn es sie nicht mehr gibt', async () => {
    let da: TonnotizStand | null = { notiz: notiz({ name: 'Umbenannt' }), abschnitte: [], ton: null };
    let geaendert = () => undefined as void;
    const kontext = { ...kontextAttrappe(), tonnotizen: anbindung(async () => da, { beiAenderung: (f) => ((geaendert = f), () => undefined) }) };
    const ed = editorBauen(kontext);
    ed.commands.setContent(ZEILE, { contentType: 'markdown' });
    await warten();
    const dom = ed.view.dom;
    expect(dom.querySelector('.kt-tonnotiz-name')?.textContent).toBe('Umbenannt');
    expect(dom.querySelector('.kt-tonnotiz-lage')?.textContent).toBe('');
    da = null;
    geaendert();
    await warten();
    expect(dom.querySelector('.kt-tonnotiz-lage')?.textContent).toBe(T.fehlt);
    // Anzeigen ändert die Datei nie.
    expect(ed.getMarkdown().trim()).toBe(ZEILE);
    ed.destroy();
  });

  it('zeigt ohne Verbindung den Namen aus der Datei', async () => {
    const ed = editorBauen({ ...kontextAttrappe(), tonnotizen: anbindung(async () => Promise.reject(new Error('weg'))) });
    ed.commands.setContent(ZEILE, { contentType: 'markdown' });
    await warten();
    expect(ed.view.dom.querySelector('.kt-tonnotiz-name')?.textContent).toBe('Regal ausmessen');
    expect(ed.view.dom.querySelector('.kt-tonnotiz-lage')?.textContent).toBe(T.ohneVerbindung);
    ed.destroy();
  });

  it('setzt die Aufnahme an die mitgewanderte Stelle', async () => {
    let fertig: (w: { id: string; name: string }) => void = () => undefined;
    const kontext = { ...kontextAttrappe(), tonnotizen: anbindung(async () => null, { aufnehmen: () => new Promise((ok) => (fertig = ok)) }) };
    const ed = editorBauen(kontext);
    ed.commands.setContent('Eins\n\n/ton\n\nDrei', { contentType: 'markdown' });
    const von = ed.state.doc.child(0).nodeSize + 1;
    const eintrag = medienPaket(kontext).slash.find((e) => e.id === 'medien-tonnotiz-neu');
    expect(eintrag).toBeDefined();
    eintrag?.ausfuehren(ed, { from: von, to: von + 4 });
    ed.commands.insertContentAt(1, 'Davor ');
    fertig({ id: ID, name: 'Regal ausmessen' });
    await warten();
    const md = ed.getMarkdown();
    expect(md.indexOf('Davor Eins')).toBeLessThan(md.indexOf(ZEILE));
    expect(md.indexOf(ZEILE)).toBeGreaterThan(0);
    expect(md.indexOf(ZEILE)).toBeLessThan(md.indexOf('Drei'));
    ed.destroy();
  });

  it('bietet ohne Anbindung nichts an', () => {
    expect(medienPaket(kontextAttrappe()).slash.some((e) => e.id.startsWith('medien-tonnotiz'))).toBe(false);
  });
});

describe('Nachreichen', () => {
  const aufnahme = (mehr: Partial<GeraeteAufnahme> = {}): GeraeteAufnahme => ({
    id: 'a1', name: 'Tonnotiz', endung: '.webm', typ: 'audio/webm', beginn: 1, dauer: 3, ordner: 'Werkstatt', an: null, versucht: false, ...mehr,
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    for (const a of await geraet.alle()) await geraet.entfernen(a.id);
    vi.spyOn(anbindungen, 'kannTonnotizen').mockReturnValue(true);
  });

  it('sendet und nimmt die Aufnahme erst danach vom Gerät', async () => {
    await geraet.merken(aufnahme());
    const auf = vi.spyOn(tondienst, 'aufnehmen').mockImplementation(async () => {
      expect(await geraet.alle()).toMatchObject([{ id: 'a1', versucht: true }]);
      return { notiz: notiz(), hinweis: '' };
    });
    await tonnotizen.nachreichen();
    expect(auf).toHaveBeenCalledWith(expect.any(Blob), 'Tonnotiz.webm', 'Werkstatt', false);
    expect(await geraet.alle()).toEqual([]);
    expect(tonnotizen.wartend).toEqual([]);
  });

  it('behält sie ohne Antwort und sagt beim nächsten Mal, dass es ein zweiter Versuch ist', async () => {
    await geraet.merken(aufnahme());
    const auf = vi.spyOn(tondienst, 'aufnehmen').mockRejectedValueOnce(new AnbindungsFehler('keine Verbindung', null)).mockResolvedValue({ notiz: notiz(), hinweis: '' });
    await tonnotizen.nachreichen();
    expect(await geraet.alle()).toMatchObject([{ id: 'a1', versucht: true }]);
    await tonnotizen.nachreichen();
    expect(auf.mock.calls.map((c) => c[3])).toEqual([false, true]);
    expect(await geraet.alle()).toEqual([]);
  });

  it('eine Störung lässt den Ausgang offen, eine Ablehnung nicht', async () => {
    await geraet.merken(aufnahme());
    vi.spyOn(tondienst, 'aufnehmen').mockRejectedValueOnce(new AnbindungsFehler('Störung', 504)).mockRejectedValueOnce(new AnbindungsFehler('zu groß', 413));
    await tonnotizen.nachreichen();
    expect(await geraet.alle()).toMatchObject([{ versucht: true }]);
    await tonnotizen.nachreichen();
    expect(await geraet.alle()).toMatchObject([{ versucht: false }]);
  });

  it('hängt nie von selbst ein zweites Mal an', async () => {
    await geraet.merken(aufnahme({ an: { id: ID, name: 'Regal' }, versucht: true }));
    const an = vi.spyOn(tondienst, 'anhaengen');
    await tonnotizen.nachreichen();
    expect(an).not.toHaveBeenCalled();
    expect(await geraet.alle()).toHaveLength(1);
  });

  it('macht eine eigene Notiz daraus, wenn das Ziel gelöscht ist', async () => {
    await geraet.merken(aufnahme({ an: { id: ID, name: 'Regal' } }));
    vi.spyOn(tondienst, 'anhaengen').mockRejectedValue(new AnbindungsFehler('fehlt', 404));
    const auf = vi.spyOn(tondienst, 'aufnehmen').mockResolvedValue({ notiz: notiz(), hinweis: '' });
    await tonnotizen.nachreichen();
    expect(auf).toHaveBeenCalledOnce();
    expect(await geraet.alle()).toEqual([]);
  });
});
