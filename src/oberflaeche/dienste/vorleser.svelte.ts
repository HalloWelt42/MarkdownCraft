/**
 * Vorlesen: spielt Satz für Satz ab, was die Vertonung spricht, und hinterlegt beim Vorlesen einer Seite den
 * gesprochenen Satz im Text (Mitlesen). Die Leiste unten (VorleseLeiste.svelte) bedient diesen Zustand.
 *
 * Ablauf: Der Text wird in Abschnitte geteilt (höchstens 7000 Zeichen, an Absätzen oder Satzenden). Ein Abschnitt kommt
 * als Strom von Sätzen mit Ton; der nächste wird erst geholt, wenn nur noch wenige Sätze vorrätig sind. Stimme oder
 * Tempo ändern heißt: ab dem gesprochenen Satz neu holen. Die Zählung "Satz n von m" kommt aus der Satzerkennung des
 * Browsers über den ganzen Text, damit sie von Anfang an feststeht.
 *
 * Aufnahme behalten: Ist es an, kommt ein Abschnitt, der schon einmal ganz gesprochen wurde, aus der
 * Ablage im Gerät (tonablage.ts) und spielt sofort; ein neu gesprochener wird nach seinem Ende dort abgelegt. Geschaltet
 * und gelöscht wird nur in der Leiste (eine Taste: tippen schaltet, halten löscht die Aufnahme dieses Textes). Die Wahl
 * einer Stimme in der Leiste gilt auch fürs nächste Mal.
 *
 * Vorab vertonen: Eine Taste der Leiste lässt den ganzen Text mit der laufenden Stimme und dem laufenden
 * Tempo Abschnitt für Abschnitt sprechen und aufheben, ohne zu warten, bis das Vorlesen dort ist; danach spielt er am
 * Stück. Was die Vertonung gerade spricht, steht in `inArbeit`: Vorlesen und Vorab warten dort aufeinander, statt
 * denselben Abschnitt zweimal sprechen zu lassen. Andere Stimme, anderes Tempo, Aufnahme aus oder Ende der Leiste
 * halten es an; Fertiges bleibt.
 */
import { untrack } from 'svelte';
import type { MarkdownCraftEditor } from '../../editor/vertrag';
import { abschnitte, positionVon, type Vorlesetext } from '../../editor/erweiterungen/basis/mitlesen';
import { AnbindungsFehler, anbindungen } from '../../kern/anbindungen.svelte';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { KATALOG_ERSATZ } from '../../sprache/einstellung';
import { T } from '../../texte/huelle';
import { ORT } from '../../texte/orte';
import { melden } from '../zustand/meldungen.svelte';
import { sitzung } from '../zustand/sitzung.svelte';
import { tonablage, tonSchluessel, type SatzTon, type TonAuftrag, type TonStand } from './tonablage';

/** So viele Sätze sollen vorrätig sein, bevor der nächste Abschnitt geholt wird. */
const VORRAT = 3;

interface Satz {
  /** Lage im ganzen Text (Zeichen). */
  von: number;
  bis: number;
  url: string;
}

interface SeitenQuelle {
  editor: MarkdownCraftEditor;
  vt: Vorlesetext;
  /** Aus, sobald sich die Seite ändert (die Lagen stimmen dann nicht mehr). */
  mitlesen: boolean;
  abmelden: () => void;
}

/** Anfänge der Sätze im Text, wie der Browser sie erkennt (Deutsch als Vorgabe). */
export function satzAnfaenge(text: string, sprache = 'de'): number[] {
  const anfaenge: number[] = [];
  const zerleger = new Intl.Segmenter(sprache, { granularity: 'sentence' });
  for (const teil of zerleger.segment(text)) if (teil.segment.trim()) anfaenge.push(teil.index);
  return anfaenge;
}

/** Nummer (ab 1) des Satzes, in dem das Zeichen `zeichen` liegt. */
export function satzNummer(anfaenge: number[], zeichen: number): number {
  let n = 0;
  for (const a of anfaenge) {
    if (a > zeichen) break;
    n++;
  }
  return Math.max(1, n);
}

function tonBlob(base64: string): Blob {
  const roh = atob(base64);
  const bytes = new Uint8Array(roh.length);
  for (let i = 0; i < roh.length; i++) bytes[i] = roh.charCodeAt(i);
  return new Blob([bytes], { type: 'audio/wav' });
}

