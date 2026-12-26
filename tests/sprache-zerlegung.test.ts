/**
 * Zerlegen einer Seite zum Übersetzen: Was übersetzt wird, was wörtlich bleibt, und dass das Gerüst der
 * Seite Zeichen für Zeichen erhalten bleibt.
 */
import { describe, expect, it } from 'vitest';
import { einsetzen, hatText, schuetzen, zerlegen, zusammensetzen, type Zerlegung } from '../src/sprache/zerlegung';

/** "Übersetzt" jedes Stück in Großbuchstaben (Platzhalter bleiben), wie ein Modell es täte. */
function gross(z: Zerlegung): string[] {
  return z.stuecke.map((s) => s.text.replace(/[^⟦⟧\d]+|\d+(?![^⟦]*⟧)/g, (t) => t.toUpperCase()));
}

const SEITE = `---
titel: Reiseplan
schlagworte: [reise]
---

Am ersten Tag fahren wir mit dem Zug nach Lissabon.
Die Fahrt dauert rund acht Stunden.

## Unterkunft {#unterkunft}

Das Gästehaus liegt nahe am Hafen. Frühstück gibt es ab 7 Uhr.

\`\`\`bash
fahrplan --ab Bern
\`\`\`

Siehe auch [[Packliste]] und die Formel $v = s / t$.

- Zahnbürste mitnehmen
  und Ladekabel
- [ ] Pass prüfen \`pass --gueltig\`
  1. Unterpunkt mit [Link zur Bahn](https://bahn.example/plan "Fahrplan")

> [!note] Wichtig
> Der Zug fährt um 8 Uhr.

| Tag | Ort |
|-----|-----|
| Montag | Lissabon |
| \`x|y\` | 12 |

$$
E = mc^2
$$

![Blick auf den Hafen](bilder/hafen.png)

<div class="kasten">
Bleibt wie es ist
</div>

[bahn]: https://bahn.example

Fußnote hier[^1] und #reise und https://markdowncraft.example/seite.

[^1]: Eine Anmerkung zur Fahrt.
`;

