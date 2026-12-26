/**
 * Verweise auf Papier und im PDF: Ziele in derselben Seite werden Sprünge (`#anker`), externe Adressen bleiben,
 * alles andere (Seiten im Bereich, fehlende Ziele) wird lesbarer Text. Nie eine Adresse des Editors mit Host und
 * Port. Gemeinsam für Drucken und PDF-Export.
 */
import { dokumente } from '../../kern/dokument.svelte';
import { zielAufloesen } from '../../kern/links';
import { ankerAusText } from '../../markdown/anker';
import type { VerweisZiel } from '../../pdf/aufbereiten/arbeit';
import { zielAufloesen as wikiZielAufloesen } from '../dienste/begriffe.svelte';

function entschluesselt(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function sprung(anker: string | undefined): VerweisZiel {
  return anker ? `#${ankerAusText(entschluesselt(anker))}` : null;
}

/** Ziel eines Verweises der offenen Seite; `wiki` sagt, ob er als `[[...]]` in der Datei stand. */
export function verweisImDruck(href: string, wiki: boolean): VerweisZiel {
  const seite = dokumente.zustand.aktuell?.pfad;
  if (wiki) {
    if (href.startsWith('#')) return sprung(href.slice(1));
    const ziel = wikiZielAufloesen(entschluesselt(href), seite);
    if (ziel.art === 'extern') return ziel.adresse;
    return ziel.art === 'seite' && ziel.pfad === seite ? sprung(ziel.anker) : null;
  }
  if (/^(https?|mailto|tel):/i.test(href)) return href;
  if (href.startsWith('#')) return href;
  const direkt = seite ? zielAufloesen(seite, href) : null;
  return direkt && direkt.pfad === seite ? sprung(direkt.anker) : null;
}
