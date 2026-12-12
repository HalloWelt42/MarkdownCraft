/**
 * Dateiarten der Medien: Erkennung über Endung oder MIME-Typ, Symbol nach Endung oder Medientyp, Dateiname aus Pfad.
 * Einzige Stelle, an der Endungen den Knotenarten zugeordnet werden.
 */

export type MedienArt = 'bild' | 'video' | 'audio' | 'pdf' | 'datei';

const ENDUNGEN: Record<Exclude<MedienArt, 'datei'>, readonly string[]> = {
  bild: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'bmp', 'ico', 'apng'],
  video: ['mp4', 'm4v', 'webm', 'ogv', 'mov'],
  audio: ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus', 'weba'],
  pdf: ['pdf'],
};

/** Doppelte Endung; ein Zähler der Ablage bei Namensgleichheit (`.excalidraw-1.svg`) zählt mit. */
const SKIZZE_ENDUNG = /\.excalidraw(?:-\d+)?\.svg$/;
const ZEICHNUNG_ENDUNG = /\.drawio(?:-\d+)?\.svg$/;

/** Pfad ohne Abfrage und Anker, in Kleinbuchstaben. */
function reinerPfad(pfad: string): string {
  return pfad.split(/[?#]/)[0].toLowerCase();
}

export function endungVon(pfad: string): string {
  const rein = reinerPfad(pfad);
  const name = rein.slice(rein.lastIndexOf('/') + 1);
  const punkt = name.lastIndexOf('.');
  return punkt > 0 ? name.slice(punkt + 1) : '';
}

function artAusDatenAdresse(pfad: string): MedienArt | null {
  const treffer = /^data:([a-z]+)\/([a-z0-9.+-]+)/i.exec(pfad);
  if (!treffer) return null;
  return artAusMime(`${treffer[1]}/${treffer[2]}`);
}

function artAusMime(mime: string): MedienArt | null {
  const klein = mime.toLowerCase();
  if (klein === 'application/pdf') return 'pdf';
  if (klein.startsWith('image/')) return 'bild';
  if (klein.startsWith('video/')) return 'video';
  if (klein.startsWith('audio/')) return 'audio';
  return null;
}

/** Art eines Verweises nach seiner Endung; unbekannte Endungen gelten als Datei. */
export function artAusPfad(pfad: string): MedienArt {
  const aus = artAusDatenAdresse(pfad);
  if (aus) return aus;
  const endung = endungVon(pfad);
  for (const [art, liste] of Object.entries(ENDUNGEN) as [MedienArt, readonly string[]][]) {
    if (liste.includes(endung)) return art;
  }
  return 'datei';
}

/** Art einer abgelegten oder gewählten Datei: erst MIME-Typ, dann Endung. */
export function artAusDatei(datei: { name: string; type: string }): MedienArt {
  return artAusMime(datei.type) ?? artAusPfad(datei.name);
}

export function istSkizze(pfad: string): boolean {
  return SKIZZE_ENDUNG.test(reinerPfad(pfad));
}

export function istZeichnung(pfad: string): boolean {
  return ZEICHNUNG_ENDUNG.test(reinerPfad(pfad));
}

/** Letzter Teil eines Pfads, URL-Kodierung aufgelöst. */
export function dateinameAusPfad(pfad: string): string {
  const rein = pfad.split(/[?#]/)[0];
  const name = rein.slice(rein.lastIndexOf('/') + 1);
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

/**
 * Symbol je Dateiart, gefunden über die Endung oder den Medientyp. Ein Typ mit `/`, `.` oder `-` am Ende gilt als
 * Anfang (`image/` für alle Bilder), sonst nur genau so.
 */
const SYMBOLE: { endungen: readonly string[]; typen: readonly string[]; symbol: string }[] = [
  {
    endungen: ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz'],
    typen: ['application/zip', 'application/gzip', 'application/x-7z-compressed', 'application/vnd.rar', 'application/x-rar-compressed', 'application/x-tar', 'application/x-bzip2', 'application/x-xz'],
    symbol: 'fa-file-zipper',
  },
  { endungen: ['pdf'], typen: ['application/pdf'], symbol: 'fa-file-pdf' },
  {
    endungen: ['doc', 'docx', 'odt', 'rtf', 'pages'],
    typen: ['application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.', 'application/vnd.oasis.opendocument.text', 'application/rtf'],
    symbol: 'fa-file-word',
  },
  {
    endungen: ['xls', 'xlsx', 'ods', 'numbers', 'csv', 'tsv'],
    typen: ['application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.', 'application/vnd.oasis.opendocument.spreadsheet', 'text/csv', 'text/tab-separated-values'],
    symbol: 'fa-file-excel',
  },
  {
    endungen: ['ppt', 'pptx', 'odp', 'key'],
    typen: ['application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.', 'application/vnd.oasis.opendocument.presentation'],
    symbol: 'fa-file-powerpoint',
  },
  { endungen: ['txt', 'md', 'markdown', 'log'], typen: ['text/plain', 'text/markdown'], symbol: 'fa-file-lines' },
  {
    endungen: ['js', 'ts', 'json', 'html', 'css', 'py', 'rs', 'java', 'c', 'cpp', 'h', 'go', 'rb', 'php', 'sh', 'xml', 'yaml', 'yml', 'toml', 'sql', 'swift', 'kt'],
    typen: ['application/json', 'application/xml', 'application/javascript', 'application/x-sh', 'application/sql', 'application/toml', 'application/yaml', 'text/html', 'text/css', 'text/javascript', 'text/xml', 'text/x-'],
    symbol: 'fa-file-code',
  },
  ...(['bild', 'video', 'audio'] as const).map((art) => ({
    endungen: ENDUNGEN[art],
    typen: [art === 'bild' ? 'image/' : `${art}/`],
    symbol: art === 'bild' ? 'fa-file-image' : art === 'video' ? 'fa-file-video' : 'fa-file-audio',
  })),
];

function symbolKlassen(eintrag: { symbol: string } | undefined): string {
  return `fa-regular ${eintrag ? eintrag.symbol : 'fa-file'}`;
}

/** Font-Awesome-Klassen für das Symbol einer Datei. */
export function dateiSymbol(name: string): string {
  const endung = endungVon(name);
  return symbolKlassen(SYMBOLE.find((s) => s.endungen.includes(endung)));
}

/** Font-Awesome-Klassen für das Symbol einer Datei nach ihrem Medientyp, etwa `application/pdf` (ohne Parameter). */
export function typSymbol(inhaltstyp: string): string {
  const typ = inhaltstyp.split(';')[0].trim().toLowerCase();
  const passt = (t: string) => (/[/.-]$/.test(t) ? typ.startsWith(t) : typ === t);
  return symbolKlassen(SYMBOLE.find((s) => s.typen.some(passt)));
}

/** Wert für `accept` des Dateifelds je Art. */
export const AUSWAHL_TYPEN: Record<MedienArt, string> = {
  bild: 'image/*',
  video: 'video/*',
  audio: 'audio/*',
  pdf: 'application/pdf,.pdf',
  datei: '',
};
