/**
 * Verbundene Enden von Linien und Pfeilen: Das Ende einer Linie hängt am Ende einer anderen. Gespeichert ist
 * die Verbindung an der Form, deren Ende man angelegt hat (`OffeneForm.enden`); sie gilt in beide Richtungen: Bewegt
 * sich eines der beiden Enden, zieht das andere mit. Eine Kennung, die es nicht (mehr) gibt, bindet nichts, so bringt
 * Rückgängig nach dem Löschen auch die Verbindung zurück. Ohne DOM; jede Funktion liefert neue Formen.
 */
import { abstand } from './geometrie';
import { formGeaendert, istOffen, type Ende, type Form, type OffeneForm, type Ort, type Verbindung } from './modell';

const ENDEN: readonly Ende[] = ['a', 'b'];

/** Alle Enden anderer Formen, die am Ende `ende` von `f` hängen, in beide Richtungen gelesen. */
export function partner(f: OffeneForm, ende: Ende, formen: readonly Form[]): Verbindung[] {
  const liste: Verbindung[] = [];
  const eigene = f.enden?.[ende];
  if (eigene && formen.some((g) => g.id === eigene.id && g.id !== f.id && istOffen(g))) liste.push(eigene);
  for (const g of formen) {
    if (g.id === f.id || !istOffen(g) || !g.enden) continue;
    for (const e of ENDEN) {
      const v = g.enden[e];
      if (v?.id === f.id && v.ende === ende && !liste.some((x) => x.id === g.id && x.ende === e)) liste.push({ id: g.id, ende: e });
    }
  }
  return liste;
}

/** Hängt an der Form irgendein Ende? (Dann bietet ihr Menü "Lösen".) */
export function istVerbunden(f: Form, formen: readonly Form[], ende?: Ende): boolean {
  if (!istOffen(f)) return false;
  return (ende ? [ende] : ENDEN).some((e) => partner(f, e, formen).length > 0);
}

/**
 * Ende `ende` von `f` an ein Ende einer anderen Linie legen, wenn eines höchstens `fang` weit von ihm liegt: Es rückt
 * genau dorthin und merkt sich die Verbindung. Liegt keines so nah, bleibt die Form, wie sie ist.
 */
export function endeAnlegen(f: OffeneForm, ende: Ende, formen: readonly Form[], fang: number): OffeneForm {
  const p = f[ende];
  const schon = new Set(partner(f, ende, formen).map((v) => v.id));
  let beste: { v: Verbindung; p: Ort } | null = null;
  let weite = fang;
  for (const g of formen) {
    if (g.id === f.id || !istOffen(g) || schon.has(g.id)) continue;
    for (const e of ENDEN) {
      const d = abstand(g[e], p);
      if (d <= weite) {
        weite = d;
        beste = { v: { id: g.id, ende: e }, p: { ...g[e] } };
      }
    }
  }
  if (!beste) return f;
  return { ...f, [ende]: beste.p, enden: { ...f.enden, [ende]: beste.v } };
}

/**
 * Nach einer Änderung von `alt` zu `neu`: Enden anderer Formen, die an einem bewegten Ende hängen, ziehen mit. Liefert
 * die Paare (alt, neu) dieser anderen Formen; Formen aus `ausser` (etwa in derselben Auswahl mitbewegt) bleiben.
 */
export function mitziehen(alt: Form, neu: Form, formen: readonly Form[], ausser: ReadonlySet<string> = new Set()): [Form, Form][] {
  return mitziehenAlle([[alt, neu]], formen, ausser);
}

/** Wie `mitziehen`, für mehrere geänderte Formen auf einmal (Lasso); jede andere Form erscheint höchstens einmal. */
export function mitziehenAlle(paare: readonly (readonly [Form, Form])[], formen: readonly Form[], ausser: ReadonlySet<string> = new Set()): [Form, Form][] {
  const bewegt = new Set([...ausser, ...paare.map(([a]) => a.id)]);
  const geaendert = new Map<string, OffeneForm>();
  for (const [alt, neu] of paare) {
    if (!istOffen(alt) || !istOffen(neu)) continue;
    for (const e of ENDEN) {
      if (alt[e].x === neu[e].x && alt[e].y === neu[e].y) continue;
      for (const v of partner(alt, e, formen)) {
        if (bewegt.has(v.id)) continue;
        const g = geaendert.get(v.id) ?? (formen.find((x) => x.id === v.id) as OffeneForm | undefined);
        if (g) geaendert.set(v.id, { ...g, [v.ende]: { ...neu[e] } });
      }
    }
  }
  return [...geaendert].map(([id, g]) => [formen.find((x) => x.id === id) as Form, formGeaendert(g)]);
}

/** Alle Verbindungen der Form `f` lösen: ihre eigenen und die anderer Formen zu ihr. Liefert die Paare (alt, neu). */
export function loesen(f: Form, formen: readonly Form[]): [Form, Form][] {
  const paare: [Form, Form][] = [];
  for (const g of formen) {
    if (!istOffen(g) || !g.enden) continue;
    const bleibt: Partial<Record<Ende, Verbindung>> = {};
    for (const e of ENDEN) {
      const v = g.enden[e];
      if (v && g.id !== f.id && v.id !== f.id) bleibt[e] = v;
    }
    if (Object.keys(bleibt).length === Object.keys(g.enden).length) continue;
    const { enden: _weg, ...ohne } = g;
    paare.push([g, formGeaendert(Object.keys(bleibt).length ? { ...ohne, enden: bleibt } : ohne)]);
  }
  return paare;
}