class Vorleser {
  /** Die Leiste steht. */
  offen = $state(false);
  /** Es wird gesprochen (nicht angehalten). */
  laeuft = $state(false);
  /** Der nächste Satz ist noch nicht da. */
  wartet = $state(false);
  satzNr = $state(0);
  satzGesamt = $state(0);
  stimme = $state('');
  tempo = $state(1);
  /** Umfang der Aufnahme dieses Textes im Gerät (alle Stimmen und Tempi). */
  aufnahme = $state<TonStand>({ abschnitte: 0, bytes: 0 });
  /**
   * Vorab vertonen: läuft es, und welcher Anteil des ganzen Textes (0 bis 1, nach Zeichen) mit dieser Stimme
   * und diesem Tempo schon aufgehoben ist.
   */
  vorab = $state({ laeuft: false, anteil: 0 });
  /** Die Abschnitte dieses Textes, wie sie an die Vertonung gingen (auch nach einem Neubeginn mitten im Text). */
  private abschnittTexte = new Set<string>();
  /**
   * Die Stimme, die ohne neue Wahl spricht. Der Sprachdienst setzt sie (er kennt die Liste der Vertonung und löst die
   * Wahl auf); ohne ihn die gespeicherte Wahl oder die Katalogstimme.
   */
  stimmeHolen: () => Promise<string> = async () => einstellungen.sprachdienste.stimme || KATALOG_ERSATZ;

  private text = '';
  private sprache: string | undefined;
  private anfaenge: number[] = [];
  private saetze: Satz[] = [];
  private aktuell = -1;
  /** Ab hier wird vorgelesen (für das leise Gelesene). */
  private anfang = 0;
  private stromFertig = false;
  private lauf: AbortController | null = null;
  private seite: SeitenQuelle | null = null;
  private audio: HTMLAudioElement | null = null;
  private bedarf: (() => void) | null = null;
  private vorabLauf: AbortController | null = null;
  /** Abschnitte, die die Vertonung gerade spricht, nach Schlüssel; liefern die Sätze oder null (Abbruch, Fehler). */
  private inArbeit = new Map<string, Promise<SatzTon[] | null>>();

  constructor() {
    // Wechselt oder schließt die Seite, endet das Vorlesen einer Seite.
    $effect.root(() => {
      $effect(() => {
        const editor = sitzung.editor;
        untrack(() => {
          if (this.seite && this.seite.editor !== editor) this.beenden();
        });
      });
    });
  }

  /** Liest den Bereich `von` bis `bis` der offenen Seite vor, mit Mitlesen. */
  seiteVorlesen(von?: number, bis?: number): void {
    const editor = sitzung.editor;
    const vt = editor?.vorlesetext?.(von, bis);
    if (!editor || !vt || !vt.text.trim()) {
      melden(T.vorlesen.nichts);
      return;
    }
    this.beenden();
    const abmelden = editor.beiAenderung(() => this.seiteGeaendert());
    this.seite = { editor, vt, mitlesen: einstellungen.sprachdienste.mitlesen, abmelden };
    this.beginnen(vt.text, undefined);
  }

  /** Liest einen Text vor, der nicht auf der Seite steht. */
  textVorlesen(text: string, sprache?: string): void {
    if (!text.trim()) return;
    this.beenden();
    this.beginnen(text, sprache);
  }

  private beginnen(text: string, sprache: string | undefined): void {
    this.text = text;
    this.sprache = sprache;
    this.anfaenge = satzAnfaenge(text, sprache);
    this.satzGesamt = this.anfaenge.length;
    this.abschnittTexte = new Set(abschnitte(text).map((a) => a.text));
    void this.aufnahmeZaehlen();
    this.tempo = einstellungen.sprachdienste.tempo;
    this.offen = true;
    this.laeuft = true;
    this.wartet = true;
    const lauf = new AbortController();
    this.lauf = lauf;
    void this.stimmeHolen().then((stimme) => {
      if (lauf.signal.aborted) return;
      this.stimme = stimme;
      this.holen(0);
      void this.vorabZaehlen();
    });
  }

