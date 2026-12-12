/**
 * Einbettungsanbieter als Datenliste: Muster der Adresse, Umwandlung in die Einbett-Adresse, Art, Standardhöhe
 * und Rechte des iframes. Neue Anbieter sind ein Eintrag hier; Oberfläche und Markdown kennen nur das Ergebnis.
 *
 * Anbieternamen erscheinen nur als Suchwörter, die Oberfläche zeigt die Art ("Video", "Karte").
 * Videos laufen über datenschutzfreundliche Adressen, Karten nur über openstreetmap.org.
 * Suchwörter: Namen und Kürzel der Anbieter hier, die Wörter der Sprache aus dem Katalog (`EINBETTUNG_SUCHWOERTER`).
 */
import { EINBETTUNG_SUCHWOERTER } from '../../texte/editor-medien';

export type EinbettungsArt =
  | 'video'
  | 'audio'
  | 'design'
  | 'whiteboard'
  | 'tabelle'
  | 'dokument'
  | 'praesentation'
  | 'formular'
  | 'karte'
  | 'code'
  | 'seite';

export interface Anbieter {
  id: string;
  art: EinbettungsArt;
  /** Font-Awesome-Klassen. */
  symbol: string;
  /** Namen und Begriffe für die Suche im Slash-Menü. */
  suchwoerter: string[];
  /** Standardhöhe in Pixeln. */
  hoehe: number;
  /** Rechte im sandbox-Attribut. */
  sandbox: string;
  /** Wert des allow-Attributs. */
  erlauben: string;
  /** Einbett-Adresse oder null, wenn die Adresse nicht zu diesem Anbieter passt. */
  umwandeln(adresse: URL): string | null;
}

export interface Erkennung {
  anbieter: Anbieter;
  /** Adresse für das iframe. */
  einbettAdresse: string;
}

const SANDBOX_STANDARD = 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation';
const SANDBOX_FORMULAR = `${SANDBOX_STANDARD} allow-forms`;
const ERLAUBEN_MEDIEN = 'fullscreen; picture-in-picture; encrypted-media; autoplay; clipboard-write';
const ERLAUBEN_STANDARD = 'fullscreen; clipboard-write';

/** Rechnet Zeitangaben wie "90", "1m30s" oder "1h2m3s" in Sekunden um. */
export function sekundenAus(wert: string | null): number | null {
  if (!wert) return null;
  if (/^\d+$/.test(wert)) return Number(wert);
  const treffer = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(wert);
  if (!treffer || !treffer[0]) return null;
  return Number(treffer[1] ?? 0) * 3600 + Number(treffer[2] ?? 0) * 60 + Number(treffer[3] ?? 0);
}

function wirt(adresse: URL): string {
  return adresse.hostname.toLowerCase().replace(/^www\./, '');
}

function istWirt(adresse: URL, ...namen: string[]): boolean {
  const name = wirt(adresse);
  return namen.some((n) => name === n || name.endsWith(`.${n}`));
}

function pfadTeile(adresse: URL): string[] {
  return adresse.pathname.split('/').filter(Boolean);
}

function videoNachCookieFrei(adresse: URL): string | null {
  if (!istWirt(adresse, 'youtube.com', 'youtu.be', 'youtube-nocookie.com')) return null;
  const teile = pfadTeile(adresse);
  let kennung: string | null = null;
  if (istWirt(adresse, 'youtu.be')) kennung = teile[0] ?? null;
  else if (teile[0] === 'watch') kennung = adresse.searchParams.get('v');
  else if (['embed', 'shorts', 'live', 'v'].includes(teile[0] ?? '')) kennung = teile[1] ?? null;
  if (!kennung || !/^[\w-]{6,}$/.test(kennung)) return null;
  const ziel = new URL(`https://www.youtube-nocookie.com/embed/${kennung}`);
  const start = sekundenAus(adresse.searchParams.get('t') ?? adresse.searchParams.get('start'));
  if (start) ziel.searchParams.set('start', String(start));
  const liste = adresse.searchParams.get('list');
  if (liste) ziel.searchParams.set('list', liste);
  return ziel.toString();
}