describe('zerlegen', () => {
  it('setzt den Ausgangstext Zeichen für Zeichen wieder zusammen', () => {
    const z = zerlegen(SEITE);
    expect(zusammensetzen(z)).toBe(SEITE);
    expect(zusammensetzen(z, [])).toBe(SEITE);
  });

  it('übersetzt nur Text, Code, Formeln, Vorspann, HTML und Verweise bleiben', () => {
    const z = zerlegen(SEITE);
    const texte = z.stuecke.map((s) => einsetzen(s.text, s.schutz));
    expect(texte).toContain('Am ersten Tag fahren wir mit dem Zug nach Lissabon.\nDie Fahrt dauert rund acht Stunden.');
    expect(texte).toContain('Unterkunft {#unterkunft}');
    expect(texte).toContain('Zahnbürste mitnehmen\nund Ladekabel');
    expect(texte).toContain('Wichtig');
    expect(texte).toContain('Montag');
    expect(texte).toContain('Blick auf den Hafen](bilder/hafen.png)'.replace(/^/, '!['));
    expect(texte.some((t) => t?.includes('fahrplan --ab'))).toBe(false);
    expect(texte.some((t) => t?.includes('mc^2'))).toBe(false);
    expect(texte.some((t) => t?.includes('titel:'))).toBe(false);
    expect(texte.some((t) => t?.includes('Bleibt wie es ist'))).toBe(false);
    expect(texte.some((t) => t?.includes('bahn.example\n'))).toBe(false);
    // Zahl allein in einer Zelle ist nichts zum Übersetzen
    expect(texte).not.toContain('12');
    const arten = z.bloecke.map((b) => b.art);
    expect(arten).toEqual(expect.arrayContaining(['eigenschaften', 'code', 'formel', 'html', 'verweis', 'tabelle', 'bild', 'zitat', 'liste', 'ueberschrift', 'absatz']));
  });

  it('schützt Code, Formeln, Seitenverweise, Adressen, Fußnoten und Schlagworte', () => {
    const z = zerlegen(SEITE);
    const alle = z.stuecke.flatMap((s) => s.schutz);
    expect(alle).toEqual(expect.arrayContaining(['[[Packliste]]', '$v = s / t$', '`pass --gueltig`', '](https://bahn.example/plan "Fahrplan")', '[^1]', '#reise', 'https://markdowncraft.example/seite', '{#unterkunft}']));
    const link = z.stuecke.find((s) => s.text.includes('Unterpunkt'))!;
    expect(link.text).toBe('Unterpunkt mit ⟦1⟧Link zur Bahn⟦2⟧');
  });

  it('setzt Übersetzungen mit Gerüst und Zeichen vor Folgezeilen ein', () => {
    const z = zerlegen(SEITE);
    const neu = zusammensetzen(z, gross(z));
    expect(neu).toContain('AM ERSTEN TAG FAHREN WIR MIT DEM ZUG NACH LISSABON.\nDIE FAHRT DAUERT RUND ACHT STUNDEN.');
    expect(neu).toContain('- ZAHNBÜRSTE MITNEHMEN\n  UND LADEKABEL');
    expect(neu).toContain('  1. UNTERPUNKT MIT [LINK ZUR BAHN](https://bahn.example/plan "Fahrplan")');
    expect(neu).toContain('> [!note] WICHTIG\n> DER ZUG FÄHRT UM 8 UHR.');
    expect(neu).toContain('| MONTAG | LISSABON |');
    expect(neu).toContain('| `x|y` | 12 |');
    expect(neu).toContain('SIEHE AUCH [[Packliste]] UND DIE FORMEL $v = s / t$.');
    expect(neu).toContain('## UNTERKUNFT {#unterkunft}');
    expect(neu).toContain('```bash\nfahrplan --ab Bern\n```');
    expect(neu).toContain('---\ntitel: Reiseplan\nschlagworte: [reise]\n---');
  });

  it('übersetzt mehrere Zeilen und setzt das Zitatzeichen vor jede', () => {
    const z = zerlegen('> Erste Zeile\n> zweite Zeile\n');
    expect(z.stuecke).toHaveLength(1);
    expect(zusammensetzen(z, ['One line\nanother\nthird'])).toBe('> One line\n> another\n> third\n');
  });

  it('behält das Original, wenn die Platzhalter nicht stimmen', () => {
    const z = zerlegen('Siehe [[Packliste]] heute.\n');
    expect(zusammensetzen(z, ['See today.'])).toBe('Siehe [[Packliste]] heute.\n');
    expect(zusammensetzen(z, ['See ⟦1⟧ ⟦1⟧ today.'])).toBe('Siehe [[Packliste]] heute.\n');
    expect(zusammensetzen(z, ['See ⟦1⟧ today.'])).toBe('See [[Packliste]] today.\n');
  });

  it('eingerückter Code nach einer Leerzeile bleibt, in einer Liste nicht', () => {
    const z = zerlegen('Text davor.\n\n    code();\n    mehr();\n\nDanach.\n');
    expect(z.bloecke.map((b) => b.art)).toEqual(['absatz', 'code', 'absatz']);
    const l = zerlegen('- Punkt\n\n    Weiter im Punkt.\n');
    expect(l.bloecke.map((b) => b.art)).toEqual(['liste', 'absatz']);
  });

  it('Zeilenenden mit CR LF bleiben', () => {
    const text = 'Erste Zeile\r\nzweite Zeile\r\n\r\n# Kopf\r\n';
    const z = zerlegen(text);
    expect(zusammensetzen(z)).toBe(text);
    expect(zusammensetzen(z, ['Eins\r\nzwei', 'Head'])).toBe('Eins\r\nzwei\r\n\r\n# Head\r\n');
  });

  it('verschachtelte Listen bleiben getrennte Stücke', () => {
    const z = zerlegen('- Oben\n  - Unten\n');
    expect(z.stuecke.map((s) => s.text)).toEqual(['Oben', 'Unten']);
    expect(zusammensetzen(z, ['Top', 'Below'])).toBe('- Top\n  - Below\n');
  });
});

describe('schuetzen', () => {
  it('Geld ist keine Formel, eine Formel schon', () => {
    expect(schuetzen('Es kostet 5 $ und 6 $.').schutz).toEqual([]);
    expect(schuetzen('Mit $x$ und $a+b$ rechnen.').schutz).toEqual(['$x$', '$a+b$']);
  });

  it('HTML-Marken, Zeichen und harte Umbrüche', () => {
    expect(schuetzen('Ein <kbd>Strg</kbd> und &nbsp; Ende  \nweiter').schutz).toEqual(['<kbd>', '</kbd>', '&nbsp;', '  ']);
  });

  it('nur Platzhalter oder Zahlen sind nichts zum Übersetzen', () => {
    expect(hatText('⟦1⟧ ⟦2⟧')).toBe(false);
    expect(hatText('12,5 %')).toBe(false);
    expect(hatText('⟦1⟧ und')).toBe(true);
  });
});