  /** Holt ab Zeichen `ab` neu (Anfang, Stimme oder Tempo geändert). */
  private holen(ab: number): void {
    this.lauf?.abort();
    this.tonAus();
    this.anfang = ab;
    this.satzNr = satzNummer(this.anfaenge, ab);
    this.laeuft = true;
    this.wartet = true;
    this.stromFertig = false;
    const lauf = new AbortController();
    this.lauf = lauf;
    void this.stroemen(ab, lauf.signal);
  }

  private auftrag(text: string): TonAuftrag {
    return { text, stimme: this.stimme, tempo: this.tempo, sprache: this.sprache };
  }

  private async stroemen(ab: number, signal: AbortSignal): Promise<void> {
    const teile = abschnitte(this.text.slice(ab));
    try {
      for (const teil of teile) {
        const basis = ab + teil.von;
        // Erst holen, wenn der Vorrat knapp wird.
        while (this.saetze.length - this.aktuell - 1 > VORRAT && !signal.aborted) await new Promise<void>((weiter) => (this.bedarf = weiter));
        if (signal.aborted) return;
        const auftrag = this.auftrag(teil.text);
        this.abschnittTexte.add(teil.text);
        const aufgehoben = einstellungen.sprachdienste.tonAufheben ? await tonablage.holen(auftrag) : null;
        if (signal.aborted) return;
        // Aufgehoben oder gerade vom Vorab gesprochen: die fertigen Sätze; sonst selbst sprechen lassen, Satz für Satz.
        const fertig = aufgehoben ?? (await this.inArbeit.get(await tonSchluessel(auftrag)));
        if (signal.aborted) return;
        if (fertig) for (const satz of fertig) this.satzDazu(basis, satz);
        else {
          await this.vertonen(auftrag, signal, (satz) => this.satzDazu(basis, satz));
          if (signal.aborted) return;
        }
      }
      this.stromFertig = true;
      if (this.wartet && this.aktuell >= this.saetze.length - 1) this.beenden();
    } catch (fehler) {
      if (signal.aborted) return;
      melden(fehler instanceof AnbindungsFehler ? fehler.message : T.sprachdienst.vorlesenFehler.keineVerbindung, 'fehler');
      // Was schon da ist, spielt zu Ende.
      this.stromFertig = true;
      if (this.wartet) this.beenden();
    }
  }

  /**
   * Lässt einen Abschnitt sprechen und hebt ihn auf, wenn "Aufnahme behalten" an ist und er ganz kam; `satzDa` bekommt
   * jeden Satz, sobald er da ist. Liefert die Sätze, null bei Abbruch; ein Fehler der Vertonung wirft.
   */
  private async vertonen(auftrag: TonAuftrag, signal: AbortSignal, satzDa?: (satz: SatzTon) => void): Promise<SatzTon[] | null> {
    const schluessel = await tonSchluessel(auftrag);
    let fertig!: (saetze: SatzTon[] | null) => void;
    const arbeit = new Promise<SatzTon[] | null>((r) => (fertig = r));
    this.inArbeit.set(schluessel, arbeit);
    const gesprochen: SatzTon[] = [];
    let ganz = false;
    try {
      for await (const zeile of anbindungen.vorlesen(auftrag, T.sprachdienst.vorlesenFehler, signal)) {
        if (signal.aborted) return null;
        if (zeile.art === 'fehler') throw new AnbindungsFehler(zeile.meldung, 503);
        if (zeile.art === 'ende') ganz = true;
        if (zeile.art !== 'satz') continue;
        const satz = { von: zeile.von, bis: zeile.bis, ton: tonBlob(zeile.ton) };
        gesprochen.push(satz);
        satzDa?.(satz);
      }
      if (!ganz || signal.aborted) return null;
      // Nur ganz Gesprochenes: Ein abgebrochener Abschnitt hätte beim nächsten Mal Lücken.
      if (einstellungen.sprachdienste.tonAufheben) {
        await tonablage.ablegen(auftrag, gesprochen);
        void this.aufnahmeZaehlen();
      }
      return gesprochen;
    } finally {
      fertig(ganz && !signal.aborted ? gesprochen : null);
      if (this.inArbeit.get(schluessel) === arbeit) this.inArbeit.delete(schluessel);
    }
  }

