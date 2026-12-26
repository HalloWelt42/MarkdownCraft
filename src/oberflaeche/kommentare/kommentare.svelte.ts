/**
 * Kommentare in der Hülle: verbindet den Stand der offenen Seite (`kern/kommentare/stand.svelte.ts`) mit dem
 * Editor und der Spalte.
 *
 * - Welche Seite gilt, sagt `kommentareMoeglich` (zustand/kommentarseite.ts); wechselt sie, liest der Stand neu.
 * - Die Fäden gehen mit ihren Ankern in den Editor, der die Stellen hinterlegt; der gewählte Faden ist dort und in der
 *   Spalte hervorgehoben. Ein Klick auf eine Stelle wählt ihren Faden, ein Klick auf einen Faden springt zur Stelle.
 * - Nach dem Speichern der Seite bekommen Fäden, deren Text sich verschoben oder geändert hat, einen neuen Anker; die
 *   Markdown-Datei bleibt dabei, wie sie ist. Nicht gefundene behalten ihren alten Anker und bleiben stehen.
 * - Neu gelesen wird, wenn ein anderes Gerät die Datei ändert, beim Zurückkommen ins Fenster und wenn das Netz
 *   wiederkommt.
 */
import { untrack } from 'svelte';
import type { RelPfad } from '../../ablage/schnittstelle';
import type { KommentarAnbindung, KommentarFaden } from '../../editor/vertrag';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { begleitPfad } from '../../ablage/begleitdateien';
import { dokumente } from '../../kern/dokument.svelte';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { ereignisse } from '../../kern/ereignisse';
import { ankerVeraltet } from '../../kern/kommentare/anker';
import { istBlockAnker, istTextAnker, type Faden, type Kommentar, type KommentarAnker } from '../../kern/kommentare/modell';
import { KommentarStand } from '../../kern/kommentare/stand.svelte';
import { netz } from '../../kern/netz.svelte';
import { T } from '../../texte/huelle';
import { fehlerText } from '../logik/fehler';
import { istTelefon } from '../schreibseite/geraet';
import { zugang } from '../tauri/zugang.svelte';
import { anzeige } from '../zustand/anzeige.svelte';
import { bestaetigen } from '../zustand/dialoge.svelte';
import { kommentareMoeglich, kommentareSichtbar, kommentareZeigen } from '../zustand/flaechen';
import { melden } from '../zustand/meldungen.svelte';
import { sitzung } from '../zustand/sitzung.svelte';

// ---------- Autor ----------

/** Name an neuen Kommentaren ohne eigene Angabe: Konto der Anmeldung, Name des Geräts in der App, sonst die Geräteart. */
export function kommentarAutorStandard(): string {
  const stand = zugang.stand;
  const name = stand?.konto?.trim() || stand?.geraet?.name?.trim();
  if (name) return name;
  if (istTelefon()) return T.kommentare.geraete.telefon;
  return anzeige.beruehrung ? T.kommentare.geraete.tablet : T.kommentare.geraete.rechner;
}

export function kommentarAutor(): string {
  return einstellungen.kommentarName.trim() || kommentarAutorStandard();
}

// ---------- Zustand ----------

export const kommentare = new KommentarStand({ autor: kommentarAutor });

class KommentarAnsicht {
  /** Gewählter Faden: im Text und in der Spalte hervorgehoben. */
  aktiv = $state<string | null>(null);
  /** Neuer Kommentar zu dieser Stelle: Die Eingabe steht oben in der Spalte. */
  neu = $state.raw<KommentarAnker | null>(null);
  /** Steigt, sobald der Editor die Stellen neu kennt (Reihenfolge in der Spalte, nicht gefundene). */
  stellenStand = $state(0);
  /** Erledigte Fäden stehen in der Spalte. */
  erledigteZeigen = $state(false);
}

export const kommentarAnsicht = new KommentarAnsicht();

/** Fäden mit Stelle im Text, wie der Editor sie braucht. */
function editorFaeden(faeden: readonly Faden[]): KommentarFaden[] {
  return faeden.flatMap((f) => (f.wurzel?.anker ? [{ id: f.id, anker: f.wurzel.anker, erledigt: !!f.wurzel.erledigt }] : []));
}

/** Gehört der Stand zu dieser Seite? */
function standVon(seite: RelPfad | undefined): boolean {
  return !!seite && kommentare.dateiPfad === begleitPfad('kommentare', seite);
}

// ---------- Anbindung an den Editor ----------

export const kommentarAnbindung: KommentarAnbindung = {
  moeglich: () => kommentareMoeglich() && kommentare.aenderbar,
  neu: (anker) => {
    kommentarAnsicht.neu = anker;
    kommentarAnsicht.aktiv = null;
    kommentareZeigen(true);
  },
  gewaehlt: (id) => {
    kommentarAnsicht.aktiv = id;
    if (!kommentareSichtbar()) kommentareZeigen(true);
  },
};

