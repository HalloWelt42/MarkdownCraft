/**
 * Einbettung: iframe mit sandbox und Referrer-Regel; ohne Adresse ein Adressfeld, ohne Netz ein ruhiger
 * Platzhalter mit Link. Die Oberfläche nennt die Art ("Video", "Karte"), nie den Anbieter.
 *
 * Karten (openstreetmap.org) erscheinen nie als Rahmen, sondern als lokal abgelegtes Bild (`kartenbild.ts`);
 * "Aktualisieren" in der Leiste lässt den Sync-Dienst das Bild neu zusammensetzen.
 */
import { tastaturSetzen } from '../../../../kern/tastaturart';
import type { NodeViewRenderer } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { TEXTE_MEDIEN } from '../../../../texte/editor-medien';
import { BEDIENUNG, element, fehltHinweis, linkNachAussen, textKnopf } from '../bedienung/dom';
import { einbettungFuer, type Erkennung } from '../../../../integration/einbettung/anbieter';
import type { MedienDienst } from '../dienst';
import { RahmenAnsicht } from './rahmen';
import { kartenbildBauen, kartenbildLaedt } from './kartenbild';
import type { Umgebung } from './umgebung';

const T = TEXTE_MEDIEN.einbettung;
const L = TEXTE_MEDIEN.leiste;

function erkennung(knoten: PMNode): Erkennung | null {
  return einbettungFuer(String(knoten.attrs.url ?? ''));
}

/** Karten zeigen ein abgelegtes Bild statt des Rahmens. */
export function istKarte(erkannt: Erkennung | null): boolean {
  return erkannt?.anbieter.id === 'openstreetmap';
}

function wirtVon(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Übernimmt eine Adresse; meldet, wenn sie sich nicht einbetten lässt. */
export function adresseUebernehmen(u: Umgebung, text: string, melden: (text: string) => void): boolean {
  const erkannt = einbettungFuer(text);
  if (!erkannt) {
    melden(T.ungueltig);
    return false;
  }
  const titel = String(u.knoten.attrs.titel || T.arten[erkannt.anbieter.art]);
  u.attributeSetzen({ url: text.trim(), titel });
  return true;
}

function adressFormular(u: Umgebung, dienst: MedienDienst, fertig: () => void): HTMLElement {
  const feld = element('input', { klasse: 'kt-eingabe', attribute: { type: 'url', placeholder: T.platzhalter, 'aria-label': T.platzhalter } });
  tastaturSetzen(feld, 'adresse');
  feld.value = String(u.knoten.attrs.url ?? '');
  const senden = () => {
    if (adresseUebernehmen(u, feld.value, (text) => dienst.melden(text, 'fehler'))) fertig();
  };
  feld.addEventListener('keydown', (ereignis) => {
    if (ereignis.key === 'Enter') {
      ereignis.preventDefault();
      senden();
    }
  });
  // Frisch eingefügt (ausgewählt): Fokus ins Feld, sobald der Editor seinen eigenen Fokus gesetzt hat.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (feld.isConnected && u.istAusgewaehlt()) feld.focus();
    }),
  );
  return element('div', { klasse: `kt-einbettung-formular ${BEDIENUNG}` }, [feld, textKnopf(T.knopf, senden, 'kt-knopf primaer')]);
}

/**
 * Rechte der Sandbox: Eine Seite vom Ursprung der App bekäme mit Skripten und eigenem Ursprung vollen Zugriff
 * auf MarkdownCraft; ihr bleibt der eigene Ursprung verwehrt.
 */
export function sandboxFuer(erkannt: Erkennung, eigenerUrsprung: string = location.origin): string {
  let ursprung: string;
  try {
    ursprung = new URL(erkannt.einbettAdresse).origin;
  } catch {
    return '';
  }
  if (ursprung !== eigenerUrsprung) return erkannt.anbieter.sandbox;
  return erkannt.anbieter.sandbox
    .split(/\s+/)
    .filter((recht) => recht !== 'allow-same-origin')
    .join(' ');
}

function rahmenBauen(knoten: PMNode, erkannt: Erkennung): HTMLElement {
  return element('iframe', {
    klasse: 'kt-einbettung-anzeige',
    attribute: {
      src: erkannt.einbettAdresse,
      title: String(knoten.attrs.titel || T.arten[erkannt.anbieter.art]),
      sandbox: sandboxFuer(erkannt),
      allow: erkannt.anbieter.erlauben,
      referrerpolicy: 'strict-origin-when-cross-origin',
      loading: 'lazy',
      allowfullscreen: '',
    },
  });
}

