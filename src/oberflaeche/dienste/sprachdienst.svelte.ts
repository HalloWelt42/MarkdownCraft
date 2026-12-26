/**
 * Übersetzen und Vorlesen, die Seite der Hülle. Übersetzt wird über die Anbindung "uebersetzen" des
 * Sync-Dienstes (KiZentrale, Modelle mit der Fähigkeit Übersetzen), vorgelesen über "vorlesen" (Vertonung). Welche
 * Modelle und Stimmen gelten, steht in den Einstellungen (`einstellungen.sprachdienste`); dieser Dienst holt die Listen,
 * teilt große Aufträge in Stapel, die der Dienst annimmt, und reicht dem Editor seine Anbindung (`SprachAnbindung`).
 */
import { untrack } from 'svelte';
import type { SprachAnbindung, SprachUebersetzung } from '../../editor/vertrag';
import { AnbindungsFehler, UEBERSETZEN, VORLESEN, anbindungen, type AnbindungLage, type Stimme, type Uebersetzer } from '../../kern/anbindungen.svelte';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { SPRACHEN, istSprache, type Sprache } from '../../sprache/sprachen';
import { stimmName, stimmeAufloesen } from '../../sprache/einstellung';
import { T } from '../../texte/huelle';
import { AUSGABE } from '$ausgabe';
import { vorleser } from './vorleser.svelte';

/** Grenzen eines Auftrags, wie der Sync-Dienst sie prüft (anbindungen/uebersetzen.py). */
export const GRENZEN = { stuecke: 80, zeichenJeStueck: 6000, zeichenGesamt: 12000 } as const;

export function sprachName(id: string): string {
  return istSprache(id) ? T.sprachdienst.sprachen[id] : id;
}

/** Sprachen zur Wahl, nach Namen geordnet (Deutsch zuerst). */
export function sprachListe(): { id: Sprache; name: string }[] {
  const [deutsch, ...rest] = SPRACHEN.map((id) => ({ id, name: sprachName(id) }));
  return [deutsch, ...rest.sort((a, b) => a.name.localeCompare(b.name))];
}

/**
 * Teilt Stücke in Stapel innerhalb der Grenzen. Ein Stück über der Grenze je Stück kommt in keinen Stapel; es bleibt
 * im Original (`zuLang`).
 */
export function stapeln(stuecke: string[]): { stapel: number[][]; zuLang: number[] } {
  const stapel: number[][] = [];
  const zuLang: number[] = [];
  let jetzt: number[] = [];
  let zeichen = 0;
  stuecke.forEach((text, i) => {
    if (text.length > GRENZEN.zeichenJeStueck) {
      zuLang.push(i);
      return;
    }
    if (jetzt.length && (jetzt.length >= GRENZEN.stuecke || zeichen + text.length > GRENZEN.zeichenGesamt)) {
      stapel.push(jetzt);
      jetzt = [];
      zeichen = 0;
    }
    jetzt.push(i);
    zeichen += text.length;
  });
  if (jetzt.length) stapel.push(jetzt);
  return { stapel, zuLang };
}

class Sprachdienst {
  /** Modelle der KiZentrale, die übersetzen können; null, solange nicht geholt. */
  uebersetzer = $state.raw<Uebersetzer[] | null>(null);
  stimmen = $state.raw<Stimme[] | null>(null);
  /** Fehler beim Holen der Listen (für die Einstellungen). */
  listenFehler = $state('');
  private holen: Promise<void> | null = null;

