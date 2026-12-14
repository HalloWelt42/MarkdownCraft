/**
 * Gesamtsicherung: Format, Prüfung fremder Namen und Pfade, Plan ohne Überschreiben, Sichern und
 * Einspielen im Kreis.
 */
import { describe, expect, it } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { gut, schlecht } from '../src/ablage/schnittstelle';
import { anzeigeName, eintragZuordnen, gueltigeKennung, manifestLesen, sichererPfad, SICHERUNG, type Manifest } from '../src/sicherung/format';
import { einspielPlan } from '../src/sicherung/plan';
import { sicherungErstellen, sicherungsDateiname, sicherungsUmfang, type SicherungsQuellen } from '../src/sicherung/sichern';
import { bereichsInhalt, einspielen, KeineSicherung, sicherungLesen, type EinspielZiele } from '../src/sicherung/einspielen';
import { zipLesen, ZipUnlesbar, ZipZuGrossZumLesen } from '../src/sicherung/zip-lesen';

const B1 = '11111111-1111-4111-8111-111111111111';
const B2 = '22222222-2222-4222-8222-222222222222';
const D1 = '33333333-3333-4333-8333-333333333333';
const text = (s: string) => new Blob([s]);

function quellen(): SicherungsQuellen {
  const dateien: Record<string, Record<string, string>> = {
    [B1]: { 'Hauptseite.md': '# Hallo', 'Ideen/Skizze.handschrift.svg': '<svg/>', '.klartext/kommentare/Hauptseite.json': '[]' },
    [B2]: { 'Schule.md': 'Text' },
  };
  return {
    app: '0.27.0',
    uhr: () => Date.UTC(2026, 11, 14, 20, 0),
    bereiche: async () => [{ id: B1, name: 'Notizen', angelegt: 1 }, { id: B2, name: 'Schule', angelegt: 2 }],
    dateienVon: async (id) => gut(Object.entries(dateien[id]).map(([pfad, inhalt]) => ({ pfad, datei: async () => text(inhalt) }))),
    dokumente: async () => [{ id: D1, name: 'Einkauf.md', groesse: 5 }],
    dokumentLesen: async () => gut({ name: 'Einkauf.md', daten: text('Milch') }),
    einstellungen: () => ({ 'klartext.einstellungen': '{"schema":"nacht"}' }),
  };
}

const erlaubt = (k: string) => k.startsWith('klartext.');

describe('Namen und Pfade aus einer Sicherung', () => {
  it('Kennungen sind nur Buchstaben, Ziffern, Bindestrich und Unterstrich', () => {
    expect(gueltigeKennung(B1)).toBe(true);
    for (const falsch of ['', '..', '.', 'a/b', 'a\\b', '../x', ' a', 'a'.repeat(65), 42, null]) expect(gueltigeKennung(falsch)).toBe(false);
  });

  it('Pfade verlassen den Bereich nie', () => {
    expect(sichererPfad('Ideen/Skizze.inkml')).toBe('Ideen/Skizze.inkml');
    expect(sichererPfad('.klartext/kommentare/a.json')).toBe('.klartext/kommentare/a.json');
    for (const falsch of ['', '../x.md', 'a/../../x.md', '/etc/passwd', 'a//b.md', './a.md', 'a\\..\\b.md', 'C:\\x', 'a/\u0000b', 'a/b/', 'x'.repeat(2000)]) {
      expect(sichererPfad(falsch), falsch).toBeNull();
    }
  });

  it('ordnet nur bekannte Einträge zu', () => {
    expect(eintragZuordnen(`bereiche/${B1}/a/b.md`)).toEqual({ art: 'bereich', id: B1, pfad: 'a/b.md' });
    expect(eintragZuordnen(`dokumente/${D1}/x.md`)).toEqual({ art: 'dokument', id: D1, name: 'x.md' });
    expect(eintragZuordnen(SICHERUNG.manifest)).toEqual({ art: 'manifest' });
    for (const falsch of [`bereiche/${B1}/../x.md`, `bereiche/../x.md`, `dokumente/${D1}/a/b.md`, `andere/${B1}/x.md`, `bereiche/${B1}/`, '../../x', `bereiche/${B1}`]) {
      expect(eintragZuordnen(falsch), falsch).toBeNull();
    }
  });

  it('Anzeigenamen ohne Steuerzeichen und begrenzt', () => {
    expect(anzeigeName('a\u0000b\nc', 'x')).toBe('a b c');
    expect(anzeigeName('   ', 'Ersatz')).toBe('Ersatz');
    expect(anzeigeName(5, 'Ersatz')).toBe('Ersatz');
    expect(anzeigeName('n'.repeat(400), 'x')).toHaveLength(255);
  });

  it('Inhaltsverzeichnis: nur eigenes Format, keine neuere Fassung, falsche Einträge fallen weg', () => {
    expect(manifestLesen('kein json', 'x')).toBeNull();
    expect(manifestLesen(JSON.stringify({ format: 'anders', fassung: 1 }), 'x')).toBeNull();
    expect(manifestLesen(JSON.stringify({ format: SICHERUNG.format, fassung: 99 }), 'x')).toBeNull();
    const m = manifestLesen(JSON.stringify({
      format: SICHERUNG.format, fassung: 1, erstellt: 5,
      bereiche: [{ id: B1, name: 'A' }, { id: B1, name: 'doppelt' }, { id: '../x', name: 'böse' }, null],
      dokumente: [{ id: D1, name: '../x.md' }, { id: B2, name: 'gut.md' }],
    }), 'x') as Manifest;
    expect(m.bereiche.map((b) => b.name)).toEqual(['A']);
    expect(m.dokumente.map((d) => d.name)).toEqual(['gut.md']);
  });
});