  /** Vorab vertonen an oder aus; schaltet "Aufnahme behalten" mit an, sonst bliebe nichts. */
  vorabUmschalten(): void {
    if (this.vorab.laeuft) {
      this.vorabAnhalten();
      melden(T.vorlesen.vorabAngehalten, 'info');
      return;
    }
    if (!this.offen || !this.stimme) return;
    if (!einstellungen.sprachdienste.tonAufheben) {
      einstellungen.sprachdienste.tonAufheben = true;
      melden(T.vorlesen.vorabBehalten(ORT.hier), 'info');
    }
    void this.vorabLaufen();
  }

  private vorabAnhalten(): void {
    this.vorabLauf?.abort();
    this.vorabLauf = null;
    this.vorab.laeuft = false;
  }

  private async vorabLaufen(): Promise<void> {
    const lauf = new AbortController();
    this.vorabLauf = lauf;
    this.vorab.laeuft = true;
    const text = this.text;
    try {
      for (const teil of abschnitte(text)) {
        if (lauf.signal.aborted) return;
        const auftrag = this.auftrag(teil.text);
        this.abschnittTexte.add(teil.text);
        const anteil = (bis: number) => (this.vorab.anteil = Math.max(this.vorab.anteil, Math.min(1, (teil.von + bis) / text.length)));
        if (await tonablage.hat(auftrag)) {
          anteil(teil.text.length);
          continue;
        }
        // Spricht das Vorlesen ihn gerade, darauf warten; brach es ab, selbst sprechen lassen.
        if (await this.inArbeit.get(await tonSchluessel(auftrag))) {
          anteil(teil.text.length);
          continue;
        }
        if (lauf.signal.aborted) return;
        if (!(await this.vertonen(auftrag, lauf.signal, (satz) => anteil(satz.bis)))) return;
        anteil(teil.text.length);
      }
      this.vorab.anteil = 1;
      melden(T.vorlesen.vorabFertigMeldung(ORT.hier), 'info');
    } catch (fehler) {
      if (!lauf.signal.aborted) melden(fehler instanceof AnbindungsFehler ? fehler.message : T.sprachdienst.vorlesenFehler.keineVerbindung, 'fehler');
    } finally {
      if (this.vorabLauf === lauf) {
        this.vorabLauf = null;
        this.vorab.laeuft = false;
      }
    }
  }

  /** Wie viel des ganzen Textes mit dieser Stimme und diesem Tempo schon aufgehoben ist. */
  private async vorabZaehlen(): Promise<void> {
    const text = this.text;
    const stimme = this.stimme;
    const tempo = this.tempo;
    let da = 0;
    for (const teil of abschnitte(text)) if (await tonablage.hat(this.auftrag(teil.text))) da += teil.text.length;
    if (text === this.text && stimme === this.stimme && tempo === this.tempo && !this.vorab.laeuft) this.vorab.anteil = text.length ? da / text.length : 0;
  }

  /** Ein Satz ist da (gesprochen oder aufgehoben); `basis` ist die Lage seines Abschnitts im ganzen Text. */
  private satzDazu(basis: number, satz: SatzTon): void {
    this.saetze.push({ von: basis + satz.von, bis: basis + satz.bis, url: URL.createObjectURL(satz.ton) });
    if (this.wartet && this.laeuft) this.spielen(this.aktuell + 1);
  }

  private spielen(i: number): void {
    const satz = this.saetze[i];
    if (!satz) return;
    this.aktuell = i;
    this.wartet = false;
    this.satzNr = satzNummer(this.anfaenge, satz.von);
    const audio = (this.audio ??= this.neuesAudio());
    audio.src = satz.url;
    if (this.laeuft) void audio.play().catch(() => (this.laeuft = false));
    this.mitlesenZeigen(satz);
    this.bedarf?.();
    this.bedarf = null;
  }

  private neuesAudio(): HTMLAudioElement {
    const audio = new Audio();
    audio.addEventListener('ended', () => {
      if (this.aktuell + 1 < this.saetze.length) this.spielen(this.aktuell + 1);
      else if (this.stromFertig) this.beenden();
      else {
        this.wartet = true;
        this.bedarf?.();
      }
    });
    return audio;
  }

