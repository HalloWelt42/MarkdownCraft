/**
 * Konfiguration, die MarkdownCraft der Zeichnungs-Anwendung über die `configure`-Aktion des Einbettungsprotokolls
 * mitgibt (Adresse mit `configure=1`: die Anwendung meldet `configure`, wartet auf diese Antwort und startet erst
 * dann). Einzige Stelle für Anpassungen an der Oberfläche der Anwendung; ihre Dateien unter `vendor/` bleiben
 * unverändert, Lizenz und Hinweise (`vendor/zeichnung/LICENSE`) ebenso.
 */

/**
 * Stilregeln, die die Anwendung selbst in ihre Seite einhängt (Schlüssel `css` der Konfiguration).
 * Die Leiste der Seitenreiter endet mit einem Verweis auf das Quelltext-Archiv der Anwendung (Markenzeichen eines
 * fremden Anbieters, Ziel außerhalb der App); er öffnet nur eine fremde Seite und fehlt in der Einbettung.
 */
export const ZEICHNUNG_STIL = '.geTabContainer > a[href^="https://github.com/"] { display: none !important; }';

/** Inhalt der Antwort `{ action: 'configure', config }`. */
export interface ZeichnungsKonfiguration {
  css: string;
}

export const ZEICHNUNG_KONFIGURATION: ZeichnungsKonfiguration = { css: ZEICHNUNG_STIL };