describe('Plan zum Einspielen', () => {
  const manifest = { format: SICHERUNG.format, fassung: 1, app: '', erstellt: 0, einstellungen: false,
    bereiche: [{ id: B1, name: 'Notizen', angelegt: 0, dateien: 2, bytes: 10 }, { id: B2, name: 'Schule', angelegt: 0, dateien: 1, bytes: 3 }],
    dokumente: [{ id: D1, name: 'Einkauf.md', bytes: 5 }] } as Manifest;

  it('neu, wo es die Kennung noch nicht gibt, sonst Kopie mit eigenem Namen', () => {
    const plan = einspielPlan(manifest, { bereiche: [{ id: B2, name: 'Schule' }, { id: 'x', name: 'Schule (Sicherung 12.12.)' }], dokumente: [{ id: D1, name: 'Einkauf.md' }] }, 'Sicherung 12.12.');
    expect(plan.map((p) => [p.name, p.status, p.zielName])).toEqual([
      ['Notizen', 'neu', 'Notizen'],
      ['Schule', 'kopie', 'Schule (Sicherung 12.12.) 2'],
      ['Einkauf.md', 'kopie', 'Einkauf (Sicherung 12.12.).md'],
    ]);
  });
});

describe('Sichern und Einspielen im Kreis', () => {
  it('Umfang zählt Bereiche, Dokumente, Dateien und Bytes', async () => {
    expect(await sicherungsUmfang(quellen())).toEqual({ bereiche: 2, dokumente: 1, dateien: 5, bytes: 7 + 6 + 2 + 4 + 5 });
  });

  it('Dateiname nach dem Tag', () => {
    expect(sicherungsDateiname(new Date(2026, 11, 4, 10).getTime())).toBe('markdowncraft-sicherung-2026-12-04.zip');
  });

  it('alles, was gesichert wurde, kommt beim Einspielen gleich wieder heraus', async () => {
    const s = await sicherungErstellen(quellen());
    expect(s.fehlend).toEqual([]);
    const gelesen = await sicherungLesen(s.zip, erlaubt, 'Ohne Namen');
    expect(gelesen.manifest.bereiche.map((b) => [b.name, b.dateien])).toEqual([['Notizen', 3], ['Schule', 1]]);
    expect(bereichsInhalt(gelesen, B1)).toEqual({ seiten: 1, handschrift: 1, dateien: 2 });
    expect(gelesen.einstellungen).toEqual({ 'klartext.einstellungen': '{"schema":"nacht"}' });

    const angelegt: Record<string, Record<string, string>> = {};
    const dokumente: Record<string, string> = {};
    let gesetzt: Record<string, string> = {};
    const ziele: EinspielZiele = {
      async bereichAnlegen(name, wunschId, dateien) {
        const id = wunschId ?? `neu-${name}`;
        angelegt[id] = {};
        for await (const d of dateien) angelegt[id][d.pfad] = new TextDecoder().decode(d.daten);
        return gut({ id });
      },
      async dokumentAnlegen(name, daten, wunschId) {
        dokumente[wunschId ?? name] = new TextDecoder().decode(daten);
        return gut({ id: wunschId ?? name });
      },
      einstellungenSetzen: (w) => (gesetzt = w),
    };
    const plan = einspielPlan(gelesen.manifest, { bereiche: [{ id: B2, name: 'Schule' }], dokumente: [] }, 'Sicherung 14.12.');
    const r = await einspielen(gelesen, plan, false, ziele);
    expect(r.gescheitert).toEqual([]);
    expect(r.einstellungen).toBe(false);
    expect(gesetzt).toEqual({});
    expect(angelegt[B1]).toEqual({ 'Hauptseite.md': '# Hallo', 'Ideen/Skizze.handschrift.svg': '<svg/>', '.klartext/kommentare/Hauptseite.json': '[]' });
    expect(angelegt['neu-Schule (Sicherung 14.12.)']).toEqual({ 'Schule.md': 'Text' });
    expect(angelegt[B2]).toBeUndefined();
    expect(dokumente[D1]).toBe('Milch');
  });

  it('ein Fehler beim Anlegen trifft nur diesen Eintrag', async () => {
    const gelesen = await sicherungLesen((await sicherungErstellen(quellen())).zip, erlaubt, 'x');
    const plan = einspielPlan(gelesen.manifest, { bereiche: [], dokumente: [] }, 'S');
    const r = await einspielen(gelesen, plan, true, {
      bereichAnlegen: async (name) => (name === 'Schule' ? schlecht('unbekannt') : gut({ id: name })),
      dokumentAnlegen: async (name) => gut({ id: name }),
      einstellungenSetzen: () => undefined,
    });
    expect(r.gescheitert).toEqual(['Schule']);
    expect(r.angelegt.map((a) => a.name)).toEqual(['Notizen', 'Einkauf.md']);
    expect(r.einstellungen).toBe(true);
  });

  it('böse Einträge eines fremden ZIP bleiben draußen', async () => {
    const manifest = JSON.stringify({ format: SICHERUNG.format, fassung: 1, erstellt: 1, einstellungen: true,
      bereiche: [{ id: B1, name: 'A' }], dokumente: [{ id: D1, name: 'a.md' }] });
    const zip = zipSync({
      [SICHERUNG.manifest]: strToU8(manifest),
      [`bereiche/${B1}/gut.md`]: strToU8('gut'),
      [`bereiche/${B1}/../../ausbruch.md`]: strToU8('böse'),
      [`bereiche/${B2}/fremd.md`]: strToU8('nicht im Verzeichnis'),
      [`dokumente/${D1}/anders.md`]: strToU8('falscher Name'),
      '../../etc/passwd': strToU8('x'),
      [SICHERUNG.einstellungen]: strToU8(JSON.stringify({ 'klartext.einstellungen': '{}', 'fremd.schluessel': 'x', 'markdowncraft.zahl': 5 })),
    });
    const gelesen = await sicherungLesen(new Blob([zip]), erlaubt, 'x');
    expect([...gelesen.bereiche.get(B1)!.keys()]).toEqual(['gut.md']);
    expect(gelesen.bereiche.has(B2)).toBe(false);
    expect(gelesen.manifest.dokumente).toEqual([]);
    expect(gelesen.einstellungen).toEqual({ 'klartext.einstellungen': '{}' });
    expect(gelesen.abgelehnt.sort()).toEqual([`bereiche/${B1}/../../ausbruch.md`, `bereiche/${B2}/fremd.md`, `dokumente/${D1}/anders.md`, '../../etc/passwd'].sort());
  });

  it('ein ZIP ohne Inhaltsverzeichnis ist keine Sicherung, Unsinn ist kein ZIP', async () => {
    await expect(sicherungLesen(new Blob([zipSync({ 'a.md': strToU8('x') })]), erlaubt, 'x')).rejects.toBeInstanceOf(KeineSicherung);
    await expect(sicherungLesen(new Blob(['kein zip']), erlaubt, 'x')).rejects.toBeInstanceOf(ZipUnlesbar);
  });
});

describe('ZIP lesen mit Grenzen', () => {
  it('lehnt ab, was beim Entpacken zu groß wird', async () => {
    const gross = zipSync({ 'a.txt': new Uint8Array(200_000), 'b.txt': new Uint8Array(200_000) });
    await expect(zipLesen(gross, () => true, { eintraege: 10, entpacktBytes: 300_000 })).rejects.toBeInstanceOf(ZipZuGrossZumLesen);
    await expect(zipLesen(gross, () => true, { eintraege: 1, entpacktBytes: 10_000_000 })).rejects.toBeInstanceOf(ZipZuGrossZumLesen);
    const ok = await zipLesen(gross, (n) => n === 'a.txt', { eintraege: 1, entpacktBytes: 300_000 });
    expect([...ok.dateien.keys()]).toEqual(['a.txt']);
    expect(ok.abgelehnt).toEqual(['b.txt']);
  });
});
