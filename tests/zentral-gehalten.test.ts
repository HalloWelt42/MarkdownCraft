/**
 *, zweite Gegenprüfung: Ein Text, den der Speicher endgültig abgelehnt hat, bleibt im Gerät (gehalten). Er hält
 * keinen Umbau auf: Umbenennen und Verschieben nehmen ihn an den neuen Ort mit, mit dem Papierkorb seiner Seite geht er
 * in den Papierkorb des Bereichs. "Voll" ist vorübergehend: Solche Texte gehen beim Wiederverbinden, beim Start und in
 * wachsenden Abständen wieder hinaus, je Anlass einmal. "Zu groß" bleibt, bis neuer Inhalt kommt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Ausgang, type GeraeteSperren } from '../src/ablage/zentral-ausgang';
import { SyncDienst, type DienstEintrag } from '../src/ablage/zentral-dienst';
import { Umbauten } from '../src/ablage/zentral-umbauten';
import { ZentralAnschluss } from '../src/ablage/zentral';
import { arbeitsspeicherZwischenspeicher, type ZentralZwischenspeicher } from '../src/ablage/zentral-zwischenspeicher';
import { gruppen } from '../src/ablage/zentral-umbau';
import { PAPIERKORB_ORDNER } from '../src/ablage/klartext-ordner';
import { liegtIn } from '../src/kern/pfade';

const json = (wert: unknown, status = 200) => new Response(JSON.stringify(wert), { status, headers: { 'Content-Type': 'application/json' } });
const MB = 1024 * 1024;
const ABLEHNUNGEN = {
  '413 zu groß': () => json({ art: 'zu_gross', meldung: 'zu groß', pfad: 'A.md', grenze: 100 * MB, groesse: 150 * MB }, 413),
  '507 Cloud voll': () => json({ art: 'ablage_voll', meldung: 'voll', pfad: 'A.md', speicher: 'Cloud' }, 507),
  '507 Dienst voll': () => json({ art: 'ablage_voll', meldung: 'voll', pfad: 'A.md' }, 507),
} as const;

const angehalten: { anhalten(): void }[] = [];
afterEach(() => {
  for (const a of angehalten.splice(0)) a.anhalten();
});

/**
 * Dienst, der Texte annimmt, nur solche mit `abgelehnt(pfad)` lehnt er mit `antwort` ab, solange `ablehnen` gilt.
 * Verschieben und Papierkorb nimmt er an. Hält fest, was hinausging, und die Rümpfe der Umbauten.
 */
function dienst(antwort: () => Response, abgelehnt: (pfad: string) => boolean = (p) => p.endsWith('A.md')) {
  const gesendet: string[] = [];
  const umbauten: Record<string, unknown>[] = [];
  const zustand = { ablehnen: true, getrennt: false };
  const abrufen: typeof fetch = async (eingabe, init) => {
    if (zustand.getrennt) throw new TypeError('Failed to fetch');
    const url = new URL(String(eingabe));
    if (url.pathname.endsWith('/verschieben') || url.pathname.endsWith('/papierkorb')) {
      const rumpf = JSON.parse(String(init?.body)) as Record<string, unknown>;
      umbauten.push(rumpf);
      gesendet.push(`${url.pathname.split('/').pop()}:${String(rumpf.pfad ?? rumpf.von)}`);
      return json({ bereich_fassung: 2, pfad: String(rumpf.nach ?? rumpf.pfad) });
    }
    if (url.pathname.endsWith('/baum')) return json([]);
    const pfad = url.searchParams.get('pfad') ?? '';
    const { text } = JSON.parse(String(init?.body)) as { text: string };
    gesendet.push(`${pfad}:${text}`);
    if (abgelehnt(pfad) && zustand.ablehnen) return antwort();
    return json({ fassung: `f-${text.length}`, text, zusammengefuehrt: false, bereich_fassung: 1 });
  };
  return { abrufen, gesendet, umbauten, zustand };
}

