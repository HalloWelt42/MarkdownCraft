/**
 * Tabs: Einstellung "Seiten in Tabs öffnen", aus als Standard, am Telefon und im Einzeldatei-Modus nie.
 *
 * Die Leiste hält nur Verweise (`logik/tabs.ts`), das offene Dokument bleibt allein im Dokument-Kern. Jeder Weg zu
 * einer Seite (Baum, Link, Suche, Zurück) wirkt im aktiven Tab; ein neuer Tab entsteht über `inNeuemTab` (Mittelklick,
 * Cmd- bzw. Strg-Klick, Kontextmenü in Baum und Text). Einen Tab wählen heißt, seine Seite zu öffnen: Mit
 * automatischem Speichern wird vorher gespeichert, sonst fragt MarkdownCraft wie bei jedem Wechsel nach.
 *
 * Gemerkt wird je Bereich im Speicher des Browsers bzw. der App (`klartext.tabs.<Bereich>`), so stehen nach dem
 * Neuladen dieselben Tabs da. Umbenennen und Verschieben ziehen die Tabs mit, der Papierkorb nimmt sie weg, auch wenn
 * die Leiste gerade aus ist. Was sich ohne Wissen der App geändert hat, während die Leiste nicht zusah, gleicht
 * sie nach dem Binden einmal mit dem Seitenbaum ab, sobald er gelesen ist: Tabs ohne Seite fallen weg. Danach halten
 * allein die Ereignisse die Leiste aktuell; ein späterer Baum ist kein Anlass, denn der Kern liest ihn nach einem Umbau
 * neu, bevor er dessen Ereignis sendet (der Tab einer umbenannten Seite fiele sonst weg).
 *
 * Änderungen von außen (`vonAussen`): Ein erkennbarer Umzug eines anderen Geräts zieht den Tab mit; was gelöscht ist
 * oder nach `unklar` im neu gelesenen Baum fehlt, fällt weg, und eine Meldung nennt es. Der Kern meldet sie erst nach
 * einem laufenden eigenen Umbau, dessen Ereignis also vorher.
 */
import { untrack } from 'svelte';
import type { RelPfad } from '../../ablage/schnittstelle';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { plattform } from '../../kern/befehle';
import { dokumente } from '../../kern/dokument.svelte';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { ereignisse } from '../../kern/ereignisse';
import { T } from '../../texte/huelle';
import { dateiName, ohneEndung } from '../../kern/pfade';
import { dazu, entfernt, geschlossenVonAussen, gezeigt, KEINE_TABS, nurSeiten, ohne, tabStandLesen, tabStandSchreiben, umgezogen, verschoben, vonAussen, type TabStand } from '../logik/tabs';
import { melden } from '../zustand/meldungen.svelte';
import { einzelModus } from '../zustand/modus';
import { istTelefon } from '../schreibseite/geraet';
import { nachfolgerAnmelden, oeffnetAlsSeite, seiteOeffnen, sichtbareSeite } from './aktionen';
import { sitzung } from '../zustand/sitzung.svelte';
import { freigeben } from './verlassen';

const schluessel = (bereichId: string) => `klartext.tabs.${bereichId}`;

/** Gibt es hier Tabs (Bereich mit Ordner, nicht am Telefon)? */
export function tabsMoeglich(): boolean {
  return !!arbeitsbereich.zustand.bereich && !einzelModus() && !istTelefon();
}

/** Sind Tabs eingeschaltet und möglich? */
export function tabsAn(): boolean {
  return einstellungen.tabs && tabsMoeglich();
}

/** Will dieser Klick einen neuen Tab (Mittelklick, Cmd- bzw. Strg-Klick), und gibt es Tabs? */
export function klickWillNeuenTab(e: MouseEvent): boolean {
  if (!tabsAn()) return false;
  return e.button === 1 || (e.button === 0 && (plattform === 'mac' ? e.metaKey : e.ctrlKey));
}

class TabLeiste {
  stand = $state.raw<TabStand>(KEINE_TABS);
  /** Bereich, dessen Tabs gerade gelten; null, solange Tabs aus sind. */
  bereichId = $state<string | null>(null);
  /** Die nächste gezeigte Seite ist die erste nach dem Laden: Sie kommt neben die gemerkten Tabs. */
  private frisch = false;
  /** Die gemerkten Tabs sind seit dem Binden noch nicht mit dem Seitenbaum abgeglichen. */
  private abgleichOffen = false;

  binden(bereichId: string | null): void {
    if (bereichId === this.bereichId) return;
    this.bereichId = bereichId;
    this.stand = bereichId ? tabStandLesen(lesen(schluessel(bereichId))) : KEINE_TABS;
    this.frisch = true;
    this.abgleichOffen = bereichId !== null;
  }

