/**
 * Bilder aus dem Netz, die Seite der Hülle (`oberflaeche/dienste/netzbild.svelte.ts`) in der App: Sperre mit
 * Grund (ohne Ordner, ohne Netz), Ablegen über den Dokument-Kern mit Name und Medientyp nach dem Inhalt und dem Wunsch,
 * gleichen Inhalt nur einmal abzulegen, nacheinander auch bei zwei Bildern zugleich, und nichts, wenn die Seite während
 * des Holens gewechselt wurde. Im Browser folgt die Sperre dem Zustand des Sync-Dienstes und der Anbindung `netzbild`.
 * Holen, Dokument-Kern und Sync-Dienst sind Attrappen; der Zustand der Anbindungen ist der echte.
 */
import { flushSync } from 'svelte';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { NetzBild } from '../src/kern/netzbild';
import type { AnhangOptionen } from '../src/kern/dokument.svelte';
import { T } from '../src/texte/huelle';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

const welt = vi.hoisted(() => ({
  umgebung: 'tauri' as 'tauri' | 'browser',
  /** Sync-Dienst im Browser: ohne Adresse fehlt er, `weg` heißt nicht erreichbar, `liste` ist seine Antwort auf /anbindungen. */
  dienst: { da: true, weg: false, liste: [] as object[] },
  online: true,
  ordner: true,
  /** Holen der App; je Aufruf ein Versprechen, das der Test auflöst. */
  holen: (_adresse: string): Promise<NetzBild> => Promise.reject(new Error('nicht vorbereitet')),
  seite: { pfad: 'Notizen/Seite.md' } as object,
  abgelegt: [] as { name: string; typ: string; optionen: AnhangOptionen | undefined }[],
  offen: 0,
  hoechstens: 0,
}));

vi.mock('../src/kern/umgebung', async (echt) => ({
  ...(await echt<typeof import('../src/kern/umgebung')>()),
  ermittleUmgebung: () => welt.umgebung,
}));
vi.mock('../src/kern/anbindungen.svelte', async (echt) => {
  const m = await echt<typeof import('../src/kern/anbindungen.svelte')>();
  const API = 'https://markdowncraft.test/api/v1';
  const abrufen = (async (eingabe: RequestInfo | URL) => {
    if (welt.dienst.weg) throw new TypeError('Failed to fetch');
    if (String(eingabe) === `${API}/anbindungen`) return new Response(JSON.stringify(welt.dienst.liste), { headers: { 'Content-Type': 'application/json' } });
    return new Response(JSON.stringify({ meldung: 'Gibt es nicht.' }), { status: 404 });
  }) as typeof fetch;
  const anbindung = async () => (welt.dienst.da ? { schnittstelle: API } : null);
  return { ...m, anbindungen: new m.AnbindungenDienst({ anbindung, abrufen, fenster: undefined }) };
});
vi.mock('../src/oberflaeche/tauri/netzbild', async (echt) => ({
  ...(await echt<typeof import('../src/oberflaeche/tauri/netzbild')>()),
  appNetzbild: () => (adresse: string) => welt.holen(adresse),
}));
vi.mock('../src/kern/netz.svelte', async (echt) => ({
  ...(await echt<typeof import('../src/kern/netz.svelte')>()),
  netz: {
    get online() {
      return welt.online;
    },
  },
}));
vi.mock('../src/kern/dokument.svelte', async (echt) => ({
  ...(await echt<typeof import('../src/kern/dokument.svelte')>()),
  dokumente: {
    zustand: {
      get aktuell() {
        return welt.seite;
      },
    },
    anhaengeMoeglich: () => welt.ordner,
    async anhangSpeichern(datei: File, optionen?: AnhangOptionen) {
      welt.offen += 1;
      welt.hoechstens = Math.max(welt.hoechstens, welt.offen);
      await new Promise((r) => setTimeout(r, 5));
      welt.offen -= 1;
      welt.abgelegt.push({ name: datei.name, typ: datei.type, optionen });
      return { ok: true, wert: { verweis: `assets/${datei.name}`, schonDa: false } };
    },
  },
}));

const { netzbildAnbindung } = await import('../src/oberflaeche/dienste/netzbild.svelte');
const { anbindungen } = await import('../src/kern/anbindungen.svelte');

beforeEach(() => {
  welt.umgebung = 'tauri';
  welt.dienst = { da: true, weg: false, liste: [] };
  welt.online = true;
  welt.ordner = true;
  welt.seite = { pfad: 'Notizen/Seite.md' };
  welt.abgelegt.length = 0;
  welt.offen = 0;
  welt.hoechstens = 0;
  welt.holen = async () => ({ daten: PNG, medientyp: 'image/png' });
});

