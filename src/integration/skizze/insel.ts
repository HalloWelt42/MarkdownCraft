/**
 * Skizzen-Insel: der Skizzen-Editor als React-18-Insel in einem beliebigen Element.
 * React, der Editor und sein CSS werden erst beim ersten Öffnen geladen (eigener Bündelteil), nichts davon
 * liegt im Hauptbündel. Gespeichert wird eine SVG mit eingebetteter Szene: jedes Programm zeigt sie als Bild,
 * MarkdownCraft liest die Szene beim nächsten Öffnen wieder ein.
 */
import type { ExcalidrawImperativeAPI, ExcalidrawInitialDataState } from '@excalidraw/excalidraw/types';
import { schriftBasis } from './schriftpfad';
import { sprache } from '../../sprachen/sprachen';

declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string | string[];
  }
}

export interface InselAngaben {
  /** Vorhandene Skizze (SVG mit eingebetteter Szene) oder null für eine leere. */
  szene: Blob | null;
  dunkel: boolean;
  /** Wird bei der ersten echten Änderung gerufen. */
  beiAenderung?: () => void;
}

export interface SkizzenInsel {
  /** Szene als SVG-Text mit eingebetteter Szene. */
  alsSvg(): Promise<string>;
  geaendert(): boolean;
  schliessen(): void;
}

export const SKIZZE_MIME = 'image/svg+xml';

async function bibliothekenLaden() {
  window.EXCALIDRAW_ASSET_PATH = schriftBasis();
  const [react, reactDom, excalidraw] = await Promise.all([
    import('react'),
    import('react-dom/client'),
    import('@excalidraw/excalidraw'),
    import('@excalidraw/excalidraw/index.css'),
  ]);
  return { react, reactDom, excalidraw };
}

type Bibliotheken = Awaited<ReturnType<typeof bibliothekenLaden>>;

async function anfangsDaten(excalidraw: Bibliotheken['excalidraw'], szene: Blob | null): Promise<ExcalidrawInitialDataState | null> {
  if (!szene) return null;
  const daten = await excalidraw.loadFromBlob(szene, null, null);
  return {
    elements: daten.elements,
    appState: { viewBackgroundColor: daten.appState.viewBackgroundColor },
    files: daten.files,
    scrollToContent: true,
  };
}

/**
 * Setzt den Editor in `ziel` ein. Wirft, wenn die vorhandene Skizze nicht lesbar ist; der Aufrufer meldet das.
 */
export async function skizzeEinsetzen(ziel: HTMLElement, angaben: InselAngaben): Promise<SkizzenInsel> {
  const { react, reactDom, excalidraw } = await bibliothekenLaden();
  const anfang = await anfangsDaten(excalidraw, angaben.szene);
  const wurzel = reactDom.createRoot(ziel);
  let schnittstelle: ExcalidrawImperativeAPI | null = null;
  let startStand: number | null = null;
  let geaendert = false;

  wurzel.render(
    react.createElement(excalidraw.Excalidraw, {
      initialData: anfang,
      theme: angaben.dunkel ? 'dark' : 'light',
      langCode: sprache() === 'de' ? 'de-DE' : 'en',
      excalidrawAPI: (api: ExcalidrawImperativeAPI) => {
        schnittstelle = api;
      },
      onChange: (elemente) => {
        const stand = excalidraw.hashElementsVersion(elemente);
        if (startStand === null) {
          startStand = stand;
        } else if (!geaendert && stand !== startStand) {
          geaendert = true;
          angaben.beiAenderung?.();
        }
      },
      UIOptions: { canvasActions: { loadScene: false, saveToActiveFile: false, export: false, saveAsImage: false } },
    }),
  );

  return {
    async alsSvg() {
      const api = schnittstelle;
      if (!api) throw new Error('Skizzen-Editor ist noch nicht bereit');
      const svg = await excalidraw.exportToSvg({
        elements: api.getSceneElements(),
        appState: { ...api.getAppState(), exportEmbedScene: true, exportWithDarkMode: false, exportBackground: true },
        files: api.getFiles(),
      });
      return new XMLSerializer().serializeToString(svg);
    },
    geaendert: () => geaendert,
    schliessen: () => wurzel.unmount(),
  };
}
