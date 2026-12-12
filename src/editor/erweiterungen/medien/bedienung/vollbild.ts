/**
 * Vollbild-Dialog für Skizze und Zeichnung sowie Vollbildansicht eines Bildes.
 * Keine Browser-Dialoge: die Rückfrage bei ungespeicherten Änderungen steht im Kopf des Dialogs.
 */
import { element, symbol, symbolKnopf, textKnopf } from './dom';
import { TEXTE_MEDIEN } from '../../../../texte/editor-medien';
import { ruheHalten } from '../../../../kern/ruhe';
import { abgeleitet, beimAbbau } from '../../../abbau';

const T = TEXTE_MEDIEN.dialog;

export interface DialogAngaben {
  titel: string;
  /** Speichern; der Dialog schließt danach selbst, wenn `speichern` erfolgreich war. */
  speichern(): Promise<boolean>;
  /** Gibt es ungespeicherte Änderungen? */
  geaendert(): boolean;
  /** Nach dem Schließen (aufräumen). */
  geschlossen(): void;
}

export interface VollbildDialog {
  /** Fläche für die eingebettete Anwendung. */
  koerper: HTMLElement;
  /** Zustand im Kopf zeigen ("Lädt", "Speichert") oder ausblenden (null). */
  zustand(text: string | null): void;
  /** Speichern-Knopf sperren, solange die Anwendung nicht bereit ist. */
  bereit(ja: boolean): void;
  /** Speichern wie mit dem Knopf (etwa per Tastenkürzel in der eingebetteten Anwendung). */
  speichern(): void;
  schliessen(): void;
}

export function dialogOeffnen(angaben: DialogAngaben): VollbildDialog {
  const zustandText = element('span', { klasse: 'kt-gedimmt kt-klein kt-medien-dialog-zustand' });
  const speichernKnopf = textKnopf(T.speichern, () => void speichern(), 'kt-knopf primaer');
  const schliessenKnopf = symbolKnopf('fa-solid fa-xmark', T.schliessen, () => schliessenVersuchen());
  const aktionen = element('div', { klasse: 'kt-medien-dialog-aktionen' }, [zustandText, speichernKnopf, schliessenKnopf]);
  const kopf = element('div', { klasse: 'kt-medien-dialog-kopf' }, [element('span', { klasse: 'kt-medien-dialog-titel', text: angaben.titel }), aktionen]);
  const koerper = element('div', { klasse: 'kt-medien-dialog-koerper' });
  const dialog = element('div', { klasse: 'kt-medien-dialog', attribute: { role: 'dialog', 'aria-modal': 'true', 'aria-label': angaben.titel } }, [kopf, koerper]);
  let offen = true;
  let beschaeftigt = false;
  // Skizze oder Zeichnung offen: keine neue Version und kein Neuladen zur Anmeldung.
  const ruheFrei = ruheHalten('vollbild');

  const rueckfrageZeigen = () => {
    aktionen.replaceChildren(
      element('span', { klasse: 'kt-klein', text: T.verwerfenFrage }),
      textKnopf(T.verwerfen, () => schliessen(), 'kt-knopf gefahr'),
      textKnopf(T.weiter, () => aktionen.replaceChildren(zustandText, speichernKnopf, schliessenKnopf), 'kt-knopf'),
    );
  };

  const schliessen = () => {
    if (!offen) return;
    offen = false;
    ruheFrei();
    dialog.remove();
    angaben.geschlossen();
  };

  const schliessenVersuchen = () => {
    if (beschaeftigt) return;
    if (angaben.geaendert()) rueckfrageZeigen();
    else schliessen();
  };

  const zustand = (text: string | null) => {
    zustandText.textContent = text ?? '';
  };

  const speichern = async () => {
    if (beschaeftigt) return;
    beschaeftigt = true;
    speichernKnopf.disabled = true;
    zustand(T.speichert);
    try {
      if (await angaben.speichern()) schliessen();
    } finally {
      beschaeftigt = false;
      speichernKnopf.disabled = false;
      zustand(null);
    }
  };

  document.body.append(dialog);
  return {
    koerper,
    zustand,
    bereit: (ja) => {
      speichernKnopf.disabled = !ja;
    },
    speichern: () => {
      if (!speichernKnopf.disabled) void speichern();
    },
    schliessen,
  };
}

/** Bild im Vollbild; Klick, Escape oder Schließen beendet die Ansicht, ebenso der Abbau ihres Besitzers (`signal`). */
export function bildImVollbild(adresse: string, beschreibung: string, signal: AbortSignal): void {
  const bild = element('img', { klasse: 'kt-medien-vollbild-bild', attribute: { src: adresse, alt: beschreibung } });
  const zu = element('button', { klasse: 'kt-symbolknopf kt-medien-vollbild-zu', titel: T.schliessen, attribute: { type: 'button' } }, [symbol('fa-solid fa-xmark')]);
  const huelle = element('div', { klasse: 'kt-medien-vollbild', attribute: { role: 'dialog', 'aria-modal': 'true', 'aria-label': beschreibung || T.schliessen, tabindex: '-1' } }, [bild, zu]);
  const offen = abgeleitet(signal);
  const ende = () => offen.abort();
  beimAbbau(offen.signal, () => huelle.remove());
  const taste = (ereignis: KeyboardEvent) => {
    if (ereignis.key === 'Escape') {
      ereignis.preventDefault();
      ereignis.stopPropagation();
      ende();
    }
  };
  huelle.addEventListener('click', ende);
  document.addEventListener('keydown', taste, { capture: true, signal: offen.signal });
  document.body.append(huelle);
  huelle.focus();
}
