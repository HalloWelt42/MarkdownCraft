/**
 * Dialog "Ordner als ZIP": Lässt sich keine Datei lesen, bietet er kein leeres ZIP an, sondern sagt in einem
 * Satz, warum nichts gepackt wurde, und nennt die Dateien. Ein ZIP mit mindestens einer Datei bietet er zum Speichern an.
 * Der Kern liefert einen festen Umfang und eine Ablage, die nach Wunsch scheitert; gepackt wird mit dem echten Ablauf.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync, mount, unmount } from 'svelte';
import { schlecht, gut, type Arbeitsbereich } from '../src/ablage/schnittstelle';
import { KEINE_VERBINDUNG } from '../src/ablage/zentral-dienst';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import type { ExportUmfang } from '../src/kern/exportumfang';
import { T } from '../src/texte/huelle';
import OrdnerZip from '../src/oberflaeche/dialoge/OrdnerZip.svelte';

const UMFANG: ExportUmfang = {
  name: 'Projekte',
  wurzel: '',
  dateien: [
    { pfad: 'Projekte.md', imZip: 'Projekte.md' },
    { pfad: 'Projekte/bild.png', imZip: 'Projekte/bild.png' },
  ],
  bytes: 0,
  ausgelassen: [],
};

let offen: ReturnType<typeof mount> | null = null;
afterEach(() => {
  if (offen) unmount(offen);
  offen = null;
  document.body.innerHTML = '';
  arbeitsbereich.zustand.bereich = null;
  vi.restoreAllMocks();
});

async function oeffnen(leseBinaer: Arbeitsbereich['leseBinaer'], umfang: ExportUmfang = UMFANG): Promise<void> {
  arbeitsbereich.zustand.bereich = { leseBinaer } as Arbeitsbereich;
  vi.spyOn(arbeitsbereich, 'exportUmfang').mockResolvedValue(gut(umfang));
  vi.spyOn(dokumente, 'sichernWennAutomatisch').mockResolvedValue();
  offen = mount(OrdnerZip, { target: document.body, props: { id: 'Projekte.md' } });
  await vi.waitFor(() => {
    flushSync();
    if (document.querySelector('.fa-spin')) throw new Error('packt noch');
  });
}

const tasten = () => [...document.querySelectorAll('footer.fuss button')].map((b) => b.textContent?.trim());

describe('Dialog Ordner als ZIP', () => {
  it('ohne Verbindung und ohne Dateien im Gerät: kein ZIP, ein Satz mit Grund, die Dateien, nur Schließen', async () => {
    await oeffnen(async (pfad) => schlecht('abgebrochen', pfad, KEINE_VERBINDUNG));
    const text = document.body.textContent ?? '';
    expect(text).toContain(T.ordnerZip.nichtsOhneNetz);
    expect([...document.querySelectorAll('[data-liste="fehlend"] li')].map((li) => li.textContent)).toEqual(['Projekte.md', 'Projekte/bild.png']);
    expect(text).not.toContain('.zip');
    expect(tasten()).toEqual([T.dialog.schliessen]);
  });

  it('keine Datei lesbar aus anderem Grund: anderer Satz, kein ZIP', async () => {
    await oeffnen(async (pfad) => schlecht('nicht_gefunden', pfad));
    expect(document.body.textContent).toContain(T.ordnerZip.nichtsLesbar);
    expect(tasten()).toEqual([T.dialog.schliessen]);
  });

  it('eine Datei lesbar: ZIP mit Name und Speichern, die fehlende steht darunter', async () => {
    await oeffnen(async (pfad) =>
      pfad === 'Projekte.md' ? gut({ daten: new TextEncoder().encode('# Projekte'), fassung: { geaendert: 0, groesse: 10 } }) : schlecht('abgebrochen', pfad, KEINE_VERBINDUNG),
    );
    const text = document.body.textContent ?? '';
    expect(text).toContain('Projekte.zip');
    expect(text).toContain(T.ordnerZip.fehlend(1));
    expect(text).not.toContain(T.ordnerZip.nichtsOhneNetz);
    expect(tasten()).toEqual([T.dialog.schliessen, T.ausgabe.herunterladen]);
  });

  it('Dateien, die draußen bleiben, stehen mit Grund da, auch mit Backslash im Namen', async () => {
    const ausgelassen: ExportUmfang['ausgelassen'] = [
      { pfad: '.bilder/geheim.png', grund: 'verborgen' },
      { pfad: 'Projekte/Alt\\Neu.md', grund: 'backslash' },
    ];
    await oeffnen(async () => gut({ daten: new TextEncoder().encode('x'), fassung: { geaendert: 0, groesse: 1 } }), { ...UMFANG, ausgelassen });
    const draussen = document.querySelector('[data-liste="draussen"]');
    expect(draussen?.querySelector('.hinweis')?.textContent).toBe(T.ordnerZip.draussen(2));
    expect([...(draussen?.querySelectorAll('li') ?? [])].map((li) => [...li.children].map((s) => s.textContent))).toEqual([
      ['.bilder/geheim.png', 'Name beginnt mit einem Punkt'],
      ['Projekte/Alt\\Neu.md', 'Name enthält einen Backslash'],
    ]);
  });
});
