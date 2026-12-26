/**
 * Tonnotizen einfügen: aufnehmen und an der Stelle einsetzen, oder eine vorhandene wählen. Beim Aufnehmen
 * lässt sich weiterschreiben; die gemerkte Stelle wandert mit. Ohne Anbindung der Hülle gibt es keinen Eintrag.
 */
import type { SlashEintrag } from '../../vertrag';
import { TEXTE_TON as T } from '../../../texte/tonnotizen';
import { tonnotizVerweis } from '../../../tonnotizen/modell';
import type { MedienDienst } from './dienst';
import { KNOTEN } from './knoten/namen';
import { wahlEinsetzen } from './wahl-einsetzen';

type Wahl = { id: string; name: string };

export function tonnotizKnoten(notiz: Wahl) {
  return { type: KNOTEN.tonnotiz, attrs: { ziel: tonnotizVerweis(notiz.id), name: notiz.name } };
}

export function tonnotizSlash(dienst: MedienDienst): SlashEintrag[] {
  const anbindung = dienst.tonnotizen();
  if (!anbindung) return [];
  const eintrag = (id: string, texte: { titel: string; beschreibung: string; suchwoerter: readonly string[] }, symbol: string, holen: () => Promise<Wahl | null>): SlashEintrag => ({
    id, gruppe: 'medien', titel: texte.titel, beschreibung: texte.beschreibung, suchwoerter: [...texte.suchwoerter], symbol,
    ausfuehren: (editor, bereich) => void wahlEinsetzen(editor, bereich, holen, tonnotizKnoten),
  });
  return [
    ...(anbindung.aufnehmenMoeglich() ? [eintrag('medien-tonnotiz-neu', T.slash.neu, 'fa-solid fa-microphone', () => anbindung.aufnehmen())] : []),
    eintrag('medien-tonnotiz', T.slash.waehlen, 'fa-solid fa-microphone-lines', () => anbindung.waehlen()),
  ];
}
