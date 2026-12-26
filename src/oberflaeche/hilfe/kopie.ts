/**
 * Kopie aus einem mitgelieferten Buch als gewöhnliche Seiten, reine Logik ohne Browser: ein Kapitel oder das
 * ganze Buch in einem eigenen Ordner, Bilder daneben in `assets/`. Das Buch selbst gehört zur App und bleibt, wie es ist.
 */
import { MALBUCH, type MalbuchInhalt, type MalbuchKapitel } from '../../inhalte/malbuch/index';
import { bildSchreiben } from '../../editor/erweiterungen/medien/schreibweise';
import { titelSchreiben } from '../../editor/erweiterungen/medien/medientitel';
import { pfadKodieren } from '../../kern/links';
import { dateinameAusTitel } from '../../kern/pfade';
import { SYMBOL_SCHLUESSEL } from '../../markdown/eigenschaften';
import { vorspannLaenge } from '../../markdown/vorspann';
import { bildVermerkLesen } from './bilder';

export interface BuchKopie {
  /** Seiten je Pfad, die erste ist die, die sich danach öffnet. */
  seiten: Map<string, string>;
  /** Pfad je Bildkennung. */
  bilder: Map<string, string>;
}

export interface KopieAngaben {
  ordner: string;
  /** Titel der Seite mit allen Kapiteln; fehlt er, entsteht keine. */
  verzeichnis?: { titel: string; text: string };
}

const ANHAENGE = 'assets';
const LINK = new RegExp(`\\[([^\\]]*)\\]\\(/~hilfe/([^)#]+)(#[^)]*)?\\)`, 'g');

export function kopieBauen(kapitel: readonly MalbuchKapitel[], inhalt: MalbuchInhalt, { ordner, verzeichnis }: KopieAngaben): BuchKopie {
  const mehrere = kapitel.length > 1;
  const namen = new Map(kapitel.map((k, i) => [`${MALBUCH}-${k.datei}`, `${mehrere ? `${String(i + 1).padStart(2, '0')} ` : ''}${dateinameAusTitel(k.titel, k.datei)}.md`]));
  const bilder = new Map<string, string>();

  const umschreiben = (text: string): string => text
    .replace(/<!--\s*bild\s*:([\s\S]*?)-->/g, (ganz, innen: string) => {
      const v = bildVermerkLesen(innen);
      if (!v) return ganz;
      const datei = `${ANHAENGE}/${v.kennung}.webp`;
      bilder.set(v.kennung, `${ordner}/${datei}`);
      return bildSchreiben(v.beschreibung, datei, titelSchreiben({ unterschrift: v.beschreibung }));
    })
    // Was nicht mitkommt, bleibt als Text stehen, sonst liefe der Link ins Leere.
    .replace(LINK, (_, text: string, ziel: string, anker = '') => {
      const name = namen.get(ziel);
      return name ? `[${text}](${pfadKodieren(name)}${anker})` : text;
    });

  const seiten = new Map<string, string>();
  if (verzeichnis) seiten.set(`${ordner}/00 ${dateinameAusTitel(verzeichnis.titel, MALBUCH)}.md`, umschreiben(verzeichnis.text));
  for (const k of kapitel) {
    const roh = inhalt.texte[k.datei] ?? '';
    const kopf = k.icon ? `---\n${SYMBOL_SCHLUESSEL}: ${k.icon}\n---\n` : '';
    seiten.set(`${ordner}/${namen.get(`${MALBUCH}-${k.datei}`)}`, kopf + umschreiben(roh.slice(vorspannLaenge(roh))));
  }
  return { seiten, bilder };
}
