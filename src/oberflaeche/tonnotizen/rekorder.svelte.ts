/**
 * Aufnehmen mit dem Mikrofon. Der Rekorder liefert alle zwei Sekunden ein Stück, das sofort im
 * Gerätespeicher liegt (`geraet.ts`). Was danach mit der Aufnahme geschieht, entscheidet der Aufrufer (`notizen.svelte.ts`).
 */
import { TEXTE_TON as T } from '../../texte/tonnotizen';
import { geraet, sperre, type GeraeteAufnahme } from './geraet';

const STUECK_MS = 2000;
const TAKT_MS = 100;
/** Verlauf des Pegels; gezeigt wird, was in die Breite passt. */
const PEGEL = 80;
/** Aussteuerung in Dezibel: -60 ist leer, 0 voll. */
const PEGEL_UNTEN_DB = -60;
const STILL_DB = -50;
const STILL_MELDEN_MS = 4000;

const FORMATE = [
  ['audio/webm;codecs=opus', '.webm'],
  ['audio/mp4', '.m4a'],
  ['audio/ogg;codecs=opus', '.ogg'],
] as const;

function format(): { typ: string; endung: string } {
  const passend = FORMATE.find(([typ]) => MediaRecorder.isTypeSupported(typ));
  return passend ? { typ: passend[0], endung: passend[1] } : { typ: '', endung: '.webm' };
}

function vorschlag(): string {
  const d = new Date();
  const zwei = (n: number) => String(n).padStart(2, '0');
  return T.vorschlag(`${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`, `${zwei(d.getHours())}-${zwei(d.getMinutes())}-${zwei(d.getSeconds())}`);
}

export function aufnehmenMoeglich(): boolean {
  return typeof MediaRecorder !== 'undefined' && !!globalThis.navigator?.mediaDevices?.getUserMedia;
}

/** Satz zu einem Fehler beim Öffnen des Mikrofons. */
function mikrofonSatz(fehler: unknown): string {
  const name = (fehler as { name?: string } | null)?.name;
  return name === 'NotFoundError' || name === 'OverconstrainedError' ? T.mikrofonFehlt : T.mikrofonVerboten;
}

class Rekorder {
  laeuft = $state(false);
  pausiert = $state(false);
  dauer = $state(0);
  pegel = $state.raw<number[]>(Array<number>(PEGEL).fill(0));
  /** Seit Sekunden kommt nichts Hörbares an. */
  still = $state(false);
  aktuell = $state.raw<GeraeteAufnahme | null>(null);

  private rekorder: MediaRecorder | null = null;
  private strom: MediaStream | null = null;
  private ton: AudioContext | null = null;
  private uhr: ReturnType<typeof setInterval> | undefined;
  private wach: { release(): Promise<void> } | null = null;
  private schreiben: Promise<void> = Promise.resolve();
  private stuecke = 0;
  private freigeben: (() => void) | null = null;
  private beginnt = false;

