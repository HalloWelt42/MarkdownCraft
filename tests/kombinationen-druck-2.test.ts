/** Kombinationen im Druck und im PDF, Teil 2; Prüfung in kombinationen-druck-pruefung.ts, Teile in kombinationen-auswahl.ts. */
import { vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { kombinationenImDruck } from './kombinationen-druck-pruefung';

kombinationenImDruck(2);