  /** Einmal nach dem Binden, mit dem gelesenen Baum: Tabs ohne Seite fallen weg, `bleibt` ausgenommen. */
  abgleichen(istSeite: (pfad: RelPfad) => boolean, bleibt?: RelPfad): void {
    if (!this.abgleichOffen) return;
    this.abgleichOffen = false;
    this.setzen(nurSeiten(this.stand, istSeite, bleibt));
  }

  setzen(neu: TabStand): void {
    if (neu === this.stand) return;
    this.stand = neu;
    if (this.bereichId) schreiben(schluessel(this.bereichId), tabStandSchreiben(neu));
  }

  gezeigt(pfad: RelPfad | undefined): void {
    if (!this.bereichId || !pfad) return;
    this.setzen(gezeigt(this.stand, pfad, this.frisch));
    this.frisch = false;
  }

  /**
   * Ändert die Tabs eines Bereichs: die der Leiste sofort, sonst die gemerkten (Tabs aus, am Telefon, ein anderer
   * Bereich gebunden), damit beim nächsten Binden nichts Veraltetes zurückkommt.
   */
  aendern(bereichId: string, aendern: (s: TabStand) => TabStand): void {
    if (bereichId === this.bereichId) {
      this.setzen(aendern(this.stand));
      return;
    }
    const k = schluessel(bereichId);
    const roh = lesen(k);
    if (roh === null) return;
    const neu = tabStandSchreiben(aendern(tabStandLesen(roh)));
    if (neu !== roh) schreiben(k, neu);
  }
}

/** Tabs, die von außen wegfielen, gehen nicht stillschweigend: Eine Meldung nennt sie. */
function seitenWegMelden(pfade: RelPfad[]): void {
  if (pfade.length > 0) melden(T.tabs.seiteWeg(pfade.map((p) => ohneEndung(dateiName(p)))), 'info');
}

/** Die offene Seite, wenn sie zum Bereich `bereichId` gehört (das Dokument gehört immer zum offenen Bereich). */
function offeneSeiteIn(bereichId: string): RelPfad | undefined {
  return arbeitsbereich.zustand.bereich?.id === bereichId ? offenerPfad() : undefined;
}

/** Öffnet der Pfad eine Seite des Baums (und nicht etwa ein Heft)? */
function istSeite(pfad: RelPfad): boolean {
  const k = arbeitsbereich.knoten(pfad);
  return !!k && oeffnetAlsSeite(k);
}

function lesen(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}

function schreiben(k: string, wert: string): void {
  try {
    localStorage.setItem(k, wert);
  } catch {
    /* nicht speicherbar: gilt für diese Sitzung */
  }
}

export const tabs = new TabLeiste();

/**
 * Öffnet die Seite in einem neuen Tab rechts neben dem aktiven und zeigt sie. Ohne Tabs öffnet sie wie gewohnt. Erst
 * gibt die offene Seite frei, dann steht der Pfad fest: Ein Entwurf im Titel kann eine Unterseite mit umbenennen
 *.
 */
export async function inNeuemTab(pfad: RelPfad, anker?: string): Promise<boolean> {
  // Ein Heft oder Stapel öffnet seine eigene Ansicht, keinen Tab.
  const k = arbeitsbereich.knoten(pfad);
  if (!tabsAn() || (k && !oeffnetAlsSeite(k))) return seiteOeffnen(pfad, anker);
  const freigabe = await freigeben();
  if (!freigabe) return false;
  const ziel = freigabe.nach(pfad);
  const neu = !tabs.stand.pfade.includes(ziel);
  if (neu) tabs.setzen(dazu(tabs.stand, ziel));
  const ok = await seiteOeffnen(ziel, anker);
  // Nicht zu öffnen: Der neue Tab geht wieder.
  if (!ok && neu) tabs.setzen(ohne(tabs.stand, ziel).stand);
  return ok;
}

/** Pfad der offenen Seite, auch hinter einer Sonderansicht, oder der sehr großen Datei in Ausschnitten. */
function offenerPfad(): RelPfad | undefined {
  const sonder = sitzung.sonderansicht;
  return sonder?.art === 'grosseDatei' ? sonder.pfad : dokumente.zustand.aktuell?.pfad;
}

export async function tabWaehlen(pfad: RelPfad): Promise<void> {
  const ok = await seiteOeffnen(pfad);
  // Die Seite gibt es nicht mehr (etwa außerhalb gelöscht): Ihr Tab geht.
  if (!ok && !arbeitsbereich.knoten(pfad)) tabs.setzen(ohne(tabs.stand, pfad).stand);
}

