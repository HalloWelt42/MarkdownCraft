/**
 * Einstellungen zurücksetzen: Ansichten halten verschachtelte Einstellungen fest (Schreibseite und
 * Schreibleiste: `const wahl = einstellungen.schreibseite`). Nach dem Zurücksetzen sehen sie die Vorgaben, und was sie
 * danach ändern, gilt und wird abgelegt. Ersetzte das Zurücksetzen die Objekte, hingen sie am alten: Eine Werkzeugwahl
 * bei offener Handschrift-Notiz kam nicht mehr in den Einstellungen an.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { flushSync } from 'svelte';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { einstellungen, einstellungenAngleichen, vorgaben, zuruecksetzen, type Einstellungen } from '../src/kern/einstellungen.svelte';
import { abweichungSetzen } from '../src/kern/autospeichern';

const SCHLUESSEL = 'klartext.einstellungen';
const warten = (ms: number) => new Promise((r) => setTimeout(r, ms));
const abgelegt = () => JSON.parse(localStorage.getItem(SCHLUESSEL) ?? '{}');

const istObjekt = (wert: unknown): wert is Record<string, unknown> => wert !== null && typeof wert === 'object' && !Array.isArray(wert);

/** Alle verschachtelten Objekte der Einstellungen mit ihrem Pfad, auch künftige. */
function verschachtelte(wurzel: Record<string, unknown>, pfad = 'einstellungen'): Map<string, object> {
  const gefunden = new Map<string, object>();
  for (const [name, wert] of Object.entries(wurzel)) {
    if (!istObjekt(wert)) continue;
    gefunden.set(`${pfad}.${name}`, wert);
    for (const [tiefer, objekt] of verschachtelte(wert, `${pfad}.${name}`)) gefunden.set(tiefer, objekt);
  }
  return gefunden;
}

/** Ablegen der App abwarten (sie legt nach einer kurzen Pause ab). */
async function bisAbgelegt(): Promise<void> {
  flushSync();
  for (let i = 0; i < 100 && localStorage.getItem(SCHLUESSEL) !== JSON.stringify(einstellungen); i++) await warten(20);
  expect(localStorage.getItem(SCHLUESSEL)).toBe(JSON.stringify(einstellungen));
}

/** Weicht überall von den Vorgaben ab, auch in jedem verschachtelten Objekt. */
function allesVerstellen(): void {
  einstellungen.schriftgroesse = 26;
  einstellungen.schreibseite.werkzeug = 'lasso';
  einstellungen.schreibseite.leisteZu = true;
  einstellungen.schreibseite.radierer = 48;
  einstellungen.schreibseite.stifte.bleistift.staerke = 9;
  einstellungen.schreibseite.stifte.marker.farbe = 'mark-pink';
  einstellungen.ohneNetz.bereiche = 10;
  einstellungen.autoSpeichern.vorgabe.an = false;
  abweichungSetzen(einstellungen.autoSpeichern, 'cloud', { an: true, nachMs: 3000 });
  flushSync();
}

afterEach(async () => {
  zuruecksetzen();
  flushSync();
  await warten(300);
  localStorage.removeItem(SCHLUESSEL);
});