  /**
   * Holt Modelle und Stimmen (einmal; `neu` holt erneut). Erst wenn der Sync-Dienst angebunden ist; ist er es noch
   * nicht, bleibt nichts gemerkt, und der nächste Aufruf versucht es wieder.
   */
  listenHolen(neu = false): Promise<void> {
    if (this.holen && !neu) return this.holen;
    const lauf = (async () => {
      await anbindungen.starten();
      this.listenFehler = '';
      const [modelle, stimmen] = await Promise.allSettled([
        anbindungen.kannUebersetzen() ? anbindungen.uebersetzerHolen(T.sprachdienst.uebersetzenFehler) : Promise.resolve([]),
        anbindungen.kannVorlesen() ? anbindungen.stimmenHolen(T.sprachdienst.vorlesenFehler) : Promise.resolve([]),
      ]);
      this.uebersetzer = modelle.status === 'fulfilled' ? modelle.value : [];
      this.stimmen = stimmen.status === 'fulfilled' ? stimmen.value : [];
      const fehler = [modelle, stimmen].find((e) => e.status === 'rejected');
      if (fehler && fehler.status === 'rejected') this.listenFehler = fehler.reason instanceof Error ? fehler.reason.message : String(fehler.reason);
      // Ohne Verbindung gilt die leere Liste nur bis zum nächsten Versuch.
      if (!anbindungen.kannUebersetzen() && !anbindungen.kannVorlesen()) this.holen = null;
    })();
    this.holen = lauf;
    return lauf;
  }

  /**
   * Das Modell für einen Auftrag: das gewählte, sonst das erste freigegebene (geladene zuerst). Der Ersatz nur, wenn er
   * ein anderes Modell ist.
   */
  modellWahl(): { modell: string; ersatz?: string } | null {
    const liste = (this.uebersetzer ?? []).filter((m) => m.erlaubt);
    const wahl = einstellungen.sprachdienste;
    const haupt = liste.find((m) => m.id === wahl.uebersetzer) ?? liste.find((m) => m.geladen) ?? liste[0];
    if (!haupt) return null;
    const ersatz = liste.find((m) => m.id === wahl.ersatz && m.id !== haupt.id);
    return { modell: haupt.id, ersatz: ersatz?.id };
  }

  /** Name eines Modells für die Anzeige ("qwen/qwen3-next-80b" → sein Name aus der Liste). */
  modellName(id: string): string {
    return this.uebersetzer?.find((m) => m.id === id)?.name ?? id;
  }

  stimmeName(id: string): string {
    const stimme = this.stimmen?.find((s) => s.id === id);
    return stimme?.name ?? stimmName(id.replace(/^katalog:/, ''));
  }

  /** Die Stimme zum Vorlesen: die gewählte, wenn die Vertonung sie anbietet, sonst die eigene Vorgabe (Zeit-Stimme). */
  standardStimme(): string {
    return stimmeAufloesen(einstellungen.sprachdienste.stimme, this.stimmen);
  }

  /** Wie `standardStimme`, aber erst, wenn die Liste der Vertonung da ist. */
  async vorleseStimme(): Promise<string> {
    // Ohne Liste spricht die gespeicherte Wahl oder der letzte Ausweg; ein Fehler steht dann in `listenFehler`.
    if (!this.stimmen?.length) await this.listenHolen(!!this.stimmen).catch(() => undefined);
    return this.standardStimme();
  }

  /** Stimmen zur Wahl, eigene zuerst, je Gruppe nach Namen. */
  stimmGruppen(): { eigene: Stimme[]; fremd: Stimme[]; eingebaut: Stimme[] } {
    const nachName = (a: Stimme, b: Stimme) => this.stimmeName(a.id).localeCompare(this.stimmeName(b.id), 'de');
    const alle = this.stimmen ?? [];
    return {
      eigene: alle.filter((s) => s.bereich === 'privat').sort(nachName),
      fremd: alle.filter((s) => s.bereich === 'fremd').sort(nachName),
      eingebaut: alle.filter((s) => s.bereich === 'katalog').sort(nachName),
    };
  }

