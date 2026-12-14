/**
 * Papiervorlagen: Katalog, Lesen und Schreiben im Kopf der Datei (auch die vier Papierarten davor),
 * Farben je Ziel, Zeilenraster über mehrere Seiten und die gemerkte Wahl.
 */
import { describe, expect, it } from 'vitest';
import { neuesBlatt } from '../src/handschrift/modell';
import {
  FAVORITEN_VORGABE, MM, PAPIERSORTEN, REGLER, STUFEN, VORLAGEN, fortlaufend, mm, vorlageVon, werteVon,
} from '../src/handschrift/papier/katalog';
import {
  PAPIER_VORGABE, gleichesPapier, papierAusDatei, papierFuerDatei, papierNormal, zeilenRaster, type Papier,
} from '../src/handschrift/papier/papier';
import { EIGENE_HOECHSTENS, eigeneVonPapier, katalogStufen, papierwahlLesen, type EigeneVorlage } from '../src/handschrift/papier/wahl';
import { APP_VARIABLEN, blattPapierSvg, farbenVon, seiteMitGrund } from '../src/handschrift/papier/zeichnung';
import { VORGABEN } from '../src/handschrift/vorgaben';
import { zeilenVon } from '../src/handschrift/zeilen';
import de from '../src/sprachen/de/huelle.json';
import en from '../src/sprachen/en/huelle.json';

const HELL_DATEI = { grund: '#ffffff', linie: '#ced4da', tisch: '#f1f3f5' };

describe('Katalog', () => {
  it('jede Vorlage hat eine eigene Kennung und einen Namen in beiden Sprachen', () => {
    const ids = VORLAGEN.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect((de as unknown as Record<string, string>)[`T.papier.vorlagen.${id}`], id).toBeTruthy();
      expect((en as unknown as Record<string, string>)[`T.papier.vorlagen.${id}`], id).toBeTruthy();
    }
  });

  it('die Stufen ordnen jede Vorlage genau einmal ein, oft Genutztes zuerst und vorbelegt', () => {
    const eingeordnet = STUFEN.flatMap((s) => s.vorlagen);
    expect(new Set(eingeordnet).size).toBe(eingeordnet.length);
    expect([...eingeordnet].sort()).toEqual(VORLAGEN.map((v) => v.id).sort());
    expect(STUFEN.map((s) => s.id)).toEqual(['oft', 'weitere', 'speziell']);
    expect(STUFEN[0].vorlagen.slice(0, 3)).toEqual(['liniert', 'blanko', 'kariert']);
    expect(FAVORITEN_VORGABE).toEqual(['liniert', 'blanko', 'kariert']);
  });

  it('jede Vorlage zeichnet sich in jeder Sorte ohne ungültige Zahlen, hell wie dunkel', () => {
    for (const v of VORLAGEN) for (const s of PAPIERSORTEN) {
      const p: Papier = { vorlage: v.id, sorte: s.id, struktur: 'fein', werte: {} };
      const svg = seiteMitGrund(p, 148, 210, { ziel: 'ansicht', app: APP_VARIABLEN, kennung: `t-${v.id}-${s.id}` });
      expect(svg, `${v.id}/${s.id}`).not.toMatch(/NaN|undefined|Infinity/);
    }
  });

  it('Regler bleiben in ihren Grenzen, Unbekanntes und Unsinn fallen weg', () => {
    const p = papierNormal({ vorlage: 'liniert', sorte: 'gold', struktur: 'samt' as Papier['struktur'], werte: { abstand: 999, fremd: 1 } as never });
    expect(p.sorte).toBe('app');
    expect(p.struktur).toBe('glatt');
    expect(p.werte).toEqual({ abstand: (REGLER.abstand as { max: number }).max });
  });
});