function ausgang(abrufen: typeof fetch, speicher: ZentralZwischenspeicher = arbeitsspeicherZwischenspeicher(), geraet = 'g', sperren: GeraeteSperren | null = null) {
  const dienst = new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet, abrufen });
  const a = new Ausgang({ dienst, speicher, sperren, wiederholenAbMs: 5, wiederholenBisMs: 5 });
  angehalten.push(a);
  return { a, dienst, speicher };
}

/** Sperren je Gerät wie Web Locks: Ein Tab, der läuft, wird nicht übernommen. */
function sperren(): GeraeteSperren {
  const laufend = new Set<string>();
  return {
    halten(g) {
      laufend.add(g);
      return () => laufend.delete(g);
    },
    async uebernehmen(g, arbeit) {
      if (laufend.has(g)) return false;
      await arbeit();
      return true;
    },
  };
}

/** Umbauten über einem Ausgang, dessen Baum im Gerät nur A.md in der Fassung f0 kennt. */
const umbautenMitA = (a: Ausgang, dienst: SyncDienst) =>
  new Umbauten({ ausgang: a, dienst, baumImGeraet: async () => [{ pfad: 'A.md', name: 'A.md', art: 'datei', groesse: 1, geaendert: 1, fassung: 'f0' } satisfies DienstEintrag] });

async function senden(a: Ausgang) {
  await a.allesSenden();
  await a.allesSenden();
}

const umbenennen = (a: Ausgang, von: string, nach: string) =>
  a.sofortUmbauen('nas:1', (k) =>
    k.anhaengen({ bereich: 'nas:1', pfad: von, art: 'umbau', umbau: { aktion: 'verschieben', ziel: nach }, vorgang: { id: `v-${von}`, art: 'umbenennen', titel: von, ziel: nach } }),
  );