  /** Beginnt eine Aufnahme; wirft mit einem Satz für die Meldung. `beiEnde` ruft er, wenn sie ohne Zutun endet. */
  async starten(wohin: Pick<GeraeteAufnahme, 'ordner' | 'an'>, beiEnde: (grund: string) => void): Promise<void> {
    if (this.laeuft || this.beginnt) throw new Error(T.laeuftSchon);
    if (!aufnehmenMoeglich()) throw new Error(T.mikrofonGehtNicht);
    this.beginnt = true;
    // Noch im Klick anlegen: Einen später angelegten Ton-Kontext hält Safari an, der Pegel bliebe flach.
    const ton = new AudioContext();
    void ton.resume().catch(() => undefined);
    try {
      // Automatische Lautstärke an, sonst kommt die Stimme an manchen Geräten viel zu leise an; Filter aus, das
      // Hörmodell bekommt den Ton unverfälscht.
      this.strom = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } }).catch((f: unknown) => {
        throw new Error(mikrofonSatz(f));
      });
      const { typ, endung } = format();
      const rekorder = new MediaRecorder(this.strom, typ ? { mimeType: typ } : undefined);
      const a: GeraeteAufnahme = {
        id: crypto.randomUUID(), name: vorschlag(), endung, typ: (rekorder.mimeType || typ || 'audio/webm').split(';')[0], beginn: Date.now(), dauer: 0,
        ordner: wohin.ordner, an: wohin.an, versucht: false,
      };
      await this.sperren(a.id);
      await geraet.merken(a).catch(() => {
        throw new Error(T.speicherFehlt);
      });
      this.ton = ton;
      this.rekorder = rekorder;
      this.aktuell = a;
      this.stuecke = 0;
      this.schreiben = Promise.resolve();
      let gescheitert = false;
      rekorder.ondataavailable = (e) => {
        if (!e.data.size || gescheitert) return;
        const nummer = this.stuecke++;
        const dauer = this.dauer;
        this.schreiben = this.schreiben
          .then(() => geraet.stueck(a.id, nummer, e.data))
          .then(() => geraet.merken({ ...a, dauer }))
          .catch(() => {
            if (gescheitert) return;
            gescheitert = true;
            beiEnde(T.speicherFehlt);
          });
      };
      // Mikrofon abgezogen oder vom System genommen: Was da ist, bleibt.
      this.strom.getAudioTracks()[0]?.addEventListener('ended', () => this.laeuft && beiEnde(''));
      rekorder.start(STUECK_MS);
    } catch (fehler) {
      void ton.close();
      this.aufraeumen();
      throw fehler;
    } finally {
      this.beginnt = false;
    }
    this.dauer = 0;
    this.pausiert = false;
    this.laeuft = true;
    this.messen();
    // Der Bildschirm bleibt an, soweit das Gerät es erlaubt.
    this.wach = await navigator.wakeLock?.request('screen').catch(() => null) ?? null;
  }

  private sperren(id: string): Promise<void> {
    if (!navigator.locks) return Promise.resolve();
    return new Promise((da) => {
      void navigator.locks.request(sperre(id), () => {
        da();
        return new Promise<void>((los) => (this.freigeben = los));
      });
    });
  }

  private messen(): void {
    const { ton, strom } = this;
    if (!ton || !strom) return;
    const messer = ton.createAnalyser();
    messer.fftSize = 512;
    ton.createMediaStreamSource(strom).connect(messer);
    const werte = new Float32Array(messer.fftSize);
    let zuletzt = performance.now();
    let hoerbar = zuletzt;
    this.uhr = setInterval(() => {
      const jetzt = performance.now();
      if (!this.pausiert) this.dauer += (jetzt - zuletzt) / 1000;
      zuletzt = jetzt;
      messer.getFloatTimeDomainData(werte);
      const spitze = werte.reduce((s, w) => Math.max(s, Math.abs(w)), 0);
      const db = spitze > 0 ? 20 * Math.log10(spitze) : -Infinity;
      if (this.pausiert || db >= STILL_DB) hoerbar = jetzt;
      this.still = jetzt - hoerbar > STILL_MELDEN_MS;
      if (!this.pausiert) this.pegel = [...this.pegel.slice(1), Math.max(0, Math.min(100, ((db - PEGEL_UNTEN_DB) / -PEGEL_UNTEN_DB) * 100))];
    }, TAKT_MS);
  }

  pause(): void {
    if (!this.rekorder || !this.laeuft) return;
    if (this.pausiert) {
      this.rekorder.resume();
      void this.ton?.resume().catch(() => undefined);
    } else this.rekorder.pause();
    this.pausiert = !this.pausiert;
  }

  /** Beendet die Aufnahme; sie liegt danach vollständig im Gerätespeicher. */
  async beenden(): Promise<GeraeteAufnahme | null> {
    const { rekorder, aktuell } = this;
    if (!rekorder || !aktuell) return null;
    const dauer = this.dauer;
    if (rekorder.state !== 'inactive') {
      const zu = new Promise<void>((ok) => rekorder.addEventListener('stop', () => ok(), { once: true }));
      rekorder.stop();
      await zu;
    }
    await this.schreiben;
    const fertig = { ...aktuell, dauer };
    await geraet.merken(fertig).catch(() => undefined);
    this.aufraeumen();
    return fertig;
  }

  private aufraeumen(): void {
    clearInterval(this.uhr);
    this.strom?.getTracks().forEach((t) => t.stop());
    if (this.ton && this.ton.state !== 'closed') void this.ton.close();
    void this.wach?.release().catch(() => undefined);
    this.freigeben?.();
    this.rekorder = null;
    this.strom = null;
    this.ton = null;
    this.wach = null;
    this.freigeben = null;
    this.aktuell = null;
    this.laeuft = false;
    this.pausiert = false;
    this.still = false;
    this.pegel = Array<number>(PEGEL).fill(0);
  }
}

export const rekorder = new Rekorder();
