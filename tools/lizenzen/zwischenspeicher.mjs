/**
 * Zwischenspeicher des Lizenzwerkzeugs: alles, was es aus dem Netz holt (Repositorys, Pakete,
 * Listen), liegt hier und wird nur einmal geholt.
 */
import { join } from 'node:path';

export const ZWISCHENSPEICHER = join(import.meta.dirname, '../../node_modules/.cache/markdowncraft-lizenzen');