describe('Einstellungen zurücksetzen', () => {
  it('setzt alle Werte auf die Vorgaben, auch verschachtelte, und entfernt Abweichungen je Ort', () => {
    allesVerstellen();
    zuruecksetzen();
    expect(JSON.parse(JSON.stringify(einstellungen))).toEqual(vorgaben());
    expect(einstellungen.autoSpeichern.abweichungen).toEqual({});
  });

  it('jedes verschachtelte Objekt bleibt dasselbe, damit Ansichten, die es halten, nicht abgehängt werden', () => {
    allesVerstellen();
    const vorher = verschachtelte(einstellungen as unknown as Record<string, unknown>);
    expect([...vorher.keys()]).toEqual(expect.arrayContaining(['einstellungen.schreibseite', 'einstellungen.schreibseite.stifte.bleistift', 'einstellungen.ohneNetz', 'einstellungen.autoSpeichern.vorgabe']));
    zuruecksetzen();
    const nachher = verschachtelte(einstellungen as unknown as Record<string, unknown>);
    for (const [pfad, objekt] of vorher) {
      if (nachher.has(pfad)) expect(nachher.get(pfad), pfad).toBe(objekt);
    }
    // Was die Vorgaben nicht kennen (die Abweichung für die Cloud), fällt weg; alles andere ist noch da.
    expect([...vorher.keys()].filter((pfad) => !nachher.has(pfad))).toEqual(['einstellungen.autoSpeichern.abweichungen.cloud']);
  });

  it('wie bei offener Handschrift-Notiz: Die gehaltene Wahl zeigt die Vorgaben, ein Werkzeug danach wird abgelegt', async () => {
    // So halten Schreibseite und Schreibleiste ihre Wahl.
    const wahl = einstellungen.schreibseite;
    const ohneNetz = einstellungen.ohneNetz;
    const auto = einstellungen.autoSpeichern;
    allesVerstellen();
    zuruecksetzen();
    expect(wahl.werkzeug).toBe(vorgaben().schreibseite.werkzeug);
    expect(wahl.stifte.bleistift).toEqual(vorgaben().schreibseite.stifte.bleistift);
    expect(ohneNetz.bereiche).toBe(vorgaben().ohneNetz.bereiche);
    expect(auto.abweichungen).toEqual({});
    await bisAbgelegt();
    // Danach wählt man in der Leiste den Marker und stellt die Wartezeit um: Das gilt und wird abgelegt.
    wahl.werkzeug = 'marker';
    wahl.stifte.marker.staerke = 30;
    auto.vorgabe.nachMs = 3000;
    await bisAbgelegt();
    expect(einstellungen.schreibseite.werkzeug).toBe('marker');
    expect(abgelegt()).toMatchObject({ schreibseite: { werkzeug: 'marker', stifte: { marker: { staerke: 30 } } }, autoSpeichern: { vorgabe: { nachMs: 3000 } } });
  });

  it('legt ab, auch wenn der Stand im Speicher schon den Vorgaben gleicht, die Ablage aber nicht', async () => {
    zuruecksetzen();
    await bisAbgelegt();
    // Ein zweites Fenster hat die Schrift vergrößert und abgelegt; dieses Fenster steht noch auf den Vorgaben.
    localStorage.setItem(SCHLUESSEL, JSON.stringify({ ...vorgaben(), schriftgroesse: 26 }));
    zuruecksetzen();
    await bisAbgelegt();
    expect(abgelegt().schriftgroesse).toBe(vorgaben().schriftgroesse);
  });
});

describe('Angleichen nur einfacher Objekte', () => {
  /** Vorgaben mit zusätzlichen Feldern, wie sie eine künftige Einstellung haben könnte. */
  const mit = (felder: Record<string, unknown>) => ({ ...vorgaben(), ...felder }) as unknown as Einstellungen;
  const feld = (name: string) => (einstellungen as unknown as Record<string, unknown>)[name];

  it('ersetzt Listen, statt sie Eintrag für Eintrag anzugleichen', () => {
    einstellungenAngleichen(mit({ probeListe: [1, 2] }));
    einstellungenAngleichen(mit({ probeListe: [3] }));
    expect(feld('probeListe')).toStrictEqual([3]);
    expect((feld('probeListe') as number[]).length).toBe(1);
  });

  it('übernimmt Datum, Map und Set als neuen Wert', () => {
    einstellungenAngleichen(mit({ probeDatum: new Date(0), probeMap: new Map([['a', 1]]), probeSet: new Set(['a']) }));
    einstellungenAngleichen(mit({ probeDatum: new Date(1000), probeMap: new Map([['b', 2]]), probeSet: new Set(['b']) }));
    expect((feld('probeDatum') as Date).getTime()).toBe(1000);
    expect([...(feld('probeMap') as Map<string, number>).keys()]).toEqual(['b']);
    expect([...(feld('probeSet') as Set<string>)]).toEqual(['b']);
  });

  it('ein verschachteltes Objekt darf null werden und wieder eines', () => {
    einstellungenAngleichen(mit({ ohneNetz: null }));
    expect(feld('ohneNetz')).toBeNull();
    zuruecksetzen();
    expect(einstellungen.ohneNetz).toEqual(vorgaben().ohneNetz);
  });
});

// ---------- Nur ein Weg ----------

/** Wo Code die Einstellungen der App anfassen kann: App, Tests, Prüf- und Bildwerkzeuge (Pfade ab der Wurzel). */
const ORDNER = ['src', 'tests', 'tools'];
const ENDUNGEN = /\.(ts|svelte|mjs|js)$/;

function quelldateien(ordner: string): string[] {
  return readdirSync(ordner).flatMap((name) => {
    const pfad = join(ordner, name);
    if (statSync(pfad).isDirectory()) return quelldateien(pfad);
    return ENDUNGEN.test(name) ? [pfad] : [];
  });
}

