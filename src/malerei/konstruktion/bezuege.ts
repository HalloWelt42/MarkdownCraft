/** Was von anderen Objekten abhängt: Maße hängen an deren Punkten, Flächen an deren Linien. */
import { innenpunkt, innerhalb, maschenFinden, type Masche, type QuellZug } from './anordnung';
import { blaetter, istGeschlossen, objektAn, quellZuege, schluesselpunkte, trifft, weit } from './geometrie';
import { gestaltet, kennungNeu, objektFinden, objekteWandeln, type Flaeche, type Mass, type Objekt, type Ort } from './modell';

/** Offene Enden reichen etwas weiter, damit eine Linie, die knapp vor einer anderen endet, die Fläche trotzdem schließt. */
const ZUGABE = 1.5;

function verlaengert(z: QuellZug, um: number): QuellZug {
  const n = z.punkte.length;
  if (z.zu || n < 2) return z;
  const ueber = (innen: Ort, ende: Ort): Ort => {
    const l = weit(innen, ende) || 1;
    return { x: ende.x + ((ende.x - innen.x) / l) * um, y: ende.y + ((ende.y - innen.y) / l) * um };
  };
  return { ...z, punkte: [ueber(z.punkte[1], z.punkte[0]), ...z.punkte, ueber(z.punkte[n - 2], z.punkte[n - 1])] };
}

const maschenVon = new WeakMap<readonly Objekt[], Masche[]>();
/** Alle Flächen zwischen den Linien dieser Objekte. */
export function maschen(objekte: readonly Objekt[]): Masche[] {
  let m = maschenVon.get(objekte);
  if (!m) {
    const staerke = new Map(blaetter(objekte).map((o) => [o.id, o.staerke]));
    m = maschenFinden(quellZuege(objekte).map((z) => verlaengert(z, (staerke.get(z.quelle) ?? 0) / 2 + ZUGABE)));
    maschenVon.set(objekte, m);
  }
  return m;
}
const ringe = (m: Masche): Ort[][] => [m.ring, ...m.loecher];
export function mascheAn(objekte: readonly Objekt[], p: Ort): Masche | null {
  return maschen(objekte).filter((m) => innerhalb(p, ringe(m))).sort((a, b) => a.inhalt - b.inhalt)[0] ?? null;
}

const letztes = (l: readonly Objekt[], ist: (o: Objekt) => boolean): number => l.reduce((n, o, i) => (ist(o) ? i : n), -1);
const flaecheAus = (m: Masche): Pick<Flaeche, 'ort' | 'ringe' | 'quellen'> => ({ ort: innenpunkt(ringe(m)), ringe: ringe(m), quellen: [...m.quellen].sort() });

/**
 * Füllt, was an dieser Stelle eingeschlossen ist. Gehört die Fläche genau einer geschlossenen Form, bekommt diese die
 * Füllung, sonst entsteht eine eigene Fläche unter den Linien, aber über allem Gefüllten. Ein Text bekommt die Farbe
 * selbst. Umschließen nur Linien einer Gruppe die Stelle, kommt die Fläche in diese Gruppe. Null, wenn hier nichts
 * geschlossen ist.
 */
export function fuellenAn(objekte: readonly Objekt[], p: Ort, farbe: string): Objekt[] | null {
  const faerben = (id: string): Objekt[] => objekteWandeln(objekte, new Set([id]), (o) => gestaltet(o, { fuellung: farbe }));
  const schrift = objektAn(blaetter(objekte).filter((o) => o.art === 'text'), p, 0);
  if (schrift) return faerben(schrift.id);
  const deckt = letztes(objekte, (o) => o.art !== 'flaeche' && o.art !== 'mass' && blaetter([o]).some((b) => b.fuellung && trifft(b, p, 0)));
  const da = letztes(objekte, (o) => o.art === 'flaeche' && innerhalb(p, o.ringe));
  if (da > deckt) return faerben(objekte[da].id);
  const m = mascheAn(objekte, p);
  if (!m) return null;
  const allein = m.quellen.size === 1 && !m.loecher.length ? objektFinden(objekte, [...m.quellen][0]) : undefined;
  if (allein && istGeschlossen(allein) && maschen([allein]).length === 1) return faerben(allein.id);
  const heim = objekte.find((o) => o.art === 'gruppe' && [...m.quellen].every((q) => objektFinden(o.kinder, q)));
  if (heim?.art === 'gruppe') {
    const kinder = fuellenAn(heim.kinder, p, farbe);
    if (kinder) return objekte.map((o) => (o === heim ? { ...heim, kinder } : o));
  }
  const neu: Flaeche = { id: kennungNeu(), art: 'flaeche', farbe: null, staerke: 1, strich: 'voll', fuellung: farbe, ...flaecheAus(m) };
  const stelle = Math.max(deckt, letztes(objekte, (o) => o.art === 'flaeche')) + 1;
  return [...objekte.slice(0, stelle), neu, ...objekte.slice(stelle)];
}

