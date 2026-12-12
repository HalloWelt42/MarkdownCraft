/**
 *, Gegenprüfung Stufe 3 (Bereich Handschrift): Der aufgeschobene Papierkorb trifft nur, was gewählt und in der
 * Folgenvorschau gezeigt war (nichts, was in der Frist dazukam, sich auf einem anderen Gerät änderte, umbenannt wurde
 * oder in einem anderen Bereich unter demselben Pfad liegt). Zweimal schnell gewischt läuft nichts vorzeitig, zwei
 * gleichnamige Blätter behalten beide ihr Rückgängig, Rückgängig nach dem Ablegen auf einen Stapel bringt auch den alten
 * Namen zurück, ungespeicherte Striche fragen vorher. Dazu die Regel, was ein Stapel ist, und das Umordnen im Stapel.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { blattSchreiben } from '../src/handschrift/format/svg';
import { neuesBlatt, strichGestuft } from '../src/handschrift/modell';
import { arbeitsbereich, ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { Aufschub, papierkorbAufschub } from '../src/kern/aufschub.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { bereichEintraege, stapelImOrdner, wirksameSortierung } from '../src/kern/handschrift';
import { dialoge } from '../src/oberflaeche/zustand/dialoge.svelte';
import { melden, meldungen, meldungSchliessen } from '../src/oberflaeche/zustand/meldungen.svelte';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

vi.mock('../src/oberflaeche/dienste/aktionen', async (original) => ({
  ...(await original<typeof import('../src/oberflaeche/dienste/aktionen')>()),
  seiteOeffnen: async () => true,
  handschriftOeffnen: async () => {},
}));

const dienst = await import('../src/oberflaeche/handschrift/dienst');

function blatt(striche = 1): string {
  const b = neuesBlatt();
  for (let i = 0; i < striche; i++) {
    b.striche.push(strichGestuft({
      id: `s-${i}`, werkzeug: 'fueller', farbe: 'text', staerke: 3.5, beginn: 1, ohneDruck: false,
      punkte: [{ x: 40, y: 150 + i * 72, t: 0, druck: 0.5, azimut: 0.5, hoehe: 1.2 }, { x: 200, y: 154 + i * 72, t: 30, druck: 0.6, azimut: 0.5, hoehe: 1.2 }],
    }));
  }
  return blattSchreiben(b);
}

const BESTAND = {
  'Start.md': '# Start\n',
  'Handschrift/Einkauf.handschrift.svg': blatt(1),
  'Handschrift/Regal.handschrift.svg': blatt(2),
  'Handschrift/Ideen/Garten.handschrift.svg': blatt(1),
  'Handschrift/Ideen/Einkauf.handschrift.svg': blatt(3),
  'Handschrift/Ideen/Liste.md': '# Fremd im Stapel\n',
  'Handschrift/Ideen/Unter/Tief.handschrift.svg': blatt(1),
};

async function ordnerBereich(dateien: Record<string, string>) {
  const fs = await attrappe(dateien).bereit();
  const bereich = new OrdnerArbeitsbereich({
    id: `b-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  });
  return { fs, bereich };
}

async function mit(dateien: Record<string, string>) {
  const { fs, bereich } = await ordnerBereich(dateien);
  const kern = new ArbeitsbereichKern(new EreignisBus<KernEreignisse>());
  await kern.oeffnen(bereich);
  return { fs, kern, bereich };
}

const imKorb = (fs: { pfade(): string[] }, endung: string) => fs.pfade().some((p) => p.startsWith('.klartext/papierkorb/') && p.endsWith(endung));

beforeEach(() => {
  zuruecksetzen();
  localStorage.clear();
});

describe('Papierkorb nur im Stand beim Wegwischen', () => {
  it('unverändert: nach der Frist liegt das Blatt im Papierkorb', async () => {
    const { kern, fs } = await mit(BESTAND);
    const stand = await kern.papierkorbStand('Handschrift/Einkauf.handschrift.svg');
    expect(stand.ok).toBe(true);
    if (!stand.ok) return;
    expect((await kern.inPapierkorbImStand('Handschrift/Einkauf.handschrift.svg', stand.wert)).ok).toBe(true);
    expect(fs.lesen('Handschrift/Einkauf.handschrift.svg')).toBeUndefined();
    expect(imKorb(fs, 'Handschrift/Einkauf.handschrift.svg')).toBe(true);
  });

  it('auf einem anderen Gerät beschrieben: das Blatt bleibt', async () => {
    const { kern, fs, bereich } = await mit(BESTAND);
    const stand = await kern.papierkorbStand('Handschrift/Einkauf.handschrift.svg');
    if (!stand.ok) throw new Error('kein Stand');
    await bereich.schreibeText('Handschrift/Einkauf.handschrift.svg', blatt(4));
    const r = await kern.inPapierkorbImStand('Handschrift/Einkauf.handschrift.svg', stand.wert);
    expect(r.ok || r.fehler.art).toBe('konflikt');
    expect(fs.lesen('Handschrift/Einkauf.handschrift.svg')).toBe(blatt(4));
    expect(imKorb(fs, 'Einkauf.handschrift.svg')).toBe(false);
  });

  it('in der Frist umbenannt und unter dem alten Namen ein neues Blatt: das neue bleibt', async () => {
    const { kern, fs, bereich } = await mit(BESTAND);
    const stand = await kern.papierkorbStand('Handschrift/Einkauf.handschrift.svg');
    if (!stand.ok) throw new Error('kein Stand');
    await bereich.verschieben('Handschrift/Einkauf.handschrift.svg', 'Handschrift/Markt.handschrift.svg');
    await bereich.schreibeText('Handschrift/Einkauf.handschrift.svg', blatt(2));
    await kern.neuLaden();
    const r = await kern.inPapierkorbImStand('Handschrift/Einkauf.handschrift.svg', stand.wert);
    expect(r.ok).toBe(false);
    expect(fs.lesen('Handschrift/Einkauf.handschrift.svg')).toBe(blatt(2));
    expect(fs.lesen('Handschrift/Markt.handschrift.svg')).toBe(BESTAND['Handschrift/Einkauf.handschrift.svg']);
  });

  it('Stapel: Die Vorschau nennt alles im Ordner, auch Fremdes und Unterordner; kam in der Frist ein Blatt dazu, bleibt er', async () => {
    const { kern, fs, bereich } = await mit(BESTAND);
    const stand = await kern.papierkorbStand('Handschrift/Ideen');
    if (!stand.ok) throw new Error('kein Stand');
    expect(stand.wert.eintraege.map((e) => e.pfad)).toEqual([
      'Handschrift/Ideen',
      'Handschrift/Ideen/Einkauf.handschrift.svg',
      'Handschrift/Ideen/Garten.handschrift.svg',
      'Handschrift/Ideen/Liste.md',
      'Handschrift/Ideen/Unter',
      'Handschrift/Ideen/Unter/Tief.handschrift.svg',
    ]);
    await bereich.schreibeText('Handschrift/Ideen/Neu.handschrift.svg', blatt(1));
    const r = await kern.inPapierkorbImStand('Handschrift/Ideen', stand.wert);
    expect(r.ok || r.fehler.art).toBe('konflikt');
    expect(fs.lesen('Handschrift/Ideen/Garten.handschrift.svg')).toBeTruthy();
    expect(fs.lesen('Handschrift/Ideen/Neu.handschrift.svg')).toBeTruthy();
  });

  it('ein Stand gilt nur in seinem Bereich, nie für denselben Pfad in einem anderen', async () => {
    const { kern, bereich: a } = await mit(BESTAND);
    const stand = await kern.papierkorbStand('Handschrift/Einkauf.handschrift.svg');
    if (!stand.ok) throw new Error('kein Stand');
    const andere = await ordnerBereich(BESTAND);
    await kern.oeffnen(andere.bereich);
    const r = await kern.inPapierkorbImStand('Handschrift/Einkauf.handschrift.svg', stand.wert);
    expect(r.ok || r.fehler.art).toBe('konflikt');
    expect(andere.fs.lesen('Handschrift/Einkauf.handschrift.svg')).toBeTruthy();
    expect(a.id).not.toBe(andere.bereich.id);
  });
});

describe('Zweimal schnell gewischt, gleichnamige Blätter', () => {
  it('ein zweiter Auftrag für dasselbe Blatt entfällt, der erste läuft nicht vorzeitig', async () => {
    const a = new Aufschub();
    const erster = vi.fn(async () => {});
    const zweiter = vi.fn(async () => {});
    expect(a.vormerken('Handschrift/A.handschrift.svg', erster)).toBe(true);
    expect(a.vormerken('Handschrift/A.handschrift.svg', zweiter)).toBe(false);
    expect(erster).not.toHaveBeenCalled();
    expect(a.zuruecknehmen('Handschrift/A.handschrift.svg')).toBe(true);
    await a.alleAusfuehren();
    expect(erster).not.toHaveBeenCalled();
    expect(zweiter).not.toHaveBeenCalled();
  });

  it('auch nicht, solange der erste gerade läuft', async () => {
    const a = new Aufschub();
    let fertig = () => {};
    const erster = vi.fn(() => new Promise<void>((ok) => (fertig = ok)));
    a.vormerken('x', erster);
    const lauf = a.ausfuehren('x');
    expect(a.vormerken('x', async () => {})).toBe(false);
    fertig();
    await lauf;
    expect(erster).toHaveBeenCalledTimes(1);
  });

  it('zwei gleiche Meldungen mit Auftrag beim Schließen: die erste schließt nicht vorzeitig', () => {
    vi.useFakeTimers();
    try {
      const erste = vi.fn();
      const zweite = vi.fn();
      const rueck = { titel: 'Rückgängig', ausfuehren: () => {} };
      melden('"Skizze" im Papierkorb', 'info', rueck, { dauer: 6000, geschlossen: erste });
      melden('"Skizze" im Papierkorb', 'info', rueck, { dauer: 6000, geschlossen: zweite });
      expect(erste).not.toHaveBeenCalled();
      expect(meldungen.liste.filter((m) => m.text === '"Skizze" im Papierkorb')).toHaveLength(2);
      vi.advanceTimersByTime(6100);
      expect(erste).toHaveBeenCalledTimes(1);
      expect(zweite).toHaveBeenCalledTimes(1);
      // Gleiche Meldungen ohne Auftrag ersetzen sich weiterhin.
      melden('Gespeichert', 'erfolg');
      melden('Gespeichert', 'erfolg');
      expect(meldungen.liste.filter((m) => m.text === 'Gespeichert')).toHaveLength(1);
    } finally {
      for (const m of [...meldungen.liste]) meldungSchliessen(m.id);
      vi.useRealTimers();
    }
  });
});

describe('Was ein Stapel ist', () => {
  it('Ordner mit gleichnamiger Seite daneben oder mit index.md/README.md darin ist kein Stapel', async () => {
    const { kern } = await mit({
      'Handschrift/Projekt.md': '# Projekt\n',
      'Handschrift/Projekt/Skizze.handschrift.svg': blatt(1),
      'Handschrift/Mappe/README.md': '# Mappe\n',
      'Handschrift/Mappe/Blatt.handschrift.svg': blatt(1),
      'Handschrift/Echt/Blatt.handschrift.svg': blatt(1),
    });
    expect(bereichEintraege(kern.zustand.baum).map((e) => `${e.art}:${e.titel}`)).toEqual(['stapel:Echt']);
  });

  it('im Stapel gilt "Art" als eigene Reihenfolge (dort lässt sich umordnen), im Bereich bleibt sie', () => {
    expect(wirksameSortierung('art', true)).toBe('eigene');
    expect(wirksameSortierung('art', false)).toBe('art');
    expect(wirksameSortierung('name', true)).toBe('name');
  });
});

describe('Handlungen der Übersicht über den Arbeitsbereich der App', () => {
  async function oeffnen(dateien: Record<string, string>) {
    const { fs, bereich } = await ordnerBereich(dateien);
    await arbeitsbereich.oeffnen(bereich);
    return { fs, bereich };
  }

  afterEach(async () => {
    for (const m of [...meldungen.liste]) meldungSchliessen(m.id);
    for (const id of [...papierkorbAufschub.ausgeblendet]) papierkorbAufschub.zuruecknehmen(id);
    dokumente.verwerfen();
    arbeitsbereich.schliessen();
  });

  it('Rückgängig nach dem Ablegen auf einen Stapel: alte Stelle und alter Name, auch wenn der Name dort belegt war', async () => {
    const { fs } = await oeffnen(BESTAND);
    const einkauf = bereichEintraege(arbeitsbereich.zustand.baum).find((e) => e.titel === 'Einkauf' && e.art === 'blatt');
    const ideen = stapelImOrdner(arbeitsbereich.zustand.baum, 'Handschrift/Ideen');
    if (!einkauf || einkauf.art !== 'blatt' || !ideen) throw new Error('Bestand fehlt');
    const neu = await dienst.aufStapelLegen(einkauf, ideen);
    expect(neu).toBe('Handschrift/Ideen/Einkauf 2.handschrift.svg');
    const meldung = meldungen.liste.at(-1);
    meldung?.aktion?.ausfuehren();
    await vi.waitFor(() => expect(fs.lesen('Handschrift/Einkauf.handschrift.svg')).toBe(BESTAND['Handschrift/Einkauf.handschrift.svg']));
    expect(fs.lesen('Handschrift/Einkauf 2.handschrift.svg')).toBeUndefined();
    expect(fs.lesen('Handschrift/Ideen/Einkauf.handschrift.svg')).toBe(BESTAND['Handschrift/Ideen/Einkauf.handschrift.svg']);
    expect(bereichEintraege(arbeitsbereich.zustand.baum)[0].titel).toBe('Einkauf');
  });

  it('Stapel wegwischen: die Bestätigung zeigt Blätter, fremde Dateien und Unterordner; abgebrochen bleibt alles', async () => {
    const { fs } = await oeffnen(BESTAND);
    const ideen = stapelImOrdner(arbeitsbereich.zustand.baum, 'Handschrift/Ideen');
    if (!ideen) throw new Error('Stapel fehlt');
    const weg = dienst.wegwerfen(ideen);
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('bestaetigen'));
    const offen = dialoge.offen;
    if (offen?.art !== 'bestaetigen') throw new Error('keine Bestätigung');
    expect(offen.anfrage.text).toContain('Alle 2 Blätter und 2 weitere Dateien');
    expect(offen.anfrage.folgen?.dateien).toEqual([
      'Handschrift/Ideen/',
      'Handschrift/Ideen/Einkauf.handschrift.svg',
      'Handschrift/Ideen/Garten.handschrift.svg',
      'Handschrift/Ideen/Liste.md',
      'Handschrift/Ideen/Unter/',
      'Handschrift/Ideen/Unter/Tief.handschrift.svg',
    ]);
    offen.antwort(false);
    expect(await weg).toBe(false);
    expect(papierkorbAufschub.ausgeblendet.size).toBe(0);
    expect(fs.lesen('Handschrift/Ideen/Liste.md')).toBeTruthy();
  });

  it('weggewischt und in der Frist auf einem anderen Gerät beschrieben: es bleibt, eine Meldung sagt es', async () => {
    const { fs, bereich } = await oeffnen(BESTAND);
    const regal = bereichEintraege(arbeitsbereich.zustand.baum).find((e) => e.titel === 'Regal');
    if (!regal) throw new Error('Blatt fehlt');
    expect(await dienst.wegwerfen(regal)).toBe(true);
    expect(dienst.ausgeblendet(regal.id)).toBe(true);
    await bereich.schreibeText('Handschrift/Regal.handschrift.svg', blatt(5));
    const meldung = meldungen.liste.find((m) => m.text === '"Regal" liegt im Papierkorb');
    if (!meldung) throw new Error('Meldung fehlt');
    meldungSchliessen(meldung.id);
    await vi.waitFor(() => expect(meldungen.liste.some((m) => m.text.includes('"Regal" hat sich inzwischen geändert'))).toBe(true));
    expect(fs.lesen('Handschrift/Regal.handschrift.svg')).toBe(blatt(5));
    expect(dienst.ausgeblendet(regal.id)).toBe(false);
  });

  it('offenes Blatt mit ungespeicherten Strichen ohne automatisches Speichern: erst die Nachfrage, abgebrochen bleibt es', async () => {
    await oeffnen(BESTAND);
    einstellungen.autoSpeichern.vorgabe.an = false;
    dokumente.zustand.aktuell = {
      pfad: 'Handschrift/Ideen/Garten.handschrift.svg', titel: 'Garten', text: blatt(2), zustand: 'ungespeichert', nurQuelltext: false, art: 'handschrift',
    };
    const weg = dienst.offenesBlattWegwischen('Handschrift/Ideen/Garten.handschrift.svg');
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('ungesichert'));
    const offen = dialoge.offen;
    if (offen?.art !== 'ungesichert') throw new Error('keine Nachfrage');
    offen.antwort('abbrechen');
    await weg;
    expect(papierkorbAufschub.ausgeblendet.size).toBe(0);
    expect(meldungen.liste.some((m) => m.text.includes('im Papierkorb'))).toBe(false);
  });
});
