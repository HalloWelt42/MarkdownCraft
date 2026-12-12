/**
 * Adresse der mitgelieferten Zeichnungs-Anwendung in der App. Sie liegt als Ressource im Paket und kommt über das
 * eigene Schema `zeichnung` (`src-tauri/src/zeichnung.rs`): feste Adresse, eigener Ursprung ohne Befehle der App,
 * eigene Sicherheitsregeln. Unter macOS und Linux `zeichnung://localhost/`, unter Windows `http://zeichnung.localhost/`;
 * die Form bestimmt Tauri (`convertFileSrc`). Im Browser liefert die Auslieferung sie neben der App, hier gibt es dann
 * keine eigene Adresse.
 */
import { convertFileSrc } from '@tauri-apps/api/core';
import { ermittleUmgebung, type Umgebung } from '../../ablage/index';

/** Schema der Rust-Seite (`zeichnung::SCHEMA`). */
export const ZEICHNUNG_SCHEMA = 'zeichnung';

/** Adresse des Ordners der Anwendung in der App (mit Schrägstrich am Ende), sonst null. */
export function mitgelieferteZeichnung(umgebung: Umgebung = ermittleUmgebung(), umwandeln: typeof convertFileSrc = convertFileSrc): string | null {
  if (umgebung !== 'tauri') return null;
  const adresse = umwandeln('', ZEICHNUNG_SCHEMA);
  return adresse.endsWith('/') ? adresse : `${adresse}/`;
}