for (const [fall, antwort] of Object.entries(ABLEHNUNGEN)) {
  describe(`Gehaltenes hält keinen Umbau auf (${fall})`, () => {
    it('Papierkorb des ganzen Bereichs: Gehaltenes hält die Folgenvorschau nicht auf und bleibt im Gerät', async () => {
      const d = dienst(antwort);
      const abrufen: typeof fetch = async (eingabe, init) => {
        const url = new URL(String(eingabe));
        if (url.pathname.endsWith('/loeschfolgen')) {
          return json({ id: '1', speicher: 'nas', name: 'Probe', fassung: 3, ort: '/nas/Probe', papierkorb_art: 'ordner', papierkorb_ort: null, mitgenommen: [], verborgen: 0 });
        }
        return d.abrufen(eingabe, init);
      };
      const anschluss = new ZentralAnschluss({
        anbindung: { schnittstelle: 'http://d/api/v1' },
        abrufen,
        zwischenspeicher: arbeitsspeicherZwischenspeicher(),
        sse: () => ({ schliessen() {} }),
        ausgang: { sperren: null, wiederholenAbMs: 5, wiederholenBisMs: 5 },
      });
      angehalten.push(anschluss);
      await anschluss.ausgang.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'eins', basis: 'f0', basisText: 'null' });
      await senden(anschluss.ausgang);
      expect(anschluss.ausgang.liste('nas:1')).toHaveLength(1);

      const folgen = await anschluss.ablage('nas').bereichFolgen('nas:1');
      expect(folgen.ok && folgen.wert.stand).toBe('3');
      expect(anschluss.ausgang.liste('nas:1').map((e) => [e.pfad, e.zusammenstoss?.art])).toEqual([['A.md', 'abgelehnt']]);
    });

    it('Umbenennen der abgelehnten Seite: der Umbau geht gleich hinaus, der Text zieht mit und geht mit neuem Inhalt am neuen Ort hinaus', async () => {
      const d = dienst(antwort);
      const { a } = ausgang(d.abrufen);
      await a.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'eins', basis: 'f0', basisText: 'null' });
      await senden(a);
      await umbenennen(a, 'A.md', 'B.md');
      await senden(a);
      // Der Speicher lehnt weiter ab: Das Umbenennen ist trotzdem draußen, ohne Wahl.
      expect(d.gesendet).toEqual(['A.md:eins', 'verschieben:A.md']);
      expect(gruppen(a.liste('nas:1'))).toEqual([]);
      expect(a.eintrag('nas:1', 'A.md')).toBeUndefined();
      const mit = a.eintrag('nas:1', 'B.md');
      expect([mit?.text, mit?.basis, mit?.basisText, mit?.zusammenstoss?.art, mit?.zusammenstoss?.pfad]).toEqual(['eins', 'f0', 'null', 'abgelehnt', 'B.md']);
      // Neuer Inhalt am neuen Ort ist ein neuer Versuch
      d.zustand.ablehnen = false;
      await a.einreihen({ bereich: 'nas:1', pfad: 'B.md', art: 'text', text: 'weiter' });
      await senden(a);
      expect(d.gesendet).toEqual(['A.md:eins', 'verschieben:A.md', 'B.md:weiter']);
      expect(a.liste()).toEqual([]);
    });

    it('Text abgelehnt, nachdem das Umbenennen schon vorgemerkt war: der Umbau geht hinaus, der Text zieht mit', async () => {
      const d = dienst(antwort);
      const { a } = ausgang(d.abrufen);
      await a.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'eins' });
      await umbenennen(a, 'A.md', 'B.md');
      await senden(a);
      expect(d.gesendet).toEqual(['A.md:eins', 'verschieben:A.md']);
      expect(a.liste().map((e) => [e.pfad, e.text, e.zusammenstoss?.art])).toEqual([['B.md', 'eins', 'abgelehnt']]);
    });

    it('trägt ein späterer Eintrag derselben Kette (dieser Tab kannte den Text) Neueres, entfällt der überholte gehaltene Text', async () => {
      const d = dienst(antwort);
      const { a } = ausgang(d.abrufen);
      await a.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'eins' });
      await umbenennen(a, 'A.md', 'B.md');
      await a.einreihen({ bereich: 'nas:1', pfad: 'B.md', art: 'text', text: 'eins und mehr' });
      await senden(a);
      expect(d.gesendet).toEqual(['A.md:eins', 'verschieben:A.md', 'B.md:eins und mehr']);
      expect(a.liste()).toEqual([]);
    });

    it('anderes Gerät benennt um und schreibt am neuen Ort, ohne den gehaltenen Text zu kennen: der bleibt gehalten am neuen Ort, das Neuere geht hinaus', async () => {
      const speicher = arbeitsspeicherZwischenspeicher();
      const s = sperren();
      const d1 = dienst(antwort);
      const t1 = ausgang(d1.abrufen, speicher, 'tab1', s);
      await t1.a.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'nur in Tab 1', basis: 'f0', basisText: 'alt' });
      await senden(t1.a);
      expect(t1.a.liste().map((e) => e.zusammenstoss?.art)).toEqual(['abgelehnt']);
      // Tab 2 läuft gleichzeitig ohne Netz, sieht A.md so, wie der Dienst sie kennt, benennt um und schreibt weiter.
      const d2 = dienst(antwort);
      d2.zustand.getrennt = true;
      const t2 = ausgang(d2.abrufen, speicher, 'tab2', s);
      await t2.a.geladen();
      expect(t2.a.liste()).toEqual([]);
      await umbenennen(t2.a, 'A.md', 'B.md');
      await t2.a.einreihen({ bereich: 'nas:1', pfad: 'B.md', art: 'text', text: 'alt und Tab 2', basis: 'f0', basisText: 'alt' });
      t1.a.anhalten();
      t2.a.anhalten();

      // Der nächste Start übernimmt beide Ausgänge.
      const d3 = dienst(antwort);
      const t3 = ausgang(d3.abrufen, speicher, 'tab3', s);
      await t3.a.geladen();
      await senden(t3.a);
      expect(d3.gesendet).toContain('verschieben:A.md');
      expect(d3.gesendet).toContain('B.md:alt und Tab 2');
      expect(t3.a.liste().map((e) => [e.pfad, e.text, e.zusammenstoss?.art])).toEqual([['B.md', 'nur in Tab 1', 'abgelehnt']]);
      expect(t3.a.eintrag('nas:1', 'B.md')?.text).toBe('nur in Tab 1');
    });

    it('Papierkorb der Seite ohne Netz vorgemerkt und verworfen: der gehaltene Text bleibt an der Seite und zieht nirgends hin', async () => {
      const d = dienst(antwort);
      const { a, dienst: sd } = ausgang(d.abrufen);
      const u = umbautenMitA(a, sd);
      await a.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'eins', basis: 'f0', basisText: 'null' });
      await senden(a);
      d.zustand.getrennt = true;
      expect((await u.vormerken('nas:1', { aktion: 'papierkorb', pfad: 'A.md' }, { vorgang: { id: 'p', art: 'papierkorb', titel: 'A' } })).ok).toBe(true);
      await senden(a);
      expect(a.liste().filter((e) => liegtIn(e.pfad, PAPIERKORB_ORDNER))).toEqual([]);

      expect((await u.waehlen('nas:1', 'p', 'verwerfen')).ok).toBe(true);
      expect(a.liste().map((e) => [e.pfad, e.text, e.zusammenstoss?.art])).toEqual([['A.md', 'eins', 'abgelehnt']]);
      expect(a.eintrag('nas:1', 'A.md')?.text).toBe('eins');
    });

    it('neue Seite am alten Ort hinter einem Umbenennen beginnt eine neue Kette: der gehaltene Text zieht mit und bleibt', async () => {
      const d = dienst(antwort);
      const { a } = ausgang(d.abrufen);
      await a.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'eins', basis: 'f0', basisText: 'null' });
      await senden(a);
      d.zustand.getrennt = true;
      await umbenennen(a, 'A.md', 'B.md');
      await a.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'neue Seite A', nurAnlegen: true });
      d.zustand.getrennt = false;
      await senden(a);
      expect(d.gesendet).toContain('verschieben:A.md');
      // Zu groß bleibt gehalten an B.md; voll geht beim Wiederverbinden einmal hinaus und kommt dort an.
      if (fall.startsWith('413')) expect(a.eintrag('nas:1', 'B.md')?.text).toBe('eins');
      else expect(d.gesendet).toContain('B.md:eins');
    });

    it('Neuladen mitten im Ablegen des Papierkorbs: das Gerät legt erst die neue Datei ab, dann entfernt es den Text an der Seite', async () => {
      const speicher = arbeitsspeicherZwischenspeicher();
      const d = dienst(antwort);
      const { a } = ausgang(d.abrufen, speicher);
      const { eintrag: h } = await a.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'eins', basis: 'f0', basisText: 'null' });
      await senden(a);
      await a.sofortUmbauen('nas:1', (k) =>
        k.anhaengen({ bereich: 'nas:1', pfad: 'A.md', art: 'umbau', umbau: { aktion: 'papierkorb', erwartet: { 'A.md': { eintrag: h.folge! } } }, vorgang: { id: 'p', art: 'papierkorb', titel: 'A' } }),
      );
      // Die Ablage der Datei im Papierkorb des Bereichs endet nie: Der Tab wird vorher geschlossen.
      const schreiben = speicher.ausgang.schreiben.bind(speicher.ausgang);
      speicher.ausgang.schreiben = (schluessel, e) => (liegtIn(e.pfad, PAPIERKORB_ORDNER) ? new Promise<void>(() => undefined) : schreiben(schluessel, e));
      void a.allesSenden();
      await new Promise((weiter) => setTimeout(weiter, 50));
      a.anhalten();
      expect(d.gesendet).toContain('papierkorb:A.md');
      expect((await speicher.ausgang.alle()).filter((e) => e.text === 'eins')).toHaveLength(1);
    });

    it('Verschieben des Ordners: der gehaltene Text darin zieht mit', async () => {
      const d = dienst(antwort);
      const { a } = ausgang(d.abrufen);
      await a.einreihen({ bereich: 'nas:1', pfad: 'Ordner/A.md', art: 'text', text: 'eins' });
      await senden(a);
      await umbenennen(a, 'Ordner', 'Neu');
      await senden(a);
      expect(d.gesendet).toEqual(['Ordner/A.md:eins', 'verschieben:Ordner']);
      expect(a.liste().map((e) => [e.pfad, e.zusammenstoss?.art])).toEqual([['Neu/A.md', 'abgelehnt']]);
    });

    it('Papierkorb der abgelehnten Seite: er geht hinaus, wie der Dienst die Seite kennt, der Text geht in den Papierkorb des Bereichs', async () => {
      const d = dienst(antwort, (p) => p.endsWith('A.md'));
      const { a } = ausgang(d.abrufen);
      const { eintrag: h } = await a.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'eins', basis: 'f0', basisText: 'null' });
      await senden(a);
      await a.sofortUmbauen('nas:1', (k) =>
        k.anhaengen({
          bereich: 'nas:1',
          pfad: 'A.md',
          art: 'umbau',
          umbau: { aktion: 'papierkorb', erwartet: { 'A.md': { eintrag: h.folge! } } },
          vorgang: { id: 'p', art: 'papierkorb', titel: 'A' },
        }),
      );
      await senden(a);
      // Der Papierkorb erwartet die Fassung beim Dienst, auf der der gehaltene Text beruht (sonst hieße es "geändert").
      expect(d.umbauten).toEqual([expect.objectContaining({ pfad: 'A.md', erwartet: { 'A.md': 'f0' } })]);
      const [beiseite] = a.liste();
      expect(liegtIn(beiseite.pfad, PAPIERKORB_ORDNER) && beiseite.pfad.endsWith('/A.md')).toBe(true);
      expect([beiseite.text, beiseite.nurAnlegen, beiseite.basis, beiseite.zusammenstoss?.art]).toEqual(['eins', true, undefined, 'abgelehnt']);
      expect(a.eintrag('nas:1', 'A.md')).toBeUndefined();
      expect(gruppen(a.liste('nas:1'))).toEqual([]);
      // Eine neue Seite unter demselben Namen wartet auf nichts
      await a.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'neu', nurAnlegen: true });
      d.zustand.ablehnen = false;
      await senden(a);
      expect(d.gesendet.slice(-1)).toEqual(['A.md:neu']);
    });

    it('eine neue, abgelehnte Seite in den Papierkorb: beim Dienst liegt nichts, erwartet wird nichts von ihr', async () => {
      const d = dienst(antwort);
      const { a } = ausgang(d.abrufen);
      const { eintrag: h } = await a.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'eins', nurAnlegen: true });
      await senden(a);
      await a.sofortUmbauen('nas:1', (k) =>
        k.anhaengen({ bereich: 'nas:1', pfad: 'A.md', art: 'umbau', umbau: { aktion: 'papierkorb', erwartet: { 'A.md': { eintrag: h.folge! } } } }),
      );
      await senden(a);
      expect(d.umbauten).toEqual([expect.objectContaining({ pfad: 'A.md', erwartet: {} })]);
      expect(a.liste().map((e) => liegtIn(e.pfad, PAPIERKORB_ORDNER))).toEqual([true]);
    });
  });
}

