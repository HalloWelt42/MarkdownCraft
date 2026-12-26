/**
 * Dienstkarten: Videos aus Videoarchiv, Dateien der Cloud und Bilder aus Bildarchiv als Link mit Karte.
 * Geprüft werden das Erkennen der Adressen, die Angaben als kurze Texte, das Lesen der Ablage, der Weg über die
 * Anbindung des Dienstes, die Einträge im Menü "/", das Angebot beim Einfügen einer Adresse, der Suchdialog und die Karte
 * selbst.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync, mount, tick, unmount } from 'svelte';
import { erstelleEditor } from '../src/editor';
import type { DienstkartenAnbindung, EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { eintraegeAn } from '../src/editor/menues/slash';
import { angabenAus, angabenTexte, angebotErkennt, dauerText, trefferAus } from '../src/kern/dienstkarten';
import { vorschauLesen, type DienstVorschau, type VorschauAblage, type VorschauArt, type VorschauVon } from '../src/kern/vorschau';
import { AnbindungenDienst, anbindungen } from '../src/kern/anbindungen.svelte';
import DienstkarteWahl from '../src/oberflaeche/dialoge/DienstkarteWahl.svelte';
import { warten } from './medien-hilfen';
import { dienstbildEinsetzen } from '../src/editor/erweiterungen/medien/dienstbild';
import { dienstbildName } from '../src/kern/netzbild';

const TUBE = 'https://tube.example.org';
const VIDEO = `${TUBE}/watch/aB3dE5fG7hJ`;
const ANGEBOT = { oberflaeche: TUBE, pfade: ['/watch/', '/m/video/'] };

const DIENSTKARTE: DienstVorschau = {
  art: 'dienst',
  adresse: VIDEO,
  anbindung: 'videoarchiv',
  dienst: 'Videoarchiv',
  titel: 'Vortrag über Gartenplanung',
  angaben: { ...angabenAus({}), dauerS: 1834, kanal: 'Gartenkanal' },
  bild: 'blob:lokal/video.webp',
  bildBreite: 640,
  bildHoehe: 360,
  geholt: new Date('2026-12-04T10:00:00Z'),
};

// ---------- Logik ----------

describe('Erkennen und Angaben', () => {
  it('erkennt Adressen der Oberfläche nur mit gleichem Ursprung und Pfad zu einem Eintrag', () => {
    expect(angebotErkennt(ANGEBOT, VIDEO)).toBe(true);
    expect(angebotErkennt(ANGEBOT, `${TUBE}/m/video/own_0123456789ab?t=3`)).toBe(true);
    expect(angebotErkennt(ANGEBOT, 'https://TUBE.example.org:443/watch/x')).toBe(true);
    expect(angebotErkennt(ANGEBOT, `${TUBE}/watch/`)).toBe(false);
    expect(angebotErkennt(ANGEBOT, `${TUBE}/kanal/x`)).toBe(false);
    expect(angebotErkennt(ANGEBOT, 'http://tube.example.org/watch/x')).toBe(false);
    expect(angebotErkennt(ANGEBOT, 'https://tube.example.org.anderswo.test/watch/x')).toBe(false);
    expect(angebotErkennt(ANGEBOT, 'https://nutzer:pw@tube.example.org/watch/x')).toBe(false);
    expect(angebotErkennt(ANGEBOT, 'kein Link')).toBe(false);
  });

  it('zeigt Angaben kurz mit Symbol: Dauer, Größe mit drei Ziffern, Datum deutsch, Ordner nur auf Wunsch', () => {
    expect([dauerText(42), dauerText(1834), dauerText(3723)]).toEqual(['0:42', '30:34', '1:02:03']);
    const angaben = angabenAus({ format: 'PDF', groesse: 1_234_567, datum: '2026-11-20', ordner: 'Dokumente/2026', breite: 0, kanal: '  ' });
    expect(angaben.breite).toBeNull();
    expect(angaben.kanal).toBeNull();
    const texte = angabenTexte(angaben).map((a) => a.text);
    expect(texte).toEqual(['PDF', '1,18 MB', '20.11.2026']);
    expect(angabenTexte(angaben, true).at(-1)).toMatchObject({ text: 'Dokumente / 2026', titel: 'Ordner' });
    expect(angabenTexte(angabenAus({ breite: 4032, hoehe: 3024 }))[0].text).toBe('4032 x 3024');
  });

  it('nimmt nur Treffer mit http- oder https-Adresse', () => {
    expect(trefferAus({ adresse: 'javascript:alert(1)', titel: 'x' })).toBeNull();
    expect(trefferAus({ adresse: VIDEO, titel: '', angaben: { dauer_s: 5 }, bild: 'aB3dE5fG7hJ' })).toMatchObject({ titel: VIDEO, bild: 'aB3dE5fG7hJ' });
  });

  it('liest eine abgelegte Dienstkarte als Vorschau eines Links', () => {
    const roh = {
      fassung: 1, art: 'dienst', anbindung: 'videoarchiv', dienst: 'Videoarchiv', adresse: VIDEO, titel: 'Vortrag',
      angaben: { dauer_s: 1834, kanal: 'Gartenkanal' }, bild: '0123456789abcdef0123456789abcdef.webp', bild_breite: 640, bild_hoehe: 360, geholt: '2026-12-04T10:00:00Z',
    };
    const gelesen = vorschauLesen('seite', roh);
    expect(gelesen).toMatchObject({ art: 'dienst', anbindung: 'videoarchiv', titel: 'Vortrag', bildDatei: '.klartext/vorschau/0123456789abcdef0123456789abcdef.webp' });
    expect(gelesen?.art === 'dienst' && gelesen.angaben.dauerS).toBe(1834);
    // Nie als Kartenbild, und ohne Anbindung kaputt
    expect(vorschauLesen('karte', roh)).toBeNull();
    expect(vorschauLesen('seite', { ...roh, anbindung: '' })).toBeNull();
    // Die Kennung wird Teil eines Wegs zum Sync-Dienst: nur so, wie der Dienst sie vergibt
    expect(vorschauLesen('seite', { ...roh, anbindung: '../bereiche' })).toBeNull();
    expect(vorschauLesen('seite', { ...roh, anbindung: 'cloud-dateien' })).toMatchObject({ anbindung: 'cloud-dateien' });
  });
});

// ---------- Sync-Dienst ----------

describe('Anbindungen der Dienste im Sync-Dienst', () => {
  const API = 'https://markdowncraft.test/api/v1';
  const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } });
  const zustand = (id: string, bereit: boolean, karten: unknown = null) => ({
    id, name: id, eingerichtet: true, erreichbar: true, bereit, adresse: '', letzte_pruefung: null, meldung: '', extern: false, karten,
  });

  const ALLE_BEREIT = [zustand('linkvorschau', true), zustand('videoarchiv', true, ANGEBOT), zustand('bildarchiv', false, { oberflaeche: 'https://bilder.example.org', pfade: ['/suche/'] })];
  /** Videoarchiv im Sync-Dienst abgeschaltet (keine Adresse): nicht eingerichtet, ohne Angebot. */
  const VIDEOARCHIV_AUS = [zustand('linkvorschau', true), { ...zustand('videoarchiv', false), eingerichtet: false }];
  const AUS_MELDUNG = 'Die Anbindung Videoarchiv ist im Sync-Dienst aus, deshalb holt MarkdownCraft nichts. In der Seite bleibt alles, wie es war.';

  function dienst(liste: unknown[] = ALLE_BEREIT) {
    const aufrufe: string[] = [];
    const abrufen = (async (eingabe: RequestInfo | URL, init?: RequestInit) => {
      const adresse = String(eingabe);
      aufrufe.push(`${init?.method ?? 'GET'} ${adresse.replace(API, '')}`);
      if (adresse === `${API}/anbindungen`) return json(liste);
      if (adresse.startsWith(`${API}/anbindungen/videoarchiv/suche`)) return json([{ adresse: VIDEO, titel: 'Vortrag', angaben: { dauer_s: 60 }, bild: 'aB3dE5fG7hJ' }, { adresse: 'ftp://x', titel: 'weg' }]);
      if (adresse.startsWith(`${API}/anbindungen/bildarchiv/suche`)) return json({ art: 'keine_berechtigung', meldung: 'Bildarchiv nimmt den App-Schlüssel von MarkdownCraft nicht an.' }, 403);
      if (adresse === `${API}/anbindungen/videoarchiv/holen` && liste === VIDEOARCHIV_AUS) return json({ art: 'nicht_gefunden', meldung: AUS_MELDUNG }, 404);
      if (adresse.endsWith('/holen')) return json({ art: 'dienst', adresse: JSON.parse(String(init?.body)).adresse });
      return json({ art: 'nicht_gefunden', meldung: 'Gibt es nicht.' }, 404);
    }) as typeof fetch;
    return { d: new AnbindungenDienst({ anbindung: async () => ({ schnittstelle: API }), abrufen, fenster: undefined }), aufrufe };
  }

  it('erkennt die Adresse des Dienstes und holt über seine Anbindung, andere Links über die Linkvorschau', async () => {
    const { d, aufrufe } = dienst();
    await d.starten();
    expect(d.nach('videoarchiv')?.karten).toEqual(ANGEBOT);
    expect(d.dienstkarteFuer(VIDEO)?.id).toBe('videoarchiv');
    expect(d.dienstkarteFuer('https://bilder.example.org/suche/1')?.id).toBe('bildarchiv');
    expect(d.kannVorschau('seite', VIDEO)).toBe(true);
    // Bildarchiv ist erkannt, aber nicht bereit: keine Vorschau, auch nicht über die Linkvorschau
    expect(d.kannVorschau('seite', 'https://bilder.example.org/suche/1')).toBe(false);
    expect(d.kannKarten('videoarchiv')).toBe(true);
    expect(d.kannKarten('bildarchiv')).toBe(false);
    expect(d.kannKarten('linkvorschau')).toBe(false);
    await d.vorschauHolen('seite', 'nas:1', VIDEO);
    await d.vorschauHolen('seite', 'nas:1', 'https://beispiel.de/');
    expect(aufrufe.filter((a) => a.endsWith('/holen'))).toEqual(['POST /anbindungen/videoarchiv/holen', 'POST /anbindungen/linkvorschau/holen']);
    d.stoppen();
  });

  it('eine abgelegte Dienstkarte holt nur ihre Anbindung, auch wenn sie aus ist, nie die Linkvorschau', async () => {
    const { d, aufrufe } = dienst(VIDEOARCHIV_AUS);
    await d.starten();
    // Als gewöhnlicher Link ginge die Adresse an die Linkvorschau, als Dienstkarte nicht
    expect(d.dienstkarteFuer(VIDEO)).toBeUndefined();
    expect(d.kannVorschau('seite', VIDEO)).toBe(true);
    expect(d.kannVorschau('seite', VIDEO, 'videoarchiv')).toBe(false);
    // Holt das Gerät trotzdem (sein Stand ist älter als der Dienst), lehnt die Anbindung mit Meldung ab
    await expect(d.vorschauHolen('seite', 'nas:1', VIDEO, 'videoarchiv')).rejects.toThrow(AUS_MELDUNG);
    expect(aufrufe.filter((a) => a.endsWith('/holen'))).toEqual(['POST /anbindungen/videoarchiv/holen']);
    d.stoppen();
  });

  it('liegt der Dienst unter neuer Adresse, kann eine alte Dienstkarte nicht auffrischen (keine Taste statt 422)', async () => {
    const { d } = dienst();
    await d.starten();
    expect(d.kannVorschau('seite', VIDEO, 'videoarchiv')).toBe(true);
    // Gleiche Kennung des Eintrags, aber die frühere Adresse des Dienstes: Seine Anbindung kennt sie nicht mehr
    expect(d.kannVorschau('seite', 'https://tube-alt.example.org/watch/aB3dE5fG7hJ', 'videoarchiv')).toBe(false);
    // ebenso ein Weg, den der Dienst nicht mehr führt
    expect(d.kannVorschau('seite', `${TUBE}/alt/aB3dE5fG7hJ`, 'videoarchiv')).toBe(false);
    d.stoppen();
  });

  it('sucht im Dienst und reicht seine Meldung weiter', async () => {
    const { d, aufrufe } = dienst();
    await d.starten();
    const treffer = await d.kartenSuchen('videoarchiv', 'Garten & Haus');
    expect(treffer).toHaveLength(1);
    expect(treffer[0]).toMatchObject({ adresse: VIDEO, titel: 'Vortrag', bild: 'aB3dE5fG7hJ' });
    expect(aufrufe).toContain('GET /anbindungen/videoarchiv/suche?q=Garten%20%26%20Haus');
    await expect(d.kartenSuchen('bildarchiv', 'x')).rejects.toThrow('Bildarchiv nimmt den App-Schlüssel von MarkdownCraft nicht an.');
    d.stoppen();
  });

  it('ein Treffer ohne Vorschaubild fragt den Zustand der Anbindungen nicht neu', async () => {
    const { d, aufrufe } = dienst();
    await d.starten();
    const zustandsabfragen = () => aufrufe.filter((a) => a === 'GET /anbindungen').length;
    const vorher = zustandsabfragen();
    // 404 heißt hier nur: zu diesem Treffer gibt es kein Bild. Das ist kein neuer Zustand des Dienstes.
    await expect(d.kartenBild('videoarchiv', 'aB3dE5fG7hJ')).rejects.toThrow('Gibt es nicht.');
    await warten();
    expect(zustandsabfragen()).toBe(vorher);
    d.stoppen();
  });
});

