/** Tonnotizen für den Block im Editor, die Seite der Hülle zu `TonnotizAnbindung`. */
import type { TonnotizAnbindung } from '../../editor/vertrag';
import { AnbindungsFehler } from '../../kern/anbindungen.svelte';
import { tonnotizenOeffnen } from '../dienste/aktionen';
import { tonnotizWaehlen } from '../zustand/dialoge.svelte';
import { tondienst } from './dienst';
import { tonnotizen } from './notizen.svelte';
import { aufnehmenMoeglich } from './rekorder.svelte';
import { gesehen } from './verwendung';

export const tonnotizAnbindung: TonnotizAnbindung = {
  bereit: () => tonnotizen.bereit(),
  aufnehmenMoeglich,

  async holen(id) {
    try {
      const { notiz, abschnitte } = await tondienst.notiz(id);
      gesehen(notiz);
      if (notiz.arbeit) tonnotizen.nachsehen();
      return { notiz, abschnitte, ton: tondienst.ton(notiz) };
    } catch (fehler) {
      if (fehler instanceof AnbindungsFehler && fehler.status === 404) return null;
      throw fehler;
    }
  },

  beiAenderung: (rueckruf) => tonnotizen.beiAenderung(rueckruf),
  aufnehmen: () => tonnotizen.aufnehmen('', null, true),
  weiterAufnehmen: (id, name) => void tonnotizen.aufnehmen('', { id, name }),
  waehlen: tonnotizWaehlen,
  oeffnen: (id) => void tonnotizenOeffnen({ id }),
  umbenennen: async (id, name) => (await tonnotizen.umbenennen(id, name))?.name ?? null,
};
