/**
 * Gegenprobe für den Satzkern im Browser: Der Rust-Compiler legt Quellpfade für Fehlermeldungen ins WASM,
 * aus dem Register von crates.io als `registry/src/<Index>/<Name>-<Fassung>/`, aus der Standardbibliothek als
 * `/rustc/<Commit>/library/...` und für deren eigene Bausteine als `/rust/deps/<Name>-<Fassung>/`. Jeder so genannte
 * Baustein muss in der Lizenzliste stehen. Die Pfade sind eine Untermenge (nicht jeder Baustein hinterlässt einen),
 * daher nur diese Richtung.
 */
import { readFileSync } from 'node:fs';

const KENNUNG = '[A-Za-z0-9_.+-]+';

function lesen(pfad) {
  return readFileSync(pfad).toString('latin1');
}

/** Kennungen `<Name>-<Fassung>` der Crates aus crates.io, deren Quellpfade im WASM stehen. */
export function cratesImWasm(pfad) {
  const kennungen = new Set();
  for (const treffer of lesen(pfad).matchAll(new RegExp(`registry/src/[^/\\0]+/(${KENNUNG})/`, 'g'))) kennungen.add(treffer[1]);
  return kennungen;
}

/**
 * Die Standardbibliothek im WASM: Commits der Toolchain (`/rustc/<Commit>/`) und Kennungen `<Name>-<Fassung>` der
 * Bausteine, die sie mitbringt (`/rust/deps/<Name>-<Fassung>/`).
 */
export function standardbibliothekImWasm(pfad) {
  const text = lesen(pfad);
  const commits = new Set([...text.matchAll(/\/rustc\/([0-9a-f]{40})\//g)].map((t) => t[1]));
  const bausteine = new Set([...text.matchAll(new RegExp(`/rust/deps/(${KENNUNG})/`, 'g'))].map((t) => t[1]));
  return { commits, bausteine };
}
