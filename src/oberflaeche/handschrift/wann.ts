/**
 * Zeitangabe auf einer Kachel des Bereichs Handschrift (wie im Entwurf): "heute 10:24", "gestern", in diesem Jahr
 * Wochentag und Tag ("Fr 27.11."), sonst das Datum mit Jahr. Reine Funktion; `jetzt` für Tests.
 */
import { T } from '../../texte/huelle';
import { sprache } from '../../sprachen/sprachen';

const TAG_MS = 24 * 60 * 60 * 1000;

function tagesbeginn(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function wannText(ms: number | undefined, jetzt: number = Date.now()): string {
  if (ms === undefined || !Number.isFinite(ms) || ms <= 0) return '';
  const d = new Date(ms);
  const heute = tagesbeginn(new Date(jetzt));
  const tag = tagesbeginn(d);
  if (tag === heute) return T.handschrift.heute(d.toLocaleTimeString(sprache(), { hour: '2-digit', minute: '2-digit' }));
  if (tag === heute - TAG_MS || (tag < heute && heute - tag < TAG_MS * 1.5)) return T.handschrift.gestern;
  if (d.getFullYear() === new Date(jetzt).getFullYear()) {
    const wochentag = d.toLocaleDateString(sprache(), { weekday: 'short' }).replace('.', '');
    return `${wochentag} ${d.toLocaleDateString(sprache(), { day: '2-digit', month: '2-digit' })}`;
  }
  return d.toLocaleDateString(sprache(), { day: '2-digit', month: '2-digit', year: 'numeric' });
}
