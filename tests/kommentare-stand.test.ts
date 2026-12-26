import { describe, expect, it } from 'vitest';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { begleitPfad } from '../src/ablage/begleitdateien';
import { LEERER_TEXT } from '../src/kern/kommentare/format';
import { KommentarStand } from '../src/kern/kommentare/stand.svelte';
import { adressenAttrappe, attrappe, type Attrappe } from './ablage-attrappe';

const DATEI = begleitPfad('kommentare', 'Seite.md');
const anker = (zitat: string) => ({ zitat, vorher: '', nachher: '', stelle: 0 });

function geraet(fs: Attrappe, autor: string) {
  const bereich = new OrdnerArbeitsbereich({
    id: 'b-1',
    name: 'Test',
    art: 'browser-speicher',
    wurzel: fs.wurzel,
    faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null,
    uhr: () => fs.uhr.jetzt,
    adressen: adressenAttrappe(),
  });
  let zeit = Date.parse('2026-12-04T10:00:00Z');
  const stand = new KommentarStand({ autor: () => autor, uhr: () => (zeit += 1000) });
  return { bereich, stand };
}

async function geoeffnet(fs: Attrappe, autor = 'Mac') {
  const g = geraet(fs, autor);
  g.stand.oeffnen(g.bereich, 'Seite.md');
  await g.stand.neuLaden();
  return g;
}

const inDatei = (fs: Attrappe) => JSON.parse(fs.lesen(DATEI) ?? '{}') as Record<string, { text: string; zu?: string; erledigt?: unknown; autor: string }>;