  private mitlesenZeigen(satz: Satz): void {
    const s = this.seite;
    if (!s?.mitlesen) return;
    const anfang = positionVon(s.vt, this.anfang);
    const von = positionVon(s.vt, satz.von);
    const bis = positionVon(s.vt, satz.bis);
    if (anfang === null || von === null || bis === null) return;
    s.editor.mitlesen?.({ anfang, von, bis }, true);
  }

  private seiteGeaendert(): void {
    const s = this.seite;
    if (!s?.mitlesen) return;
    s.mitlesen = false;
    s.editor.mitlesen?.(null, false);
    melden(T.vorlesen.seiteGeaendert);
  }

  umschalten(): void {
    if (!this.offen) return;
    const audio = this.audio;
    if (this.laeuft) {
      this.laeuft = false;
      audio?.pause();
      return;
    }
    this.laeuft = true;
    if (audio && audio.src && !audio.ended && this.aktuell >= 0) void audio.play().catch(() => (this.laeuft = false));
    else if (this.aktuell + 1 < this.saetze.length) this.spielen(this.aktuell + 1);
    else this.wartet = true;
  }

  davor(): void {
    if (this.aktuell > 0) this.spielen(this.aktuell - 1);
    else if (this.aktuell === 0 && this.audio) this.audio.currentTime = 0;
  }

  weiter(): void {
    if (this.aktuell + 1 < this.saetze.length) this.spielen(this.aktuell + 1);
    else if (!this.stromFertig) {
      this.audio?.pause();
      this.wartet = true;
    }
  }

  get kannDavor(): boolean {
    return this.offen && this.aktuell >= 0;
  }

  /** Stimme wechseln: ab dem gesprochenen Satz mit der neuen Stimme; sie gilt auch beim nächsten Vorlesen. */
  stimmeWaehlen(id: string): void {
    einstellungen.sprachdienste.stimme = id;
    if (id === this.stimme) return;
    this.stimme = id;
    this.vorabNeu();
    this.neuAbHier();
  }

  tempoWaehlen(tempo: number): void {
    if (tempo === this.tempo) return;
    this.tempo = tempo;
    this.vorabNeu();
    this.neuAbHier();
  }

  /** Andere Stimme oder anderes Tempo: Vorab gilt der alten, also anhalten und neu zählen. */
  private vorabNeu(): void {
    this.vorabAnhalten();
    this.vorab.anteil = 0;
    void this.vorabZaehlen();
  }

  private neuAbHier(): void {
    if (!this.offen) return;
    const ab = this.saetze[this.aktuell]?.von ?? this.anfang;
    this.holen(ab);
  }

  private tonAus(): void {
    this.audio?.pause();
    this.audio?.removeAttribute('src');
    for (const s of this.saetze) URL.revokeObjectURL(s.url);
    this.saetze = [];
    this.aktuell = -1;
    this.bedarf?.();
    this.bedarf = null;
  }

  /** Aufnahme behalten an oder aus; gilt ab dem nächsten Abschnitt und beim nächsten Vorlesen. */
  aufhebenUmschalten(): void {
    einstellungen.sprachdienste.tonAufheben = !einstellungen.sprachdienste.tonAufheben;
    // Ohne Aufheben hätte Vorab keinen Sinn.
    if (!einstellungen.sprachdienste.tonAufheben) this.vorabAnhalten();
  }

  async aufnahmeZaehlen(): Promise<void> {
    const texte = [...this.abschnittTexte];
    try {
      this.aufnahme = await tonablage.stand(texte);
    } catch {
      this.aufnahme = { abschnitte: 0, bytes: 0 };
    }
  }

  /** Löscht die Aufnahme dieses Textes im Gerät; was gerade spielt, spielt zu Ende. */
  async aufnahmeLoeschen(): Promise<void> {
    this.vorabAnhalten();
    await tonablage.entfernen([...this.abschnittTexte]);
    await this.aufnahmeZaehlen();
    this.vorab.anteil = 0;
    await this.vorabZaehlen();
  }

  beenden(): void {
    this.lauf?.abort();
    this.lauf = null;
    this.vorabAnhalten();
    this.vorab.anteil = 0;
    this.tonAus();
    if (this.seite) {
      this.seite.abmelden();
      this.seite.editor.mitlesen?.(null, false);
      this.seite = null;
    }
    this.offen = false;
    this.laeuft = false;
    this.wartet = false;
  }
}

export const vorleser = new Vorleser();
