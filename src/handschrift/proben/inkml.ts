/**
 * Striche einer Schriftprobe als W3C InkML (https://www.w3.org/TR/InkML/), wie vereinbart:
 *
 * - traceFormat mit den Kanälen X Y T F OA OE.
 * - X, Y in CSS-Pixeln der Schreibfläche (Ursprung oben links, y nach unten).
 * - T in Sekunden ab Beginn des Strichs (das Aufsetzen ist 0); `timeOffset` des Strichs nennt seinen Beginn in ms ab
 *   dem ersten Strich der Probe, `duration` die Dauer bis zum Abheben in ms.
 * - F Druck 0 bis 1, OA Azimut und OE Höhenwinkel in Radiant.
 * - Jeder Rohpunkt ungedünnt, auch die zusammengefassten Ereignisse; jeder Strich mit `xml:id` (s1, s2 ...).
 * - Die Grundwahrheit steht als `annotation type="truth"`, die Kennung der Vorlage als `annotation type="satz"`.
 *
 * Reine Funktionen ohne DOM.
 */
import type { Rohstrich } from '../rohpunkt';

export const INKML_NAMENSRAUM = 'http://www.w3.org/2003/InkML';

/** Kanäle in der Reihenfolge der Werte je Punkt. */
export const KANAELE = [
  { name: 'X', units: 'px', stellen: 3 },
  { name: 'Y', units: 'px', stellen: 3 },
  { name: 'T', units: 's', stellen: 5 },
  { name: 'F', units: undefined, stellen: 4, min: 0, max: 1 },
  { name: 'OA', units: 'rad', stellen: 4 },
  { name: 'OE', units: 'rad', stellen: 4 },
] as const;

export interface InkmlInhalt {
  /** Grundwahrheit: der Text oder das LaTeX der Vorlage. */
  wahrheit: string;
  /** Kennung der Vorlage. */
  satz: string;
  striche: readonly Rohstrich[];
}

/** Zahl ohne Exponent und ohne überflüssige Nullen; -0 und Nichtzahlen werden 0. */
export function zahlText(wert: number, stellen: number): string {
  if (!Number.isFinite(wert)) return '0';
  const gerundet = Number(wert.toFixed(stellen));
  return Object.is(gerundet, -0) || gerundet === 0 ? '0' : gerundet.toString();
}

export function xmlText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function kanalZeile(k: (typeof KANAELE)[number]): string {
  const einheit = k.units ? ` units="${k.units}"` : '';
  const grenzen = 'min' in k ? ` min="${k.min}" max="${k.max}"` : '';
  return `        <channel name="${k.name}" type="decimal"${einheit}${grenzen}/>`;
}

/**
 * Zeit jedes Punkts in Sekunden ab Beginn des Strichs, nie fallend und nie vor dem Aufsetzen. Browser melden die Zeiten
 * zusammengefasster Ereignisse nicht überall streng geordnet; ein Rücksprung wird auf die Zeit des Vorgängers gesetzt.
 */
export function strichZeiten(strich: Rohstrich): number[] {
  let vorher = 0;
  return strich.punkte.map((p) => {
    const t = Number.isFinite(p.zeit) ? (p.zeit - strich.beginn) / 1000 : vorher;
    vorher = Math.max(vorher, t);
    return vorher;
  });
}

/** Dauer des Strichs in ms bis zum Abheben, mindestens bis zu seinem letzten Punkt. */
export function strichDauer(strich: Rohstrich): number {
  const letzter = strichZeiten(strich).at(-1) ?? 0;
  return Math.max(0, strich.ende - strich.beginn, letzter * 1000);
}

function strichText(strich: Rohstrich): string {
  const [x, y, t, f, oa, oe] = KANAELE;
  const zeiten = strichZeiten(strich);
  return strich.punkte
    .map((p, i) =>
      [
        zahlText(p.x, x.stellen),
        zahlText(p.y, y.stellen),
        zahlText(zeiten[i], t.stellen),
        zahlText(p.druck, f.stellen),
        zahlText(p.azimut, oa.stellen),
        zahlText(p.hoehe, oe.stellen),
      ].join(' '),
    )
    .join(', ');
}

/**
 * Pinsel eines Strichs (InkML `brush`): Farbe als Wert und Breite in px. Dazu die Art des Strichs (MarkdownCraft,
 * `brushProperty` "klartext-werkzeug"), Federwinkel und Druckgefühl ("markdowncraft-federwinkel" in Grad und
 * "markdowncraft-druckgefuehl") und beim Marker die Durchsichtigkeit (`transparency`, 0 deckend bis 1 unsichtbar), damit
 * andere Programme ihn wie einen Marker zeigen.
 */
export interface InkmlPinsel {
  farbe: string;
  breite: number;
  werkzeug?: string;
  winkel?: number;
  gefuehl?: string;
  durchsicht?: number;
}