/** Hinweis ohne Netz; kommt es wieder, baut `beiNetz` neu. Der Listener hängt am Signal der Ansicht. */
function ohneNetz(url: string, dienst: MedienDienst, signal: AbortSignal, beiNetz: () => void): HTMLElement {
  const hinweis = fehltHinweis('fa-solid fa-wifi', T.ohneNetz, linkNachAussen(url, (ziel) => dienst.linkOeffnen(ziel)));
  window.addEventListener('online', () => hinweis.isConnected && beiNetz(), { once: true, signal });
  return hinweis;
}

export function einbettungAnsicht(dienst: MedienDienst): NodeViewRenderer {
  return (props) => {
    let bearbeiten = false;
    /** Nächster Aufbau holt das Kartenbild neu (Taste "Aktualisieren"). */
    let neuHolen = false;
    let ansicht: RahmenAnsicht | null = null;
    const formularZeigen = (an: boolean) => {
      bearbeiten = an;
      void ansicht?.inhaltNeu();
    };
    ansicht = new RahmenAnsicht(props, dienst, 'einbettung', {
      kopf: (knoten) => {
        const erkannt = erkennung(knoten);
        if (!erkannt) return { symbol: 'fa-solid fa-globe', text: T.platzhalter };
        return { symbol: erkannt.anbieter.symbol, text: `${T.arten[erkannt.anbieter.art]} · ${wirtVon(String(knoten.attrs.url))}` };
      },
      hoehe: (knoten) => {
        const erkannt = erkennung(knoten);
        if (!erkannt || bearbeiten || istKarte(erkannt)) return null;
        return typeof knoten.attrs.hoehe === 'number' ? knoten.attrs.hoehe : erkannt.anbieter.hoehe;
      },
      laedt: (knoten) => (istKarte(erkennung(knoten)) && !bearbeiten ? kartenbildLaedt() : null),
      quelle: (knoten) => String(knoten.attrs.url ?? ''),
      inhalt: (knoten, u) => {
        const erkannt = erkennung(knoten);
        if (u.bearbeitbar() && (bearbeiten || !erkannt)) return adressFormular(u, dienst, () => formularZeigen(false));
        if (!erkannt) return fehltHinweis('fa-solid fa-globe', T.platzhalter);
        if (istKarte(erkannt)) {
          const neu = neuHolen;
          neuHolen = false;
          return kartenbildBauen({ adresse: String(knoten.attrs.url), titel: String(knoten.attrs.titel || T.arten.karte), neu }, dienst);
        }
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return ohneNetz(String(knoten.attrs.url), dienst, u.signal, () => void ansicht?.inhaltNeu());
        return rahmenBauen(knoten, erkannt);
      },
      leiste: (u) => [
        { symbol: 'fa-solid fa-arrow-up-right-from-square', titel: T.linkOeffnen, aktion: () => dienst.linkOeffnen(String(u.knoten.attrs.url)), sichtbar: () => !!u.knoten.attrs.url },
        {
          symbol: 'fa-solid fa-rotate',
          titel: T.karte.aktualisieren,
          sichtbar: () => !bearbeiten && istKarte(erkennung(u.knoten)) && !!dienst.vorschauen()?.kannHolen('karte'),
          aktion: () => {
            neuHolen = true;
            void ansicht?.inhaltNeu();
          },
        },
        { symbol: 'fa-solid fa-pen', titel: L.adresse, aktion: () => formularZeigen(!bearbeiten), aktiv: () => bearbeiten },
        {
          symbol: 'fa-solid fa-link',
          titel: L.alsLink,
          sichtbar: () => !!u.knoten.attrs.url && !!u.editor.schema.marks.link,
          aktion: () => {
            const url = String(u.knoten.attrs.url);
            u.ersetzen({ type: 'paragraph', content: [{ type: 'text', text: String(u.knoten.attrs.titel || url), marks: [{ type: 'link', attrs: { href: url } }] }] });
          },
        },
        'trenner',
        { symbol: 'fa-regular fa-trash-can', titel: L.loeschen, aktion: () => u.loeschen(), gefahr: true },
      ],
    });
    return ansicht;
  };
}