// ---------- Suchdialog ----------

describe('Suchdialog', () => {
  const TREFFER = [
    { adresse: VIDEO, titel: 'Vortrag über Gartenplanung', angaben: angabenAus({}), bild: null },
    { adresse: `${TUBE}/watch/zweites`, titel: 'Gartenzaun bauen', angaben: angabenAus({}), bild: null },
  ];

  async function offenMitTreffern(antwort: (wahl: unknown) => void) {
    vi.spyOn(anbindungen, 'kartenSuchen').mockResolvedValue(TREFFER);
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const komponente = mount(DienstkarteWahl, { target: ziel, props: { dienst: 'videoarchiv', antwort } });
    flushSync();
    const feld = document.querySelector<HTMLInputElement>('[role="dialog"] input[type="search"]')!;
    feld.value = 'Garten';
    feld.dispatchEvent(new Event('input', { bubbles: true }));
    // Enter vor Ablauf der Wartezeit sucht sofort
    feld.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await warten();
    flushSync();
    const eintraege = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] .treffer .eintrag')];
    return { komponente, eintraege, schliessen: () => (unmount(komponente), ziel.remove()) };
  }

  // jsdom kennt kein Rollen
  Element.prototype.scrollIntoView ??= () => undefined;
  afterEach(() => vi.restoreAllMocks());

  it('Enter auf einem Treffer mit Fokus fügt genau ihn ein, auch wenn ein anderer gewählt ist', async () => {
    const antwort = vi.fn();
    const { eintraege, schliessen } = await offenMitTreffern(antwort);
    expect(eintraege).toHaveLength(2);
    expect(eintraege[0].getAttribute('aria-pressed')).toBe('true');
    eintraege[1].focus();
    const ereignis = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    eintraege[1].dispatchEvent(ereignis);
    expect(ereignis.defaultPrevented).toBe(true);
    expect(antwort).toHaveBeenCalledExactlyOnceWith({ adresse: TREFFER[1].adresse, titel: TREFFER[1].titel });
    await tick();
    schliessen();
  });

  const taste = (key: string, mehr: KeyboardEventInit = {}) =>
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mehr });
  const suchfeld = () => document.querySelector<HTMLInputElement>('[role="dialog"] input[type="search"]')!;

  it('andere Tasten, Enter mit Strg, Befehl oder Wahl und Enter beim Umwandeln fügen nichts ein, im Feld wie auf einem Treffer', async () => {
    const antwort = vi.fn();
    const { eintraege, schliessen } = await offenMitTreffern(antwort);
    for (const ziel of [eintraege[1], suchfeld()]) {
      ziel.dispatchEvent(taste(' '));
      ziel.dispatchEvent(taste('Enter', { ctrlKey: true }));
      ziel.dispatchEvent(taste('Enter', { metaKey: true }));
      ziel.dispatchEvent(taste('Enter', { altKey: true }));
      ziel.dispatchEvent(taste('Enter', { isComposing: true }));
      // Safari meldet das Enter, das die Umwandlung abschließt, nach compositionend mit keyCode 229
      ziel.dispatchEvent(taste('Enter', { keyCode: 229 }));
    }
    expect(antwort).not.toHaveBeenCalled();
    suchfeld().dispatchEvent(taste('Enter'));
    expect(antwort).toHaveBeenCalledExactlyOnceWith({ adresse: TREFFER[0].adresse, titel: TREFFER[0].titel });
    await tick();
    schliessen();
  });

  it('Enter mit Umschalt fügt ein wie Enter, im Feld wie auf einem Treffer', async () => {
    const imFeld = vi.fn();
    const erst = await offenMitTreffern(imFeld);
    suchfeld().dispatchEvent(taste('Enter', { shiftKey: true }));
    expect(imFeld).toHaveBeenCalledExactlyOnceWith({ adresse: TREFFER[0].adresse, titel: TREFFER[0].titel });
    await tick();
    erst.schliessen();

    const aufTreffer = vi.fn();
    const dann = await offenMitTreffern(aufTreffer);
    dann.eintraege[1].dispatchEvent(taste('Enter', { shiftKey: true }));
    expect(aufTreffer).toHaveBeenCalledExactlyOnceWith({ adresse: TREFFER[1].adresse, titel: TREFFER[1].titel });
    await tick();
    dann.schliessen();
  });

  it('Pfeiltasten wechseln den Treffer auch, wenn ein Treffer den Fokus hat, und der Fokus wandert mit', async () => {
    const antwort = vi.fn();
    const { eintraege, schliessen } = await offenMitTreffern(antwort);
    eintraege[0].focus();
    const runter = taste('ArrowDown');
    eintraege[0].dispatchEvent(runter);
    expect(runter.defaultPrevented).toBe(true);
    await warten();
    expect(eintraege[1].getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(eintraege[1]);
    // am Ende bleibt es beim letzten
    eintraege[1].dispatchEvent(taste('ArrowDown'));
    await warten();
    expect(document.activeElement).toBe(eintraege[1]);
    eintraege[1].dispatchEvent(taste('ArrowUp'));
    await warten();
    expect(eintraege[0].getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(eintraege[0]);
    // beim Umwandeln gehört der Pfeil der Umwandlung
    suchfeld().dispatchEvent(taste('ArrowDown', { isComposing: true }));
    await warten();
    expect(eintraege[0].getAttribute('aria-pressed')).toBe('true');
    expect(antwort).not.toHaveBeenCalled();
    schliessen();
  });
});

