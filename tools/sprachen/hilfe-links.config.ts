/**
 * Eigener Lauf zum Umschreiben der Wiki-Links der übersetzten Hilfe (tools/sprachen/hilfe-links.test.ts), aufgerufen
 * von `uebersetzen.py hilfe`: npx vitest run --config tools/sprachen/hilfe-links.config.ts
 */
import type { UserConfig } from 'vite';
import haupt from '../../vite.config';

const konfiguration: UserConfig = { ...haupt, test: { ...haupt.test, include: ['tools/sprachen/hilfe-links.test.ts'] } };
export default konfiguration;