/** Gefundene Stellen in der Reihenfolge des Texts; null ohne Editor (Quelltext). */
export function kommentarReihenfolge(): string[] | null {
  void kommentarAnsicht.stellenStand;
  void sitzung.textStand;
  const editor = sitzung.editor;
  if (!editor?.kommentarStellen || sitzung.ansicht === 'quelltext') return null;
  return editor.kommentarStellen().map((s) => s.id);
}

/** Wählt einen Faden in der Spalte: hebt ihn hervor und springt zu seiner Stelle. */
export function fadenWaehlen(id: string): void {
  kommentarAnsicht.aktiv = id;
  sitzung.editor?.kommentarZeigen?.(id, true);
}

// ---------- Handlungen ----------

function fehlerMelden(r: { ok: false; fehler: Parameters<typeof fehlerText>[0] }): void {
  melden(fehlerText(r.fehler, 'kommentar'), 'fehler');
}

/** Speichert den neuen Kommentar der Eingabe oben in der Spalte. */
export async function neuSpeichern(text: string): Promise<void> {
  const anker = kommentarAnsicht.neu;
  const inhalt = text.trim();
  if (!anker || !inhalt) return;
  kommentarAnsicht.neu = null;
  const lauf = kommentare.anlegen(anker, inhalt);
  sitzung.editor?.kommentarBeenden?.();
  const r = await lauf;
  if (!r.ok) return fehlerMelden(r);
  if (kommentarAnsicht.aktiv === null) kommentarAnsicht.aktiv = r.wert;
}

export function neuVerwerfen(): void {
  kommentarAnsicht.neu = null;
  sitzung.editor?.kommentarBeenden?.();
}

export async function antworten(zu: string, text: string): Promise<void> {
  const inhalt = text.trim();
  if (!inhalt) return;
  const r = await kommentare.antworten(zu, inhalt);
  if (!r.ok) fehlerMelden(r);
}

export async function bearbeiten(id: string, text: string): Promise<void> {
  const inhalt = text.trim();
  if (!inhalt) return;
  const r = await kommentare.bearbeiten(id, inhalt);
  if (!r.ok) fehlerMelden(r);
}

export async function erledigen(id: string, erledigt: boolean): Promise<void> {
  const r = await kommentare.erledigen(id, erledigt);
  if (!r.ok) fehlerMelden(r);
  else if (erledigt && kommentarAnsicht.aktiv === id && !kommentarAnsicht.erledigteZeigen) kommentarAnsicht.aktiv = null;
}

/** Kurzform eines Kommentars für die Rückfrage: Autor und der Anfang des Texts. */
function kurz(k: Kommentar): string {
  const text = k.text.replace(/\s+/g, ' ').trim();
  return `${k.autor}: ${text.length > 80 ? `${text.slice(0, 77)} ...` : text}`;
}

/**
 * Löscht nach Rückfrage mit allem, was wegkommt: der Kommentar, beim ersten eines Fadens auch die Antworten. Gelöscht wird
 * genau, was die Rückfrage zeigt; eine Antwort, die währenddessen auf einem anderen Gerät entsteht, bleibt.
 */
export async function loeschen(id: string): Promise<void> {
  const folgen = kommentare.loeschFolgen(id);
  const datei = kommentare.dateiPfad;
  const seite = dokumente.zustand.aktuell?.pfad;
  if (folgen.length === 0 || !datei || !seite) return;
  const antworten = folgen.length - 1;
  const ja = await bestaetigen({
    titel: T.kommentare.loeschenTitel,
    text: antworten > 0 ? T.kommentare.loeschenFadenText(antworten) : T.kommentare.loeschenText,
    knopf: T.kommentare.loeschen,
    gefahr: true,
    angaben: [
      { name: T.kommentare.loeschenSeite, wert: seite },
      { name: T.kommentare.loeschenDatei, wert: datei },
    ],
    abschnitte: [{ titel: T.kommentare.loeschenListe, symbol: 'fa-regular fa-comment', eintraege: folgen.map(kurz) }],
  });
  if (!ja) return;
  if (kommentarAnsicht.aktiv === id) kommentarAnsicht.aktiv = null;
  const r = await kommentare.loeschen(folgen.map((k) => k.id));
  if (!r.ok) fehlerMelden(r);
}

/** Neuer Kommentar zur ganzen Seite: Spalte und Seitenmenü. */
export function seiteKommentieren(): void {
  if (!kommentarSeiteGeht()) return;
  sitzung.editor?.kommentarBeenden?.();
  kommentarAnsicht.neu = { seite: true };
  kommentarAnsicht.aktiv = null;
  kommentareZeigen(true);
}

/** Geht ein Kommentar zur ganzen Seite? Auch in Lesen und Quelltext, die Seite selbst ändert sich nie. */
export function kommentarSeiteGeht(): boolean {
  return kommentareMoeglich() && kommentare.aenderbar;
}

/** Kürzel und Befehl: neuer Kommentar zur Auswahl im Editor. */
export function kommentarZurAuswahl(): void {
  if (sitzung.editor?.kommentarBeginnen?.()) return;
  melden(T.kommentare.ohneAuswahl, 'info');
}

