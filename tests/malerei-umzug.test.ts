/** Ein gemaltes Bild wird umbenannt, während es offen ist. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Arbeitsbereich, Fassung } from '../src/ablage/schnittstelle';
import { gut, schlecht } from '../src/ablage/schnittstelle';
import { bildNeu, bildSchreiben } from '../src/malerei/modell';
import { Sicherung, type Quelle } from '../src/oberflaeche/malerei/sicherung';

/** Die Tests packen nichts, der Arbeiter dafür muss nur da sein. */
beforeAll(() => {
  vi.stubGlobal('Worker', class { postMessage(): void {} terminate(): void {} });
});

const TEXT = bildSchreiben(bildNeu('Ebene 1'));

/** Ablage im Speicher; `umziehen` gibt jeder Datei eine neue Zeit, wie es manche Browser tun. */
function ablage() {
  let zeit = 1;
  const dateien = new Map<string, { groesse: number; geaendert: number }>([
    ['Malerei/Alt/malerei.json', { groesse: TEXT.length, geaendert: 1 }],
    ['Malerei/Alt/foto.png', { groesse: 3, geaendert: 1 }],
  ]);
  const bereich = {
    leseText: async (p: string) => (dateien.has(p) ? gut({ text: TEXT, fassung: { ...dateien.get(p)! } }) : schlecht('nicht_gefunden', p)),
    leseBinaer: async (p: string) => (dateien.has(p) ? gut({ daten: new Uint8Array(3), fassung: { ...dateien.get(p)! } }) : schlecht('nicht_gefunden', p)),
    auflisten: async (ordner: string) => gut([...dateien].filter(([p]) => p.startsWith(`${ordner}/`)).map(([pfad, fassung]) => ({ pfad, name: pfad, art: 'datei' as const, fassung }))),
    schreibeBinaer: async (p: string, daten: Uint8Array, o?: { erwartet?: Fassung }) => {
      const da = dateien.get(p);
      if (o?.erwartet && (da?.geaendert !== o.erwartet.geaendert || da.groesse !== o.erwartet.groesse)) return schlecht('konflikt', p);
      dateien.set(p, { groesse: daten.length, geaendert: ++zeit });
      ueberschrieben.push(o?.erwartet ? 'erwartet' : 'blind');
      return gut({ ...dateien.get(p)! });
    },
  };
  const ueberschrieben: string[] = [];
  const umziehen = (von: string, nach: string, groesse?: number): void => {
    for (const [p, f] of [...dateien]) {
      dateien.delete(p);
      dateien.set(p.replace(von, nach), { groesse: p.endsWith('.png') ? (groesse ?? f.groesse) : f.groesse, geaendert: ++zeit });
    }
  };
  return { bereich: bereich as unknown as Arbeitsbereich, dateien, umziehen, ueberschrieben };
}

async function offen() {
  const a = ablage();
  let ordner = 'Malerei/Alt';
  const s = new Sicherung(a.bereich, { ordner: () => ordner } as unknown as Quelle);
  await s.angabenLesen();
  await s.beilageLesen('foto.png');
  return { ...a, s, nach: (o: string) => (ordner = o) };
}

describe('Umbenennen bei offener Leinwand', () => {
  it('schreibt danach in den neuen Ordner und hält die neuen Zeiten nicht für fremde Arbeit', async () => {
    const { s, dateien, umziehen, ueberschrieben, nach } = await offen();
    umziehen('Alt', 'Neu');
    nach('Malerei/Neu');
    await s.umgezogen();
    expect(await s.beilageSchreiben('foto.png', new Uint8Array(5))).toBeNull();
    expect(ueberschrieben).toEqual(['erwartet']);
    expect([...dateien.keys()]).toEqual(['Malerei/Neu/malerei.json', 'Malerei/Neu/foto.png']);
  });

  it('erkennt trotzdem, wenn ein anderes Gerät die Datei geändert hat', async () => {
    const { s, umziehen, ueberschrieben, nach } = await offen();
    umziehen('Alt', 'Neu', 9);
    nach('Malerei/Neu');
    await s.umgezogen();
    await s.beilageSchreiben('foto.png', new Uint8Array(5));
    expect(ueberschrieben).toEqual(['blind']);
  });
});
