/**
 * Spieler einer Tonnotiz: Taste, Wellenform zum Springen und Zeit in einer Zeile. Ein Baustein für den Block
 * in der Seite und die Ansicht der Notiz, darum ohne Svelte. Geladen wird der Ton erst beim Abspielen; es spielt immer
 * nur einer.
 */
import './spieler.css';
import { balken, dauerZiffern } from './modell';

export interface SpielerQuelle {
  adresse: string;
  dauer: number | null;
  welle(): Promise<number[]>;
}

export interface SpielerTexte {
  abspielen: string;
  anhalten: string;
  stelle: string;
  spielerFehler: string;
}

export interface Spieler {
  readonly element: HTMLElement;
  /** Neue Quelle; null: noch keine (Tasten gesperrt). */
  setzen(quelle: SpielerQuelle | null): void;
  /** Springt zu einer Zeit und spielt ab dort. */
  abspielenAb(sekunden: number): void;
  anhalten(): void;
  abbauen(): void;
}

const BREITE = 4;
const HOEHE = 32;
const SPRUNG_S = 5;
/** Es spielt immer nur einer: der zuletzt gestartete. */
let spielend: { anhalten(): void } | null = null;

export function spielerBauen(texte: SpielerTexte, beiZeit?: (sekunden: number, laeuft: boolean) => void): Spieler {
  const wurzel = document.createElement('div');
  wurzel.className = 'kt-tonspieler';
  const taste = document.createElement('button');
  taste.type = 'button';
  taste.className = 'kt-tonspieler-taste';
  taste.addEventListener('mousedown', (e) => e.preventDefault());
  const symbol = document.createElement('i');
  symbol.setAttribute('aria-hidden', 'true');
  taste.append(symbol);
  const welle = document.createElement('div');
  welle.className = 'kt-tonspieler-welle';
  welle.tabIndex = 0;
  welle.setAttribute('role', 'slider');
  welle.setAttribute('aria-label', texte.stelle);
  welle.setAttribute('aria-valuemin', '0');
  const zeit = document.createElement('span');
  zeit.className = 'kt-tonspieler-zeit';
  wurzel.append(taste, welle, zeit);

  const audio = new Audio();
  audio.preload = 'none';
  let quelle: SpielerQuelle | null = null;
  let werte: number[] = [];
  let striche: SVGRectElement[] = [];
  let laedt = false;
  let gescheitert = false;
  let bild = 0;
  /** Ziel eines Sprungs, solange der Ton noch nicht geladen ist. */
  let vorgemerkt: number | null = null;
  let stand = 0;

  const dauer = () => (Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (quelle?.dauer ?? 0));
  const jetzt = () => vorgemerkt ?? audio.currentTime;

  function zeichnen(): void {
    const laeuft = !audio.paused;
    const ganz = dauer();
    const hier = jetzt();
    symbol.className = laedt ? 'fa-solid fa-spinner fa-spin' : laeuft ? 'fa-solid fa-pause' : 'fa-solid fa-play';
    taste.title = laeuft ? texte.anhalten : texte.abspielen;
    taste.setAttribute('aria-label', taste.title);
    taste.disabled = !quelle;
    zeit.textContent = gescheitert ? texte.spielerFehler : hier > 0 ? `${dauerZiffern(hier)} / ${dauerZiffern(ganz)}` : ganz ? dauerZiffern(ganz) : '';
    const bis = ganz ? (hier / ganz) * striche.length : 0;
    striche.forEach((s, i) => s.classList.toggle('kt-gespielt', i < bis));
    welle.setAttribute('aria-valuemax', String(Math.round(ganz)));
    welle.setAttribute('aria-valuenow', String(Math.round(hier)));
    welle.setAttribute('aria-valuetext', `${dauerZiffern(hier)} / ${dauerZiffern(ganz)}`);
    beiZeit?.(hier, laeuft);
  }

  function takt(): void {
    zeichnen();
    if (!audio.paused) bild = requestAnimationFrame(takt);
  }

  /** Balken in fester Breite: Wird der Spieler breiter, kommen mehr dazu, statt dass sie sich verzerren. */
  function wellenBalken(): void {
    const anzahl = Math.max(1, Math.floor(welle.clientWidth / BREITE));
    if (anzahl === striche.length && striche.length) return;
    // Ohne Wellenform steht eine ruhige Linie; der Platz bleibt derselbe.
    const hoehen = werte.length ? balken(werte, anzahl) : Array<number>(anzahl).fill(0);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', String(anzahl * BREITE));
    svg.setAttribute('height', String(HOEHE));
    svg.setAttribute('aria-hidden', 'true');
    striche = hoehen.map((wert, i) => {
      const h = Math.max(2, (wert / 100) * (HOEHE - 4));
      const r = document.createElementNS(ns, 'rect');
      for (const [k, v] of Object.entries({ x: i * BREITE, y: (HOEHE - h) / 2, width: 2.4, height: h, rx: 1.2 })) r.setAttribute(k, String(v));
      svg.append(r);
      return r;
    });
    welle.replaceChildren(svg);
    zeichnen();
  }

  function springen(sekunden: number): void {
    const ziel = Math.max(0, Math.min(sekunden, dauer() || sekunden));
    if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) audio.currentTime = ziel;
    else vorgemerkt = ziel;
    zeichnen();
  }

  function abspielen(): void {
    if (!quelle) return;
    if (spielend && spielend !== selbst) spielend.anhalten();
    spielend = selbst;
    gescheitert = false;
    if (!audio.src) audio.src = quelle.adresse;
    laedt = audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA;
    zeichnen();
    audio.play().catch((fehler: unknown) => {
      laedt = false;
      // Ein Abbruch (Anhalten, andere Quelle) ist kein Fehler.
      if ((fehler as { name?: string } | null)?.name !== 'AbortError') gescheitert = true;
      zeichnen();
    });
  }

  audio.addEventListener('loadedmetadata', () => {
    if (vorgemerkt !== null) audio.currentTime = vorgemerkt;
    vorgemerkt = null;
    zeichnen();
  });
  audio.addEventListener('playing', () => {
    laedt = false;
    cancelAnimationFrame(bild);
    takt();
  });
  audio.addEventListener('waiting', () => {
    laedt = true;
    zeichnen();
  });
  audio.addEventListener('pause', zeichnen);
  audio.addEventListener('seeked', zeichnen);
  audio.addEventListener('ended', () => {
    audio.currentTime = 0;
    zeichnen();
  });
  audio.addEventListener('error', () => {
    if (!audio.getAttribute('src')) return;
    laedt = false;
    gescheitert = true;
    // Der nächste Versuch lädt neu.
    audio.removeAttribute('src');
    zeichnen();
  });

  taste.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (audio.paused) abspielen();
    else audio.pause();
  });

  function zurStelle(e: PointerEvent): void {
    const r = welle.getBoundingClientRect();
    springen(((e.clientX - r.left) / r.width) * dauer());
  }
  welle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !quelle) return;
    e.preventDefault();
    welle.focus({ preventScroll: true });
    welle.setPointerCapture(e.pointerId);
    zurStelle(e);
  });
  welle.addEventListener('pointermove', (e) => {
    if (welle.hasPointerCapture(e.pointerId)) zurStelle(e);
  });
  welle.addEventListener('keydown', (e) => {
    const schritt = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? SPRUNG_S : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -SPRUNG_S : 0;
    if (!schritt && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    e.stopPropagation();
    springen(e.key === 'Home' ? 0 : e.key === 'End' ? dauer() : jetzt() + schritt);
  });

  const beobachter = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(wellenBalken);
  beobachter?.observe(welle);

  const selbst: Spieler = {
    element: wurzel,
    setzen(neu) {
      const nummer = ++stand;
      if (neu?.adresse !== quelle?.adresse) {
        audio.pause();
        audio.removeAttribute('src');
        vorgemerkt = null;
        gescheitert = false;
        werte = [];
        striche = [];
      }
      quelle = neu;
      wellenBalken();
      zeichnen();
      if (!neu || werte.length) return;
      // Ohne Wellenform geht alles andere trotzdem.
      void neu.welle().then((w) => {
        if (nummer !== stand) return;
        werte = w;
        striche = [];
        wellenBalken();
      }, () => undefined);
    },
    abspielenAb(sekunden) {
      springen(sekunden);
      abspielen();
    },
    anhalten() {
      audio.pause();
    },
    abbauen() {
      stand++;
      cancelAnimationFrame(bild);
      beobachter?.disconnect();
      audio.pause();
      audio.removeAttribute('src');
      if (spielend === selbst) spielend = null;
      wurzel.remove();
    },
  };
  zeichnen();
  return selbst;
}