describe('Übernehmen fasst nur dieselbe Kette zusammen', () => {
  it('zwei Tabs schreiben ohne Netz dieselbe Seite, ein Tab übernimmt beide und schließt ohne Netz, der nächste übernimmt ihn: beide Texte bleiben', async () => {
    const speicher = arbeitsspeicherZwischenspeicher();
    const s = sperren();
    const ohneNetz: typeof fetch = async () => Promise.reject(new TypeError('Failed to fetch'));
    const t1 = ausgang(ohneNetz, speicher, 'tab1', s);
    await t1.a.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'nur in Tab 1', basis: 'f0', basisText: 'alt' });
    const t2 = ausgang(ohneNetz, speicher, 'tab2', s);
    await t2.a.geladen();
    await t2.a.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'alt und Tab 2', basis: 'f0', basisText: 'alt' });
    t1.a.anhalten();
    t2.a.anhalten();
    const t3 = ausgang(ohneNetz, speicher, 'tab3', s);
    await t3.a.geladen();
    expect(t3.a.liste().map((e) => e.text)).toEqual(['nur in Tab 1', 'alt und Tab 2']);
    t3.a.anhalten();
    const t4 = ausgang(ohneNetz, speicher, 'tab4', s);
    await t4.a.geladen();
    expect(t4.a.liste().map((e) => e.text)).toEqual(['nur in Tab 1', 'alt und Tab 2']);
  });
});