// ---------- Editor ----------

interface AblageAttrappe extends VorschauAblage {
  geholt: string[];
  /** Anbindung je Holen (die einer abgelegten Dienstkarte, sonst undefined). */
  ueber: (string | undefined)[];
}

function ablageAttrappe(abgelegt: DienstVorschau[] = []): AblageAttrappe {
  const liste = new Map(abgelegt.map((v) => [v.adresse, v]));
  const a: AblageAttrappe = {
    geholt: [],
    ueber: [],
    async lesen<A extends VorschauArt>(_art: A, adresse: string) {
      return (liste.get(adresse) as VorschauVon<A> | undefined) ?? null;
    },
    kannHolen: (_art, adresse) => !adresse || adresse.startsWith(TUBE),
    async holen<A extends VorschauArt>(_art: A, adresse: string, anbindung?: string) {
      a.geholt.push(adresse);
      a.ueber.push(anbindung);
      const v = { ...DIENSTKARTE, adresse };
      liste.set(adresse, v);
      return v as VorschauVon<A>;
    },
  };
  return a;
}

function karten(bereit = true): DienstkartenAnbindung & { gewaehlt: string[] } {
  const gewaehlt: string[] = [];
  return {
    gewaehlt,
    bereit: (dienst) => bereit && dienst === 'videoarchiv',
    erkennen: (adresse) => (bereit && adresse.startsWith(`${TUBE}/watch/`) ? { dienst: 'videoarchiv', name: 'Videoarchiv' } : null),
    waehlen: async (dienst) => {
      gewaehlt.push(dienst);
      return { adresse: VIDEO, titel: 'Vortrag über Gartenplanung' };
    },
  };
}

