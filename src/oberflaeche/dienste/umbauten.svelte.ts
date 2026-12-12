/**
 * Vorgemerkte Umbauten des offenen Bereichs in der Hülle: die Liste für Kopf und Dialog (reaktiv), die
 * Meldung mit Wahl, wenn der Speicher eine Handlung beim Nachholen nicht annimmt, und die Texte je Handlung, Zusammenstoß
 * und Wahl. Was eine Wahl bewirkt, regelt die Ablage (`ablage/zentral-umbauten.ts`); hier wird nur gezeigt und gewählt.
 */
import { untrack } from 'svelte';
import { umbauVon, type UmbauWahl, type WartenderUmbau } from '../../ablage/ausgang-anzeige';
import { istAnlegen } from '../../ablage/zentral-umbau';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dateiName, elternPfad, ohneEndung } from '../../kern/pfade';
import { T } from '../../texte/huelle';
import { ablageFehlerMeldung } from '../../texte/kern';
import { melden } from '../zustand/meldungen.svelte';

/** So lange steht die Meldung zu einem Zusammenstoß; die Liste im Kopf bleibt ohnehin. */
const MELDUNG_MS = 20_000;

class UmbauStand {
  liste = $state.raw<WartenderUmbau[]>([]);
  /** Eine Wahl läuft gerade (Tasten sperren, damit nichts doppelt geht). */
  waehlt = $state<string | null>(null);

  get zuKlaeren(): number {
    return this.liste.filter((u) => u.zusammenstoss).length;
  }
}

export const umbauStand = new UmbauStand();

function auffrischen(): void {
  umbauStand.liste = umbauVon(arbeitsbereich.zustand.bereich)?.umbauten() ?? [];
}

/** Einmal beim Start der Hülle; folgt dem offenen Bereich. Liefert das Abbauen. */
export function umbautenAnschliessen(): () => void {
  let abmelden: (() => void) | null = null;
  const wurzel = $effect.root(() => {
    $effect(() => {
      const bereich = arbeitsbereich.zustand.bereich;
      untrack(() => {
        abmelden?.();
        const u = umbauVon(bereich);
        abmelden =
          u?.beiUmbau((m) => {
            auffrischen();
            if (m.art === 'zusammenstoss') zusammenstossMelden(m.umbau);
          }) ?? null;
        auffrischen();
      });
    });
  });
  return () => {
    abmelden?.();
    wurzel();
  };
}

/**
 * Führt eine Wahl aus; scheitert sie (etwa ohne Netz), sagt eine Meldung, wo es weitergeht. `bereich` ist der Bereich
 * der Handlung (Vorgabe: der offene); die Meldung zu einem Zusammenstoß bindet ihn, damit die Wahl auch nach einem
 * Wechsel in einen anderen Bereich noch gilt.
 */
export async function waehlen(u: WartenderUmbau, wahl: UmbauWahl, bereich = umbauVon(arbeitsbereich.zustand.bereich)): Promise<void> {
  if (!bereich || umbauStand.waehlt) return;
  umbauStand.waehlt = u.vorgang.id;
  try {
    const r = await bereich.waehlen(u.vorgang.id, wahl);
    if (!r.ok) melden(T.umbau.nichtGewaehlt, 'fehler');
  } finally {
    umbauStand.waehlt = null;
    auffrischen();
  }
}

function zusammenstossMelden(u: WartenderUmbau): void {
  const bereich = umbauVon(arbeitsbereich.zustand.bereich);
  const aktionen = u.wahlen.map((w) => ({ titel: wahlTitel(u, w), ausfuehren: () => void waehlen(u, w, bereich) }));
  melden(zusammenstossText(u), 'info', aktionen, { dauer: MELDUNG_MS });
}

// ---- Texte ----

const name = (pfad: string) => ohneEndung(dateiName(pfad));

/** Was die Handlung ist ("Neue Seite "Einkauf"", ""Notiz" umbenennen in "Liste""). */
export function beschreibung(u: WartenderUmbau): string {
  const v = u.vorgang;
  const B = T.umbau.beschreibung;
  switch (v.art) {
    case 'umbenennen':
      return B.umbenennen(v.titel, v.ziel ?? '');
    case 'verschieben':
      return B.verschieben(v.titel, v.ziel ?? '');
    default:
      return B[v.art](v.titel);
  }
}

/** Was beim Nachholen passiert ist, in einem oder zwei Sätzen. */
export function zusammenstossText(u: WartenderUmbau): string {
  const z = u.zusammenstoss;
  if (!z) return '';
  const v = u.vorgang;
  const neuerName = () => {
    if (!z.vorschlag) return '';
    const D = T.umbau.deins;
    const wer = v.art in D ? D[v.art as keyof typeof D] : D.sonst;
    return ` ${T.umbau.neuerName(wer, name(z.vorschlag))}`;
  };
  switch (z.art) {
    case 'ziel_belegt':
      return T.umbau.zielBelegt(name(z.pfad)) + neuerName();
    case 'name_ungueltig':
      return T.umbau.nameUngueltig + neuerName();
    case 'quelle_weg': {
      const verbleib = z.verbleib;
      if (verbleib?.art === 'verschoben') {
        return elternPfad(verbleib.pfad) === elternPfad(z.pfad)
          ? T.umbau.umbenanntWoanders(v.titel, name(verbleib.pfad))
          : T.umbau.verschobenWoanders(v.titel, name(elternPfad(verbleib.pfad)));
      }
      const satz = verbleib?.art === 'papierkorb' ? T.umbau.imPapierkorb(v.titel) : T.umbau.weg(v.titel);
      return v.art === 'papierkorb' ? satz : `${satz} ${T.umbau.bleibtNeu}`;
    }
    case 'geaendert':
      return T.umbau.geaendert(v.titel);
    case 'abgelehnt':
      return ablageFehlerMeldung({ art: z.fehler ?? 'unbekannt', angaben: z.angaben });
  }
}

/** Beschriftung einer Wahl, passend zur Handlung. */
export function wahlTitel(u: WartenderUmbau, wahl: UmbauWahl): string {
  const W = T.umbau.wahl;
  const art = u.vorgang.art;
  switch (wahl) {
    case 'neuer_name':
      return istAnlegen(art) || art === 'kopieren' ? W.neuerNameAnlegen : W.neuerName;
    case 'zusammenfuehren':
      return W.zusammenfuehren;
    case 'trotzdem':
      return art === 'umbenennen' ? W.trotzdemUmbenennen : art === 'kopieren' ? W.trotzdemKopieren : art === 'papierkorb' ? W.trotzdemPapierkorb : W.trotzdemVerschieben;
    case 'behalten':
      return W.behalten;
    case 'verwerfen':
      return W.verwerfen;
    case 'wiederholen':
      return W.wiederholen;
  }
}

/** Was eine Wahl bewirkt (Hinweis an der Taste). */
export function wahlFolge(u: WartenderUmbau, wahl: UmbauWahl): string {
  const F = T.umbau.folge;
  switch (wahl) {
    case 'neuer_name':
      return F.neuerName;
    case 'zusammenfuehren':
      return F.zusammenfuehren;
    case 'trotzdem':
      return u.vorgang.art === 'papierkorb' ? F.trotzdemPapierkorb : F.trotzdem;
    case 'behalten':
      return F.behalten;
    case 'verwerfen':
      return F.verwerfen;
    case 'wiederholen':
      return F.wiederholen;
  }
}
