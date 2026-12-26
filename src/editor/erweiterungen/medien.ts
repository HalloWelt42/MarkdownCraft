/**
 * Baugruppe Medien: Bild, Video, Audio, PDF, Anhang, Tonnotiz, Einbettung, Karten aus eigenen Diensten, Skizze, Zeichnung,
 * Handschrift, Status, Emoji, Datum und Spalten. Stellt Schema, Markdown, Ansichten, Ablegen und Slash-Einträge zusammen.
 */
import type { EditorKontext, ErweiterungsPaket } from '../vertrag';
import './medien/medien.css';
import { MedienDienst } from './medien/dienst';
import { Medienzeile } from './medien/knoten/medienzeile';
import { AnhangKnoten, AudioKnoten, BildImTextKnoten, BildKnoten, EinbettungKnoten, PdfKnoten, TonnotizKnoten, VideoKnoten } from './medien/knoten/medienknoten';
import { StatusHtmlLeser, StatusKnoten } from './medien/knoten/status';
import { SpalteKnoten, SpaltenKnoten } from './medien/knoten/spalten';
import { bildAnsicht } from './medien/ansichten/bild';
import { bildOderHandschrift } from './medien/ansichten/handschrift';
import './medien/handschrift.css';
import { audioAnsicht, videoAnsicht } from './medien/ansichten/abspieler';
import { pdfAnsicht } from './medien/ansichten/pdf';
import { anhangAnsicht } from './medien/ansichten/anhang';
import { tonnotizAnsicht } from './medien/ansichten/tonnotiz';
import { einbettungAnsicht } from './medien/ansichten/einbettung';
import { bildImTextAnsicht } from './medien/ansichten/bild-im-text';
import { statusAnsicht } from './medien/ansichten/status';
import { spaltenAnsicht } from './medien/ansichten/spalten';
import { ablegenErweiterung } from './medien/ablegen';
import { datenbilderErweiterung } from './medien/datenbilder';
import { einfuegeAngebot } from './medien/einbettung-angebot';
import { emojiErweiterung } from './medien/emoji';
import { MedienKontext } from './medien/kontext';
import { MedienAuswahl } from './medien/auswahl';
import { medienSlash } from './medien/slash';
import { handschriftKontext } from './medien/handschrift-slash';

export function medienPaket(kontext: EditorKontext): ErweiterungsPaket {
  const dienst = new MedienDienst(kontext);
  return {
    erweiterungen: [
      Medienzeile,
      BildKnoten.configure({ ansicht: bildOderHandschrift(bildAnsicht(dienst), dienst) }),
      BildImTextKnoten.configure({ ansicht: bildImTextAnsicht(dienst) }),
      VideoKnoten.configure({ ansicht: videoAnsicht(dienst) }),
      AudioKnoten.configure({ ansicht: audioAnsicht(dienst) }),
      PdfKnoten.configure({ ansicht: pdfAnsicht(dienst) }),
      AnhangKnoten.configure({ ansicht: anhangAnsicht(dienst) }),
      TonnotizKnoten.configure({ ansicht: tonnotizAnsicht(dienst) }),
      EinbettungKnoten.configure({ ansicht: einbettungAnsicht(dienst) }),
      StatusKnoten.configure({ ansicht: statusAnsicht(dienst) }),
      StatusHtmlLeser,
      SpaltenKnoten.configure({ ansicht: spaltenAnsicht(dienst) }),
      SpalteKnoten,
      ablegenErweiterung(dienst),
      datenbilderErweiterung(dienst),
      einfuegeAngebot(dienst),
      emojiErweiterung(),
      MedienKontext,
      MedienAuswahl,
      handschriftKontext(dienst),
    ],
    slash: medienSlash(dienst),
  };
}