function testKontext(weiter: Partial<EditorKontext> = {}): EditorKontext {
  return {
    seitenPfad: () => 'Seite.md',
    anhangSpeichern: async () => 'assets/datei',
    anhangSchreiben: async () => {},
    anhangLesen: async () => null,
    anzeigeUrl: async (v) => v,
    seitenSuchen: () => [],
    linkAufSeite: (pfad) => pfad,
    linkOeffnen: vi.fn(),
    seiteAnlegen: async () => null,
    unterseiten: () => [],
    melden: vi.fn(),
    dunkel: () => false,
    zeichnungQuelle: () => '',
    ...weiter,
  };
}

const offen: MarkdownCraftEditor[] = [];
afterEach(() => {
  offen.splice(0).forEach((e) => e.zerstoeren());
  document.body.replaceChildren();
});

function editor(markdown: string, kontext: EditorKontext): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, kontext);
  offen.push(e);
  return e;
}

function slashEintrag(e: MarkdownCraftEditor, id: string) {
  return eintraegeAn(e.tiptap.storage.ktSlash.eintraege, e.tiptap.state).find((x) => x.id === id);
}

describe('Einfügen über "/"', () => {
  it('bietet je Dienst einen Eintrag, solange er bereit ist', () => {
    let bereit = true;
    const anbindung: DienstkartenAnbindung = { ...karten(), bereit: (d) => bereit && d === 'videoarchiv' };
    const e = editor('', testKontext({ vorschauen: ablageAttrappe(), dienstkarten: anbindung }));
    expect(slashEintrag(e, 'medien-dienstkarte-videoarchiv')).toMatchObject({ titel: 'Videoarchiv', gruppe: 'einbetten' });
    expect(slashEintrag(e, 'medien-dienstkarte-bildarchiv')).toBeUndefined();
    bereit = false;
    expect(slashEintrag(e, 'medien-dienstkarte-videoarchiv')).toBeUndefined();
    // Ohne Dienstkarten im Kontext gibt es keine Einträge
    const ohne = editor('', testKontext());
    expect(ohne.tiptap.storage.ktSlash.eintraege.some((x) => x.id.startsWith('medien-dienstkarte-'))).toBe(false);
  });

  it('fügt die gewählte Karte als Link mit Marke ein und holt sie beim ersten Zeigen', async () => {
    const ablage = ablageAttrappe();
    const anbindung = karten();
    const e = editor('Vorher\n\n\n', testKontext({ vorschauen: ablage, dienstkarten: anbindung }));
    const ende = e.tiptap.state.doc.content.size - 1;
    e.tiptap.commands.setTextSelection(ende);
    slashEintrag(e, 'medien-dienstkarte-videoarchiv')!.ausfuehren(e.tiptap, { from: ende, to: ende });
    await warten();
    expect(anbindung.gewaehlt).toEqual(['videoarchiv']);
    expect(e.markdown()).toContain(`[Vortrag über Gartenplanung](${VIDEO}) <!-- kt:vorschau -->`);
    expect(ablage.geholt).toEqual([VIDEO]);
    const karte = e.tiptap.view.dom.querySelector('.kt-linkvorschau')!;
    expect(karte.getAttribute('data-dienst')).toBe('videoarchiv');
  });

  it('in einem Listenpunkt bleibt es ein Link ohne Karte', async () => {
    const e = editor('- Punkt\n', testKontext({ vorschauen: ablageAttrappe(), dienstkarten: karten() }));
    const pos = 3 + 'Punkt'.length;
    e.tiptap.commands.setTextSelection(pos);
    e.tiptap.commands.vorschauLinkEinsetzen({ from: pos, to: pos }, { adresse: VIDEO, titel: 'Vortrag' }, true);
    await warten();
    expect(e.markdown()).toContain(`[Vortrag](${VIDEO})`);
    expect(e.markdown()).not.toContain('kt:vorschau');
  });
});

