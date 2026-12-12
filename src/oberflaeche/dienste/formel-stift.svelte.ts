/**
 * Stift in der Formel-Werkstatt, die Seite der Hülle (`FormelStift`): ob die Handschrift-Erkennung über den
 * Sync-Dienst bereit ist (sonst ein Satz, warum nicht), und das Lesen einer Schreibfläche als Auftrag mit genau einem
 * Eingabefeld der Art `zeichen`. Fehler kommen als `ZeichenFehler` mit eigenem Satz: Die Striche bleiben stehen, und
 * nichts geht von selbst noch einmal raus (anders als im Schreibfeld der Textseite).
 */
import { untrack } from 'svelte';
import type { FormelStift } from '../../editor/vertrag';
import { dienstStrich } from '../../handschrift/schreiben/dienst';
import { SCHREIBFELD, ZEICHENFELD } from '../../handschrift/schreiben/vorgaben';
import { lesungAus, type ZeichenAuftrag, type ZeichenBereich, type ZeichenLesung } from '../../handschrift/schreiben/zeichen';
import { ZeichenFehler } from '../../handschrift/schreiben/zeichenfeld';
import { AnbindungsFehler, anbindungen, HANDSCHRIFT } from '../../kern/anbindungen.svelte';
import { FristVorbei, mitFrist } from '../../kern/frist';
import { T } from '../../texte/huelle';
import { ANBINDUNG_TEXTE } from '../../texte/kern';

/** Kennung des einen Eingabefelds im Auftrag. */
const FELD = 'feld';

function gesperrt(): string | null {
  if (anbindungen.kannHandschrift()) return null;
  const t = T.formelStift;
  if (anbindungen.dienst === 'fehlt') return t.ohneDienst;
  if (anbindungen.dienst === 'unbekannt') return t.verbindet;
  if (anbindungen.dienst === 'getrennt') return t.getrennt;
  return t.nichtBereit(anbindungen.nach(HANDSCHRIFT)?.meldung ?? '');
}

/** Ruft `rueckruf`, sobald sich der Zustand von Dienst und Anbindung ändert (nicht beim Anmelden). */
function beiAenderung(rueckruf: () => void): () => void {
  let erstes = true;
  return $effect.root(() => {
    $effect(() => {
      gesperrt();
      if (erstes) {
        erstes = false;
        return;
      }
      untrack(rueckruf);
    });
  });
}

async function erkennen(auftrag: ZeichenAuftrag, signal: AbortSignal): Promise<ZeichenLesung> {
  const striche = auftrag.striche.map(dienstStrich);
  const bereich: ZeichenBereich = {
    art: 'zeichen',
    id: FELD,
    striche: striche.map((s) => s.id),
    zeichenvorrat: auftrag.vorrat,
    hoechstens: ZEICHENFELD.hoechstens,
    feld: { x: 0, y: 0, breite: auftrag.flaeche.breite, hoehe: auftrag.flaeche.hoehe },
  };
  const texte = ANBINDUNG_TEXTE.zeichen;
  try {
    const erkannt = await mitFrist(ZEICHENFELD.antwortFristMs, signal, (frist) =>
      anbindungen.handschriftErkennen({ striche, erkenner: ZEICHENFELD.erkenner, sprachen: SCHREIBFELD.sprachen, bereiche: [bereich] }, frist, texte),
    );
    return lesungAus(erkannt.zeichen, FELD);
  } catch (fehler) {
    if (signal.aborted) throw fehler;
    if (fehler instanceof AnbindungsFehler) throw new ZeichenFehler(fehler.message);
    if (fehler instanceof FristVorbei) throw new ZeichenFehler(texte.zuLangsam);
    throw new ZeichenFehler(texte.unlesbar);
  }
}

export const formelStift: FormelStift = { gesperrt, beiAenderung, erkennen };