/** Zugriff auf ein Feld mit Punkt oder eckigen Klammern: `.name`, `['name']`, `["name"]`. */
const zugriff = (name: string) => `(?:\\.${name}\\b|\\[\\s*['"]${name}['"]\\s*\\])`;

/**
 * Stellen, die Einstellungen als Ganzes oder ein verschachteltes Objekt ersetzen (Pfade aus den Vorgaben, auch künftige):
 * `Object.assign` auf die Einstellungen oder eines ihrer verschachtelten Objekte und Zuweisungen an ein verschachteltes
 * Objekt, mit Punkt oder eckigen Klammern und über jeden Namen (Zuweisung an `e.schreibseite` nach
 * `const e = einstellungen`). Ein tieferes Objekt zählt mit seinem ganzen Weg ab der obersten Ebene (Zuweisung an
 * `.schreibseite.stifte.bleistift`).
 *
 * Grenzen: Ein eigener Name für ein tieferes Objekt (Zuweisung an `s.stifte` nach `const s = einstellungen.schreibseite`)
 * und ein Feldname aus einer Variablen (Zuweisung an `einstellungen[name]`) fallen nicht auf. Zeilen mit `localStorage` arbeiten an der
 * abgelegten Kopie, nicht an den geltenden Einstellungen, und bleiben außen vor.
 */
function ersetzendeStellen(text: string): string[] {
  const wege = [...verschachtelte(vorgaben() as unknown as Record<string, unknown>).keys()].map((pfad) =>
    pfad.split('.').slice(1).map(zugriff).join(''),
  );
  const oberste = Object.keys(vorgaben()).filter((name) => istObjekt((vorgaben() as unknown as Record<string, unknown>)[name]));
  const muster = [
    new RegExp(`Object\\.assign\\(\\s*einstellungen\\b`),
    new RegExp(`Object\\.assign\\(\\s*[\\w$.\\[\\]'"]*(${oberste.map(zugriff).join('|')})`),
    new RegExp(`(${wege.join('|')})\\s*=(?![=>])`),
  ];
  return text
    .split('\n')
    .filter((zeile) => !zeile.includes('localStorage') && muster.some((m) => m.test(zeile)))
    .map((zeile) => zeile.trim());
}

describe('Einstellungen werden nur über einstellungenAngleichen als Ganzes gesetzt', () => {
  it('kein Code ersetzt die Einstellungen oder eines ihrer verschachtelten Objekte', () => {
    const dateien = ORDNER.flatMap(quelldateien);
    expect(dateien.length).toBeGreaterThan(300);
    const funde = dateien.flatMap((datei) => ersetzendeStellen(readFileSync(datei, 'utf-8')).map((zeile) => `${datei}: ${zeile}`));
    expect(funde).toEqual([]);
  });

  it('die Suche erkennt beide Muster, auch für ein tief verschachteltes Objekt', () => {
    // Aus Teilen gebaut, damit diese Datei selbst keinen Fund enthält.
    const zuweisen = ['einstellungen.schreibseite.stifte.bleistift', '= { farbe: "rot", staerke: 2 };'].join(' ');
    const kopieren = ['Object', 'assign(einstellungen, vorgaben());'].join('.');
    expect(ersetzendeStellen([kopieren, zuweisen, 'einstellungen.schreibseite.werkzeug = "marker";', 'einstellungen.ohneNetz.bereiche === 3'].join('\n')))
      .toEqual([kopieren, zuweisen]);
  });

  it('die Suche erkennt auch Umwege: andere Namen, eckige Klammern, Object.assign auf ein verschachteltes Objekt', () => {
    const umwege = [
      ['const e = einstellungen; e.schreibseite', ' = vorgaben().schreibseite;'],
      ["einstellungen['schreibseite']", ' = { ...wahl };'],
      ['stand["autoSpeichern"]["vorgabe"]', ' = { an: true, nachMs: 800 };'],
      ['Object.assign(e.', 'ohneNetz, neu.ohneNetz);'],
    ].map((teile) => teile.join(''));
    const harmlos = ["e['schreibseite'].werkzeug = 'lasso';", 'wahl.werkzeug = "marker";', "localStorage.setItem(SCHLUESSEL, '{}');"];
    expect(ersetzendeStellen([...umwege, ...harmlos].join('\n'))).toEqual(umwege);
  });
});