/** Dieselbe Fläche nach einer Änderung: zuerst nach ihren Linien, dann nach ihrem Ort. */
function wiederfinden(f: Flaeche, alle: readonly Masche[]): Masche | null {
  const schluessel = f.quellen.join();
  const gleiche = alle.filter((m) => [...m.quellen].sort().join() === schluessel);
  const hier = (l: readonly Masche[]) => l.find((m) => innerhalb(f.ort, ringe(m)));
  const naechste = (): Masche | null => {
    let bester: { m: Masche; d: number } | null = null;
    for (const m of gleiche) {
      const d = weit(f.ort, innenpunkt(ringe(m)));
      if (!bester || d < bester.d) bester = { m, d };
    }
    return bester?.m ?? null;
  };
  return hier(gleiche) ?? naechste() ?? hier(alle) ?? null;
}

const nah = (a: Ort, b: Ort): boolean => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;

/**
 * Zieht Maße und Flächen nach. Eine Fläche, deren Linien nicht mehr schließen, bleibt in ihrer letzten Form stehen.
 * Ohne Abhängiges kommt dieselbe Liste zurück.
 */
export function nachfuehren(objekte: readonly Objekt[], alle: readonly Objekt[] = objekte): Objekt[] {
  let anders = false;
  const mass = (o: Mass): Mass => {
    const ort = (i: 0 | 1, alt: Ort): Ort => {
      const b = o.bezug[i];
      const ziel = b && objektFinden(alle, b.id);
      const p = ziel && schluesselpunkte(ziel)[b.nr];
      return p ? { x: p.x, y: p.y } : alt;
    };
    const [a, b] = [ort(0, o.a), ort(1, o.b)];
    return nah(a, o.a) && nah(b, o.b) ? o : { ...o, a, b };
  };
  const neu = objekte.map((o): Objekt => {
    let n: Objekt = o;
    if (o.art === 'mass') n = mass(o);
    else if (o.art === 'gruppe') {
      const kinder = nachfuehren(o.kinder, alle);
      if (kinder.some((k, i) => k !== o.kinder[i])) n = { ...o, kinder };
    } else if (o.art === 'flaeche') {
      const m = wiederfinden(o, maschen(objekte));
      if (m) {
        const f = flaecheAus(m);
        if (JSON.stringify([f.ringe, f.quellen]) !== JSON.stringify([o.ringe, o.quellen])) n = { ...o, ...f };
      }
    }
    anders ||= n !== o;
    return n;
  });
  return anders ? neu : (objekte as Objekt[]);
}

/** Nimmt Maße mit weg, die an nichts mehr hängen, seit Objekte aus `vorher` fehlen. */
export function ohneVerwaiste(vorher: readonly Objekt[], nachher: Objekt[]): Objekt[] {
  const weg = (id: string): boolean => !!objektFinden(vorher, id) && !objektFinden(nachher, id);
  return nachher.filter((o) => {
    if (o.art !== 'mass') return true;
    const haengt = o.bezug.filter((b) => !!b);
    return !haengt.length || !haengt.every((b) => weg(b.id));
  });
}

/** Kennungen samt der Linien, von denen gewählte Flächen eingeschlossen sind: Sie bewegen sich zusammen. */
export function mitQuellen(objekte: readonly Objekt[], ids: readonly string[]): Set<string> {
  const aus = new Set(ids);
  const oben = (id: string) => objekte.find((o) => o.id === id || (o.art === 'gruppe' && objektFinden(o.kinder, id)));
  for (const o of objekte) if (o.art === 'flaeche' && aus.has(o.id)) for (const q of o.quellen) aus.add(oben(q)?.id ?? q);
  return aus;
}
