/**
 *, Stufe 3: Bereich Handschrift mit losen Blättern und Stapeln. Sicht auf den Seitenbaum (Stapel = Ordner in
 * Handschrift/), Sortierung, Ablage über den Arbeitsbereich (auf den Stapel legen, Reihenfolge, Papierkorb eines
 * Stapels mit allem darin), Papierkorb mit Rückgängig (Aufschub), Bildvorschau in den Farben des Schemas, Gesten der
 * Kacheln (Ziehen, Wischen) und Blättern im Stapel mit dem Finger.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrdnerArbeitsbereich, FAEHIGKEITEN_ORDNER } from '../src/ablage/gemeinsam';
import { Gesten, type Absichten, type Zeiger } from '../src/handschrift/eingabe/gesten';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { neuesBlatt, strichGestuft, type Strich } from '../src/handschrift/modell';
import { VORGABEN } from '../src/handschrift/vorgaben';
import { vorschauSvg } from '../src/handschrift/vorschau';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { Aufschub } from '../src/kern/aufschub.svelte';
import { einstellungenLesen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { bereichEintraege, geaendertVon, handschriftWurzel, istLosesBlatt, sortieren, stapelImOrdner, stapelVonBlatt } from '../src/kern/handschrift';
import { KartenGeste, type KartenAbsichten } from '../src/oberflaeche/handschrift/kartengeste';
import { wannText } from '../src/oberflaeche/handschrift/wann';
import { melden, meldungen, meldungSchliessen } from '../src/oberflaeche/zustand/meldungen.svelte';
import { attrappe, adressenAttrappe } from './ablage-attrappe';
import { papierAusDatei } from '../src/handschrift/papier/papier';

function strich(y: number, farbe = 'text'): Strich {
  return strichGestuft({
    id: `s-${y}-${farbe}`, werkzeug: 'fueller', farbe, staerke: 3.5, beginn: 1_764_700_000_000, ohneDruck: false,
    punkte: [{ x: 40, y, t: 0, druck: 0.5, azimut: 0.5, hoehe: 1.2 }, { x: 200, y: y + 4, t: 30, druck: 0.6, azimut: 0.5, hoehe: 1.2 }],
  });
}

function blatt(...ys: number[]): string {
  const b = neuesBlatt();
  b.striche.push(...ys.map((y) => strich(y)));
  return blattSchreiben(b);
}

async function mit(dateien: Record<string, string>) {
  const fs = await attrappe(dateien).bereit();
  const bereich = new OrdnerArbeitsbereich({
    id: `b-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  });
  const kern = new ArbeitsbereichKern(new EreignisBus<KernEreignisse>());
  await kern.oeffnen(bereich);
  return { fs, kern, bereich };
}

const BESTAND = {
  'Start.md': '# Start\n',
  'Handschrift/Einkauf.handschrift.svg': blatt(150),
  'Handschrift/Regal.handschrift.svg': blatt(150, 230),
  'Handschrift/Notiz.md': '# Keine Handschrift\n',
  'Handschrift/Ideen/Garten.handschrift.svg': blatt(150),
  'Handschrift/Ideen/Urlaub.handschrift.svg': blatt(150),
  'Handschrift/Ideen/Liste.md': '# Gehört nicht zum Stapel\n',
  'Handschrift/Ideen/Unter/Tief.handschrift.svg': blatt(150),
  'Handschrift/Leer/.gitkeep': '',
};

beforeEach(() => {
  zuruecksetzen();
  localStorage.clear();
});

describe('Bereich Handschrift als Sicht auf den Seitenbaum', () => {
  it('lose Blätter und Stapel in der Reihenfolge des Baums; Textseiten und Unterordner gehören nicht dazu', async () => {
    const { kern } = await mit(BESTAND);
    const baum = kern.zustand.baum;
    expect(handschriftWurzel(baum)?.ordner).toBe('Handschrift');
    const liste = bereichEintraege(baum);
    expect(liste.map((e) => `${e.art}:${e.titel}`)).toEqual(['blatt:Einkauf', 'stapel:Ideen', 'stapel:Leer', 'blatt:Regal']);
    const ideen = stapelImOrdner(baum, 'Handschrift/Ideen');
    expect(ideen?.blaetter.map((b) => b.datei)).toEqual(['Handschrift/Ideen/Garten.handschrift.svg', 'Handschrift/Ideen/Urlaub.handschrift.svg']);
    expect(stapelImOrdner(baum, 'Handschrift/Leer')?.blaetter).toEqual([]);
  });

  it('kennt Stapel und Stelle eines Blatts; lose ist nur, was direkt in Handschrift/ liegt', async () => {
    const { kern } = await mit(BESTAND);
    const baum = kern.zustand.baum;
    const fund = stapelVonBlatt(baum, 'Handschrift/Ideen/Urlaub.handschrift.svg');
    expect(fund?.stapel.titel).toBe('Ideen');
    expect(fund?.index).toBe(1);
    expect(stapelVonBlatt(baum, 'Handschrift/Einkauf.handschrift.svg')).toBeUndefined();
    expect(stapelVonBlatt(baum, 'Handschrift/Ideen/Unter/Tief.handschrift.svg')).toBeUndefined();
    expect(istLosesBlatt('Handschrift/Einkauf.handschrift.svg')).toBe(true);
    expect(istLosesBlatt('Handschrift/Ideen/Garten.handschrift.svg')).toBe(false);
    expect(istLosesBlatt('Handschrift/Notiz.md')).toBe(false);
  });

  it('ohne Ordner Handschrift/ gibt es nichts', async () => {
    const { kern } = await mit({ 'Start.md': '' });
    expect(bereichEintraege(kern.zustand.baum)).toEqual([]);
  });

  it('Sortieren: eigene, zuletzt geändert (ein Stapel mit seinem jüngsten Blatt), Name, Art', async () => {
    const { kern } = await mit(BESTAND);
    const liste = bereichEintraege(kern.zustand.baum);
    const zeiten: Record<string, number> = {
      'Handschrift/Einkauf.handschrift.svg': 10, 'Handschrift/Regal.handschrift.svg': 30,
      'Handschrift/Ideen/Garten.handschrift.svg': 20, 'Handschrift/Ideen/Urlaub.handschrift.svg': 40,
    };
    const geaendert = (p: string) => zeiten[p];
    const titel = (s: Parameters<typeof sortieren>[1]) => sortieren(liste, s, geaendert).map((e) => e.titel);
    expect(titel('eigene')).toEqual(['Einkauf', 'Ideen', 'Leer', 'Regal']);
    expect(titel('zuletzt')).toEqual(['Ideen', 'Regal', 'Einkauf', 'Leer']);
    expect(titel('name')).toEqual(['Einkauf', 'Ideen', 'Leer', 'Regal']);
    expect(titel('art')).toEqual(['Ideen', 'Leer', 'Einkauf', 'Regal']);
    expect(geaendertVon(liste[1], geaendert)).toBe(40);
    expect(liste.map((e) => e.titel)).toEqual(['Einkauf', 'Ideen', 'Leer', 'Regal']);
  });

  it('die Sortierung ist eine Einstellung je Gerät, Unbekanntes gilt als eigene Reihenfolge', () => {
    expect(einstellungenLesen(JSON.stringify({ schreibseite: { sortierung: 'name' } })).schreibseite.sortierung).toBe('name');
    expect(einstellungenLesen(JSON.stringify({ schreibseite: { sortierung: 'quer' } })).schreibseite.sortierung).toBe('eigene');
    expect(einstellungenLesen(null).schreibseite.sortierung).toBe('eigene');
  });
});

describe('Ablage: Stapel sind Ordner, über jeden Speicher mit der Schnittstelle', () => {
  it('ein Blatt auf einen Stapel legen und wieder lösen, Reihenfolge in .klartext/reihenfolge.json', async () => {
    const { kern, fs } = await mit(BESTAND);
    const auf = await kern.verschieben('Handschrift/Einkauf.handschrift.svg', 'Handschrift/Ideen', 0);
    expect(auf.ok && auf.wert).toBe('Handschrift/Ideen/Einkauf.handschrift.svg');
    expect(fs.lesen('Handschrift/Ideen/Einkauf.handschrift.svg')).toBe(BESTAND['Handschrift/Einkauf.handschrift.svg']);
    expect(stapelImOrdner(kern.zustand.baum, 'Handschrift/Ideen')?.blaetter.map((b) => b.titel)).toEqual(['Einkauf', 'Garten', 'Urlaub']);
    const rf = JSON.parse(fs.lesen('.klartext/reihenfolge.json') ?? '{}');
    expect(rf['Handschrift/Ideen'].slice(0, 1)).toEqual(['Einkauf.handschrift.svg']);
    const wurzel = handschriftWurzel(kern.zustand.baum);
    const los = await kern.verschieben('Handschrift/Ideen/Einkauf.handschrift.svg', wurzel?.id ?? null, 0);
    expect(los.ok && los.wert).toBe('Handschrift/Einkauf.handschrift.svg');
    expect(bereichEintraege(kern.zustand.baum)[0].titel).toBe('Einkauf');
  });

  it('das letzte Blatt vom Stapel gelöst: der leere Stapel bleibt (nie automatisch gelöscht)', async () => {
    const { kern } = await mit({ 'Handschrift/Solo/Eins.handschrift.svg': blatt(150) });
    const wurzel = handschriftWurzel(kern.zustand.baum);
    await kern.verschieben('Handschrift/Solo/Eins.handschrift.svg', wurzel?.id ?? null);
    expect(stapelImOrdner(kern.zustand.baum, 'Handschrift/Solo')?.blaetter).toEqual([]);
  });

  it('umbenennen eines Stapels benennt den Ordner um, die Blätter gehen mit', async () => {
    const { kern, fs } = await mit(BESTAND);
    const r = await kern.umbenennen('Handschrift/Ideen', 'Garten und Urlaub');
    expect(r.ok && r.wert).toBe('Handschrift/Garten und Urlaub');
    expect(fs.lesen('Handschrift/Garten und Urlaub/Garten.handschrift.svg')).toBeTruthy();
  });

  it('Papierkorb eines Stapels nimmt den Ordner mit allem darin, nichts wird gelöscht', async () => {
    const { kern, fs } = await mit(BESTAND);
    const folgen = kern.folgenPapierkorb('Handschrift/Ideen');
    expect(folgen.dateien).toEqual(['Handschrift/Ideen']);
    const r = await kern.inPapierkorb('Handschrift/Ideen');
    expect(r.ok).toBe(true);
    expect(stapelImOrdner(kern.zustand.baum, 'Handschrift/Ideen')).toBeUndefined();
    const korb = fs.pfade().filter((p) => p.startsWith('.klartext/papierkorb/'));
    for (const name of ['Ideen/Garten.handschrift.svg', 'Ideen/Urlaub.handschrift.svg', 'Ideen/Liste.md', 'Ideen/Unter/Tief.handschrift.svg']) {
      expect(korb.some((p) => p.endsWith(`Handschrift/${name}`)), name).toBe(true);
    }
  });

  it('neue Notiz auf einem Stapel entsteht in dessen Ordner', async () => {
    const { kern } = await mit(BESTAND);
    const r = await kern.handschriftAnlegen('Handschrift/Ideen', 'Handschrift', blattSchreiben(neuesBlatt()));
    expect(r.ok && r.wert).toBe('Handschrift/Ideen/Handschrift.handschrift.svg');
    expect(stapelImOrdner(kern.zustand.baum, 'Handschrift/Ideen')?.blaetter).toHaveLength(3);
  });

  it('Änderungszeit aus der letzten Auflistung', async () => {
    const { kern } = await mit(BESTAND);
    expect(typeof kern.geaendert('Handschrift/Einkauf.handschrift.svg')).toBe('number');
    expect(kern.geaendert('Gibt/Es/Nicht.handschrift.svg')).toBeUndefined();
  });
});

describe('Papierkorb mit Rückgängig (Aufschub)', () => {
  it('blendet sofort aus, Rückgängig nimmt den Auftrag zurück, ohne dass etwas geschah', async () => {
    const a = new Aufschub();
    const auftrag = vi.fn(async () => {});
    a.vormerken('Handschrift/A.handschrift.svg', auftrag);
    expect(a.ausgeblendet.has('Handschrift/A.handschrift.svg')).toBe(true);
    expect(a.zuruecknehmen('Handschrift/A.handschrift.svg')).toBe(true);
    expect(a.ausgeblendet.size).toBe(0);
    await a.ausfuehren('Handschrift/A.handschrift.svg');
    expect(auftrag).not.toHaveBeenCalled();
    expect(a.zuruecknehmen('Handschrift/A.handschrift.svg')).toBe(false);
  });

  it('führt einmal aus; schlägt der Auftrag fehl, ist der Eintrag wieder zu sehen', async () => {
    const a = new Aufschub();
    const auftrag = vi.fn(async () => {
      throw new Error('weg');
    });
    a.vormerken('x', auftrag);
    await expect(a.ausfuehren('x')).rejects.toThrow('weg');
    await a.ausfuehren('x');
    expect(auftrag).toHaveBeenCalledTimes(1);
    expect(a.ausgeblendet.has('x')).toBe(false);
  });

  it('alles auf einmal (Bereich schließt, Seite wird verlassen)', async () => {
    const a = new Aufschub();
    const erledigt: string[] = [];
    a.vormerken('a', async () => void erledigt.push('a'));
    a.vormerken('b', async () => void erledigt.push('b'));
    await a.alleAusfuehren();
    expect(erledigt).toEqual(['a', 'b']);
    expect(a.vorgemerkt('a') || a.vorgemerkt('b')).toBe(false);
  });

  it('mit dem Arbeitsbereich: erst nach Ablauf liegt das Blatt im Papierkorb', async () => {
    const { kern, fs } = await mit(BESTAND);
    const a = new Aufschub();
    a.vormerken('Handschrift/Einkauf.handschrift.svg', async () => void (await kern.inPapierkorb('Handschrift/Einkauf.handschrift.svg')));
    expect(fs.lesen('Handschrift/Einkauf.handschrift.svg')).toBeTruthy();
    await a.ausfuehren('Handschrift/Einkauf.handschrift.svg');
    expect(fs.lesen('Handschrift/Einkauf.handschrift.svg')).toBeUndefined();
    expect(fs.pfade().some((p) => p.startsWith('.klartext/papierkorb/') && p.endsWith('Handschrift/Einkauf.handschrift.svg'))).toBe(true);
  });

  it('die Meldung meldet ihr Verschwinden (danach läuft der Auftrag) und kennt eine eigene Dauer', () => {
    vi.useFakeTimers();
    try {
      const zu = vi.fn();
      melden('"Einkauf" im Papierkorb', 'info', { titel: 'Rückgängig', ausfuehren: () => {} }, { dauer: 6000, geschlossen: zu });
      vi.advanceTimersByTime(5000);
      expect(zu).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1100);
      expect(zu).toHaveBeenCalledTimes(1);
      const zu2 = vi.fn();
      melden('"Regal" im Papierkorb', 'info', undefined, { geschlossen: zu2 });
      meldungSchliessen(meldungen.liste.at(-1)?.id ?? -1);
      expect(zu2).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Bildvorschau', () => {
  it('zeichnet Papier und Tinte in den Farben des Schemas, nur den oberen Ausschnitt', () => {
    const b = neuesBlatt(papierAusDatei({ art: 'kariert' }));
    b.striche.push(strich(150, 'farbe-blau'), strich(5000));
    const v = vorschauSvg(b, 'kt-vorschau-7');
    expect(v.svg).toContain('viewBox="0 0 800 1067"');
    expect(v.svg).toContain('fill:var(--kt-farbe-blau, var(--kt-text))');
    expect(v.svg).toContain('var(--kt-flaeche-inhalt)');
    expect(v.svg).toContain('kt:papier=""');
    expect((v.svg.match(/<path d="[^"]*" style="fill:var/g) ?? []).length).toBe(1);
    expect(v.laenger).toBe(true);
    expect(v.striche).toBe(2);
  });

  it('fremde Farbnamen aus der Datei landen nicht im CSS', () => {
    const text = blatt(150).replace('kt:f="text"', 'kt:f="x);background:url(http://boese)"');
    const r = blattLesen(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const v = vorschauSvg(r.blatt, 'k');
    expect(v.svg).not.toContain('boese');
    expect(v.svg).toContain('var(--kt-text, var(--kt-text))');
  });
});

describe('Zeit auf der Kachel', () => {
  const jetzt = new Date(2026, 11, 3, 15, 0).getTime();
  it('heute mit Uhrzeit, gestern, in diesem Jahr Wochentag und Tag, sonst mit Jahr', () => {
    expect(wannText(new Date(2026, 11, 3, 10, 24).getTime(), jetzt)).toBe('heute 10:24');
    expect(wannText(new Date(2026, 11, 2, 23, 0).getTime(), jetzt)).toBe('gestern');
    expect(wannText(new Date(2026, 10, 27, 9, 0).getTime(), jetzt)).toBe('Fr 27.11.');
    expect(wannText(new Date(2025, 4, 6, 9, 0).getTime(), jetzt)).toBe('06.05.2025');
    expect(wannText(undefined, jetzt)).toBe('');
  });
});

describe('Gesten der Kacheln', () => {
  function aufbau(einstellung = { ziehen: true, wischen: true }) {
    const aufrufe: string[] = [];
    const absicht: KartenAbsichten = {
      ziehenBeginn: () => void aufrufe.push('ziehenBeginn'),
      ziehen: () => void aufrufe.push('ziehen'),
      ziehenEnde: (ab) => void aufrufe.push(`ziehenEnde:${ab}`),
      wischen: () => void aufrufe.push('wischen'),
      wischenEnde: (weg) => void aufrufe.push(`wischenEnde:${weg}`),
      klickSperren: () => void aufrufe.push('klickSperren'),
    };
    return { geste: new KartenGeste(absicht, einstellung), aufrufe };
  }
  const B = VORGABEN.bereich;

  it('Finger: lange drücken, dann ziehen und ablegen', () => {
    const { geste, aufrufe } = aufbau();
    expect(geste.runter('finger', 100, 100)).toBe(true);
    geste.langGedrueckt();
    geste.bewegt(140, 200);
    geste.hoch();
    expect(aufrufe).toEqual(['ziehenBeginn', 'ziehen', 'ziehenEnde:true', 'klickSperren']);
  });

  it('Finger waagrecht: wischt; weit genug geht die Kachel in den Papierkorb, kurz zurück', () => {
    const weit = aufbau();
    weit.geste.runter('finger', 100, 100);
    weit.geste.bewegt(100 + B.wischenEntscheidenPixel + 2, 101);
    weit.geste.bewegt(100 + B.wegwischenAbPixel + 5, 102);
    weit.geste.langGedrueckt();
    weit.geste.hoch();
    expect(weit.aufrufe).toEqual(['wischen', 'wischen', 'wischenEnde:true', 'klickSperren']);
    const kurz = aufbau();
    kurz.geste.runter('finger', 100, 100);
    kurz.geste.bewegt(140, 100);
    kurz.geste.hoch();
    expect(kurz.aufrufe).toEqual(['wischen', 'wischenEnde:false', 'klickSperren']);
  });

  it('Finger senkrecht: die Übersicht rollt, die Kachel bleibt; abgebrochen legt nichts ab', () => {
    const { geste, aufrufe } = aufbau();
    geste.runter('finger', 100, 100);
    geste.bewegt(104, 160);
    geste.langGedrueckt();
    geste.hoch();
    expect(aufrufe).toEqual([]);
    geste.runter('finger', 100, 100);
    geste.langGedrueckt();
    geste.bewegt(150, 150);
    geste.abbruch();
    expect(aufrufe).toEqual(['ziehenBeginn', 'ziehen', 'ziehenEnde:false']);
  });

  it('Maus zieht ab einigen Pixeln, nur mit der linken Taste; ein Klick bleibt ein Klick', () => {
    const { geste, aufrufe } = aufbau();
    expect(geste.runter('maus', 10, 10)).toBe(false);
    geste.bewegt(13, 12);
    geste.hoch();
    expect(aufrufe).toEqual([]);
    geste.runter('maus', 10, 10);
    geste.bewegt(30, 10);
    geste.hoch();
    expect(aufrufe).toEqual(['ziehenBeginn', 'ziehen', 'ziehenEnde:true', 'klickSperren']);
    aufrufe.length = 0;
    geste.runter('maus', 10, 10, 2);
    geste.bewegt(60, 10);
    geste.hoch();
    expect(aufrufe).toEqual([]);
  });

  it('Lesefassung: weder ziehen noch wischen', () => {
    const { geste, aufrufe } = aufbau({ ziehen: false, wischen: false });
    expect(geste.runter('finger', 100, 100)).toBe(false);
    geste.langGedrueckt();
    geste.bewegt(300, 100);
    geste.hoch();
    expect(aufrufe).toEqual([]);
  });
});

describe('Blättern im Stapel mit dem Finger', () => {
  let zeit = 1000;
  function z(id: number, x: number, y: number): Zeiger {
    zeit += 16;
    return { id, art: 'finger', x, y, zeit, breite: 12, hoehe: 12, knopf: 0 };
  }
  function aufbau(amRand: boolean, blaettern = true) {
    const aufrufe: [string, ...unknown[]][] = [];
    const absicht = new Proxy({} as Absichten, {
      get: (_z, name: string) => (name === 'amRand' ? () => amRand : name === 'greifen' || name === 'hilfeGreifen' ? () => false : (...args: unknown[]) => void aufrufe.push([name, ...args])),
    });
    return { gesten: new Gesten(absicht, { lesen: false, mausZeichnet: false, blaettern }), aufrufe };
  }
  const namen = (a: [string, ...unknown[]][]) => a.map((x) => x[0]);

  it('waagrecht am Rand: das Blatt folgt dem Finger, weit genug kommt das nächste', () => {
    const { gesten, aufrufe } = aufbau(true);
    gesten.runter(z(1, 600, 400));
    gesten.bewegt(z(1, 580, 402));
    gesten.bewegt(z(1, 450, 405));
    gesten.hoch(z(1, 450, 405));
    expect(namen(aufrufe)).toEqual(['ausrollenAnhalten', 'wischen', 'wischen', 'blaettern']);
    expect(aufrufe.at(-1)).toEqual(['blaettern', 1]);
  });

  it('nach rechts das vorige; zu kurz geht das Blatt zurück an seine Stelle', () => {
    const vor = aufbau(true);
    vor.gesten.runter(z(1, 100, 400));
    vor.gesten.bewegt(z(1, 300, 400));
    vor.gesten.hoch(z(1, 300, 400));
    expect(vor.aufrufe.at(-1)).toEqual(['blaettern', -1]);
    const kurz = aufbau(true);
    kurz.gesten.runter(z(1, 300, 400));
    kurz.gesten.bewegt(z(1, 280, 400));
    kurz.gesten.hoch(z(1, 280, 400));
    expect(kurz.aufrufe.at(-1)).toEqual(['wischen', 0]);
  });

  it('rollt das Blatt in dieser Richtung noch, rollt der Finger; senkrecht rollt er immer', () => {
    const innen = aufbau(false);
    innen.gesten.runter(z(1, 600, 400));
    innen.gesten.bewegt(z(1, 400, 400));
    innen.gesten.hoch(z(1, 400, 400));
    expect(namen(innen.aufrufe)).not.toContain('blaettern');
    expect(namen(innen.aufrufe)).toContain('rollen');
    const senkrecht = aufbau(true);
    senkrecht.gesten.runter(z(1, 300, 600));
    senkrecht.gesten.bewegt(z(1, 305, 400));
    senkrecht.gesten.hoch(z(1, 305, 400));
    expect(namen(senkrecht.aufrufe)).toContain('rollen');
    expect(namen(senkrecht.aufrufe)).not.toContain('blaettern');
  });

  it('ohne Stapel blättert nichts; ein zweiter Finger macht aus dem Wischen einen Zoom', () => {
    const lose = aufbau(true, false);
    lose.gesten.runter(z(1, 600, 400));
    lose.gesten.bewegt(z(1, 400, 400));
    lose.gesten.hoch(z(1, 400, 400));
    expect(namen(lose.aufrufe)).not.toContain('blaettern');
    const zwei = aufbau(true);
    zwei.gesten.runter(z(1, 600, 400));
    zwei.gesten.bewegt(z(1, 560, 400));
    zwei.gesten.runter(z(2, 300, 400));
    zwei.gesten.bewegt(z(2, 250, 400));
    zwei.gesten.hoch(z(2, 250, 400));
    zwei.gesten.hoch(z(1, 560, 400));
    expect(zwei.aufrufe).toContainEqual(['wischen', 0]);
    expect(namen(zwei.aufrufe)).not.toContain('blaettern');
  });

  it('der Stift bricht das Wischen ab und schreibt', () => {
    const { gesten, aufrufe } = aufbau(true);
    gesten.runter(z(1, 600, 400));
    gesten.bewegt(z(1, 560, 400));
    gesten.runter({ ...z(9, 100, 100), art: 'stift', breite: 1, hoehe: 1 });
    expect(aufrufe).toContainEqual(['wischen', 0]);
    expect(namen(aufrufe)).toContain('strichBeginn');
  });
});