describe('Bilder in voller Größe', () => {
  const BILDER = 'https://bilder.example.org';
  const BILD = `${BILDER}/suche/7b0c1d2e-0000-4000-8000-000000000001`;

  function mitBildern(speichern = vi.fn(async () => ({ verweis: 'assets/Sonnenblumen.jpg', schonDa: false }))) {
    const anbindung: DienstkartenAnbindung = {
      bereit: (d) => d === 'bildarchiv',
      erkennen: (adresse) => (adresse.startsWith(BILDER) ? { dienst: 'bildarchiv', name: 'Bildarchiv' } : null),
      waehlen: async () => ({ adresse: BILD, titel: 'Sonnenblumen' }),
      bilder: { liefert: (adresse) => adresse.startsWith(BILDER), speichern },
    };
    return { anbindung, speichern };
  }

  it('"/bildarchiv" legt das Bild selbst in die Seite, mit Griffen und ohne Karte', async () => {
    const { anbindung, speichern } = mitBildern();
    const e = editor('Vorher\n\n\n', testKontext({ vorschauen: ablageAttrappe(), dienstkarten: anbindung }));
    const ende = e.tiptap.state.doc.content.size - 1;
    e.tiptap.commands.setTextSelection(ende);
    slashEintrag(e, 'medien-dienstkarte-bildarchiv')!.ausfuehren(e.tiptap, { from: ende, to: ende });
    await warten();
    expect(speichern).toHaveBeenCalledWith({ adresse: BILD, titel: 'Sonnenblumen' });
    expect(e.markdown()).toContain('![Sonnenblumen](assets/Sonnenblumen.jpg)');
    expect(e.markdown()).not.toContain('kt:vorschau');
    expect(e.tiptap.view.dom.querySelector('.kt-griff, [class*="griff"]')).not.toBeNull();
  });

  it('eine vorhandene Karte wird mit einem Schritt zum Bild, Rückgängig bringt sie zurück', async () => {
    const { anbindung } = mitBildern();
    const e = editor(`[Sonnenblumen](${BILD}) <!-- kt:vorschau -->\n`, testKontext({ vorschauen: ablageAttrappe([{ ...DIENSTKARTE, adresse: BILD, anbindung: 'bildarchiv' }]), dienstkarten: anbindung }));
    await warten();
    const taste = e.tiptap.view.dom.querySelector<HTMLButtonElement>('.kt-linkvorschau [aria-label="Als Bild einbetten"]')!;
    expect(taste.hidden).toBe(false);
    taste.click();
    await warten();
    expect(e.markdown().trim()).toBe('![Sonnenblumen](assets/Sonnenblumen.jpg)');
    e.tiptap.commands.undo();
    expect(e.markdown()).toContain('kt:vorschau');
  });

  it('Karten anderer Dienste haben die Taste nicht', async () => {
    const { anbindung } = mitBildern();
    const e = editor(`[Vortrag](${VIDEO}) <!-- kt:vorschau -->\n`, testKontext({ vorschauen: ablageAttrappe([DIENSTKARTE]), dienstkarten: anbindung }));
    await warten();
    expect(e.tiptap.view.dom.querySelector<HTMLButtonElement>('[aria-label="Als Bild einbetten"]')!.hidden).toBe(true);
  });

  it('scheitert das Holen, bleibt die Seite, wie sie ist, und die Meldung nennt den Grund', async () => {
    const grund = 'Dieses Bild ist größer als 50 MB.';
    const { anbindung } = mitBildern(vi.fn(async () => Promise.reject(new Error(grund))));
    const kontext = testKontext({ vorschauen: ablageAttrappe(), dienstkarten: anbindung });
    const quelle = `[Sonnenblumen](${BILD}) <!-- kt:vorschau -->`;
    const e = editor(`${quelle}\n`, kontext);
    await warten();
    const taste = e.tiptap.view.dom.querySelector<HTMLButtonElement>('[aria-label="Als Bild einbetten"]')!;
    taste.click();
    await warten();
    expect(kontext.melden).toHaveBeenCalledWith(grund, 'fehler');
    expect(e.markdown().trim()).toBe(quelle);
    expect(taste.disabled).toBe(false);
  });

  it('wird während des Holens weiter oben geschrieben, landet das Bild an seiner Stelle und die Schreibmarke bleibt', async () => {
    let fertig!: (v: { verweis: string; schonDa: boolean }) => void;
    const { anbindung } = mitBildern(vi.fn(() => new Promise<{ verweis: string; schonDa: boolean }>((r) => (fertig = r))));
    const e = editor(`Erster Absatz\n\n[Sonnenblumen](${BILD}) <!-- kt:vorschau -->\n`, testKontext({ vorschauen: ablageAttrappe(), dienstkarten: anbindung }));
    await warten();
    e.tiptap.view.dom.querySelector<HTMLButtonElement>('[aria-label="Als Bild einbetten"]')!.click();
    e.tiptap.commands.insertContentAt(1, 'Mein ');
    e.tiptap.commands.setTextSelection(6);
    fertig({ verweis: 'assets/a.png', schonDa: false });
    await warten();
    expect(e.markdown().trim()).toBe('Mein Erster Absatz\n\n![Sonnenblumen](assets/a.png)');
    expect(e.tiptap.state.selection.from).toBe(6);
  });

  it('in einer Tabellenzelle kommt es als Bild im Text', async () => {
    const { anbindung } = mitBildern();
    const e = editor('| A | B |\n| --- | --- |\n| x |  |\n', testKontext({ vorschauen: ablageAttrappe(), dienstkarten: anbindung }));
    let leer = -1;
    e.tiptap.state.doc.descendants((k, p) => {
      // Die erste Fundstelle ist die leere Zelle; hinter der Tabelle steht noch die leere Schlusszeile.
      if (leer < 0 && k.type.name === 'paragraph' && k.content.size === 0) leer = p + 1;
    });
    await dienstbildEinsetzen(e.tiptap, { bilder: anbindung.bilder!, melden: vi.fn() }, { adresse: BILD, titel: 'Sonnenblumen' }, { art: 'stelle', pos: leer });
    expect(e.markdown()).toMatch(/\| x +\| !\[Sonnenblumen\]\(assets\/Sonnenblumen\.jpg\) \|/);
  });

  it('der Dateiname kommt aus dem Titel, die Endung aus dem Inhalt', () => {
    expect(dienstbildName('Beet im Mai.jpg', 'image/webp', 'Bild')).toBe('Beet im Mai.webp');
    expect(dienstbildName('Symbol', 'image/svg+xml', 'Bild')).toBe('Symbol.svg');
    expect(dienstbildName('  ', 'image/png', 'Bild')).toBe('Bild.png');
  });
});

