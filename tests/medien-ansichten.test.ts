/**
 * Knotenansichten und Bedienung: Bildleiste, Alt-Text, fehlende Dateien, Anhangkarte, Einbettung mit und
 * ohne Netz, Status, Spaltenanzahl. Kontext als Attrappe, keine echten Netz- oder Dateizugriffe.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Editor } from '@tiptap/core';
import { editorBauen, kontextAttrappe, warten } from './medien-hilfen';

let editor: Editor | null = null;

afterEach(() => {
  editor?.destroy();
  editor = null;
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function laden(markdown: string, kontext = kontextAttrappe()): Editor {
  editor = editorBauen(kontext);
  document.body.append(editor.view.dom.parentElement ?? editor.view.dom);
  editor.commands.setContent(markdown, { contentType: 'markdown' });
  return editor;
}

function knopf(wurzel: ParentNode, titel: string): HTMLButtonElement {
  const gefunden = wurzel.querySelector<HTMLButtonElement>(`button[aria-label="${titel}"]`);
  if (!gefunden) throw new Error(`Knopf ${titel} fehlt`);
  return gefunden;
}

function markdown(ed: Editor): string {
  return ed.getMarkdown().trim();
}

describe('Bild', () => {
  test('zeigt das Bild über die Anzeigeadresse', async () => {
    const ed = laden('![Foto](assets/b.png "width=50")');
    await warten();
    const bild = ed.view.dom.querySelector<HTMLImageElement>('img.kt-bild-anzeige')!;
    expect(bild.getAttribute('src')).toBe('blob:test/assets/b.png');
    expect(bild.alt).toBe('Foto');
    expect(ed.view.dom.querySelector<HTMLElement>('.kt-medium-rahmen')!.style.width).toBe('50%');
  });

  test('Leiste beim Auswählen, Ausrichtung schreibt den Titel', () => {
    const ed = laden('![Foto](assets/b.png)');
    ed.commands.setNodeSelection(0);
    const figur = ed.view.dom.querySelector('figure.kt-bild-block')!;
    expect(figur.classList.contains('ProseMirror-selectednode')).toBe(true);
    knopf(figur, 'Rechts').click();
    expect(markdown(ed)).toBe('![Foto](assets/b.png "align=right")');
    expect(knopf(figur, 'Rechts').classList.contains('aktiv')).toBe(true);
    knopf(figur, 'Mitte').click();
    expect(markdown(ed)).toBe('![Foto](assets/b.png)');
  });

  test('Alt-Text und Bildunterschrift über das Eingabefeld', () => {
    const ed = laden('![Alt](b.png)');
    ed.commands.setNodeSelection(0);
    const figur = ed.view.dom.querySelector('figure')!;
    knopf(figur, 'Alt-Text').click();
    const feld = figur.querySelector('textarea')!;
    feld.value = 'Neue Beschreibung';
    feld.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    knopf(figur, 'Bildunterschrift').click();
    const zeile = figur.querySelector<HTMLInputElement>('.kt-medien-eingabe input')!;
    zeile.value = 'Unter dem Bild';
    zeile.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(markdown(ed)).toBe('![Neue Beschreibung](b.png "caption=Unter dem Bild")');
    expect(figur.querySelector('figcaption')!.textContent).toBe('Unter dem Bild');
  });

  test('Escape bricht die Eingabe ohne Änderung ab', () => {
    const ed = laden('![Alt](b.png)');
    ed.commands.setNodeSelection(0);
    const figur = ed.view.dom.querySelector('figure')!;
    knopf(figur, 'Bildunterschrift').click();
    const zeile = figur.querySelector<HTMLInputElement>('.kt-medien-eingabe input')!;
    zeile.value = 'verworfen';
    zeile.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(figur.querySelector('.kt-medien-eingabe')).toBeNull();
    expect(markdown(ed)).toBe('![Alt](b.png)');
  });

  test('fehlende Datei zeigt einen ruhigen Hinweis', async () => {
    const kontext = kontextAttrappe();
    kontext.anzeigeUrl = async () => null;
    const ed = laden('![x](assets/weg.png)', kontext);
    await warten();
    const hinweis = ed.view.dom.querySelector<HTMLElement>('.kt-medium-fehlt')!;
    expect(hinweis.hidden).toBe(false);
    expect(hinweis.textContent).toContain('assets/weg.png');
  });

  test('Skizze bietet Bearbeiten statt Ersetzen', () => {
    const ed = laden('![Skizze](assets/s.excalidraw.svg)');
    const figur = ed.view.dom.querySelector('figure')!;
    expect(knopf(figur, 'Bearbeiten').hidden).toBe(false);
    expect(knopf(figur, 'Ersetzen').hidden).toBe(true);
  });

  test('Löschen entfernt den Knoten', () => {
    const ed = laden('![x](b.png)\n\nText');
    ed.commands.setNodeSelection(0);
    knopf(ed.view.dom, 'Löschen').click();
    expect(markdown(ed)).toBe('Text');
  });
});

describe('Anhang', () => {
  test('Karte mit Name, Größe und Symbol nach Dateityp', () => {
    const ed = laden('Text');
    ed.commands.setContent({ type: 'doc', content: [{ type: 'anhang', attrs: { href: 'assets/d.zip', name: 'd.zip', groesse: 2048 } }] });
    const karte = ed.view.dom.querySelector('.kt-anhang-karte')!;
    expect(karte.querySelector('.kt-anhang-name')!.textContent).toBe('d.zip');
    expect(karte.querySelector('.kt-anhang-groesse')!.textContent).toBe('2,00 KB');
    expect(karte.querySelector('i.fa-file-zipper')).not.toBeNull();
    expect(knopf(karte, 'Als PDF zeigen').hidden).toBe(true);
  });

  test('PDF-Anhang wird zum PDF im Text und zurück', async () => {
    const ed = laden('[plan.pdf](assets/plan.pdf "anhang")');
    knopf(ed.view.dom, 'Als PDF zeigen').click();
    expect(markdown(ed)).toBe('![plan.pdf](assets/plan.pdf)');
    await warten();
    expect(ed.view.dom.querySelector('iframe.kt-pdf-anzeige')?.getAttribute('src')).toBe('blob:test/assets/plan.pdf');
    knopf(ed.view.dom, 'Als Datei zeigen').click();
    expect(markdown(ed)).toBe('[plan.pdf](assets/plan.pdf "anhang")');
  });
});

describe('Einbettung', () => {
  test('iframe mit sandbox, Referrer-Regel und datenschutzfreundlicher Adresse', async () => {
    const ed = laden('[Video](https://www.youtube.com/watch?v=dQw4w9WgXcQ "embed; height=300")');
    await warten();
    const rahmen = ed.view.dom.querySelector<HTMLIFrameElement>('iframe.kt-einbettung-anzeige')!;
    expect(rahmen.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(rahmen.getAttribute('sandbox')).toContain('allow-scripts');
    expect(rahmen.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin');
    expect(ed.view.dom.querySelector<HTMLElement>('.kt-medium-flaeche')!.style.height).toBe('300px');
    expect(ed.view.dom.querySelector('.kt-medium-kopf-text')!.textContent).toBe('Video · youtube.com');
  });

  test('ohne Netz ein Platzhalter mit Link', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const ed = laden('[Video](https://vimeo.com/76979871 "embed")');
    await warten();
    expect(ed.view.dom.querySelector('iframe')).toBeNull();
    const hinweis = ed.view.dom.querySelector('.kt-medium-fehlt')!;
    expect(hinweis.textContent).toContain('Geht nur mit Netz');
    expect(hinweis.querySelector('a')!.getAttribute('href')).toBe('https://vimeo.com/76979871');
  });

  test('Karte ohne Sync-Dienst: kein Rahmen, ein Hinweis mit Link', async () => {
    const ed = laden('[Karte](https://www.openstreetmap.org/#map=12/48.1/11.5 "embed")');
    await warten();
    expect(ed.view.dom.querySelector('iframe')).toBeNull();
    const hinweis = ed.view.dom.querySelector('.kt-medium-fehlt')!;
    expect(hinweis.textContent).toContain('Sync-Dienst');
    expect(hinweis.querySelector('a')!.getAttribute('href')).toBe('https://www.openstreetmap.org/#map=12/48.1/11.5');
  });

  test('Links in den Hinweisen öffnen nur über die Prüfung der Schemata, nie selbst', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const geoeffnet: string[] = [];
    const kontext = { ...kontextAttrappe(), linkOeffnen: (href: string) => void geoeffnet.push(href) };
    const video = 'https://vimeo.com/76979871';
    const karte = 'https://www.openstreetmap.org/#map=12/48.1/11.5';
    const ed = laden(`[Video](${video} "embed")\n\n[Karte](${karte} "embed")`, kontext);
    await warten();
    const links = [...ed.view.dom.querySelectorAll<HTMLAnchorElement>('.kt-medium-fehlt a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual([video, karte]);
    for (const link of links) {
      expect(link.hasAttribute('target')).toBe(false);
      for (const ereignis of [new MouseEvent('click', { bubbles: true, cancelable: true }), new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 })]) {
        link.dispatchEvent(ereignis);
        expect(ereignis.defaultPrevented).toBe(true);
      }
    }
    expect(geoeffnet).toEqual([video, video, karte, karte]);
  });

  test('leere Einbettung zeigt das Adressfeld und übernimmt eine Adresse', async () => {
    const kontext = kontextAttrappe();
    const ed = laden('x', kontext);
    ed.commands.setContent({ type: 'doc', content: [{ type: 'einbettung' }] });
    await warten();
    const feld = ed.view.dom.querySelector<HTMLInputElement>('.kt-einbettung-formular input')!;
    feld.value = 'ftp://falsch';
    feld.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(kontext.meldungen.at(-1)?.art).toBe('fehler');
    feld.value = 'https://vimeo.com/76979871';
    feld.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(markdown(ed)).toBe('[Video](https://vimeo.com/76979871 "embed")');
    await warten();
    expect(ed.view.dom.querySelector('iframe')?.getAttribute('src')).toBe('https://player.vimeo.com/video/76979871?dnt=1');
  });

  test('als Link zeigen', () => {
    const ed = laden('[Video](https://vimeo.com/1 "embed")');
    knopf(ed.view.dom, 'Als Link zeigen').click();
    expect(markdown(ed)).toBe('[Video](https://vimeo.com/1)');
  });
});

describe('Status', () => {
  test('Auswählen öffnet Text und Farbe', () => {
    const ed = laden('A **ALT**<!-- kt:status grau --> B');
    const pos = 3;
    expect(ed.state.doc.nodeAt(pos)?.type.name).toBe('status');
    ed.commands.setNodeSelection(pos);
    const feld = document.querySelector<HTMLInputElement>('body > .kt-status-feld input')!;
    feld.value = 'FERTIG';
    feld.dispatchEvent(new Event('input', { bubbles: true }));
    // Das Feld schwebt am Seitenkörper, nicht in der Zeile.
    const schwebt = document.querySelector<HTMLElement>('body > .kt-status-feld')!;
    knopf(schwebt, 'Grün').click();
    expect(markdown(ed)).toBe('A **FERTIG**<!-- kt:status gruen --> B');
    expect(knopf(schwebt, 'Grün').classList.contains('aktiv')).toBe(true);
  });
});

describe('Spalten', () => {
  const DREI = '::::spalten mitte-breit\n\n:::spalte\n\na\n\n:::\n\n:::spalte\n\nb\n\n:::\n\n:::spalte\n\nc\n\n:::\n\n::::';

  test('Raster nach Layout', () => {
    const ed = laden(DREI);
    const raster = ed.view.dom.querySelector<HTMLElement>('div.kt-spalten')!;
    expect(raster.style.getPropertyValue('--kt-spalten-raster')).toBe('minmax(0, 1fr) minmax(0, 2fr) minmax(0, 1fr)');
  });

  test('weniger Spalten führen den Inhalt zusammen, Layout fällt auf gleich', () => {
    const ed = laden(DREI);
    knopf(ed.view.dom, '2 Spalten').click();
    expect(markdown(ed)).toBe('::::spalten gleich\n\n:::spalte\n\na\n\n:::\n\n:::spalte\n\nb\n\nc\n\n:::\n\n::::');
  });

  test('mehr Spalten hängen leere an, Layout wählbar', () => {
    const ed = laden(DREI);
    knopf(ed.view.dom, '4 Spalten').click();
    expect(ed.state.doc.firstChild?.childCount).toBe(4);
    knopf(ed.view.dom, 'Links schmal').click();
    expect(ed.state.doc.firstChild?.attrs.layout).toBe('links-schmal');
  });

  test('Leiste nur mit Schreibmarke in den Spalten', () => {
    const ed = laden(`${DREI}\n\nDanach`);
    const block = ed.view.dom.querySelector('.kt-spalten-block')!;
    ed.commands.setTextSelection(4);
    expect(block.classList.contains('kt-aktiv')).toBe(true);
    ed.commands.setTextSelection(ed.state.doc.content.size - 2);
    expect(block.classList.contains('kt-aktiv')).toBe(false);
  });
});
