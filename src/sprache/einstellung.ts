/**
 * Einstellungen zu Übersetzen und Vorlesen: Übersetzer und Ersatz aus den Modellen der KiZentrale,
 * die Zielsprache, die Stimme aus der Vertonung, Tempo, Mitlesen und ob der gesprochene Ton aufgehoben wird.
 */
import { istSprache, type Sprache } from './sprachen';

/** Tempo zur Wahl (die Vertonung nimmt 0,5 bis 2,0). */
export const TEMPI = [0.8, 1, 1.2, 1.5] as const;
export type Tempo = (typeof TEMPI)[number];

/** Letzter Ausweg, wenn die Vertonung keine eigene Stimme freigibt: eine Katalogstimme (Kennung `katalog:<name>`). */
export const KATALOG_ERSATZ = 'katalog:ryan';

/** Eigene Stimme, die ohne Wahl spricht (Name in der Vertonung): die Zeit-Stimme, sonst die erste eigene. */
export const EIGENE_VORGABE = /^zeit[\s-]*stimme$/i;

/** Bis stand die Katalogstimme als Vorgabe in jeder Einstellung, gewählt war sie nie (es gab nur sie). */
const FRUEHERE_VORGABE = 'katalog:ryan';

export interface SprachdienstWahl {
  /** Kennung des Übersetzers in der KiZentrale; leer: noch keiner gewählt (dann der erste, den MarkdownCraft aufrufen darf). */
  uebersetzer: string;
  /** Springt ein, wenn der Übersetzer nicht kann; leer: kein Ersatz. */
  ersatz: string;
  zielsprache: Sprache;
  /** Kennung der Stimme in der Vertonung; leer: keine eigene Wahl (dann `stimmeAufloesen`). */
  stimme: string;
  tempo: Tempo;
  /** Der gesprochene Satz ist im Text hinterlegt, die Seite rollt mit. */
  mitlesen: boolean;
  /** Der gesprochene Ton bleibt im Gerät; derselbe Text spielt beim nächsten Mal sofort (dienste/tonablage.ts). */
  tonAufheben: boolean;
}

export const SPRACHDIENST_VORGABE: Readonly<SprachdienstWahl> = {
  uebersetzer: '',
  ersatz: '',
  zielsprache: 'en',
  stimme: '',
  tempo: 1,
  mitlesen: true,
  tonAufheben: true,
};

const KENNUNG = /^[\w.:/@+-]{1,200}$/;

/** Gespeicherte Wahl über der Vorgabe; Unbekanntes und Falsches nimmt die Vorgabe. */
export function sprachdienstLesen(gelesen: unknown): SprachdienstWahl {
  const g = (gelesen && typeof gelesen === 'object' ? gelesen : {}) as Partial<Record<keyof SprachdienstWahl, unknown>>;
  const v = SPRACHDIENST_VORGABE;
  const kennung = (wert: unknown, sonst: string) => (typeof wert === 'string' && (wert === '' || KENNUNG.test(wert)) ? wert : sonst);
  const gespeichert = kennung(g.stimme, v.stimme);
  const stimme = gespeichert === FRUEHERE_VORGABE ? '' : gespeichert;
  return {
    uebersetzer: kennung(g.uebersetzer, v.uebersetzer),
    ersatz: kennung(g.ersatz, v.ersatz),
    zielsprache: istSprache(g.zielsprache) ? g.zielsprache : v.zielsprache,
    stimme,
    tempo: (TEMPI as readonly unknown[]).includes(g.tempo) ? (g.tempo as Tempo) : v.tempo,
    mitlesen: typeof g.mitlesen === 'boolean' ? g.mitlesen : v.mitlesen,
    tonAufheben: typeof g.tonAufheben === 'boolean' ? g.tonAufheben : v.tonAufheben,
  };
}

/** Was die Stimmenliste zum Auflösen braucht. */
export interface StimmEintrag {
  id: string;
  name: string;
  bereich: 'katalog' | 'privat' | 'fremd';
}

/**
 * Die Stimme, die spricht: die gewählte, solange die Vertonung sie anbietet (oder die Liste noch fehlt); sonst die
 * eigene Vorgabe (Zeit-Stimme), dann die erste eigene, dann die Katalogstimme. Ohne Liste und ohne Wahl die
 * Katalogstimme: Gesprochen wird erst, wenn die Liste da ist (`sprachdienst.vorleseStimme`).
 */
export function stimmeAufloesen(wahl: string, stimmen: readonly StimmEintrag[] | null): string {
  if (wahl && (!stimmen?.length || stimmen.some((s) => s.id === wahl))) return wahl;
  const eigene = (stimmen ?? []).filter((s) => s.bereich === 'privat');
  const katalog = (stimmen ?? []).find((s) => s.id.toLowerCase() === KATALOG_ERSATZ) ?? stimmen?.[0];
  return eigene.find((s) => EIGENE_VORGABE.test(s.name.trim()))?.id ?? eigene[0]?.id ?? katalog?.id ?? KATALOG_ERSATZ;
}

/** Name einer Stimme zum Anzeigen: Katalogstimmen heißen in der Vertonung klein ("uncle_fu"), hier "Uncle Fu". */
export function stimmName(name: string): string {
  return name.replace(/_/g, ' ').replace(/(^|\s)(\p{Ll})/gu, (_, vorn: string, b: string) => vorn + b.toUpperCase());
}