/** Geht gerade ein neuer Kommentar (Befehl, Kürzel)? */
export function kommentarGeht(): boolean {
  return kommentareMoeglich() && kommentare.aenderbar && !!sitzung.editor?.kommentarBeginnen && sitzung.ansicht !== 'quelltext';
}

// ---------- Anbinden ----------

/**
 * Braucht der Faden einen neuen Anker? Eine Textstelle, wenn sie sich spürbar geändert hat (`ankerVeraltet`), ein Block,
 * wenn sein Inhalt (Fingerabdruck, Auszug) oder seine Nummer anders ist. Die ganze Seite nie.
 */
function ankerNeuNoetig(alt: KommentarAnker, neu: KommentarAnker): boolean {
  if (istTextAnker(alt) && istTextAnker(neu)) return ankerVeraltet(alt, neu);
  if (istBlockAnker(alt) && istBlockAnker(neu)) {
    const a = alt.block;
    const n = neu.block;
    return a.art !== n.art || a.nr !== n.nr || a.abdruck !== n.abdruck || a.auszug !== n.auszug;
  }
  return false;
}

/** Nach dem Speichern der Seite: neue Anker für Fäden, deren Stelle sich spürbar geändert hat. */
function ankerNachziehen(pfad: RelPfad): void {
  if (!standVon(pfad) || dokumente.zustand.aktuell?.pfad !== pfad) return;
  const editor = sitzung.editor;
  // Nicht gefundene Stellen noch einmal suchen: Kam der Text zurück (Rückgängig, Einfügen), ist die Stelle wieder da.
  if (editor?.kommentareSetzen) {
    editor.kommentareSetzen(editorFaeden(kommentare.faeden));
    kommentarAnsicht.stellenStand++;
  }
  if (!kommentare.aenderbar) return;
  const jetzt = editor?.kommentarAnker?.();
  if (!jetzt || jetzt.size === 0) return;
  const neu: { id: string; anker: KommentarAnker }[] = [];
  for (const k of kommentare.kommentare) {
    const a = k.anker && jetzt.get(k.id);
    if (k.anker && a && ankerNeuNoetig(k.anker, a)) neu.push({ id: k.id, anker: a });
  }
  if (neu.length === 0) return;
  void kommentare.ankerSetzen(neu).then((r) => {
    if (!r.ok) fehlerMelden(r);
  });
}

function neuLesen(): void {
  if (kommentare.lage !== 'aus') void kommentare.neuLaden();
}

/** Meldet die Kommentare an (einmal in der Wurzel der Hülle); liefert die Abmeldung. */
export function kommentareAnbinden(): () => void {
  /** Dokument, zu dem Auswahl und Eingabe gehören; Umbenennen und Verschieben behalten dasselbe. */
  let dokument: object | null = null;
  const effekte = $effect.root(() => {
    // Seite wechselt (Öffnen, Umbenennen, Verschieben): deren Kommentare lesen.
    $effect(() => {
      const moeglich = kommentareMoeglich();
      const dok = dokumente.zustand.aktuell;
      const bereich = moeglich ? arbeitsbereich.zustand.bereich : null;
      const seite = moeglich ? (dok?.pfad ?? null) : null;
      untrack(() => {
        if (dok !== dokument || !seite) {
          kommentarAnsicht.aktiv = null;
          kommentarAnsicht.neu = null;
        }
        dokument = dok;
        kommentare.oeffnen(bereich, seite);
      });
    });
    // Fäden in den Editor, sobald er da ist oder sie sich ändern; nie die einer anderen Seite.
    $effect(() => {
      const editor = sitzung.editor;
      const faeden = standVon(dokumente.zustand.aktuell?.pfad) ? editorFaeden(kommentare.faeden) : [];
      if (!editor?.kommentareSetzen) return;
      untrack(() => {
        editor.kommentareSetzen!(faeden);
        kommentarAnsicht.stellenStand++;
      });
    });
    // Gewählter Faden im Text hervorgehoben.
    $effect(() => {
      const editor = sitzung.editor;
      const aktiv = kommentarAnsicht.aktiv;
      untrack(() => editor?.kommentarZeigen?.(aktiv));
    });
    // Netz wieder da: was ohne Netz nicht kam, jetzt lesen.
    $effect(() => {
      if (netz.online && netz.zustand !== 'ohne_netz') untrack(neuLesen);
    });
  });
  const sichtbar = () => {
    if (document.visibilityState === 'visible') neuLesen();
  };
  window.addEventListener('focus', neuLesen);
  document.addEventListener('visibilitychange', sichtbar);
  const abmelden = [
    ereignisse.an('gespeichert', ({ pfad }) => ankerNachziehen(pfad)),
    ereignisse.an('aussenGeaendert', ({ aenderungen }) => {
      const datei = kommentare.dateiPfad;
      if (datei && aenderungen.some((a) => a.pfad === datei || a.art === 'unklar')) neuLesen();
    }),
  ];
  return () => {
    effekte();
    abmelden.forEach((f) => f());
    window.removeEventListener('focus', neuLesen);
    document.removeEventListener('visibilitychange', sichtbar);
  };
}
