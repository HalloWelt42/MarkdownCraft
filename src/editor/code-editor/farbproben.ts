/**
 * Kleine Farbprobe vor jeder Farbe im Code (#3366cc, rgb(...), hsl(...)), in SVG wie in Diagrammen aus Text.
 * Nur Anzeige: Die Probe steht nicht im Text.
 */
import { Decoration, EditorView, MatchDecorator, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';

const FARBE = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|\b(?:rgba?|hsla?)\([^)\n]{1,60}\)/g;

export function farbprobe(farbe: string): HTMLElement {
  const probe = document.createElement('span');
  probe.className = 'kt-code-farbprobe';
  probe.setAttribute('aria-hidden', 'true');
  probe.style.backgroundColor = farbe;
  return probe;
}

class Farbprobe extends WidgetType {
  constructor(private readonly farbe: string) {
    super();
  }

  eq(andere: Farbprobe): boolean {
    return andere.farbe === this.farbe;
  }

  toDOM(): HTMLElement {
    return farbprobe(this.farbe);
  }

  ignoreEvent(): boolean {
    return false;
  }
}

// Die Probe steht als Punkt vor dem Treffer; über den ganzen Treffer gelegt würde sie die Farbe im Text ersetzen.
const sucher = new MatchDecorator({
  regexp: FARBE,
  decorate: (hinzu, von, _bis, treffer) => hinzu(von, von, Decoration.widget({ widget: new Farbprobe(treffer[0]), side: -1 })),
});

export const farbproben = ViewPlugin.fromClass(
  class {
    proben: DecorationSet;

    constructor(view: EditorView) {
      this.proben = sucher.createDeco(view);
    }

    update(u: ViewUpdate): void {
      this.proben = sucher.updateDeco(u, this.proben);
    }
  },
  { decorations: (p) => p.proben },
);
