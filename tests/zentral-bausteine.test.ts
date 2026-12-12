import { describe, expect, it } from 'vitest';
import { anbindungAus, anbindungLaden } from '../src/ablage/anbindung';
import { SseZerleger, sseUeberFetch, type SseNachricht } from '../src/ablage/sse';
import { Getrennt, KEINE_VERBINDUNG, SyncDienst } from '../src/ablage/zentral-dienst';
import { FassungsBuch, ZentralAnschluss } from '../src/ablage/zentral';
import { arbeitsspeicherZwischenspeicher } from '../src/ablage/zentral-zwischenspeicher';
import { LOKAL_ID, SpeicherVerzeichnis } from '../src/ablage/register';
import type { Ablage } from '../src/ablage/schnittstelle';
import { ABLAGE_TEXTE, ablageFehlerMeldung, fehlerMeldung } from '../src/texte/kern';
import { fehlerText } from '../src/oberflaeche/logik/fehler';

const json = (wert: unknown, status = 200) => new Response(JSON.stringify(wert), { status, headers: { 'Content-Type': 'application/json' } });

describe('Anbindung aus der Konfiguration', () => {
  it('bildet die Adresse der Schnittstelle, auch relativ und mit Endung', () => {
    expect(anbindungAus({ syncDienst: 'https://markdowncraft.example' }, 'https://app.test/x')).toEqual({ schnittstelle: 'https://markdowncraft.example/api/v1' });
    expect(anbindungAus({ syncDienst: 'https://k.test/api/v1/' }, 'https://app.test/')).toEqual({ schnittstelle: 'https://k.test/api/v1' });
    expect(anbindungAus({ syncDienst: '/' }, 'https://app.test/seite/unter')).toEqual({ schnittstelle: 'https://app.test/api/v1' });
  });

  it('ohne Feld, mit leerem Feld oder fremdem Schema gibt es keinen zentralen Speicher', () => {
    expect(anbindungAus({}, 'https://app.test/')).toBeNull();
    expect(anbindungAus({ syncDienst: '  ' }, 'https://app.test/')).toBeNull();
    expect(anbindungAus({ syncDienst: 'ftp://x' }, 'https://app.test/')).toBeNull();
    expect(anbindungAus(null, 'https://app.test/')).toBeNull();
  });

  it('fehlende Datei, kaputtes JSON oder Netzfehler heißen: nur lokal', async () => {
    const basis = 'https://app.test/';
    expect(await anbindungLaden({ basis, abrufen: async () => new Response('', { status: 404 }) })).toBeNull();
    expect(await anbindungLaden({ basis, abrufen: async () => new Response('{kaputt') })).toBeNull();
    expect(await anbindungLaden({ basis, abrufen: async () => Promise.reject(new TypeError('weg')) })).toBeNull();
    const gefragt: string[] = [];
    const a = await anbindungLaden({ basis, abrufen: async (u) => (gefragt.push(String(u)), json({ syncDienst: '/' })) });
    expect(a).toEqual({ schnittstelle: 'https://app.test/api/v1' });
    expect(gefragt).toEqual(['https://app.test/markdowncraft-konfiguration.json']);
  });
});

describe('Server-Sent Events', () => {
  it('zerlegt Nachrichten über Stückgrenzen, mit CRLF, Kommentaren, Namen und mehrzeiligen Daten', () => {
    const n: SseNachricht[] = [];
    const z = new SseZerleger((m) => n.push(m));
    z.einspeisen(': Kommentar\r\nid: 4\r\ndata: {"a"');
    z.einspeisen(':1}\r');
    z.einspeisen('\n\r\nevent: herzschlag\ndata: x\ndata: y\n\n');
    z.einspeisen('data:ohne Leerzeichen\r\r');
    expect(n).toHaveLength(2); // ein CR am Ende kann zu CRLF gehören: erst das nächste Stück entscheidet
    z.einspeisen(': weiter\n');
    expect(n).toEqual([
      { ereignis: 'message', daten: '{"a":1}', id: '4' },
      { ereignis: 'herzschlag', daten: 'x\ny', id: '4' },
      { ereignis: 'message', daten: 'ohne Leerzeichen', id: '4' },
    ]);
  });

  it('liest einen fetch-Strom und meldet das Ende als Fehler', async () => {
    const strom = new ReadableStream<Uint8Array>({
      start(s) {
        s.enqueue(new TextEncoder().encode('id: 1\ndata: {"fassung":1}\n\n'));
        s.close();
      },
    });
    const ablauf: string[] = [];
    await new Promise<void>((fertig) => {
      sseUeberFetch(async () => new Response(strom, { status: 200 }))('http://x/e', {
        offen: () => ablauf.push('offen'),
        nachricht: (m) => ablauf.push(m.daten),
        fehler: () => {
          ablauf.push('fehler');
          fertig();
        },
      });
    });
    expect(ablauf).toEqual(['offen', '{"fassung":1}', 'fehler']);
  });
});