describe('Datei', () => {
  it('Rundreise: jede Vorlage mit Sorte, Oberfläche und eigenen Werten kommt gleich zurück', () => {
    for (const v of VORLAGEN) {
      const p: Papier = { vorlage: v.id, sorte: 'creme', struktur: 'rau', werte: { staerke: 0.4 } };
      const zurueck = papierAusDatei(JSON.parse(JSON.stringify(papierFuerDatei(p))));
      expect(gleichesPapier(zurueck, p), v.id).toBe(true);
    }
  });

  it('ältere Fassungen finden Art und Zeilenhöhe wie vor den Vorlagen', () => {
    const liniert = papierFuerDatei(PAPIER_VORGABE);
    expect(liniert.art).toBe('liniert');
    expect(liniert.zeilenhoehe as number).toBeCloseTo(VORGABEN.blatt.zeilenhoehe, 0);
    expect(liniert).not.toHaveProperty('werte');
    expect(papierFuerDatei({ ...PAPIER_VORGABE, vorlage: 'kariert' }).art).toBe('kariert');
    expect(papierFuerDatei({ ...PAPIER_VORGABE, vorlage: 'isopunkte' }).art).toBe('punktiert');
    expect(papierFuerDatei({ ...PAPIER_VORGABE, vorlage: 'noten' }).art).toBe('blanko');
  });

  it('liest die vier Papierarten vor mit ihrer Zeilenhöhe', () => {
    expect(papierAusDatei({ art: 'blanko' }).vorlage).toBe('blanko');
    expect(papierAusDatei({ art: 'kariert', zeilenhoehe: 72 })).toEqual({ ...PAPIER_VORGABE, vorlage: 'kariert', werte: {} });
    expect(papierAusDatei({ art: 'punktiert', zeilenhoehe: 88 }).werte).toEqual({ abstand: mm(44) });
    expect(papierAusDatei({ art: 'liniert', zeilenhoehe: 56 }).werte).toEqual({ abstand: mm(56) });
    expect(papierAusDatei({ art: 'gold' }).vorlage).toBe('liniert');
    expect(papierAusDatei(null)).toEqual(PAPIER_VORGABE);
  });

  it('die Datei trägt helle Farben ohne Variablen, damit sie überall gleich aussieht', () => {
    const b = { ...neuesBlatt({ ...PAPIER_VORGABE, vorlage: 'cornell', sorte: 'tafel' }), hoehe: 2 * VORGABEN.blatt.seitenhoehe };
    const svg = blattPapierSvg(b, { ziel: 'datei', app: HELL_DATEI, grund: true, kennung: 'kt-papier' });
    expect(svg).not.toMatch(/var\(|light-dark\(/);
    expect(svg.match(/<use /g)).toHaveLength(2);
  });
});

describe('Farben', () => {
  it('in der Ansicht folgen Linien und Grund dem Schema, in der Datei stehen feste Werte', () => {
    const ansicht = farbenVon('creme', 'blau', 'ansicht', APP_VARIABLEN);
    expect(ansicht.grund).toMatch(/^light-dark\(/);
    expect(ansicht.linie).toMatch(/^light-dark\(/);
    const datei = farbenVon('creme', 'blau', 'datei', HELL_DATEI);
    expect(datei.grund).toMatch(/^#[0-9a-f]{6}$/);
    expect(farbenVon('app', 'passend', 'ansicht', APP_VARIABLEN).grund).toBe(APP_VARIABLEN.grund);
  });
});

describe('Zeilenraster über mehrere Seiten', () => {
  it('fortlaufende Vorlagen zählen durch, andere beginnen jede Seite neu', () => {
    expect(fortlaufend(vorlageVon('liniert'))).toBe(true);
    expect(zeilenRaster({ ...PAPIER_VORGABE, vorlage: 'cornell' }).jeSeite).toBe(true);
    const sh = VORGABEN.blatt.seitenhoehe;
    const b = { ...neuesBlatt({ ...PAPIER_VORGABE, vorlage: 'cornell' }), hoehe: 2 * sh };
    const zeilen = zeilenVon(b);
    const erste1 = zeilen.find((z) => z.seite === 0);
    const erste2 = zeilen.find((z) => z.seite === 1);
    expect(erste2!.oben - sh).toBeCloseTo(erste1!.oben, 5);
    for (const z of zeilen) expect(Math.floor(z.oben / sh)).toBe(z.seite);
  });

  it('die Zeilenhöhe folgt dem Abstand der Vorlage', () => {
    const w = werteVon(vorlageVon('engzeilig'));
    expect(zeilenRaster({ ...PAPIER_VORGABE, vorlage: 'engzeilig' }).hoehe).toBeCloseTo(w.abstand * MM, 5);
  });
});

describe('Gemerkte Wahl', () => {
  it('Favoriten ohne Vorlage fallen weg, eigene Vorlagen sind begrenzt, das Papier neuer Seiten wird gelesen', () => {
    const eigene = Array.from({ length: EIGENE_HOECHSTENS + 5 }, (_, i) => ({ id: `e${i}`, name: `Eigene ${i}`, papier: { vorlage: 'punkte' } }));
    const w = papierwahlLesen({ favoriten: ['kariert', 'gibtesnicht', 'e1', 'kariert'], eigene, neue: { vorlage: 'noten', sorte: 'creme' } });
    expect(w.favoriten).toEqual(['kariert', 'e1']);
    expect(w.eigene).toHaveLength(EIGENE_HOECHSTENS);
    expect(w.neue).toMatchObject({ vorlage: 'noten', sorte: 'creme' });
    expect(papierwahlLesen(undefined).favoriten).toEqual([...FAVORITEN_VORGABE]);
  });

  it('ein Stern verschiebt nichts: jede Vorlage bleibt in ihrer Stufe und steht als Favorit zusätzlich oben', () => {
    const alle = () => true;
    const ohne = katalogStufen({ favoriten: [], eigene: [] }, alle, false);
    const mit = katalogStufen({ favoriten: ['kariert', 'kalligrafie'], eigene: [] }, alle, false);
    expect(mit[0]).toEqual({ id: 'favoriten', ids: ['kariert', 'kalligrafie'] });
    expect(mit.slice(1)).toEqual(ohne.slice(1));
    expect(ohne[0]).toEqual({ id: 'favoriten', ids: [] });
  });

  it('bei der Suche fallen leere Stufen weg, auch die Favoriten; eigene Vorlagen stehen zuletzt', () => {
    const eigene: EigeneVorlage[] = [{ id: 'e1', name: 'Meine', papier: { vorlage: 'liniert', sorte: 'app', struktur: 'glatt', werte: { abstand: 10 } } }];
    const stufen = katalogStufen({ favoriten: ['gibtesnicht', 'e1'], eigene }, (id) => id === 'e1', true);
    expect(stufen).toEqual([{ id: 'favoriten', ids: ['e1'] }, { id: 'eigene', ids: ['e1'] }]);
    expect(katalogStufen({ favoriten: [], eigene }, () => false, true)).toEqual([]);
  });

  it('ein Blatt mit dem Papier einer eigenen Vorlage zeigt diese, egal in welcher Sorte', () => {
    const eigene: EigeneVorlage[] = [
      { id: 'e1', name: 'Weit', papier: { vorlage: 'liniert', sorte: 'app', struktur: 'glatt', werte: { abstand: 10 } } },
      { id: 'e2', name: 'Eng', papier: { vorlage: 'liniert', sorte: 'app', struktur: 'glatt', werte: { abstand: 6 } } },
    ];
    expect(eigeneVonPapier(eigene, { vorlage: 'liniert', sorte: 'creme', struktur: 'fein', werte: { abstand: 6 } })?.id).toBe('e2');
    expect(eigeneVonPapier(eigene, { vorlage: 'liniert', sorte: 'app', struktur: 'glatt', werte: {} })).toBeUndefined();
    expect(eigeneVonPapier(eigene, { vorlage: 'kariert', sorte: 'app', struktur: 'glatt', werte: { abstand: 10 } })).toBeUndefined();
  });
});