describe('Zu groß im Papierkorb des Bereichs (für)', () => {
  it('die Ablage im Papierkorb bleibt gehalten im Gerät, ohne Schleife: weder Senden noch Wiederverbinden versucht sie erneut', async () => {
    const d = dienst(ABLEHNUNGEN['413 zu groß'], (p) => p.endsWith('A.md'));
    const { a, dienst: sd } = ausgang(d.abrufen);
    const { eintrag: h } = await a.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'eins', basis: 'f0', basisText: 'null' });
    await senden(a);
    await a.sofortUmbauen('nas:1', (k) =>
      k.anhaengen({ bereich: 'nas:1', pfad: 'A.md', art: 'umbau', umbau: { aktion: 'papierkorb', erwartet: { 'A.md': { eintrag: h.folge! } } }, vorgang: { id: 'p', art: 'papierkorb', titel: 'A' } }),
    );
    await senden(a);
    const korb = a.liste().filter((e) => liegtIn(e.pfad, PAPIERKORB_ORDNER));
    expect(korb.map((e) => [e.text, e.zusammenstoss?.art])).toEqual([['eins', 'abgelehnt']]);
    const bisher = d.gesendet.length;
    for (let i = 0; i < 5; i++) {
      sd.verbindungMelden('getrennt');
      sd.verbindungMelden('verbunden');
      a.jetztVersuchen();
      await senden(a);
    }
    await new Promise((weiter) => setTimeout(weiter, 30));
    expect(d.gesendet.length).toBe(bisher);
    expect(a.liste()).toHaveLength(1);
  });
});