describe('Zugang zum Dienst', () => {
  it('Fehlerantworten behalten Art und Pfad; Netzfehler und 502 gelten als getrennt', async () => {
    const zustaende: string[] = [];
    let antwort: () => Promise<Response> = async () => json({ art: 'existiert_schon', meldung: 'gibt es', pfad: 'a.md' }, 409);
    const d = new SyncDienst({ schnittstelle: 'http://d/api/v1/', geraet: 'g', abrufen: () => antwort() });
    d.beiVerbindung((z) => zustaende.push(z));
    const r = await d.ordnerAnlegen('nas:1', 'a.md');
    expect(r).toEqual({ ok: false, fehler: { art: 'existiert_schon', pfad: 'a.md', ursache: 'gibt es' } });
    antwort = async () => Promise.reject(new TypeError('Netz weg'));
    await expect(d.baum('nas:1')).rejects.toBeInstanceOf(Getrennt);
    antwort = async () => new Response('Bad Gateway', { status: 502 });
    await expect(d.baum('nas:1')).rejects.toBeInstanceOf(Getrennt);
    expect(zustaende).toEqual(['verbunden', 'getrennt']);
    expect(d.dateiAdresse('nas:1', 'Ordner/Bild 1.png')).toBe('http://d/api/v1/bereiche/nas%3A1/datei?pfad=Ordner%2FBild%201.png');
    expect(d.ereignisAdresse('nas:1', 7)).toBe('http://d/api/v1/bereiche/nas%3A1/ereignisse?seit=7');
  });

  it('"keine Verbindung" hat eine eigene Meldung', () => {
    expect(ablageFehlerMeldung({ art: 'abgebrochen', ursache: KEINE_VERBINDUNG })).toBe(ABLAGE_TEXTE.keineVerbindung);
    expect(ablageFehlerMeldung({ art: 'abgebrochen' })).toBe(fehlerMeldung('abgebrochen'));
  });

  it('"zu groß" kommt mit Grenze und Größe an; 413 ohne Art des Dienstes heißt zu groß, nicht voll', async () => {
    let antwort: () => Response = () => json({ art: 'zu_gross', meldung: 'zu groß', pfad: 'a.md', grenze: 1048, groesse: 2000 }, 413);
    const d = new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet: 'g', abrufen: async () => antwort() });
    expect(await d.ordnerAnlegen('nas:1', 'a.md')).toEqual({ ok: false, fehler: { art: 'zu_gross', pfad: 'a.md', ursache: 'zu groß', angaben: { grenze: 1048, groesse: 2000 } } });
    antwort = () => json({ art: 'zu_gross', meldung: 'zu groß', grenze: 1048 }, 413);
    expect(await d.ordnerAnlegen('nas:1', 'a.md')).toMatchObject({ fehler: { art: 'zu_gross', angaben: { grenze: 1048 } } });
    // Nur die Anfrage gemessen, oder der Speicher hinter dem Dienst lehnt ab
    antwort = () => json({ art: 'zu_gross', meldung: 'zu groß', anfrage_grenze: 3144 }, 413);
    expect(await d.ordnerAnlegen('nas:1', 'a.md')).toMatchObject({ fehler: { art: 'zu_gross', angaben: { anfrageGrenze: 3144 } } });
    antwort = () => json({ art: 'zu_gross', meldung: 'zu groß', pfad: 'a.md', speicher: 'Cloud' }, 413);
    expect(await d.ordnerAnlegen('nas:1', 'a.md')).toEqual({ ok: false, fehler: { art: 'zu_gross', pfad: 'a.md', ursache: 'zu groß', angaben: { speicher: 'Cloud' } } });
    // Unbrauchbare Angaben fallen weg
    antwort = () => json({ art: 'zu_gross', meldung: 'zu groß', grenze: '1 MB', groesse: -1, anfrage_grenze: 1.5, speicher: ' ' }, 413);
    expect(await d.ordnerAnlegen('nas:1', 'a.md')).toEqual({ ok: false, fehler: { art: 'zu_gross', pfad: 'a.md', ursache: 'zu groß' } });
    // Der Proxy weist die Anfrage ab, bevor der Dienst sie sieht
    antwort = () => new Response('Request Entity Too Large', { status: 413 });
    expect(await d.ordnerAnlegen('nas:1', 'a.md')).toMatchObject({ fehler: { art: 'zu_gross' } });
    // Eine Art, die diese App nicht kennt (neuerer Dienst), zählt nach dem Status: 413 endgültig, sonst unbekannt
    antwort = () => json({ art: 'kuenftige_art', meldung: 'neu' }, 413);
    expect(await d.ordnerAnlegen('nas:1', 'a.md')).toMatchObject({ fehler: { art: 'zu_gross' } });
    antwort = () => json({ art: 'kuenftige_art', meldung: 'neu' }, 507);
    expect(await d.ordnerAnlegen('nas:1', 'a.md')).toMatchObject({ fehler: { art: 'unbekannt' } });
  });

  it('die Meldung zu "zu groß" nennt Größe und Grenze mit drei Ziffern, Ursache und Folge', () => {
    const MB = 1024 * 1024;
    expect(ablageFehlerMeldung({ art: 'zu_gross', angaben: { grenze: 100 * MB, groesse: 150 * MB } })).toBe(
      'Die Datei ist 150,0 MB groß, der Sync-Dienst nimmt höchstens 100,0 MB an. Deshalb ist sie nicht gespeichert.',
    );
    expect(ablageFehlerMeldung({ art: 'zu_gross', angaben: { grenze: 1048, groesse: 2000 } })).toBe(
      'Die Datei ist 1,95 KB groß, der Sync-Dienst nimmt höchstens 1,02 KB an. Deshalb ist sie nicht gespeichert.',
    );
    expect(ablageFehlerMeldung({ art: 'zu_gross', angaben: { grenze: 2000 * MB } })).toBe(
      'Die Datei ist größer als 1,95 GB, mehr nimmt der Sync-Dienst nicht an. Deshalb ist sie nicht gespeichert.',
    );
    expect(ablageFehlerMeldung({ art: 'zu_gross' })).toBe(fehlerMeldung('zu_gross'));
    // Ohne Angaben weiß die App nicht, wer ablehnt (Proxy, Speicher hinter dem Dienst, Ordner im Rechner): kein Name
    expect(fehlerMeldung('zu_gross')).toBe('Die Datei ist zu groß für den Speicher, deshalb ist sie nicht gespeichert.');
    expect(fehlerMeldung('zu_gross')).not.toContain('voll');
    expect(ablageFehlerMeldung({ art: 'zu_gross', angaben: { speicher: 'Cloud' } })).toBe(
      'Die Datei ist zu groß für den Speicher "Cloud", deshalb ist sie nicht gespeichert.',
    );
    // Gemessen ist nur die Anfrage: keine Behauptung über die Datei
    expect(ablageFehlerMeldung({ art: 'zu_gross', angaben: { anfrageGrenze: 300 * MB } })).toBe(
      'Zusammen mit dem vorigen Stand ist die Änderung größer als 300,0 MB, so viel nimmt der Sync-Dienst auf einmal nicht an. Deshalb ist sie nicht gespeichert.',
    );
    // Knapp über der Grenze sähen beide Zahlen gleich aus: Die Meldung nennt, um wie viel
    expect(ablageFehlerMeldung({ art: 'zu_gross', angaben: { grenze: 100 * MB, groesse: 100 * MB + 1 } })).toBe(
      'Die Datei ist um 1 B zu groß, der Sync-Dienst nimmt höchstens 100,0 MB an. Deshalb ist sie nicht gespeichert.',
    );
    expect(ablageFehlerMeldung({ art: 'zu_gross', angaben: { grenze: 100 * MB, groesse: 100 * MB + 40 * 1024 } })).toBe(
      'Die Datei ist um 40,00 KB zu groß, der Sync-Dienst nimmt höchstens 100,0 MB an. Deshalb ist sie nicht gespeichert.',
    );
    expect(fehlerText({ art: 'zu_gross', angaben: { grenze: 100 * MB, groesse: 150 * MB } }, 'anhang')).toBe(
      'Mit dem Anhang hat etwas nicht geklappt. Die Datei ist 150,0 MB groß, der Sync-Dienst nimmt höchstens 100,0 MB an. Deshalb ist sie nicht gespeichert.',
    );
    expect(fehlerText({ art: 'zu_gross' }, 'speichern')).toBe(`Speichern hat nicht geklappt. ${fehlerMeldung('zu_gross')}`);
  });
});

