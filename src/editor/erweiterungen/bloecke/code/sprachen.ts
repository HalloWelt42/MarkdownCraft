/**
 * Sprachen der Codehervorhebung (lowlight mit den gängigen Grammatiken) und ihre Anzeigenamen.
 * Die Namen sind technische Bezeichner der Sprachen und bleiben deshalb unübersetzt.
 */
import { common, createLowlight } from 'lowlight';
import { sprache } from '../../../../sprachen/sprachen';

export const lowlight = createLowlight(common);

export interface Sprache {
  id: string;
  titel: string;
  suchwoerter: string[];
}

const TITEL: Record<string, string> = {
  arduino: 'Arduino', bash: 'Bash', c: 'C', cpp: 'C++', csharp: 'C#', css: 'CSS', diff: 'Diff', go: 'Go',
  graphql: 'GraphQL', ini: 'INI', java: 'Java', javascript: 'JavaScript', json: 'JSON', kotlin: 'Kotlin',
  less: 'Less', lua: 'Lua', makefile: 'Makefile', markdown: 'Markdown', objectivec: 'Objective-C', perl: 'Perl',
  php: 'PHP', 'php-template': 'PHP-Vorlage', plaintext: 'Text', python: 'Python', 'python-repl': 'Python-Konsole',
  r: 'R', ruby: 'Ruby', rust: 'Rust', scss: 'SCSS', shell: 'Shell-Sitzung', sql: 'SQL', swift: 'Swift',
  typescript: 'TypeScript', vbnet: 'VB.NET', wasm: 'WebAssembly', xml: 'HTML/XML', yaml: 'YAML',
};

/** Übliche Kurzformen in Code-Zäunen, für den Anzeigenamen. */
const KURZFORMEN: Record<string, string> = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'typescript',
  py: 'python', gyp: 'python', sh: 'bash', zsh: 'bash', html: 'xml', xhtml: 'xml', svg: 'xml', yml: 'yaml',
  md: 'markdown', rs: 'rust', golang: 'go', kt: 'kotlin', kts: 'kotlin', rb: 'ruby', cs: 'csharp', 'c++': 'cpp',
  h: 'c', hpp: 'cpp', cc: 'cpp', console: 'shell', text: 'plaintext', txt: 'plaintext', jsonc: 'json', toml: 'ini',
  mk: 'makefile', pl: 'perl', objc: 'objectivec', vb: 'vbnet', gql: 'graphql',
};

export function sprachId(sprache: string | null | undefined): string | null {
  if (!sprache) return null;
  const klein = sprache.toLowerCase();
  if (TITEL[klein]) return klein;
  return KURZFORMEN[klein] ?? null;
}

/** Anzeigename; unbekannte Sprachen erscheinen so, wie sie in der Datei stehen. */
export function sprachTitel(sprache: string | null | undefined): string | null {
  if (!sprache) return null;
  const id = sprachId(sprache);
  return id ? TITEL[id] : sprache;
}

export function sprachen(): Sprache[] {
  return lowlight
    .listLanguages()
    .filter((id) => id !== 'plaintext')
    .map((id) => ({
      id,
      titel: TITEL[id] ?? id,
      suchwoerter: [id, ...Object.entries(KURZFORMEN).filter(([, ziel]) => ziel === id).map(([kurz]) => kurz)],
    }))
    .sort((a, b) => a.titel.localeCompare(b.titel, sprache()));
}

export function spracheTrifft(sprache: Sprache, anfrage: string): boolean {
  const suche = anfrage.trim().toLowerCase();
  if (!suche) return true;
  return sprache.titel.toLowerCase().includes(suche) || sprache.suchwoerter.some((w) => w.startsWith(suche));
}