  /**
   * Übersetzt Stücke in Stapeln. `fortschritt` meldet nach jedem Stapel, welche Stücke fertig sind. Stücke über der
   * Grenze und solche, deren Übersetzung nicht stimmte, kommen in `unveraendert` und stehen im Original da.
   */
  async uebersetzen(
    stuecke: string[],
    nach: string,
    signal: AbortSignal,
    optionen: { von?: string; modell?: string; fortschritt?: (fertig: Map<number, string>, stapel: number, stapelGesamt: number) => void } = {},
  ): Promise<SprachUebersetzung> {
    if (!this.uebersetzer) await this.listenHolen();
    const wahl = optionen.modell ? { modell: optionen.modell, ersatz: this.modellWahl()?.ersatz } : this.modellWahl();
    if (!wahl) throw new AnbindungsFehler(T.sprachdienst.keinUebersetzer, null);
    const { stapel, zuLang } = stapeln(stuecke);
    const ergebnis = [...stuecke];
    const unveraendert = [...zuLang];
    const fertig = new Map<number, string>();
    let modell = wahl.modell;
    let von = optionen.von;
    const beginn = performance.now();
    for (const [n, indizes] of stapel.entries()) {
      signal.throwIfAborted();
      const u = await anbindungen.uebersetzen(
        { stuecke: indizes.map((i) => stuecke[i]), nach, von: optionen.von, modell: wahl.modell, ersatz: wahl.ersatz },
        T.sprachdienst.uebersetzenFehler,
        signal,
      );
      indizes.forEach((i, k) => {
        ergebnis[i] = u.stuecke[k];
        fertig.set(i, u.stuecke[k]);
      });
      unveraendert.push(...u.unveraendert.map((k) => indizes[k]));
      modell = u.modell || modell;
      von = von ?? u.von;
      optionen.fortschritt?.(fertig, n + 1, stapel.length);
    }
    return { stuecke: ergebnis, unveraendert: unveraendert.sort((a, b) => a - b), modell: this.modellName(modell), von, ms: performance.now() - beginn };
  }
}

export const sprachdienst = new Sprachdienst();
// Der Vorleser fragt hier nach der Stimme; so kennt er den Sprachdienst nicht (kein Kreis der Module).
vorleser.stimmeHolen = () => sprachdienst.vorleseStimme();

/** Gibt es in dieser Ausgabe Übersetzen und Vorlesen überhaupt (Anbindungen)? */
export const SPRACHDIENSTE_MOEGLICH = AUSGABE.faehigkeiten.anbindungen;

function sperrGrund(lage: AnbindungLage): string | null {
  return lage.art === 'gesperrt' ? lage.grund || T.sperre[lage.ursache] : null;
}

/** Die Anbindung für den Editor: Karte am markierten Text, Vorlesen eines Bereichs. */
export const sprachAnbindung: SprachAnbindung = {
  uebersetzenMoeglich: () => anbindungen.kannUebersetzen(),
  vorlesenMoeglich: () => anbindungen.kannVorlesen(),
  uebersetzenGesperrt: () => sperrGrund(anbindungen.lage(UEBERSETZEN)),
  vorlesenGesperrt: () => sperrGrund(anbindungen.lage(VORLESEN)),
  beiAenderung(rueckruf) {
    let erstes = true;
    return $effect.root(() => {
      $effect(() => {
        anbindungen.kannUebersetzen();
        anbindungen.kannVorlesen();
        if (erstes) {
          erstes = false;
          return;
        }
        untrack(rueckruf);
      });
    });
  },
  sprachen: () => sprachListe(),
  zielsprache: () => einstellungen.sprachdienste.zielsprache,
  zielspracheSetzen(id) {
    if (istSprache(id)) einstellungen.sprachdienste.zielsprache = id;
  },
  sprachName,
  uebersetzen: (stuecke, nach, signal) => sprachdienst.uebersetzen(stuecke, nach, signal),
  vorlesen: (von, bis) => vorleser.seiteVorlesen(von, bis),
  textVorlesen: (text, sprache) => vorleser.textVorlesen(text, sprache),
};