describe('Karte eines Dienstes', () => {
  it('zeigt Bild, Titel, Angaben mit Symbol und den Dienst; die Adresse nur auf Papier', async () => {
    const e = editor(`[Vortrag](${VIDEO}) <!-- kt:vorschau -->\n`, testKontext({ vorschauen: ablageAttrappe([DIENSTKARTE]) }));
    await warten();
    const karte = e.tiptap.view.dom.querySelector<HTMLElement>('.kt-linkvorschau')!;
    expect(karte.dataset.zustand).toBe('fertig');
    expect(karte.querySelector('.kt-linkvorschau-titel')!.textContent).toBe('Vortrag über Gartenplanung');
    expect([...karte.querySelectorAll('.kt-linkvorschau-angabe')].map((a) => a.textContent)).toEqual(['30:34', 'Gartenkanal']);
    expect(karte.querySelector('.kt-linkvorschau-fuss-text')!.textContent).toBe('Videoarchiv');
    expect(karte.querySelector('.kt-linkvorschau-fuss-symbol i')!.className).toBe('fa-solid fa-film');
    expect(karte.querySelector('img')!.getAttribute('src')).toBe('blob:lokal/video.webp');
    expect(karte.querySelector<HTMLElement>('.kt-linkvorschau-adresse')!.textContent).toBe(VIDEO);
    expect(karte.querySelector<HTMLElement>('.kt-linkvorschau-beschreibung')!.hidden).toBe(true);
    expect(karte.hasAttribute('data-druck')).toBe(false);
  });

  it('"Aktualisieren" fragt die Anbindung der Karte; ist sie aus, fehlt die Taste, und die Karte bleibt', async () => {
    const ablage = ablageAttrappe([DIENSTKARTE]);
    let an = true;
    const gefragt: (string | undefined)[] = [];
    ablage.kannHolen = (_art, _adresse, anbindung) => (gefragt.push(anbindung), an && anbindung === 'videoarchiv');
    const kontext = testKontext({ vorschauen: ablage });
    const e = editor(`[Vortrag](${VIDEO}) <!-- kt:vorschau -->\n`, kontext);
    await warten();
    const karte = e.tiptap.view.dom.querySelector<HTMLElement>('.kt-linkvorschau')!;
    const knopf = karte.querySelector<HTMLButtonElement>('button[aria-label="Aktualisieren"]')!;
    expect(gefragt.at(-1)).toBe('videoarchiv');
    expect(knopf.hidden).toBe(false);
    knopf.click();
    await warten();
    expect(ablage.ueber).toEqual(['videoarchiv']);
    // Anbindung aus: keine Taste, die Karte bleibt, wie sie ist
    an = false;
    karte.dispatchEvent(new MouseEvent('mouseenter'));
    expect(knopf.hidden).toBe(true);
    expect(karte.dataset.zustand).toBe('fertig');
    expect(karte.querySelector('.kt-linkvorschau-titel')!.textContent).toBe('Vortrag über Gartenplanung');
  });

  it('lehnt der Sync-Dienst das Auffrischen ab, bleibt die Karte, und es gibt eine Meldung', async () => {
    const meldung = 'Die Anbindung Videoarchiv ist im Sync-Dienst aus, deshalb holt MarkdownCraft nichts. In der Seite bleibt alles, wie es war.';
    const ablage = ablageAttrappe([DIENSTKARTE]);
    ablage.holen = async () => Promise.reject(new Error(meldung));
    const kontext = testKontext({ vorschauen: ablage });
    const e = editor(`[Vortrag](${VIDEO}) <!-- kt:vorschau -->\n`, kontext);
    await warten();
    const karte = e.tiptap.view.dom.querySelector<HTMLElement>('.kt-linkvorschau')!;
    karte.querySelector<HTMLButtonElement>('button[aria-label="Aktualisieren"]')!.click();
    await warten();
    expect(kontext.melden).toHaveBeenCalledWith(meldung, 'fehler');
    expect(karte.dataset.zustand).toBe('fertig');
    expect(karte.dataset.dienst).toBe('videoarchiv');
    expect(karte.querySelector('.kt-linkvorschau-titel')!.textContent).toBe('Vortrag über Gartenplanung');
    expect(karte.querySelector('img')!.getAttribute('src')).toBe('blob:lokal/video.webp');
  });

  it('ohne Bild steht an seiner Stelle das Symbol der Dateiart; mit Bild oder ohne Inhaltstyp keins', async () => {
    const datei = `${TUBE}/watch/bericht`;
    const ohneBild: DienstVorschau = {
      ...DIENSTKARTE,
      adresse: datei,
      bild: null,
      angaben: { ...angabenAus({}), inhaltstyp: 'application/pdf' },
    };
    const mitBild: DienstVorschau = { ...DIENSTKARTE, angaben: { ...angabenAus({}), inhaltstyp: 'video/mp4' } };
    const ohneTyp: DienstVorschau = { ...DIENSTKARTE, adresse: `${TUBE}/watch/ohne`, bild: null };
    const e = editor(
      `[Bericht](${datei}) <!-- kt:vorschau -->\n\n[Vortrag](${VIDEO}) <!-- kt:vorschau -->\n\n[Ohne](${ohneTyp.adresse}) <!-- kt:vorschau -->\n`,
      testKontext({ vorschauen: ablageAttrappe([ohneBild, mitBild, ohneTyp]) }),
    );
    await warten();
    const [pdf, video, leer] = [...e.tiptap.view.dom.querySelectorAll<HTMLElement>('.kt-linkvorschau')];
    const symbolVon = (karte: HTMLElement) => karte.querySelector<HTMLElement>('.kt-linkvorschau-symbol')!;
    expect(symbolVon(pdf).hidden).toBe(false);
    expect(symbolVon(pdf).querySelector('i')!.className).toBe('fa-regular fa-file-pdf');
    expect(pdf.querySelector<HTMLImageElement>('.kt-linkvorschau-bild')!.hidden).toBe(true);
    // Das Symbol steht auf dem Platz des Bilds, vor dem Text
    expect(symbolVon(pdf).nextElementSibling!.className).toBe('kt-linkvorschau-text');
    expect(symbolVon(video).hidden).toBe(true);
    expect(symbolVon(video).childElementCount).toBe(0);
    expect(symbolVon(leer).hidden).toBe(true);
  });

  it('Klick öffnet den Dienst über den Link', async () => {
    const kontext = testKontext({ vorschauen: ablageAttrappe([DIENSTKARTE]) });
    const e = editor(`[Vortrag](${VIDEO}) <!-- kt:vorschau -->\n`, kontext);
    await warten();
    e.tiptap.view.dom.querySelector<HTMLElement>('.kt-linkvorschau-flaeche')!.click();
    expect(kontext.linkOeffnen).toHaveBeenCalledWith(VIDEO);
  });

  it('im Abzug lädt das Bild sofort und die Karte trägt die Kennung des Drucks', async () => {
    const e = editor(`[Vortrag](${VIDEO}) <!-- kt:vorschau -->\n`, testKontext({ vorschauen: ablageAttrappe([DIENSTKARTE]), druck: true }));
    await warten();
    const karte = e.tiptap.view.dom.querySelector<HTMLElement>('.kt-linkvorschau')!;
    expect(karte.hasAttribute('data-druck')).toBe(true);
    expect(karte.querySelector('img')!.loading).toBe('eager');
  });
});

