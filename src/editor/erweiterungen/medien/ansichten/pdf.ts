/**
 * PDF im Text: Anzeige im Betrachter des Browsers (iframe), Höhe über den Griff, Umwandeln in einen Anhang.
 */
import type { NodeViewRenderer } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { TEXTE_MEDIEN } from '../../../../texte/editor-medien';
import { element, fehltHinweis } from '../bedienung/dom';
import { artAusPfad, dateinameAusPfad } from '../dateiarten';
import type { MedienDienst } from '../dienst';
import { KNOTEN } from '../knoten/namen';
import { RahmenAnsicht } from './rahmen';

const L = TEXTE_MEDIEN.leiste;
export const PDF_HOEHE = 600;

function name(knoten: PMNode): string {
  return String(knoten.attrs.titel || dateinameAusPfad(String(knoten.attrs.src ?? '')));
}

export function pdfAnsicht(dienst: MedienDienst): NodeViewRenderer {
  return (props) =>
    new RahmenAnsicht(props, dienst, 'pdf', {
      kopf: (knoten) => ({ symbol: 'fa-regular fa-file-pdf', text: name(knoten) }),
      hoehe: (knoten) => (typeof knoten.attrs.hoehe === 'number' ? knoten.attrs.hoehe : PDF_HOEHE),
      quelle: (knoten) => String(knoten.attrs.src ?? ''),
      inhalt: async (knoten) => {
        const src = String(knoten.attrs.src ?? '');
        // Der Rahmen zeigt nur PDF: Eine andere Datei des Bereichs (etwa HTML) liefe darin im Ursprung der App.
        const adresse = artAusPfad(src) === 'pdf' ? await dienst.adresse(src) : null;
        if (!adresse) return fehltHinweis('fa-regular fa-file-pdf', `${TEXTE_MEDIEN.medium.fehlt}: ${src}`);
        return element('iframe', { klasse: 'kt-pdf-anzeige', attribute: { src: adresse, title: name(knoten) } });
      },
      leiste: (u) => [
        { symbol: 'fa-solid fa-arrow-up-right-from-square', titel: L.oeffnen, liest: true, aktion: () => void dienst.oeffnen(String(u.knoten.attrs.src)) },
        { symbol: 'fa-solid fa-download', titel: L.herunterladen, liest: true, aktion: () => void dienst.herunterladen(String(u.knoten.attrs.src)) },
        {
          symbol: 'fa-solid fa-paperclip',
          titel: L.alsAnhang,
          aktion: () => u.ersetzen({ type: KNOTEN.anhang, attrs: { href: u.knoten.attrs.src, name: name(u.knoten) } }),
        },
        'trenner',
        { symbol: 'fa-regular fa-trash-can', titel: L.loeschen, aktion: () => u.loeschen(), gefahr: true },
      ],
    });
}
