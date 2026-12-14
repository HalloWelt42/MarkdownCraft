/**
 * Beenden der Desktop-App. Vorher beendete "Beenden" im Menü (Cmd+Q) den Prozess direkt: Weder schlossen
 * offene Eingaben ab (Seitenkopf, Formelfeld, Quelltext in der Tipp-Pause) noch lief das Sichern; Text in der Tipp-Pause
 * des Dokuments, Weggewischtes in der Frist für Rückgängig und Einstellungen der letzten Augenblicke gingen verloren.
 *
 * Jetzt halten Fenster schließen, Menü "Beenden" und Neustart auf der Rust-Seite an (`beenden.rs`), und die Oberfläche
 * nimmt an, gibt frei und sichert wie vor dem Schließen des Bereichs (`beendenFreigeben`), dann antwortet sie. Ein
 * hängendes Sichern hält höchstens die Frist auf; was dann ungesichert ist, klärt die Rückfrage zum Schließen, und wird
 * es danach doch fertig, geht sie von selbst zu.
 *
 * Gegenprüfung (Proben 5, 6, 7): Ohne automatisches Speichern hing "Speichern" in der Rückfrage ohne Ende, wenn das
 * Speichern hing; nach der Frist blieb die Rückfrage stehen, obwohl das Sichern inzwischen geklappt hatte; eine neue
 * Anfrage gleich nach "abgelehnt" ging verloren, und die Rust-Seite beendete dann ohne Sichern.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
vi.mock('../src/integration/mermaid/zeichnen', () => ({
  diagrammZeichnen: async () => ({ art: 'grafik', svg: '<svg viewBox="0 0 100 50"><g></g></svg>' }),
}));
import { flushSync, mount, unmount } from 'svelte';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { papierkorbAufschub } from '../src/kern/aufschub.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { VerzoegertesAblegen } from '../src/kern/verzoegert-ablegen';
import { beendenFreigeben } from '../src/oberflaeche/dienste/aktionen';
import { T } from '../src/texte/huelle';
import { BEENDEN_EREIGNIS, beendenAnbinden, type BeendenAnfrage } from '../src/oberflaeche/tauri/beenden';
import { dialoge } from '../src/oberflaeche/zustand/dialoge.svelte';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';
import EditorFlaeche from '../src/oberflaeche/seite/EditorFlaeche.svelte';
import { adressenAttrappe, attrappe, type Attrappe } from './ablage-attrappe';
import { formelFeldSetzen } from './bloecke-hilfe';

Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

const A = '# A\n\nText $x$ hier.\n';
const FRIST_MS = 200;

let flaeche: ReturnType<typeof mount> | null = null;
let fs: Attrappe;

async function warten(ms = 0): Promise<void> {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
  if (ms) await new Promise((r) => setTimeout(r, ms));
}

async function seiteA(): Promise<void> {
  fs = await attrappe({ 'A.md': A, 'B.md': '# B\n' }).bereit();
  await arbeitsbereich.oeffnen(new OrdnerArbeitsbereich({
    id: `b-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  }));
  expect((await dokumente.oeffnen('A.md')).ok).toBe(true);
  sitzung.ansicht = 'bearbeiten';
  const ziel = document.createElement('div');
  document.body.append(ziel);
  flaeche = mount(EditorFlaeche, { target: ziel, props: { verborgen: false } });
  flushSync();
}

const editorDom = () => document.querySelector<HTMLElement>('.editor .ProseMirror')!;

beforeEach(() => {
  zuruecksetzen();
  // Automatisch speichern erst nach langer Pause: Was getippt ist, wartet beim Beenden noch darauf.
  einstellungen.autoSpeichern.vorgabe.an = true;
  einstellungen.autoSpeichern.vorgabe.nachMs = 60_000;
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  if (flaeche) unmount(flaeche);
  flaeche = null;
  dialoge.offen = null;
  dokumente.verwerfen();
  arbeitsbereich.schliessen();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe('Vor dem Beenden der Desktop-App', () => {
  it('offenes Formelfeld und Text in der Tipp-Pause stehen danach in der Datei', async () => {
    await seiteA();
    sitzung.editor!.tiptap.commands.insertContentAt(sitzung.editor!.tiptap.state.doc.content.size - 1, ' Neu');
    editorDom().querySelector<HTMLElement>('.kt-formel')!.click();
    formelFeldSetzen('y');
    expect(await beendenFreigeben(FRIST_MS)).toBe(true);
    expect(fs.lesen('A.md')).toContain('Text $y$ hier. Neu');
    expect(dokumente.hatUngespeichertes()).toBe(false);
  });

  it('Weggewischtes in der Frist für Rückgängig geht vorher in den Papierkorb', async () => {
    await seiteA();
    const auftrag = vi.fn(async () => undefined);
    papierkorbAufschub.vormerken('B.md', auftrag);
    expect(await beendenFreigeben(FRIST_MS)).toBe(true);
    expect(auftrag).toHaveBeenCalledOnce();
  });

  it('ein Stand, der auf seine Pause wartet (Einstellungen), wird vorher abgelegt', async () => {
    const abgelegt: string[] = [];
    const ablage = new VerzoegertesAblegen(async (stand: string) => void abgelegt.push(stand), 60_000);
    ablage.vormerken('neu');
    expect(await beendenFreigeben(FRIST_MS)).toBe(true);
    expect(abgelegt).toEqual(['neu']);
    ablage.abbauen();
  });

  it('hängt das Sichern, wartet es höchstens die Frist; dann fragt die Rückfrage zum Schließen', async () => {
    await seiteA();
    sitzung.editor!.tiptap.commands.insertContentAt(sitzung.editor!.tiptap.state.doc.content.size - 1, ' Neu');
    vi.spyOn(dokumente, 'sichernWennAutomatisch').mockReturnValue(new Promise(() => undefined));
    const beginn = Date.now();
    const frei = beendenFreigeben(FRIST_MS);
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('bestaetigen'), { timeout: 2000 });
    expect(Date.now() - beginn).toBeGreaterThanOrEqual(FRIST_MS - 20);
    const offen = dialoge.offen;
    if (offen?.art !== 'bestaetigen') throw new Error('keine Rückfrage');
    // Das Speichern läuft noch: die Frage sagt das, statt einen Fehler zu behaupten.
    expect(offen.anfrage.titel).toBe(T.schliessen.laeuftFrage);
    expect(offen.anfrage.text).toBe(T.schliessen.laeuftText);
    dialoge.offen = null;
    offen.antwort(false);
    expect(await frei).toBe(false);
  });

  it('scheitert das Sichern innerhalb der Frist, sagt die Rückfrage, dass nicht gespeichert wurde', async () => {
    await seiteA();
    sitzung.editor!.tiptap.commands.insertContentAt(sitzung.editor!.tiptap.state.doc.content.size - 1, ' Neu');
    vi.spyOn(dokumente, 'sichernWennAutomatisch').mockResolvedValue(undefined);
    const frei = beendenFreigeben(FRIST_MS);
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('bestaetigen'), { timeout: 2000 });
    const offen = dialoge.offen;
    if (offen?.art !== 'bestaetigen') throw new Error('keine Rückfrage');
    expect(offen.anfrage.titel).toBe(T.schliessen.frage);
    expect(offen.anfrage.text).toBe(T.schliessen.text);
    dialoge.offen = null;
    offen.antwort(false);
    expect(await frei).toBe(false);
  });

  it('wird ein langsames Sichern nach der Frist doch fertig, geht die Rückfrage von selbst zu, und die App endet', async () => {
    await seiteA();
    sitzung.editor!.tiptap.commands.insertContentAt(sitzung.editor!.tiptap.state.doc.content.size - 1, ' Neu');
    const echt = dokumente.sichernWennAutomatisch.bind(dokumente);
    vi.spyOn(dokumente, 'sichernWennAutomatisch').mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, FRIST_MS * 2));
      return echt();
    });
    let frei: boolean | null = null;
    void beendenFreigeben(FRIST_MS).then((f) => (frei = f));
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('bestaetigen'), { timeout: 2000 });
    await vi.waitFor(() => expect(frei).toBe(true), { timeout: 2000 });
    expect(dialoge.offen).toBeNull();
    expect(fs.lesen('A.md')).toContain('Neu');
  });

  it('ohne automatisches Speichern fragt MarkdownCraft nach; Abbrechen lässt die App offen', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    await seiteA();
    sitzung.editor!.tiptap.commands.insertContentAt(sitzung.editor!.tiptap.state.doc.content.size - 1, ' Neu');
    await warten();
    const frei = beendenFreigeben(FRIST_MS);
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('ungesichert'), { timeout: 2000 });
    const offen = dialoge.offen;
    if (offen?.art !== 'ungesichert') throw new Error('keine Nachfrage');
    dialoge.offen = null;
    offen.antwort('abbrechen');
    expect(await frei).toBe(false);
    expect(fs.lesen('A.md')).toBe(A);
  });
});

describe('Rückfrage ohne automatisches Speichern, wenn "Speichern" hängt', () => {
  async function speichernGewaehlt(): Promise<{ frei: () => boolean | null; fertig: () => void }> {
    einstellungen.autoSpeichern.vorgabe.an = false;
    await seiteA();
    sitzung.editor!.tiptap.commands.insertContentAt(sitzung.editor!.tiptap.state.doc.content.size - 1, ' Neu');
    await warten();
    const echt = dokumente.jetztSpeichern.bind(dokumente);
    let fertig: () => void = () => undefined;
    const spion = vi.spyOn(dokumente, 'jetztSpeichern').mockImplementation(async () => {
      await new Promise<void>((r) => (fertig = r));
      spion.mockRestore();
      return echt();
    });
    let frei: boolean | null = null;
    void beendenFreigeben(FRIST_MS).then((f) => (frei = f));
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('ungesichert'), { timeout: 2000 });
    antworten('speichern');
    return { frei: () => frei, fertig: () => fertig() };
  }

  function antworten(wahl: 'speichern' | 'verwerfen' | 'abbrechen'): void {
    const offen = dialoge.offen;
    if (offen?.art !== 'ungesichert') throw new Error('keine Nachfrage');
    offen.antwort(wahl);
  }

  it('nach der Frist kommt die Rückfrage wieder; "Nicht speichern" beendet', async () => {
    const lauf = await speichernGewaehlt();
    await warten();
    expect(dialoge.offen).toBeNull();
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('ungesichert'), { timeout: FRIST_MS * 5 });
    expect(lauf.frei()).toBeNull();
    antworten('verwerfen');
    await vi.waitFor(() => expect(lauf.frei()).toBe(true));
    expect(fs.lesen('A.md')).toBe(A);
    lauf.fertig();
  });

  it('"Abbrechen" in der wiederholten Rückfrage lässt die App offen, nichts ist verworfen', async () => {
    const lauf = await speichernGewaehlt();
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('ungesichert'), { timeout: FRIST_MS * 5 });
    antworten('abbrechen');
    await vi.waitFor(() => expect(lauf.frei()).toBe(false));
    expect(dokumente.hatUngespeichertes()).toBe(true);
    lauf.fertig();
  });

  it('wird das Speichern fertig, solange die Rückfrage wieder steht, geht sie zu und die App endet', async () => {
    const lauf = await speichernGewaehlt();
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('ungesichert'), { timeout: FRIST_MS * 5 });
    lauf.fertig();
    await vi.waitFor(() => expect(lauf.frei()).toBe(true));
    expect(dialoge.offen).toBeNull();
    expect(fs.lesen('A.md')).toContain('Neu');
  });

  it('"Speichern" in der wiederholten Rückfrage wartet auf dasselbe Speichern, ohne ein zweites zu beginnen', async () => {
    const lauf = await speichernGewaehlt();
    const spion = vi.mocked(dokumente.jetztSpeichern);
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('ungesichert'), { timeout: FRIST_MS * 5 });
    antworten('speichern');
    await warten();
    expect(spion).toHaveBeenCalledOnce();
    lauf.fertig();
    await vi.waitFor(() => expect(lauf.frei()).toBe(true));
  });
});

describe('Antwort an die Rust-Seite', () => {
  /** Anschluss an Tauri zum Mitschreiben: Aufrufe der Reihe nach, das Ereignis von Hand. */
  function anschluss() {
    const aufrufe: string[] = [];
    let senden: ((anfrage: BeendenAnfrage) => void) | null = null;
    return {
      aufrufe,
      senden: (anfrage: BeendenAnfrage) => senden?.(anfrage),
      tauri: {
        aufrufen: async <T>(befehl: string): Promise<T> => {
          aufrufe.push(befehl);
          return undefined as T;
        },
        hoeren: async <T>(ereignis: string, rueckruf: (nutzlast: T) => void) => {
          expect(ereignis).toBe(BEENDEN_EREIGNIS);
          senden = rueckruf as (anfrage: BeendenAnfrage) => void;
          return () => (senden = null);
        },
      },
    };
  }

  it('nimmt sofort an, gibt frei mit der Frist der Anfrage und meldet dann bereit', async () => {
    const a = anschluss();
    const freigeben = vi.fn(async () => {
      expect(a.aufrufe).toEqual(['beenden_angenommen']);
      return true;
    });
    await beendenAnbinden(a.tauri, freigeben);
    a.senden({ fristMs: 5000 });
    await vi.waitFor(() => expect(a.aufrufe).toEqual(['beenden_angenommen', 'beenden_bereit']));
    expect(freigeben).toHaveBeenCalledWith(5000);
  });

  it('bleibt die App offen, meldet sie abgelehnt; ebenso, wenn das Freigeben wirft', async () => {
    const a = anschluss();
    await beendenAnbinden(a.tauri, async () => false);
    a.senden({ fristMs: 5000 });
    await vi.waitFor(() => expect(a.aufrufe).toEqual(['beenden_angenommen', 'beenden_abgelehnt']));

    const b = anschluss();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await beendenAnbinden(b.tauri, async () => {
      throw new Error('kaputt');
    });
    b.senden({ fristMs: 5000 });
    await vi.waitFor(() => expect(b.aufrufe).toEqual(['beenden_angenommen', 'beenden_abgelehnt']));
  });

  it('eine weitere Anfrage, solange die erste läuft, nimmt nur wieder an (die Oberfläche lebt), ohne neu zu beginnen', async () => {
    const a = anschluss();
    let fertig: (frei: boolean) => void = () => undefined;
    const freigeben = vi.fn(() => new Promise<boolean>((r) => (fertig = r)));
    await beendenAnbinden(a.tauri, freigeben);
    a.senden({ fristMs: 5000 });
    a.senden({ fristMs: 5000 });
    await warten();
    expect(freigeben).toHaveBeenCalledOnce();
    expect(a.aufrufe).toEqual(['beenden_angenommen', 'beenden_angenommen']);
    fertig(true);
    await vi.waitFor(() => expect(a.aufrufe).toEqual(['beenden_angenommen', 'beenden_angenommen', 'beenden_bereit']));
  });

  it('eine neue Anfrage, die kommt, bevor die Antwort "abgelehnt" zurück ist, wird beantwortet', async () => {
    const aufrufe: string[] = [];
    let senden: ((a: BeendenAnfrage) => void) | null = null;
    let abgelehntZurueck: () => void = () => undefined;
    const tauri = {
      aufrufen: async <T>(befehl: string): Promise<T> => {
        aufrufe.push(befehl);
        // Die Rust-Seite ist mit dem Aufruf schon in Ruhe; die Antwort kommt erst später zurück.
        if (befehl === 'beenden_abgelehnt') await new Promise<void>((r) => (abgelehntZurueck = r));
        return undefined as T;
      },
      hoeren: async <T>(_e: string, rueckruf: (n: T) => void) => {
        senden = rueckruf as (a: BeendenAnfrage) => void;
        return () => (senden = null);
      },
    };
    let runde = 0;
    const freigeben = vi.fn(async () => ++runde > 1);
    await beendenAnbinden(tauri, freigeben);
    senden!({ fristMs: 5000 });
    await vi.waitFor(() => expect(aufrufe).toEqual(['beenden_angenommen', 'beenden_abgelehnt']));
    senden!({ fristMs: 5000 });
    abgelehntZurueck();
    await vi.waitFor(() => expect(aufrufe).toEqual(['beenden_angenommen', 'beenden_abgelehnt', 'beenden_angenommen', 'beenden_bereit']));
    expect(freigeben).toHaveBeenCalledTimes(2);
  });
});
