/** Kombinationen im Editor, Teil 5; Prüfung in kombinationen-editor-pruefung.ts, Teile in kombinationen-auswahl.ts. */
import { vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { kombinationenImEditor } from './kombinationen-editor-pruefung';

kombinationenImEditor(5);