export interface InkmlStrich extends Rohstrich {
  pinsel?: InkmlPinsel;
  /**
   * Vermerk an einer Gruppe von Strichen (MarkdownCraft: eine Form als Striche). Aufeinander folgende Striche mit
   * derselben `gruppe` stehen in einer `traceGroup` mit diesen Annotationen.
   */
  vermerk?: { gruppe: string; annotationen: readonly { typ: string; text: string }[] };
}

/**
 * Allgemeiner Schreiber für InkML mit den Kanälen von `KANAELE`; dient den Schriftproben und dem Export der
 * Handschrift-Notizen. `zeitpunkt` (ms seit 1970) setzt eine `timestamp`, auf die sich `timeOffset` bezieht; ohne
 * zählt `timeOffset` ab dem ersten Strich. Pinsel gleicher Farbe und Breite werden einmal als `brush` geschrieben.
 */
export function inkmlSchreiben(inhalt: { annotationen: readonly { typ: string; text: string }[]; striche: readonly InkmlStrich[]; zeitpunkt?: number }): string {
  const striche = inhalt.striche.filter((s) => s.punkte.length > 0);
  const anfang = inhalt.zeitpunkt ?? (striche.length ? Math.min(...striche.map((s) => s.beginn)) : 0);
  const pinsel = new Map<string, InkmlPinsel>();
  for (const s of striche) if (s.pinsel) pinsel.set(pinselSchluessel(s.pinsel), s.pinsel);
  const pinselKennung = new Map([...pinsel.keys()].map((k, i) => [k, `p${i + 1}`]));
  const zeilen = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<ink xmlns="${INKML_NAMENSRAUM}">`,
    ...inhalt.annotationen.map((a) => `  <annotation type="${xmlText(a.typ)}">${xmlText(a.text)}</annotation>`),
    ...(pinsel.size
      ? [
          '  <definitions>',
          ...[...pinsel.entries()].flatMap(([k, p]) => [
            `    <brush xml:id="${pinselKennung.get(k)}">`,
            `      <brushProperty name="color" value="${xmlText(p.farbe)}"/>`,
            `      <brushProperty name="width" value="${zahlText(p.breite, 3)}" units="px"/>`,
            ...(p.durchsicht !== undefined ? [`      <brushProperty name="transparency" value="${zahlText(p.durchsicht, 3)}"/>`] : []),
            ...(p.werkzeug ? [`      <brushProperty name="klartext-werkzeug" value="${xmlText(p.werkzeug)}"/>`] : []),
            ...(p.winkel !== undefined ? [`      <brushProperty name="markdowncraft-federwinkel" value="${zahlText(p.winkel, 1)}" units="deg"/>`] : []),
            ...(p.gefuehl ? [`      <brushProperty name="markdowncraft-druckgefuehl" value="${xmlText(p.gefuehl)}"/>`] : []),
            '    </brush>',
          ]),
          '  </definitions>',
        ]
      : []),
    '  <context xml:id="kontext">',
    '    <inkSource xml:id="stift">',
    '      <traceFormat>',
    ...KANAELE.map(kanalZeile),
    '      </traceFormat>',
    '    </inkSource>',
    ...(inhalt.zeitpunkt !== undefined ? [`    <timestamp xml:id="beginn" time="${zahlText(inhalt.zeitpunkt, 0)}"/>`] : []),
    '  </context>',
    ...striche.flatMap((s, i) => {
      const versatz = zahlText(s.beginn - anfang, 3);
      const dauer = zahlText(strichDauer(s), 3);
      const pinselRef = s.pinsel ? ` brushRef="#${pinselKennung.get(pinselSchluessel(s.pinsel))}"` : '';
      const zeile = `<trace xml:id="s${i + 1}" contextRef="#kontext"${pinselRef} timeOffset="${versatz}" duration="${dauer}">${strichText(s)}</trace>`;
      if (!s.vermerk) return [`  ${zeile}`];
      const gruppe = s.vermerk.gruppe;
      const erster = striche[i - 1]?.vermerk?.gruppe !== gruppe;
      const letzter = striche[i + 1]?.vermerk?.gruppe !== gruppe;
      return [
        ...(erster ? [`  <traceGroup xml:id="g-${xmlText(gruppe)}">`, ...s.vermerk.annotationen.map((a) => `    <annotation type="${xmlText(a.typ)}">${xmlText(a.text)}</annotation>`)] : []),
        `    ${zeile}`,
        ...(letzter ? ['  </traceGroup>'] : []),
      ];
    }),
    '</ink>',
    '',
  ];
  return zeilen.join('\n');
}

function pinselSchluessel(p: InkmlPinsel): string {
  return `${p.farbe}|${zahlText(p.breite, 3)}|${p.werkzeug ?? ''}|${p.winkel ?? ''}|${p.gefuehl ?? ''}|${p.durchsicht ?? ''}`;
}

export function probeAlsInkml(inhalt: InkmlInhalt): string {
  return inkmlSchreiben({
    annotationen: [
      { typ: 'truth', text: inhalt.wahrheit },
      { typ: 'satz', text: inhalt.satz },
    ],
    striche: inhalt.striche,
  });
}
