/**
 * Darstellung einer Tiptap-Vorschlagsliste (Slash-Menü, Seitenlinks) im schwebenden Fenster:
 * Liste anlegen, befüllen, an der Schreibmarke halten, Pfeiltasten, Enter, Klick daneben.
 */
import { editorSignal } from '../abbau';
import type { Component } from 'svelte';
import type { SuggestionKeyDownProps, SuggestionOptions, SuggestionProps } from '@tiptap/suggestion';
import { exitSuggestion } from '@tiptap/suggestion';
import type { PluginKey } from '@tiptap/pm/state';
import type { Listenwahl } from './listenwahl.svelte';
import { Schwebend } from './schwebend';

export interface VorschlagsAufbau<I, S, L extends Listenwahl<S>> {
  schluessel: PluginKey;
  neueListe(waehlen: (auswahl: S) => void): L;
  befuellen(liste: L, items: I[]): void;
  komponente: Component<{ liste: L; kennung: string }>;
}

let laufendeNummer = 0;

export function vorschlagsDarstellung<I, S, L extends Listenwahl<S>>(aufbau: VorschlagsAufbau<I, S, L>): NonNullable<SuggestionOptions<I, S>['render']> {
  return () => {
    let fenster: Schwebend<{ liste: L; kennung: string }> | null = null;
    let liste: L | null = null;
    let aktuell: SuggestionProps<I, S> | null = null;
    let letzteAnfrage = '';

    const anker = () => {
      const kasten = aktuell?.clientRect?.();
      return kasten ? { left: kasten.left, top: kasten.top, right: kasten.right, bottom: kasten.bottom } : null;
    };

    const aktualisieren = (props: SuggestionProps<I, S>) => {
      aktuell = props;
      if (!liste) return;
      liste.laedt = props.loading;
      if (!props.loading) aufbau.befuellen(liste, props.items);
      if (props.query !== letzteAnfrage) {
        letzteAnfrage = props.query;
        liste.zuruecksetzen();
      }
      fenster?.spaeterPlatzieren();
    };

    return {
      onStart(props) {
        aktuell = props;
        letzteAnfrage = props.query;
        liste = aufbau.neueListe((auswahl) => aktuell?.command(auswahl));
        const kennung = `kt-vorschlag-${++laufendeNummer}`;
        const abbau = editorSignal(props.editor);
        fenster = new Schwebend(aufbau.komponente, { liste, kennung }, {
          anker,
          escSchliesst: false,
          signal: abbau,
          innen: () => [props.editor.view.dom],
          // Klick daneben: Vorschlag im Editor beenden, sonst bliebe die Markierung stehen. Schließt die Liste, weil der
          // Editor abgebaut wird, geht die Markierung mit ihm: keine Transaktion mehr an ihn.
          beiSchliessen: () => {
            if (fenster && !abbau.aborted) exitSuggestion(props.editor.view, aufbau.schluessel);
            fenster = null;
          },
        });
        aktualisieren(props);
      },
      onUpdate: aktualisieren,
      onKeyDown(props: SuggestionKeyDownProps) {
        if (props.event.key === 'Escape') return true;
        return liste?.taste(props.event) ?? false;
      },
      onExit() {
        const f = fenster;
        fenster = null;
        f?.schliessen();
        liste = null;
        aktuell = null;
      },
    };
  };
}