describe('Zugang zum Dienst: Bereiche im Papierkorb', () => {
  it('nutzt GET und POST mit Fassung; 410 ohne Angabe ist "bereich_weg"', async () => {
    const anfragen: string[] = [];
    const abrufen: typeof fetch = async (eingabe, init) => {
      const adresse = new URL(String(eingabe));
      anfragen.push(`${init?.method ?? 'GET'} ${adresse.pathname} ${init?.body ?? ''}`.trim());
      if (adresse.pathname.endsWith('/in-papierkorb')) return new Response('Gone', { status: 410 });
      return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    const d = new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet: 'g', abrufen });
    await d.loeschfolgen('nas:1');
    const weg = await d.bereichInPapierkorb('nas:1', 7);
    await d.bereichePapierkorb();
    await d.bereichWiederherstellen('nas:1');
    expect(anfragen).toEqual([
      'GET /api/v1/bereiche/nas%3A1/loeschfolgen',
      'POST /api/v1/bereiche/nas%3A1/in-papierkorb {"fassung":7}',
      'GET /api/v1/papierkorb',
      'POST /api/v1/papierkorb/nas%3A1/wiederherstellen',
    ]);
    expect(weg.ok || weg.fehler.art).toBe('bereich_weg');
  });
});

describe('Fassungsbuch', () => {
  it('gleiche Fassung des Dienstes gibt dieselbe Fassung, jede neue eine andere', () => {
    const buch = new FassungsBuch(() => 1000);
    const a = buch.fuer('a.md', 'e1', 5, 900);
    expect(buch.fuer('a.md', 'e1', 5)).toEqual(a);
    const b = buch.fuer('a.md', 'e2', 5, 900);
    expect(b.geaendert).toBeGreaterThan(a.geaendert);
    buch.vergessen('');
    expect(buch.fuer('a.md', 'e2', 5, 900)).toEqual({ geaendert: 900, groesse: 5 });
  });
});