describe('Kommentare der offenen Seite', () => {
  it('ist ohne Datei bereit und ohne Seite aus', async () => {
    const fs = await attrappe({ 'Seite.md': 'x' }).bereit();
    const { stand, bereich } = await geoeffnet(fs);
    expect(stand.lage).toBe('bereit');
    expect(stand.kommentare).toEqual([]);
    stand.oeffnen(bereich, null);
    expect(stand.lage).toBe('aus');
  });

  it('legt an, antwortet, bearbeitet, erledigt und löscht in der Datei', async () => {
    const fs = await attrappe({ 'Seite.md': 'Der Hund bellt.' }).bereit();
    const { stand } = await geoeffnet(fs, 'iPad');
    const neu = stand.anlegen(anker('Hund'), 'Welcher Hund?');
    expect(stand.kommentare.map((k) => k.text)).toEqual(['Welcher Hund?']);
    const id = await neu;
    expect(id.ok).toBe(true);
    if (!id.ok) return;
    expect(inDatei(fs)[id.wert]).toMatchObject({ text: 'Welcher Hund?', autor: 'iPad' });
    expect(fs.lesen(DATEI)?.split('\n')).toHaveLength(4);

    const antwort = await stand.antworten(id.wert, 'Der vom Nachbarn.');
    expect(antwort.ok).toBe(true);
    await stand.bearbeiten(id.wert, 'Welcher Hund genau?');
    await stand.erledigen(id.wert, true);
    const datei = inDatei(fs);
    expect(datei[id.wert]).toMatchObject({ text: 'Welcher Hund genau?', erledigt: { von: 'iPad' } });
    expect(Object.values(datei).filter((k) => typeof k === 'object' && k.zu === id.wert)).toHaveLength(1);
    expect(stand.faeden).toHaveLength(1);
    expect(stand.faeden[0].antworten.map((k) => k.text)).toEqual(['Der vom Nachbarn.']);
    expect(stand.offen).toBe(0);

    await stand.erledigen(id.wert, false);
    expect(stand.offen).toBe(1);
    await stand.loeschen(stand.loeschFolgen(id.wert).map((k) => k.id));
    expect(stand.kommentare).toEqual([]);
    expect(fs.lesen(DATEI)).toBe(LEERER_TEXT);
  });

  it('führt Kommentare zweier Geräte über die Kennungen zusammen', async () => {
    const fs = await attrappe({ 'Seite.md': 'Text' }).bereit();
    const mac = await geoeffnet(fs, 'Mac');
    const ipad = await geoeffnet(fs, 'iPad');
    const a = await mac.stand.anlegen(anker('Text'), 'vom Mac');
    // Das iPad hat die Datei vor dem Kommentar des Macs gelesen und schreibt trotzdem nichts weg.
    const b = await ipad.stand.anlegen(anker('Text'), 'vom iPad');
    expect(a.ok && b.ok).toBe(true);
    expect(Object.values(inDatei(fs)).filter((k) => typeof k === 'object').map((k) => k.text)).toEqual(['vom Mac', 'vom iPad']);
    expect(ipad.stand.kommentare.map((k) => k.text)).toEqual(['vom Mac', 'vom iPad']);
    await mac.stand.neuLaden();
    expect(mac.stand.kommentare.map((k) => k.text)).toEqual(['vom Mac', 'vom iPad']);

    // Der Mac löscht, das iPad bearbeitet gleichzeitig: Die Bearbeitung bleibt.
    if (!a.ok) return;
    await mac.stand.loeschen([a.wert]);
    await ipad.stand.bearbeiten(a.wert, 'vom Mac, ergänzt');
    expect(inDatei(fs)[a.wert]?.text).toBe('vom Mac, ergänzt');
  });

  it('löscht nur, was die Rückfrage gezeigt hat: eine Antwort, die inzwischen kam, bleibt', async () => {
    const fs = await attrappe({ 'Seite.md': 'Text' }).bereit();
    const mac = await geoeffnet(fs, 'Mac');
    const ipad = await geoeffnet(fs, 'iPad');
    const frage = await mac.stand.anlegen(anker('Text'), 'Frage');
    if (!frage.ok) throw new Error('nicht angelegt');
    const alt = await mac.stand.antworten(frage.wert, 'Erste Antwort');
    if (!alt.ok) throw new Error('nicht geantwortet');
    // Der Mac fragt, ob der Faden weg soll, und zeigt, was er kennt ...
    const folgen = mac.stand.loeschFolgen(frage.wert);
    expect(folgen.map((k) => k.text)).toEqual(['Frage', 'Erste Antwort']);
    // ... während das iPad noch antwortet.
    await ipad.stand.neuLaden();
    expect((await ipad.stand.antworten(frage.wert, 'Antwort vom iPad')).ok).toBe(true);
    expect((await mac.stand.loeschen(folgen.map((k) => k.id))).ok).toBe(true);
    const rest = Object.values(inDatei(fs)).filter((k) => typeof k === 'object');
    expect(rest.map((k) => k.text)).toEqual(['Antwort vom iPad']);
    expect(mac.stand.faeden).toHaveLength(1);
    expect(mac.stand.faeden[0].wurzel).toBeNull();
    expect(mac.stand.loeschFolgen('k-unbekannt')).toEqual([]);
  });

  it('ändert keine Datei, die sich nicht lesen lässt oder die eine neuere Version schrieb', async () => {
    const kaputt = '{"fassung": 1,\n';
    const fs = await attrappe({ 'Seite.md': 'x', [DATEI]: kaputt }).bereit();
    const { stand } = await geoeffnet(fs);
    expect(stand.lage).toBe('unlesbar');
    expect(stand.aenderbar).toBe(false);
    expect((await stand.anlegen(anker('x'), 'neu')).ok).toBe(false);
    expect(fs.lesen(DATEI)).toBe(kaputt);

    const neuer = '{"fassung": 2\n,"k-a": {"autor": "A", "erstellt": "t", "text": "aus der Zukunft"}\n}\n';
    await fs.schreiben(DATEI, neuer);
    await stand.neuLaden();
    expect(stand.lage).toBe('bereit');
    expect(stand.nurLesen).toBe(true);
    expect(stand.kommentare.map((k) => k.text)).toEqual(['aus der Zukunft']);
    expect((await stand.loeschen(['k-a'])).ok).toBe(false);
    expect(fs.lesen(DATEI)).toBe(neuer);
  });

  it('schreibt neue Stellen für mehrere Fäden auf einmal', async () => {
    const fs = await attrappe({ 'Seite.md': 'x' }).bereit();
    const { stand } = await geoeffnet(fs);
    const a = await stand.anlegen(anker('eins'), 'A');
    const b = await stand.anlegen(anker('zwei'), 'B');
    if (!a.ok || !b.ok) throw new Error('nicht angelegt');
    const vorher = fs.uhr.jetzt;
    await stand.ankerSetzen([
      { id: a.wert, anker: { zitat: 'EINS', vorher: '', nachher: '', stelle: 3 } },
      { id: b.wert, anker: { zitat: 'ZWEI', vorher: '', nachher: '', stelle: 9 } },
    ]);
    expect(fs.uhr.jetzt - vorher).toBe(1000);
    expect(stand.kommentare.map((k) => (k.anker && 'zitat' in k.anker ? k.anker.zitat : undefined))).toEqual(['EINS', 'ZWEI']);
  });

  it('vergisst ausstehende Änderungen der vorigen Seite beim Wechsel', async () => {
    const fs = await attrappe({ 'Seite.md': 'x', 'Andere.md': 'y' }).bereit();
    const { stand, bereich } = await geoeffnet(fs);
    const lauf = stand.anlegen(anker('x'), 'auf Seite');
    stand.oeffnen(bereich, 'Andere.md');
    await lauf;
    await stand.neuLaden();
    expect(stand.kommentare).toEqual([]);
    expect(Object.keys(inDatei(fs))).toHaveLength(2);
  });
});
