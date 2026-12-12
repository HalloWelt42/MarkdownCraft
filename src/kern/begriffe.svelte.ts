/**
 * Begriffe des offenen Arbeitsbereichs: ein Dienst nach `BegriffeDienst`, Teil des Arbeitsbereichs, weil
 * Auflösung, Umbenennen und Verwendungen dieselben Seiten und Titel brauchen. Umsetzung in `begriffe/dienst.svelte.ts`.
 */
import type { BegriffeDienst } from './vertrag';
import { arbeitsbereich } from './arbeitsbereich.svelte';

export const begriffe: BegriffeDienst = arbeitsbereich.begriffe;

export { BEGRIFFE_DATEI } from './begriffe/tabelle';
