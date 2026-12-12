/**
 * Bilder aus dem Netz bei der Seite speichern, die Seite der Hülle (`NetzbildAnbindung`). Geholt wird je nach
 * Umgebung von der App (`tauri/netzbild.ts`) oder vom Sync-Dienst (`anbindungen.netzbildHolen`); abgelegt wird wie jede
 * abgelegte Datei über den Dokument-Kern in den Ordner für Anhänge der Seite, derselbe Inhalt nur einmal. So verhält
 * sich jeder Speicherort gleich (im Gerät, Ordner im Browser, Cloud, App). Abgelegt wird nacheinander, damit zwei
 * Bilder nie um denselben Namen streiten.
 */
import { untrack } from 'svelte';
import type { NetzbildAnbindung, NetzbildGespeichert } from '../../editor/vertrag';
import { AnbindungsFehler, anbindungen, NETZBILD } from '../../kern/anbindungen.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { netz } from '../../kern/netz.svelte';
import { netzbildName, NetzbildFehler, type NetzbildQuelle } from '../../kern/netzbild';
import { ermittleUmgebung } from '../../kern/umgebung';
import { T } from '../../texte/huelle';
import { fehlerText } from '../logik/fehler';
import { appNetzbild } from '../tauri/netzbild';

/**
 * Im Browser holt der Sync-Dienst (CORS ließe den Browser fremde Bilder nicht lesen). Gesperrt ist der Knopf, solange
 * der Dienst nicht verbunden oder die Anbindung nicht bereit ist (wie ihre Lampe), mit dem Grund aus ihrem Zustand.
 */
const browserQuelle: NetzbildQuelle = {
  gesperrt() {
    if (anbindungen.kannNetzbild()) return null;
    const t = T.netzbild;
    if (anbindungen.dienst === 'fehlt') return t.ohneDienst;
    if (anbindungen.dienst === 'unbekannt') return t.verbindet;
    if (anbindungen.dienst === 'getrennt') return t.getrennt;
    const zustand = anbindungen.nach(NETZBILD);
    // Ein Sync-Dienst von vor nennt die Anbindung gar nicht.
    return zustand ? t.nichtBereit(zustand.meldung) : t.dienstZuAlt;
  },
  async holen(adresse) {
    try {
      return await anbindungen.netzbildHolen(adresse);
    } catch (fehler) {
      throw new NetzbildFehler(fehler instanceof AnbindungsFehler ? fehler.message : T.netzbild.unbekannt);
    }
  },
};

/** In der App holt Rust selbst; es braucht nur Netz. */
const appQuelle: NetzbildQuelle = { gesperrt: () => null, holen: appNetzbild() };

function quelle(): NetzbildQuelle {
  return ermittleUmgebung() === 'tauri' ? appQuelle : browserQuelle;
}

function gesperrt(): string | null {
  if (!dokumente.anhaengeMoeglich()) return T.netzbild.ohneOrdner;
  if (!netz.online) return T.netzbild.ohneNetz;
  return quelle().gesperrt();
}

/** Ruft `rueckruf`, sobald sich die Sperre ändern kann (nicht beim Anmelden). */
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

/** Ablegen nacheinander: Name und Vergleich mit dem Ordner gelten erst, wenn das vorige Bild liegt. */
let kette: Promise<unknown> = Promise.resolve();

async function speichern(adresse: string): Promise<NetzbildGespeichert> {
  const seite = dokumente.zustand.aktuell;
  const bild = await quelle().holen(adresse);
  const ablegen = async (): Promise<NetzbildGespeichert> => {
    if (dokumente.zustand.aktuell !== seite) throw new NetzbildFehler(T.netzbild.seiteGewechselt);
    const name = netzbildName(adresse, bild.medientyp, T.netzbild.ersatzName);
    const datei = new File([bild.daten as BlobPart], name, { type: bild.medientyp });
    const erg = await dokumente.anhangSpeichern(datei, { gleichenInhaltNutzen: true });
    if (!erg.ok) throw new NetzbildFehler(fehlerText(erg.fehler, 'netzbild'));
    return erg.wert;
  };
  const lauf = kette.then(ablegen, ablegen);
  kette = lauf.catch(() => undefined);
  return lauf;
}

export const netzbildAnbindung: NetzbildAnbindung = { gesperrt, beiAenderung, speichern };