describe('"Voll" ist vorübergehend, "zu groß" nicht', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => void vi.useRealTimers());

  /** Zählt die Versuche für A.md; der Dienst lehnt mit `antwort` ab. */
  function zaehlend(antwort: () => Response) {
    const versuche = { n: 0 };
    const abrufen: typeof fetch = async (eingabe, init) => {
      const pfad = new URL(String(eingabe)).searchParams.get('pfad') ?? '';
      const { text } = JSON.parse(String(init?.body)) as { text: string };
      if (pfad === 'A.md') {
        versuche.n++;
        return antwort();
      }
      return json({ fassung: 'f', text, zusammengefuehrt: false, bereich_fassung: 1 });
    };
    return { abrufen, versuche };
  }

  const MINUTE = 60_000;

  it('voll: wieder hinaus nach 1, 5, 15 und 60 Minuten, danach stündlich; dazwischen nie', async () => {
    const { abrufen, versuche } = zaehlend(ABLEHNUNGEN['507 Dienst voll']);
    const { a } = ausgang(abrufen);
    await a.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'eins' });
    a.jetztVersuchen();
    await vi.advanceTimersByTimeAsync(0);
    expect(versuche.n).toBe(1);
    const nach: number[] = [];
    for (const minuten of [1, 5, 15, 60, 60, 60]) {
      await vi.advanceTimersByTimeAsync(minuten * MINUTE - 1);
      nach.push(versuche.n);
      await vi.advanceTimersByTimeAsync(1);
    }
    nach.push(versuche.n);
    expect(nach).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(a.liste()[0].zusammenstoss?.art).toBe('abgelehnt');
  });

  it('voll: beim Wiederverbinden einmal; ein Fokus oder "online" sendet ihn nicht', async () => {
    const { abrufen, versuche } = zaehlend(ABLEHNUNGEN['507 Cloud voll']);
    const { a, dienst } = ausgang(abrufen);
    await a.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'eins' });
    await vi.advanceTimersByTimeAsync(100);
    for (let i = 0; i < 5; i++) a.jetztVersuchen();
    await vi.advanceTimersByTimeAsync(100);
    expect(versuche.n).toBe(1);
    dienst.verbindungMelden('getrennt');
    dienst.verbindungMelden('verbunden');
    await vi.advanceTimersByTimeAsync(100);
    expect(versuche.n).toBe(2);
  });

  it('voll: beim Start einmal, dann wieder mit Platz: der Text kommt an und der Eintrag ist fort', async () => {
    let platz = false;
    const versuche = { n: 0 };
    const abrufen: typeof fetch = async (_e, init) => {
      versuche.n++;
      const { text } = JSON.parse(String(init?.body)) as { text: string };
      return platz ? json({ fassung: 'f', text, zusammengefuehrt: false, bereich_fassung: 1 }) : ABLEHNUNGEN['507 Dienst voll']();
    };
    const speicher = arbeitsspeicherZwischenspeicher();
    const erster = ausgang(abrufen, speicher, 'g1').a;
    await erster.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'eins' });
    erster.jetztVersuchen();
    await vi.advanceTimersByTimeAsync(100);
    erster.anhalten();
    expect(versuche.n).toBe(1);
    const zweiter = ausgang(abrufen, speicher, 'g2').a;
    await zweiter.geladen();
    await vi.advanceTimersByTimeAsync(100);
    expect(versuche.n).toBe(2);
    zweiter.anhalten();
    platz = true;
    const dritter = ausgang(abrufen, speicher, 'g3').a;
    await dritter.geladen();
    await vi.advanceTimersByTimeAsync(100);
    expect(versuche.n).toBe(3);
    expect(await speicher.ausgang.alle()).toEqual([]);
  });

  it('zu groß: kein Versuch ohne neuen Inhalt, weder mit der Zeit noch beim Wiederverbinden oder Start', async () => {
    const { abrufen, versuche } = zaehlend(ABLEHNUNGEN['413 zu groß']);
    const speicher = arbeitsspeicherZwischenspeicher();
    const { a, dienst } = ausgang(abrufen, speicher, 'g1');
    await a.einreihen({ bereich: 'nas:1', pfad: 'A.md', art: 'text', text: 'eins' });
    a.jetztVersuchen();
    await vi.advanceTimersByTimeAsync(100);
    dienst.verbindungMelden('getrennt');
    dienst.verbindungMelden('verbunden');
    await vi.advanceTimersByTimeAsync(3 * 60 * MINUTE);
    a.anhalten();
    const zweiter = ausgang(abrufen, speicher, 'g2').a;
    await zweiter.geladen();
    await vi.advanceTimersByTimeAsync(3 * 60 * MINUTE);
    expect(versuche.n).toBe(1);
    expect(zweiter.liste().map((e) => e.zusammenstoss?.art)).toEqual(['abgelehnt']);
  });
});
