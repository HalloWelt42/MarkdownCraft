/**
 * Sagt der Vertonung, in welchen Seiten eine Tonnotiz steht, damit das vor dem Löschen zu sehen ist. Nur für
 * zentrale Bereiche: Eine Seite, die nur dieses Gerät kennt, hilft anderswo niemandem. Geändert wird immer nur die Angabe
 * der betroffenen Seite; ein Fehler hält nichts auf, das nächste Speichern holt es nach.
 */
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { ereignisse, type Umzug } from '../../kern/ereignisse';
import type { RelPfad } from '../../ablage/schnittstelle';
import { dateiName } from '../../kern/pfade';
import { tonnotizenImText, type TonVerwendung, type Tonnotiz } from '../../tonnotizen/modell';
import { seitenAdresse } from '../dienste/adresse.svelte';
import { betrifft, pfadNachUmzuegen } from '../logik/pfade';
import { sitzung } from '../zustand/sitzung.svelte';
import { tondienst, type SeitenAngabe } from './dienst';
import { tonnotizen } from './notizen.svelte';

const SEITE = 'seite:';
const SCHUB = 200;

/** Kennungen, die zuletzt in einer Seite standen: daran zeigt sich, was herausgenommen wurde. */
const zuletzt = new Map<string, Set<string>>();
/** Was zuletzt gemeldet wurde: Dieselbe Seite meldet sich nicht bei jedem Speichern neu. */
const gemeldet = new Map<string, string>();
let kette: Promise<void> = Promise.resolve();

function wurzel(): string | null {
  const bereich = arbeitsbereich.zustand.bereich;
  return bereich?.art === 'zentral' && sitzung.speicher ? `${SEITE}${sitzung.speicher}/${bereich.id}/` : null;
}

const eigene = (v: TonVerwendung[]): SeitenAngabe[] => v.filter((x) => x.kennung.startsWith(SEITE)).map(({ kennung, titel, adresse }) => ({ kennung, titel, adresse }));
const angabe = (basis: string, pfad: RelPfad): SeitenAngabe => ({ kennung: basis + pfad, titel: arbeitsbereich.knoten(pfad)?.titel ?? dateiName(pfad), adresse: seitenAdresse(pfad) });

function einreihen(arbeit: () => Promise<void>): void {
  kette = kette.then(arbeit).catch(() => undefined);
}

/**
 * Der Block hat eine Notiz geladen: Sie steht in der offenen Seite. Weiß die Vertonung das noch nicht (die Meldung ging
 * beim Neuladen verloren), erfährt sie es jetzt.
 */
export function gesehen(notiz: Tonnotiz): void {
  const basis = wurzel();
  const pfad = dokumente.zustand.aktuell?.pfad;
  if (!basis || !pfad || sitzung.sonderansicht) return;
  const da = zuletzt.get(basis + pfad) ?? new Set();
  da.add(notiz.id);
  zuletzt.set(basis + pfad, da);
  if (!notiz.verwendet.some((v) => v.kennung === basis + pfad)) einreihen(() => setzen(notiz, basis + pfad, angabe(basis, pfad)));
}

async function setzen(notiz: Tonnotiz, kennung: string, neu: SeitenAngabe | null): Promise<void> {
  const alt = eigene(notiz.verwendet);
  const vorher = alt.find((s) => s.kennung === kennung);
  if (neu ? vorher?.kennung === neu.kennung && vorher.titel === neu.titel && vorher.adresse === neu.adresse : !vorher) return;
  const andere = alt.filter((s) => s.kennung !== kennung && s.kennung !== neu?.kennung);
  await tondienst.verwendungSetzen(notiz.id, neu ? [...andere, neu] : andere);
}

/** Eine Seite steht mit diesem Text in der Ablage: gespeichert oder eben mit Inhalt angelegt. */
export function seiteGemeldet(pfad: RelPfad, text: string): void {
  const basis = wurzel();
  if (!basis || !tonnotizen.bereit()) return;
  const kennung = basis + pfad;
  const jetzt = new Set(tonnotizenImText(text));
  const vorher = zuletzt.get(kennung) ?? new Set<string>();
  if (!jetzt.size && !vorher.size) return;
  const seite = angabe(basis, pfad);
  const zeichen = [seite.titel, ...[...jetzt].sort()].join('|');
  if (gemeldet.get(kennung) === zeichen) return;
  einreihen(async () => {
    for (const id of new Set([...vorher, ...jetzt])) {
      try {
        await setzen((await tondienst.notiz(id)).notiz, kennung, jetzt.has(id) ? seite : null);
      } catch {
        // Notiz gelöscht oder nicht erreichbar.
      }
    }
    zuletzt.set(kennung, jetzt);
    gemeldet.set(kennung, zeichen);
  });
}

/** Alle Notizen, die eine dieser Seiten nennen, mit der neuen Angabe versehen. */
function nachziehen(neu: (pfad: RelPfad) => RelPfad | null): void {
  const basis = wurzel();
  if (!basis || !tonnotizen.bereit()) return;
  einreihen(async () => {
    for (let ab = 0, gesamt = 1; ab < gesamt; ab += SCHUB) {
      const l = await tondienst.liste({ ab, anzahl: SCHUB });
      gesamt = l.gesamt;
      for (const notiz of l.eintraege) {
        const alt = eigene(notiz.verwendet);
        const seiten = alt.flatMap((s) => {
          if (!s.kennung.startsWith(basis)) return [s];
          const pfad = s.kennung.slice(basis.length);
          const ziel = neu(pfad);
          return ziel === null ? [] : ziel === pfad ? [s] : [angabe(basis, ziel)];
        });
        if (seiten.length !== alt.length || seiten.some((s, i) => s !== alt[i])) await tondienst.verwendungSetzen(notiz.id, seiten);
      }
    }
  });
}

export function verwendungAnbinden(): () => void {
  const ab = [
    ereignisse.an('gespeichert', ({ pfad, text }) => seiteGemeldet(pfad, text)),
    ereignisse.an('verschoben', ({ umzuege }: { umzuege: Umzug[] }) => nachziehen((pfad) => pfadNachUmzuegen(pfad, umzuege))),
    ereignisse.an('entfernt', ({ pfade }) => nachziehen((pfad) => (pfade.some((p) => betrifft(pfad, p)) ? null : pfad))),
  ];
  return () => ab.forEach((f) => f());
}
