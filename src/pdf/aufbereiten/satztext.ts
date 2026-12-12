/** Zeichenkette in der Schreibweise des Satzes (`"..."` mit `\\`, `\"`, `\n` und `\u{...}`). */
export function satzText(text: string): string {
  let aus = '"';
  for (const zeichen of text) {
    const code = zeichen.codePointAt(0) ?? 0;
    if (zeichen === '\\') aus += '\\\\';
    else if (zeichen === '"') aus += '\\"';
    else if (zeichen === '\n') aus += '\\n';
    else if (zeichen === '\t') aus += '\\t';
    else if (code < 0x20 || code === 0x7f) aus += `\\u{${code.toString(16)}}`;
    else aus += zeichen;
  }
  return `${aus}"`;
}