describe('Bei der Seite speichern in der App', () => {
  test('gesperrt nennt den Grund: ohne Ordner, ohne Netz; sonst frei', () => {
    expect(netzbildAnbindung.gesperrt()).toBeNull();
    welt.online = false;
    expect(netzbildAnbindung.gesperrt()).toBe(T.netzbild.ohneNetz);
    welt.ordner = false;
    expect(netzbildAnbindung.gesperrt()).toBe(T.netzbild.ohneOrdner);
  });

  test('legt ab mit Name aus der Adresse, Medientyp nach dem Inhalt und dem Wunsch, gleichen Inhalt nur einmal abzulegen', async () => {
    const gespeichert = await netzbildAnbindung.speichern('https://bilder.test/Foto%20vom%20See.jpg?x=1');
    expect(gespeichert).toEqual({ verweis: 'assets/Foto vom See.png', schonDa: false });
    expect(welt.abgelegt).toEqual([{ name: 'Foto vom See.png', typ: 'image/png', optionen: { gleichenInhaltNutzen: true } }]);
  });

  test('zwei Bilder zugleich legen nacheinander ab, damit sie nicht um denselben Namen streiten', async () => {
    await Promise.all([netzbildAnbindung.speichern('https://a.test/foto.png'), netzbildAnbindung.speichern('https://b.test/foto.png')]);
    expect(welt.abgelegt.map((a) => a.name)).toEqual(['foto.png', 'foto.png']);
    expect(welt.hoechstens).toBe(1);
  });

  test('Seite während des Holens gewechselt: nichts wird abgelegt, die Meldung sagt es', async () => {
    let kommt: (bild: NetzBild) => void = () => {};
    welt.holen = () => new Promise((r) => (kommt = r));
    const lauf = netzbildAnbindung.speichern('https://bilder.test/foto.png');
    welt.seite = { pfad: 'Notizen/Andere.md' };
    kommt({ daten: PNG, medientyp: 'image/png' });
    await expect(lauf).rejects.toThrow(T.netzbild.seiteGewechselt);
    expect(welt.abgelegt).toEqual([]);
    // Ein Fehler hält die Reihe nicht auf.
    welt.holen = async () => ({ daten: PNG, medientyp: 'image/png' });
    await expect(netzbildAnbindung.speichern('https://bilder.test/foto.png')).resolves.toEqual({ verweis: 'assets/foto.png', schonDa: false });
  });
});

describe('Bei der Seite speichern im Browser', () => {
  const netzbild = (an: boolean) => ({
    id: 'netzbild', name: 'Bilder aus dem Netz', eingerichtet: an, erreichbar: an, bereit: an, adresse: '', extern: true, letzte_pruefung: null,
    meldung: an ? 'Bereit.' : 'Aus. Setz im Sync-Dienst MARKDOWNCRAFT_NETZBILD=true, dann speichert MarkdownCraft im Browser Bilder aus dem Netz bei der Seite.',
  });
  const andere = { id: 'linkvorschau', name: 'Linkvorschau', eingerichtet: true, erreichbar: true, bereit: true, adresse: '', letzte_pruefung: null, meldung: 'Bereit.' };

  async function dienst(stand: Partial<typeof welt.dienst>): Promise<string | null> {
    welt.dienst = { da: true, weg: false, liste: [], ...stand };
    await anbindungen.neuAnbinden();
    return netzbildAnbindung.gesperrt();
  }

  beforeEach(() => {
    welt.umgebung = 'browser';
  });

  test('frei, solange der Dienst verbunden und die Anbindung bereit ist', async () => {
    expect(await dienst({ liste: [andere, netzbild(true)] })).toBeNull();
  });

  test('ohne Sync-Dienst, getrennt und abgeschaltet gesperrt, jeweils mit Grund', async () => {
    expect(await dienst({ da: false })).toBe(T.netzbild.ohneDienst);
    expect(await dienst({ weg: true })).toBe(T.netzbild.getrennt);
    const aus = await dienst({ liste: [andere, netzbild(false)] });
    expect(aus).toBe(T.netzbild.nichtBereit(netzbild(false).meldung));
    expect(aus).toContain('MARKDOWNCRAFT_NETZBILD=true');
  });

  test('ein Sync-Dienst ohne die Anbindung (älter als) sperrt mit Grund', async () => {
    const grund = await dienst({ liste: [andere] });
    expect(grund).toBe(T.netzbild.dienstZuAlt);
    expect(grund).not.toBe(T.netzbild.nichtBereit(''));
  });

  test('ohne Netz zuerst der Grund ohne Netz, auch wenn der Dienst bereit ist', async () => {
    await dienst({ liste: [netzbild(true)] });
    welt.online = false;
    expect(netzbildAnbindung.gesperrt()).toBe(T.netzbild.ohneNetz);
  });

  test('der Knopf erfährt es, sobald der Dienst wegfällt', async () => {
    await dienst({ liste: [netzbild(true)] });
    let gemeldet = 0;
    const abmelden = netzbildAnbindung.beiAenderung(() => (gemeldet += 1));
    welt.dienst.weg = true;
    await anbindungen.aktualisieren();
    flushSync();
    abmelden();
    expect(netzbildAnbindung.gesperrt()).toBe(T.netzbild.getrennt);
    expect(gemeldet).toBeGreaterThan(0);
  });
});