/** Kartenausschnitt aus `#map=zoom/breite/länge` als Begrenzungsrahmen für die Einbettung. */
export function kartenRahmen(zoom: number, breite: number, laenge: number): [number, number, number, number] {
  const spanne = 360 / 2 ** zoom;
  const halbLaenge = spanne * 1.2;
  const halbBreite = (spanne / 2) * Math.cos((breite * Math.PI) / 180) * 1.2;
  const runden = (wert: number) => Math.round(wert * 1e5) / 1e5;
  return [runden(laenge - halbLaenge), runden(breite - halbBreite), runden(laenge + halbLaenge), runden(breite + halbBreite)];
}

function karteEinbetten(adresse: URL): string | null {
  if (!istWirt(adresse, 'openstreetmap.org')) return null;
  if (adresse.pathname.startsWith('/export/embed.html')) return adresse.toString();
  const karte = /map=(\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/.exec(adresse.hash);
  if (!karte) return null;
  const [zoom, breite, laenge] = [Number(karte[1]), Number(karte[2]), Number(karte[3])];
  const ziel = new URL('https://www.openstreetmap.org/export/embed.html');
  ziel.searchParams.set('bbox', kartenRahmen(zoom, breite, laenge).join(','));
  ziel.searchParams.set('layer', 'mapnik');
  const mBreite = adresse.searchParams.get('mlat');
  const mLaenge = adresse.searchParams.get('mlon');
  if (mBreite && mLaenge) ziel.searchParams.set('marker', `${mBreite},${mLaenge}`);
  return ziel.toString();
}

function googleDokument(adresse: URL, art: 'document' | 'spreadsheets' | 'presentation' | 'forms'): string | null {
  if (!istWirt(adresse, 'docs.google.com')) return null;
  const teile = pfadTeile(adresse);
  if (teile[0] !== art || teile[1] !== 'd' || !teile[2]) return null;
  // Veröffentlichte Dokumente haben die Form /d/e/<kennung>/...
  const kennung = teile[2] === 'e' && teile[3] ? `e/${teile[3]}` : teile[2];
  if (art === 'forms') {
    const ziel = new URL(`https://docs.google.com/forms/d/${kennung}/viewform`);
    ziel.searchParams.set('embedded', 'true');
    return ziel.toString();
  }
  if (teile.includes('pubhtml') || teile.includes('pub') || teile.includes('embed') || teile.includes('preview')) return adresse.toString();
  return `https://docs.google.com/${art}/d/${kennung}/${art === 'presentation' ? 'embed' : 'preview'}`;
}

function anbieter(eintrag: Omit<Anbieter, 'sandbox' | 'erlauben'> & Partial<Pick<Anbieter, 'sandbox' | 'erlauben'>>): Anbieter {
  return { sandbox: SANDBOX_STANDARD, erlauben: ERLAUBEN_STANDARD, ...eintrag };
}

export const ANBIETER: Anbieter[] = [
  anbieter({
    id: 'youtube', art: 'video', symbol: 'fa-solid fa-film', hoehe: 400, erlauben: ERLAUBEN_MEDIEN,
    suchwoerter: ['youtube', 'yt', 'video'],
    umwandeln: videoNachCookieFrei,
  }),
  anbieter({
    id: 'vimeo', art: 'video', symbol: 'fa-solid fa-film', hoehe: 400, erlauben: ERLAUBEN_MEDIEN,
    suchwoerter: ['vimeo', 'video'],
    umwandeln: (a) => {
      if (!istWirt(a, 'vimeo.com')) return null;
      const kennung = pfadTeile(a).find((teil) => /^\d+$/.test(teil));
      if (!kennung) return null;
      const ziel = new URL(`https://player.vimeo.com/video/${kennung}`);
      ziel.searchParams.set('dnt', '1');
      return ziel.toString();
    },
  }),
  anbieter({
    id: 'dailymotion', art: 'video', symbol: 'fa-solid fa-film', hoehe: 400, erlauben: ERLAUBEN_MEDIEN,
    suchwoerter: ['dailymotion', 'video'],
    umwandeln: (a) => {
      if (istWirt(a, 'dai.ly')) return pfadTeile(a)[0] ? `https://www.dailymotion.com/embed/video/${pfadTeile(a)[0]}` : null;
      if (!istWirt(a, 'dailymotion.com')) return null;
      const teile = pfadTeile(a);
      const stelle = teile.indexOf('video');
      return stelle >= 0 && teile[stelle + 1] ? `https://www.dailymotion.com/embed/video/${teile[stelle + 1].split('_')[0]}` : null;
    },
  }),
  anbieter({
    id: 'loom', art: 'video', symbol: 'fa-solid fa-film', hoehe: 400, erlauben: ERLAUBEN_MEDIEN,
    suchwoerter: ['loom', 'video', ...EINBETTUNG_SUCHWOERTER.loom],
    umwandeln: (a) => {
      if (!istWirt(a, 'loom.com')) return null;
      const teile = pfadTeile(a);
      return (teile[0] === 'share' || teile[0] === 'embed') && teile[1] ? `https://www.loom.com/embed/${teile[1]}` : null;
    },
  }),
  anbieter({
    id: 'spotify', art: 'audio', symbol: 'fa-solid fa-music', hoehe: 152, erlauben: ERLAUBEN_MEDIEN,
    suchwoerter: ['spotify', 'podcast', 'audio', ...EINBETTUNG_SUCHWOERTER.spotify],
    umwandeln: (a) => {
      if (!istWirt(a, 'open.spotify.com')) return null;
      const teile = pfadTeile(a).filter((teil) => !/^intl-/.test(teil) && teil !== 'embed');
      const arten = ['track', 'album', 'playlist', 'episode', 'show', 'artist'];
      return arten.includes(teile[0] ?? '') && teile[1] ? `https://open.spotify.com/embed/${teile[0]}/${teile[1]}` : null;
    },
  }),
  anbieter({
    id: 'soundcloud', art: 'audio', symbol: 'fa-solid fa-music', hoehe: 166, erlauben: ERLAUBEN_MEDIEN,
    suchwoerter: ['soundcloud', 'audio', ...EINBETTUNG_SUCHWOERTER.soundcloud],
    umwandeln: (a) => {
      if (!istWirt(a, 'soundcloud.com') || pfadTeile(a).length < 2) return null;
      const ziel = new URL('https://w.soundcloud.com/player/');
      ziel.searchParams.set('url', a.toString());
      return ziel.toString();
    },
  }),
  anbieter({
    id: 'figma', art: 'design', symbol: 'fa-solid fa-pen-ruler', hoehe: 450,
    suchwoerter: ['figma', 'design', ...EINBETTUNG_SUCHWOERTER.figma],
    umwandeln: (a) => {
      if (!istWirt(a, 'figma.com')) return null;
      if (pfadTeile(a)[0] === 'embed') return a.toString();
      if (!/^\/(file|proto|board|design|slides|deck)\/[0-9a-zA-Z]{12,128}/.test(a.pathname)) return null;
      const ziel = new URL('https://www.figma.com/embed');
      ziel.searchParams.set('embed_host', 'share');
      ziel.searchParams.set('url', a.toString());
      return ziel.toString();
    },
  }),
  anbieter({
    id: 'canva', art: 'design', symbol: 'fa-solid fa-pen-ruler', hoehe: 450,
    suchwoerter: ['canva', 'design', ...EINBETTUNG_SUCHWOERTER.canva],
    umwandeln: (a) => {
      if (!istWirt(a, 'canva.com')) return null;
      const teile = pfadTeile(a);
      if (teile[0] !== 'design' || !teile[1]) return null;
      return `https://www.canva.com/design/${teile[1]}/${teile[2] && teile[2] !== 'edit' ? teile[2] : 'view'}?embed`;
    },
  }),
  anbieter({
    id: 'framer', art: 'design', symbol: 'fa-solid fa-pen-ruler', hoehe: 450,
    suchwoerter: ['framer', 'design', ...EINBETTUNG_SUCHWOERTER.framer],
    umwandeln: (a) => (istWirt(a, 'framer.com') && pfadTeile(a)[0] === 'embed' ? a.toString() : null),
  }),
  anbieter({
    id: 'miro', art: 'whiteboard', symbol: 'fa-solid fa-chalkboard', hoehe: 450,
    suchwoerter: ['miro', 'whiteboard', 'board', ...EINBETTUNG_SUCHWOERTER.miro],
    umwandeln: (a) => {
      if (!istWirt(a, 'miro.com')) return null;
      const treffer = /^\/app\/(?:board|live-embed)\/([\w=-]+)/.exec(a.pathname);
      return treffer ? `https://miro.com/app/live-embed/${treffer[1]}/?embedMode=view_only_without_ui` : null;
    },
  }),
  anbieter({
    id: 'excalidraw', art: 'whiteboard', symbol: 'fa-solid fa-chalkboard', hoehe: 450,
    suchwoerter: ['excalidraw', 'whiteboard', ...EINBETTUNG_SUCHWOERTER.excalidraw],
    umwandeln: (a) => (istWirt(a, 'excalidraw.com') && a.hash.length > 1 ? a.toString() : null),
  }),
  anbieter({
    id: 'whimsical', art: 'whiteboard', symbol: 'fa-solid fa-chalkboard', hoehe: 450,
    suchwoerter: ['whimsical', 'whiteboard', 'mindmap'],
    umwandeln: (a) => {
      if (!istWirt(a, 'whimsical.com')) return null;
      const teile = pfadTeile(a);
      if (!teile[0]) return null;
      return teile[0] === 'embed' ? a.toString() : `https://whimsical.com/embed/${teile[teile.length - 1]}`;
    },
  }),
  anbieter({
    id: 'google-tabellen', art: 'tabelle', symbol: 'fa-solid fa-table', hoehe: 500,
    suchwoerter: ['google sheets', 'gsheets', ...EINBETTUNG_SUCHWOERTER.googleTabellen],
    umwandeln: (a) => googleDokument(a, 'spreadsheets'),
  }),
  anbieter({
    id: 'airtable', art: 'tabelle', symbol: 'fa-solid fa-table', hoehe: 500,
    suchwoerter: ['airtable', ...EINBETTUNG_SUCHWOERTER.airtable],
    umwandeln: (a) => {
      if (!istWirt(a, 'airtable.com')) return null;
      const teile = pfadTeile(a);
      if (!teile[0]) return null;
      return teile[0] === 'embed' ? a.toString() : `https://airtable.com/embed/${teile.join('/')}`;
    },
  }),
  anbieter({
    id: 'google-dokumente', art: 'dokument', symbol: 'fa-solid fa-file-lines', hoehe: 600,
    suchwoerter: ['google docs', 'gdocs', ...EINBETTUNG_SUCHWOERTER.googleDokumente],
    umwandeln: (a) => googleDokument(a, 'document'),
  }),
  anbieter({
    id: 'google-ablage', art: 'dokument', symbol: 'fa-solid fa-file-lines', hoehe: 600,
    suchwoerter: ['google drive', 'gdrive', 'cloud', ...EINBETTUNG_SUCHWOERTER.googleAblage],
    umwandeln: (a) => {
      if (!istWirt(a, 'drive.google.com')) return null;
      const treffer = /^\/file\/d\/([\w-]+)/.exec(a.pathname);
      return treffer ? `https://drive.google.com/file/d/${treffer[1]}/preview` : null;
    },
  }),
  anbieter({
    id: 'onedrive', art: 'dokument', symbol: 'fa-solid fa-file-lines', hoehe: 600,
    suchwoerter: ['onedrive', 'office', 'cloud', 'excel', 'word', ...EINBETTUNG_SUCHWOERTER.onedrive],
    umwandeln: (a) => (istWirt(a, 'onedrive.live.com') && pfadTeile(a)[0] === 'embed' ? a.toString() : null),
  }),
  anbieter({
    id: 'google-praesentation', art: 'praesentation', symbol: 'fa-solid fa-person-chalkboard', hoehe: 480,
    suchwoerter: ['google slides', 'gslides', ...EINBETTUNG_SUCHWOERTER.googlePraesentation],
    umwandeln: (a) => googleDokument(a, 'presentation'),
  }),
  anbieter({
    id: 'pitch', art: 'praesentation', symbol: 'fa-solid fa-person-chalkboard', hoehe: 480,
    suchwoerter: ['pitch', ...EINBETTUNG_SUCHWOERTER.pitch],
    umwandeln: (a) => {
      if (!istWirt(a, 'pitch.com')) return null;
      const teile = pfadTeile(a);
      if (teile[0] === 'embed') return a.toString();
      return teile[0] === 'public' && teile[1] ? `https://pitch.com/embed/${teile.slice(1).join('/')}` : null;
    },
  }),
  anbieter({
    id: 'google-formulare', art: 'formular', symbol: 'fa-solid fa-list-check', hoehe: 700, sandbox: SANDBOX_FORMULAR,
    suchwoerter: ['google forms', 'gforms', ...EINBETTUNG_SUCHWOERTER.googleFormulare],
    umwandeln: (a) => googleDokument(a, 'forms'),
  }),
  anbieter({
    id: 'typeform', art: 'formular', symbol: 'fa-solid fa-list-check', hoehe: 600, sandbox: SANDBOX_FORMULAR,
    suchwoerter: ['typeform', ...EINBETTUNG_SUCHWOERTER.typeform],
    umwandeln: (a) => (istWirt(a, 'typeform.com') && pfadTeile(a)[0] === 'to' && pfadTeile(a)[1] ? a.toString() : null),
  }),
  anbieter({
    id: 'tally', art: 'formular', symbol: 'fa-solid fa-list-check', hoehe: 600, sandbox: SANDBOX_FORMULAR,
    suchwoerter: ['tally', ...EINBETTUNG_SUCHWOERTER.tally],
    umwandeln: (a) => {
      if (!istWirt(a, 'tally.so')) return null;
      const teile = pfadTeile(a);
      if (teile[0] === 'embed' && teile[1]) return a.toString();
      return teile[0] === 'r' && teile[1] ? `https://tally.so/embed/${teile[1]}` : null;
    },
  }),
  anbieter({
    id: 'openstreetmap', art: 'karte', symbol: 'fa-solid fa-map', hoehe: 450,
    suchwoerter: ['openstreetmap', 'osm', 'map', ...EINBETTUNG_SUCHWOERTER.openstreetmap],
    umwandeln: karteEinbetten,
  }),
  anbieter({
    id: 'codepen', art: 'code', symbol: 'fa-solid fa-code', hoehe: 450,
    suchwoerter: ['codepen', 'code', 'html', 'css', ...EINBETTUNG_SUCHWOERTER.codepen],
    umwandeln: (a) => {
      if (!istWirt(a, 'codepen.io')) return null;
      const teile = pfadTeile(a);
      if (teile.length < 3 || !['pen', 'embed', 'full'].includes(teile[1])) return null;
      const ziel = new URL(`https://codepen.io/${teile[0]}/embed/${teile[2]}`);
      ziel.searchParams.set('default-tab', 'result');
      return ziel.toString();
    },
  }),
  anbieter({
    id: 'codesandbox', art: 'code', symbol: 'fa-solid fa-code', hoehe: 500,
    suchwoerter: ['codesandbox', 'code', 'sandbox', ...EINBETTUNG_SUCHWOERTER.codesandbox],
    umwandeln: (a) => {
      if (!istWirt(a, 'codesandbox.io')) return null;
      const teile = pfadTeile(a);
      if (teile[0] === 'embed' && teile[1]) return a.toString();
      const kennung = teile[0] === 's' ? teile[1] : teile[0] === 'p' && teile[1] === 'sandbox' ? teile[2] : null;
      return kennung ? `https://codesandbox.io/embed/${kennung}` : null;
    },
  }),
  anbieter({
    id: 'stackblitz', art: 'code', symbol: 'fa-solid fa-code', hoehe: 500,
    suchwoerter: ['stackblitz', 'code', ...EINBETTUNG_SUCHWOERTER.stackblitz],
    umwandeln: (a) => {
      if (!istWirt(a, 'stackblitz.com')) return null;
      const teile = pfadTeile(a);
      if (teile[0] !== 'edit' || !teile[1]) return null;
      const ziel = new URL(`https://stackblitz.com/edit/${teile[1]}`);
      ziel.searchParams.set('embed', '1');
      return ziel.toString();
    },
  }),
  anbieter({
    id: 'jsfiddle', art: 'code', symbol: 'fa-solid fa-code', hoehe: 450,
    suchwoerter: ['jsfiddle', 'code', 'javascript', ...EINBETTUNG_SUCHWOERTER.jsfiddle],
    umwandeln: (a) => {
      if (!istWirt(a, 'jsfiddle.net')) return null;
      const teile = pfadTeile(a).filter((teil) => teil !== 'embedded');
      return teile.length >= 1 ? `https://jsfiddle.net/${teile.join('/')}/embedded/` : null;
    },
  }),
];

/** Rückfall für jede andere https-Adresse: die Seite selbst im iframe. */
export const BELIEBIGE_SEITE: Anbieter = anbieter({
  id: 'seite', art: 'seite', symbol: 'fa-solid fa-globe', hoehe: 450, sandbox: SANDBOX_FORMULAR,
  suchwoerter: ['iframe', ...EINBETTUNG_SUCHWOERTER.seite],
  umwandeln: (a) => a.toString(),
});

/** Prüft, ob eine Adresse eingebettet werden darf: nur https. */
export function adresseLesen(text: string): URL | null {
  const sauber = text.trim();
  if (!/^https:\/\/\S+$/i.test(sauber)) return null;
  try {
    return new URL(sauber);
  } catch {
    return null;
  }
}

/** Erkennt den Anbieter einer Adresse; null bei unbekannter Adresse (dann gilt der Rückfall). */
export function anbieterErkennen(text: string): Erkennung | null {
  const adresse = adresseLesen(text);
  if (!adresse) return null;
  for (const eintrag of ANBIETER) {
    const einbettAdresse = eintrag.umwandeln(adresse);
    if (einbettAdresse) return { anbieter: eintrag, einbettAdresse };
  }
  return null;
}

/** Erkennung mit Rückfall auf die beliebige Seite; null nur bei ungültiger Adresse. */
export function einbettungFuer(text: string): Erkennung | null {
  const erkannt = anbieterErkennen(text);
  if (erkannt) return erkannt;
  const adresse = adresseLesen(text);
  return adresse ? { anbieter: BELIEBIGE_SEITE, einbettAdresse: BELIEBIGE_SEITE.umwandeln(adresse) ?? adresse.toString() } : null;
}

/** Alle Suchwörter der Anbieter, für den einen Slash-Eintrag "Einbetten". */
export function alleSuchwoerter(): string[] {
  return [...new Set([...ANBIETER, BELIEBIGE_SEITE].flatMap((a) => a.suchwoerter))];
}
