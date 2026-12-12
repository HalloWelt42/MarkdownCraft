/** Abbau aller Ansichten, Teil 1 von 4; Prüfung und Wege in abbau-ansichten-hilfe.ts. */
import { vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
vi.mock('../src/integration/mermaid/zeichnen', () => ({
  diagrammZeichnen: async () => ({ art: 'grafik', svg: '<svg viewBox="0 0 100 50"><g></g></svg>' }),
}));
vi.mock('../src/integration/formel/werkstatt/mathlive', async () => {
  const { attrappenFeld } = await import('./formel-werkstatt-attrappe');
  return { mathliveFeld: async (_wirt: HTMLElement, optionen: Parameters<typeof attrappenFeld>[0]) => attrappenFeld(optionen) };
});
import { abbauPruefen } from './abbau-ansichten-hilfe';

abbauPruefen(1, 4);
