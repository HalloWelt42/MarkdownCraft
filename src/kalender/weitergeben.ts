/**
 * Weitergeben und Hereinholen von Einträgen des Notizkalenders, ohne DOM:
 *
 * - `ferienEintragen` setzt die Schulferien als ganztägige Einträge (Herkunft "ferien"); frühere Ferien ersetzt es,
 *   alles andere bleibt.
 * - `termineAlsIcs` schreibt die getippten Einträge als Kalenderdatei (iCalendar, RFC 5545), damit Telefon und andere
 *   Kalender sie übernehmen. Zeiten sind Ortszeit ohne Zone, wie im Kalender selbst; Geburtstage wiederholen sich jährlich.
 */
import { neueEintragsKennung, type Eintrag, type KalenderAngaben } from './angaben';
import { plus, type Tag } from './datum';

export interface Ferienzeit {
  name: string;
  von: Tag;
  bis: Tag;
}

/** Ersetzt die Schulferien des Kalenders durch `zeiten` (nur was in seinen Zeitraum fällt, ist Sache des Aufrufers). */
export function ferienEintragen(k: KalenderAngaben, zeiten: readonly Ferienzeit[], jetzt: number, kennung: () => string = neueEintragsKennung): KalenderAngaben {
  const eintraege: Record<string, Eintrag> = {};
  for (const [id, e] of Object.entries(k.eintraege)) if (e.herkunft !== 'ferien') eintraege[id] = e;
  for (const z of zeiten) {
    const e: Eintrag = { art: 'ganztag', tag: z.von, text: z.name, farbe: 'tuerkis', herkunft: 'ferien', geaendert: jetzt };
    if (z.bis !== z.von) e.bis = z.bis;
    eintraege[kennung()] = e;
  }
  return { ...k, eintraege };
}

// ---------- iCalendar ----------

const RRULE: Record<NonNullable<Eintrag['wiederholung']>, string> = { woche: 'WEEKLY', monat: 'MONTHLY', jahr: 'YEARLY' };

/** Text nach RFC 5545 geschützt: Gegenschrägstrich, Komma, Semikolon, Zeilenumbruch. */
function geschuetzt(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Zeilen über 75 Bytes gefaltet (Fortsetzung mit einem Leerzeichen), ohne ein Zeichen zu teilen. */
function gefaltet(zeile: string): string {
  const kodierer = new TextEncoder();
  const teile: string[] = [];
  let teil = '';
  for (const zeichen of zeile) {
    const grenze = teile.length ? 74 : 75;
    if (kodierer.encode(teil + zeichen).length > grenze) {
      teile.push(teil);
      teil = zeichen;
    } else teil += zeichen;
  }
  teile.push(teil);
  return teile.join('\r\n ');
}

const datum = (t: Tag) => t.replace(/-/g, '');
const zeit = (t: Tag, hm: string) => `${datum(t)}T${hm.replace(':', '')}00`;

function stempel(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** Ein Eintrag als VEVENT oder VTODO; Sticker gehen nicht mit (sie sind nur ein Bild am Tag). */
function block(id: string, e: Eintrag, kennung: string, jetzt: number): string[] | null {
  if (e.art === 'sticker') return null;
  const kopf = [`UID:${id}@${kennung}`, `DTSTAMP:${stempel(jetzt)}`, `SUMMARY:${geschuetzt(e.text)}`];
  const wiederholung = e.art === 'geburtstag' ? 'jahr' : e.wiederholung;
  const regel = wiederholung ? [`RRULE:FREQ=${RRULE[wiederholung]}`] : [];
  if (e.art === 'aufgabe') {
    return ['BEGIN:VTODO', ...kopf, `DUE;VALUE=DATE:${datum(e.tag)}`, `STATUS:${e.erledigt ? 'COMPLETED' : 'NEEDS-ACTION'}`, ...regel, 'END:VTODO'];
  }
  if (e.art === 'termin' && e.von) {
    const ende = e.ende && e.ende > e.von ? e.ende : null;
    return ['BEGIN:VEVENT', ...kopf, `DTSTART:${zeit(e.tag, e.von)}`, ...(ende ? [`DTEND:${zeit(e.tag, ende)}`] : []), ...regel, 'END:VEVENT'];
  }
  // Ganztägig, Geburtstag und Termin ohne Zeit: DTEND ist der Tag nach dem letzten.
  const bis = e.art === 'ganztag' && e.bis && !wiederholung ? e.bis : e.tag;
  return ['BEGIN:VEVENT', ...kopf, `DTSTART;VALUE=DATE:${datum(e.tag)}`, `DTEND;VALUE=DATE:${datum(plus(bis, 1))}`, ...regel, 'END:VEVENT'];
}

/** Kalenderdatei mit den getippten Einträgen (ohne Schulferien); `kennung` macht die UIDs eindeutig, etwa der Ordner. */
export function termineAlsIcs(k: KalenderAngaben, name: string, kennung: string, jetzt: number): { text: string; anzahl: number } {
  const bloecke: string[][] = [];
  for (const [id, e] of Object.entries(k.eintraege).sort(([, a], [, b]) => a.tag.localeCompare(b.tag))) {
    if (e.herkunft === 'ferien') continue;
    const b = block(id, e, kennung, jetzt);
    if (b) bloecke.push(b);
  }
  const zeilen = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MarkdownCraft//Notizkalender//DE', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${geschuetzt(name)}`, ...bloecke.flat(), 'END:VCALENDAR'];
  return { text: `${zeilen.map(gefaltet).join('\r\n')}\r\n`, anzahl: bloecke.length };
}