/**
 * Schließt einen Tab. Ist seine Seite zu sehen, kommt vorher der Nachbar (rechts, sonst links) wie bei jedem Wechsel.
 * Ist es der letzte Tab oder liegt die Seite hinter Begriffen oder der Handschrift, schließt nur die Seite, und die
 * Ansicht bleibt. Bleibt etwas ungespeichert, bricht die Rückfrage ab oder geht ein Entwurf im Seitenkopf nicht, bleibt
 * der Tab. Erst gibt die offene Seite frei, dann stehen Tab und Nachbar fest: Ein Entwurf im Titel benennt die Seite
 * und damit ihren Tab um.
 */
export async function tabSchliessen(pfad: RelPfad): Promise<void> {
  // Eine sehr große Datei in Ausschnitten ist kein offenes Dokument: Es gibt nichts zu sichern.
  if (sitzung.sonderansicht?.art === 'grosseDatei' && sitzung.sonderansicht.pfad === pfad) {
    const { naechster, stand } = ohne(tabs.stand, pfad);
    if (naechster && !(await seiteOeffnen(naechster))) return;
    if (!naechster) sitzung.sonderansicht = null;
    tabs.setzen(naechster ? ohne(tabs.stand, pfad).stand : { ...stand, aktiv: null });
    return;
  }
  if (dokumente.zustand.aktuell?.pfad !== pfad) {
    tabs.setzen(ohne(tabs.stand, pfad).stand);
    return;
  }
  const freigabe = await freigeben();
  if (!freigabe) return;
  const jetzt = freigabe.nach(pfad);
  const { naechster } = ohne(tabs.stand, jetzt);
  if (naechster && sichtbareSeite() === jetzt) {
    if (await seiteOeffnen(naechster)) tabs.setzen(ohne(tabs.stand, jetzt).stand);
    return;
  }
  await dokumente.schliessen();
  if (dokumente.zustand.aktuell?.pfad === jetzt) {
    melden(T.speichern.nichtGesichert, 'fehler');
    return;
  }
  // Keine Seite offen, also kein aktiver Tab: Die nächste Seite kommt dazu, statt einen Tab zu ersetzen.
  tabs.setzen({ ...ohne(tabs.stand, jetzt).stand, aktiv: null });
}

export function tabVerschieben(pfad: RelPfad, stelle: number): void {
  tabs.setzen(verschoben(tabs.stand, pfad, stelle));
}

/**
 * Bindet die Leiste an Bereich, offene Seite und die Ereignisse des Kerns (einmal in der Wurzel der Hülle); liefert
 * die Abmeldung.
 */
export function tabsAnbinden(): () => void {
  const abmelden = [
    ereignisse.an('verschoben', ({ bereich, umzuege }) => tabs.aendern(bereich.id, (s) => umgezogen(s, umzuege))),
    ereignisse.an('entfernt', ({ bereich, pfade }) => tabs.aendern(bereich.id, (s) => entfernt(s, pfade))),
    // Außerhalb gelöscht: Die offene Seite bleibt, solange der Kern sie hält (er klärt das mit dir). Sie gehört zum
    // offenen Bereich; kommt die Meldung für einen anderen (er wurde gerade gewechselt), schützt sie dort nichts. Den
    // Baum kennt nur der offene Bereich; für einen anderen gleicht die Leiste beim nächsten Binden ab.
    ereignisse.an('aussenGeaendert', ({ bereich, aenderungen }) => {
      const offen = arbeitsbereich.zustand.bereich?.id === bereich.id;
      const baum = offen && arbeitsbereich.zustand.baumGelesen ? istSeite : null;
      const sichtbar = tabsAn() && tabs.bereichId === bereich.id ? tabs.stand : null;
      tabs.aendern(bereich.id, (s) => vonAussen(s, aenderungen, baum, offeneSeiteIn(bereich.id)));
      if (sichtbar) seitenWegMelden(geschlossenVonAussen(sichtbar, tabs.stand, aenderungen, baum));
    }),
    // Nach dem Papierkorb der offenen Seite kommt der Nachbar-Tab.
    nachfolgerAnmelden(() => (tabs.bereichId ? (tabs.stand.aktiv ?? undefined) : undefined)),
  ];
  const effekte = $effect.root(() => {
    $effect(() => {
      const id = tabsAn() ? (arbeitsbereich.zustand.bereich?.id ?? null) : null;
      untrack(() => tabs.binden(id));
    });
    $effect(() => {
      const pfad = offenerPfad();
      void tabs.bereichId;
      untrack(() => tabs.gezeigt(pfad));
    });
    // Nach dem Binden: Abgleich mit den Seiten, sobald der Baum dieses Bereichs gelesen ist.
    $effect(() => {
      const { bereich, baumGelesen } = arbeitsbereich.zustand;
      if (!bereich || !baumGelesen || tabs.bereichId !== bereich.id) return;
      untrack(() => tabs.abgleichen(istSeite, offenerPfad()));
    });
  });
  return () => {
    abmelden.forEach((f) => f());
    effekte();
  };
}