describe('Adresse eines Dienstes einfügen', () => {
  const einfuegen = (e: MarkdownCraftEditor, url: string) => {
    vi.spyOn(e.tiptap.view, 'coordsAtPos').mockReturnValue({ left: 0, right: 10, top: 0, bottom: 10 });
    const ereignis = { clipboardData: { getData: (typ: string) => (typ === 'text/plain' ? url : ''), files: [] } } as unknown as ClipboardEvent;
    e.tiptap.view.someProp('handlePaste', (f) => f(e.tiptap.view, ereignis, e.tiptap.state.doc.slice(0, 0)));
    e.tiptap.commands.insertContent(url);
  };

  it('bietet "Als Karte" an; der Knopf holt die Karte und setzt Titel und Marke', async () => {
    const ablage = ablageAttrappe();
    const e = editor('', testKontext({ vorschauen: ablage, dienstkarten: karten() }));
    einfuegen(e, VIDEO);
    const angebot = document.querySelector<HTMLElement>('.kt-einbettung-angebot')!;
    expect(angebot.textContent).toBe('Als Karte');
    expect(angebot.querySelector('button')!.title).toBe('Als Karte aus Videoarchiv zeigen');
    angebot.querySelector('button')!.click();
    await warten();
    expect(ablage.geholt).toEqual([VIDEO]);
    // über die angebotene Anbindung, nicht nach dem Stand beim Klick
    expect(ablage.ueber).toEqual(['videoarchiv']);
    expect(e.markdown().trim()).toBe(`[Vortrag über Gartenplanung](${VIDEO}) <!-- kt:vorschau -->`);
    expect(document.querySelector('.kt-einbettung-angebot')).toBeNull();
  });

  it('ist die angebotene Anbindung inzwischen aus, gibt es ihre Meldung statt einer Linkvorschau, und der Link bleibt', async () => {
    const meldung = 'Die Anbindung Videoarchiv ist im Sync-Dienst aus, deshalb holt MarkdownCraft nichts. In der Seite bleibt alles, wie es war.';
    // Ohne Anbindung erkennt das Gerät die Adresse nicht mehr und fragt die Linkvorschau: eine allgemeine Seite (Anmeldung)
    const ablage: VorschauAblage = {
      ...ablageAttrappe(),
      async holen<A extends VorschauArt>(_art: A, adresse: string, anbindung?: string) {
        if (anbindung === 'videoarchiv') throw new Error(meldung);
        return { art: 'seite', adresse, titel: 'Anmelden', beschreibung: '', seite: TUBE, bild: null, geholt: new Date() } as unknown as VorschauVon<A>;
      },
    };
    const kontext = testKontext({ vorschauen: ablage, dienstkarten: karten() });
    const e = editor('', kontext);
    einfuegen(e, VIDEO);
    document.querySelector<HTMLElement>('.kt-einbettung-angebot button')!.click();
    await warten();
    expect(kontext.melden).toHaveBeenCalledWith(meldung, 'fehler');
    expect(e.markdown()).not.toContain('kt:vorschau');
    expect(e.markdown()).not.toContain('Anmelden');
  });

  it('ohne bereiten Dienst und bei fremden Adressen kein Angebot', () => {
    const e = editor('', testKontext({ vorschauen: ablageAttrappe(), dienstkarten: karten(false) }));
    einfuegen(e, VIDEO);
    expect(document.querySelector('.kt-einbettung-angebot')).toBeNull();
    const f = editor('', testKontext({ vorschauen: ablageAttrappe(), dienstkarten: karten() }));
    einfuegen(f, 'https://beispiel.de/seite');
    expect(document.querySelector('.kt-einbettung-angebot')).toBeNull();
  });

  it('dauert das Holen, bleiben Schreibmarke und Fokus, wo du inzwischen weiterarbeitest', async () => {
    let fertig!: (v: DienstVorschau) => void;
    const ablage = { ...ablageAttrappe(), holen: () => new Promise<DienstVorschau>((r) => (fertig = r)) } as unknown as VorschauAblage;
    const e = editor('Erster Absatz\n', testKontext({ vorschauen: ablage, dienstkarten: karten() }));
    e.tiptap.commands.setTextSelection(e.tiptap.state.doc.content.size - 1);
    e.tiptap.commands.splitBlock();
    einfuegen(e, VIDEO);
    document.querySelector<HTMLElement>('.kt-einbettung-angebot button')!.click();
    // Während der Sync-Dienst holt, geht es oben im Text weiter, dann in einem Feld außerhalb des Editors.
    e.tiptap.commands.setTextSelection(3);
    const feld = document.body.appendChild(document.createElement('input'));
    feld.focus();
    fertig({ ...DIENSTKARTE });
    await warten();
    expect(e.markdown()).toContain(`[Vortrag über Gartenplanung](${VIDEO}) <!-- kt:vorschau -->`);
    expect(e.tiptap.state.selection.from).toBe(3);
    expect(document.activeElement).toBe(feld);
  });

  it('scheitert das Holen, bleibt der Link und es gibt eine Meldung', async () => {
    const ablage = { ...ablageAttrappe(), holen: async () => Promise.reject(new Error('Videoarchiv ist gerade nicht erreichbar.')) } as VorschauAblage;
    const kontext = testKontext({ vorschauen: ablage, dienstkarten: karten() });
    const e = editor('', kontext);
    einfuegen(e, VIDEO);
    document.querySelector<HTMLElement>('.kt-einbettung-angebot button')!.click();
    await warten();
    expect(kontext.melden).toHaveBeenCalledWith('Videoarchiv ist gerade nicht erreichbar.', 'fehler');
    expect(e.markdown()).not.toContain('kt:vorschau');
  });
});