describe('Register der Speicher', () => {
  const lokal = { art: 'browser-speicher' } as unknown as Ablage;

  it('ohne Anbindung gibt es nur Lokal', async () => {
    const r = new SpeicherVerzeichnis({ lokal: () => lokal, anbindung: async () => null, anschlussBauen: () => { throw new Error('nie'); } });
    await r.bereit();
    expect(r.liste().map((e) => [e.id, e.name, e.ort, e.erreichbar])).toEqual([[LOKAL_ID, ABLAGE_TEXTE.lokalName, ABLAGE_TEXTE.lokalOrt, true]]);
    expect(r.nach(LOKAL_ID)?.ablage).toBe(lokal);
    expect(r.zentral).toBeNull();
  });

  it('eine später eingetragene Adresse (App) bringt die Speicher ohne Neustart; eine gefundene bleibt', async () => {
    let anbindung: { schnittstelle: string } | null = null;
    let gefragt = 0;
    const abrufen: typeof fetch = async (eingabe) =>
      String(eingabe).endsWith('/speicher') ? json([{ id: 'cloud', name: 'Cloud', erreichbar: true, meldung: '' }]) : json([]);
    const r = new SpeicherVerzeichnis({
      lokal: () => lokal,
      anbindung: async () => (gefragt++, anbindung),
      anschlussBauen: (a) => new ZentralAnschluss({ anbindung: a, abrufen, zwischenspeicher: arbeitsspeicherZwischenspeicher(), sse: () => ({ schliessen() {} }) }),
    });
    await r.bereit();
    expect(r.zentral).toBeNull();
    anbindung = { schnittstelle: 'http://d/api/v1' };
    await r.aktualisieren();
    expect(r.liste().map((e) => e.id)).toEqual([LOKAL_ID, 'cloud']);
    await r.aktualisieren();
    expect(gefragt, 'mit Anbindung fragt das Register nicht jedes Mal neu').toBe(2);
    r.zentral?.anhalten();
  });

  it('nimmt die Speicher des Dienstes auf, zeigt sie ohne Verbindung als nicht erreichbar und meldet Änderungen', async () => {
    let netz = true;
    const abrufen: typeof fetch = async (eingabe) => {
      if (!netz) throw new TypeError('Netz weg');
      const adresse = String(eingabe);
      if (adresse.endsWith('/speicher')) return json([{ id: 'cloud', name: 'Cloud', erreichbar: true, meldung: '' }, { id: 'nas', name: 'NAS', erreichbar: false, meldung: 'weg' }]);
      if (adresse.endsWith('/bereiche')) return json([{ id: 'nas:1', speicher: 'nas', name: 'Notizen', fassung: 3 }]);
      return json({ art: 'nicht_gefunden', meldung: '' }, 404);
    };
    const zwischenspeicher = arbeitsspeicherZwischenspeicher();
    const r = new SpeicherVerzeichnis({
      lokal: () => lokal,
      anbindung: async () => ({ schnittstelle: 'http://d/api/v1' }),
      anschlussBauen: (anbindung) => new ZentralAnschluss({ anbindung, abrufen, zwischenspeicher, sse: () => ({ schliessen() {} }) }),
    });
    let meldungen = 0;
    r.beiAenderung(() => meldungen++);
    await r.bereit();
    expect(r.liste().map((e) => [e.id, e.symbol, e.ort, e.erreichbar])).toEqual([
      [LOKAL_ID, 'fa-solid fa-laptop', ABLAGE_TEXTE.lokalOrt, true],
      ['cloud', 'fa-solid fa-cloud', ABLAGE_TEXTE.zentralOrt, true],
      ['nas', 'fa-solid fa-server', ABLAGE_TEXTE.zentralOrt, false],
    ]);
    expect(r.nach('nas')?.ablage.art).toBe('zentral');
    expect(await r.nach('nas')?.ablage.speicherbereiche()).toEqual([{ id: 'nas:1', name: 'Notizen' }]);
    expect(meldungen).toBeGreaterThan(0);

    netz = false;
    await r.aktualisieren();
    expect(r.liste().map((e) => [e.id, e.erreichbar])).toEqual([
      [LOKAL_ID, true],
      ['cloud', false],
      ['nas', false],
    ]);
    // Ohne Verbindung zeigt und öffnet der Speicher nur Bereiche, deren Baum im Gerät liegt (nur zeigen, was
    // machbar ist); ein bekannter Bereich ohne Baum fehlt und öffnet nicht.
    expect(await r.nach('nas')?.ablage.speicherbereiche()).toEqual([]);
    expect(await r.nach('nas')!.ablage.wiederOeffnen('nas:1')).toEqual({ ok: false, fehler: { art: 'abgebrochen', pfad: undefined, ursache: KEINE_VERBINDUNG } });
    await zwischenspeicher.baeume.schreiben('nas:1', { bereich: 'nas:1', eintraege: [{ pfad: 'a.md', name: 'a.md', art: 'datei', groesse: 1, geaendert: 1, fassung: 'f1' }] });
    expect(await r.nach('nas')?.ablage.speicherbereiche()).toEqual([{ id: 'nas:1', name: 'Notizen' }]);
    expect(await r.nach('nas')?.ablage.berechtigung?.('nas:1')).toBe('erteilt');
    const offen = await r.nach('nas')!.ablage.wiederOeffnen('nas:1');
    expect(offen.ok).toBe(true);
    if (offen.ok) {
      const liste = await offen.wert.auflisten('');
      expect(liste.ok && liste.wert.map((e) => e.pfad)).toEqual(['a.md']);
      offen.wert.schliessen();
    }
    r.zentral?.anhalten();
  });
});
