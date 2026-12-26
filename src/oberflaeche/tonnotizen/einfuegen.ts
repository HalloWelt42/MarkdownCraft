/** Setzt eine Tonnotiz ans Ende der offenen Seite und zeigt sie. */
import { tick } from 'svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { tonnotizKnoten } from '../../editor/erweiterungen/medien/tonnotiz-slash';
import { TEXTE_TON as T } from '../../texte/tonnotizen';
import type { Tonnotiz } from '../../tonnotizen/modell';
import { ansichtSetzen, seiteOeffnen } from '../dienste/aktionen';
import { melden } from '../zustand/meldungen.svelte';
import { sitzung } from '../zustand/sitzung.svelte';

/** So lange darf der Editor der Seite zum Aufbauen brauchen. */
const EDITOR_MS = 5000;

/** Gibt es eine offene Seite, in die sich etwas einfügen lässt? */
export function seiteZumEinfuegen(): string | null {
  const dok = dokumente.zustand.aktuell;
  return dok?.art === 'markdown' && dok.pfad && !dok.nurQuelltext ? dok.pfad : null;
}

export async function inSeiteEinfuegen(notiz: Tonnotiz): Promise<void> {
  const pfad = seiteZumEinfuegen();
  if (!pfad || !(await seiteOeffnen(pfad))) return;
  if (sitzung.ansicht !== 'bearbeiten' && !(await ansichtSetzen('bearbeiten'))) return;
  const bis = performance.now() + EDITOR_MS;
  await tick();
  while (!sitzung.editor && performance.now() < bis) await new Promise((r) => setTimeout(r, 30));
  const editor = sitzung.editor?.tiptap;
  if (!editor || editor.isDestroyed || !editor.isEditable) return;
  editor.chain().focus().insertContentAt(editor.state.doc.content.size, tonnotizKnoten(notiz)).scrollIntoView().run();
  melden(T.eingefuegt(dokumente.zustand.aktuell?.titel ?? pfad), 'erfolg');
}
