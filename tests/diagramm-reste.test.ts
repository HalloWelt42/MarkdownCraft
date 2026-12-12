/**
 * Diagramme mit Fehlern: Mermaid zeichnet in ein Hilfselement im body. Ohne Vorgabe zeichnet es bei einem
 * Fehler stattdessen sein eigenes Fehlerbild hinein und lässt es dort stehen, mit fortlaufender Kennung also bei jedem
 * Zeichnen eines mehr: beim Öffnen jeder Seite mit einem fehlerhaften Diagramm und nach jeder Tipppause im Quelltext
 * (`TIPP_PAUSE_MS`), solange es fehlerhaft ist. Die App zeigt ihren eigenen Hinweis; von Mermaid darf nichts im Dokument
 * bleiben.
 */
import { describe, expect, it } from 'vitest';
import { diagrammZeichnen } from '../src/integration/mermaid/zeichnen';

const reste = () => document.body.querySelectorAll('[id^="dkt-diagramm-"], [id^="kt-diagramm-"]').length;

describe('Diagramme mit Fehlern lassen nichts im Dokument', () => {
  it('Fehler im Quelltext: Befund mit Zeile, kein Rest', async () => {
    const ergebnis = await diagrammZeichnen('flowchart LR\n  A --> B\n  B -->', { dunkel: false });
    expect(ergebnis).toMatchObject({ art: 'fehler', unbekannteArt: false });
    expect(reste()).toBe(0);
  }, 60000);

  it('unbekannte Diagrammart: kein Rest', async () => {
    const ergebnis = await diagrammZeichnen('kein diagramm', { dunkel: false });
    expect(ergebnis).toMatchObject({ art: 'fehler', unbekannteArt: true });
    expect(reste()).toBe(0);
  }, 60000);

  it('viele Fehler nacheinander (Tippen in einem fehlerhaften Diagramm): kein Rest', async () => {
    for (const code of ['flowchart LR\n  A -', 'flowchart LR\n  A --', 'flowchart LR\n  A -->']) await diagrammZeichnen(code, { dunkel: false });
    expect(reste()).toBe(0);
  }, 60000);
});
