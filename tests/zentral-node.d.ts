/**
 * Knappe Typen der Node-Bausteine, die die Tests der Ablage "zentral" brauchen (Dienst starten, Ordner lesen).
 * Das Projekt hat keine Node-Typen; die Tests laufen in Node.
 */
declare module 'node:child_process' {
  interface Lesbar {
    on(ereignis: 'data', rueckruf: (daten: unknown) => void): void;
  }
  export interface ChildProcess {
    exitCode: number | null;
    stdout: Lesbar | null;
    stderr: Lesbar | null;
    kill(signal?: string): boolean;
    once(ereignis: 'exit', rueckruf: () => void): void;
  }
  export function spawn(befehl: string, argumente: string[], optionen: { cwd?: string; env?: Record<string, string>; stdio?: string[] }): ChildProcess;
  export function spawnSync(befehl: string, argumente: string[], optionen: { encoding: 'utf-8'; env?: Record<string, string> }): { status: number | null; stdout: string; stderr: string };
}

declare module 'node:fs' {
  export function mkdirSync(pfad: string, optionen?: { recursive?: boolean }): void;
  export function writeFileSync(pfad: string, daten: string | Uint8Array): void;
  export function existsSync(pfad: string): boolean;
  export function mkdtempSync(vorsilbe: string): string;
  export function rmSync(pfad: string, optionen?: { recursive?: boolean; force?: boolean }): void;
  export function readFileSync(pfad: string, kodierung: 'utf-8'): string;
  export function readdirSync(pfad: string): string[];
  export function statSync(pfad: string): { isDirectory(): boolean; isFile(): boolean };
}

declare module 'node:net' {
  export interface Server {
    unref(): void;
    on(ereignis: 'error', rueckruf: (fehler: unknown) => void): void;
    listen(port: number, adresse: string, rueckruf: () => void): void;
    address(): { port: number } | string | null;
    close(rueckruf: () => void): void;
  }
  export function createServer(): Server;
}

declare module 'node:os' {
  export function tmpdir(): string;
  export function homedir(): string;
  export function platform(): string;
}

declare module 'node:path' {
  export function join(...teile: string[]): string;
  export function dirname(pfad: string): string;
}

declare module 'node:url' {
  export function fileURLToPath(adresse: string | URL): string;
}

/** jsdom liefert in Tests unter Node den DOMParser, den das Lesen einer Handschrift braucht. */
declare module 'jsdom' {
  export class JSDOM {
    constructor(html?: string);
    readonly window: { DOMParser: typeof DOMParser; XMLSerializer: typeof XMLSerializer };
  }
}

declare module 'node:process' {
  export const env: Record<string, string | undefined>;
}
