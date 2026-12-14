/**
 * Schachtelung der Auszeichnungen eines Textblocks beim Schreiben. Begrenzer überkreuzen sich nie: Was
 * zuletzt geöffnet wurde, schließt zuerst, auch über einen Link oder eine andere Auszeichnung hinweg.
 *
 * Tiptap (`renderNodesWithMarkBoundaries` in @tiptap/markdown) führt die offenen Marken nicht als Stapel. Es schließt
 * Marken, die mit einem Textknoten enden, in der Reihenfolge der Marken am Knoten (Rang im Schema: Link vor Fett vor
 * Kursiv ...) statt umgekehrt zum Öffnen, und öffnet mehrere Marken an einem Knoten nach dem Rang statt nach ihrer
 * Reichweite. So geriet das schließende `**` in den Linktext (`**x [*y* z**](u) w`), und eine Marke, die mit einem Link
 * beginnt und hinter ihm endet, öffnete in ihm (`[**a](u) b**`).
 *
 * Hier ersetzt ein Stapel diesen Teil des Schreibens (`schachtelungPlanen`):
 * - Mehrere Marken, die an einem Stück öffnen, stehen nach ihrer Reichweite: Die weiter reicht, steht außen. Bei gleicher
 *   Reichweite entscheidet wie bei Tiptap der Rang (der Link außen: `[**a**](u)`). Innerhalb anderer geöffnet, reicht
 *   eine Marke höchstens so weit wie sie.
 * - Fehlt einem Stück eine Marke des Stapels, schließt sie samt allem, was innerhalb von ihr geöffnet wurde (innen
 *   zuerst). Marken davon, die weiterlaufen, öffnen danach wieder; eine Überlappung wird so zu zwei geschachtelten Teilen
 *   (`**a *b*** *c*`). Eine Marke, die einen Link ganz umschließt, reicht weiter als er und schließt außerhalb von ihm.
 * - An einem Knoten, der kein Text ist (Bild, Formel, Zeilenumbruch, ...), schließt jede Marke; ausgezeichnete Knoten hat
 *   `inlinemarken.ts` vorher zu Text gemacht. Ein Wiki-Link öffnet und schließt nichts: Seine Klammern setzt
 *   `wikiTextKodieren` um jeden Textknoten.
 * - Leerraum am Rand einer Auszeichnung steht außerhalb von ihr (`**a **` wäre keine). Das gilt nur hier:
 *   `leerraumAbtrennen` macht ihn zu eigenen Stücken, die nur Marken behalten, die auf beiden Seiten weiterlaufen; an
 *   ihnen öffnet nichts, und was an ihnen oder direkt hinter ihnen schließt, schließt vor ihnen, auch an einer Teilung.
 * Für einige Stellen gibt es mehr als eine Anordnung (`Anordnung`); die erste ist eine gute Vermutung nach den Regeln in
 * `begrenzer.ts`:
 * - Fett, kursiv und durchgestrichen stehen nicht außen an einem anderen Begrenzer, wo daneben ein Zeichen steht, an dem
 *   sie nicht wirken (hinter dem Schluss zählen auch die Öffnungen, die dort folgen: `**a)[b)~c~](u)**~)d~)` liest sich
 *   nicht, `**a)**[**b)~c~**](u)~)d~)` schon): Dort steht eine Marke mit eigenen Zeichen (Link, Markierung, ...) außen (`x==**a**==y`, nicht
 *   `x**==a==**y`), und endet sie zugleich mit einem Link, der in ihr beginnt, teilt sie sich an ihm (`**a**[**b**](u)c`).
 * - Andere Anordnungen teilen nicht, stellen Begrenzer außen um Marken mit eigenen Zeichen (`**a ~~[b](u)~~**~~) c~~`)
 *   oder tauschen zwei Öffnungen (`^[a](u)^` statt `[^a^](u)`, das sich als Fußnote läse).
 *
 * Eine Wahrheit für das Lesen ist der eigene Leser (marked mit dem Dialekt). Was Markdown mit Begrenzern schreibt, liest
 * er hier gleich wieder, Abschnitt für Abschnitt (zwischen Abschnitten liegt Leerraum, keine Marke läuft über ihn), und
 * vergleicht Zeichen und Marken mit dem Dokument. Weicht es ab, gilt die erste Anordnung, die er richtig liest; liest er
 * keine richtig, die mit den wenigsten Abweichungen, in der Fett und Kursiv als letzter Ausweg als HTML stehen
 * (`*Wort **a***<strong>a.x1</strong>`, `<strong>Hinweis:</strong>Text`), wo das hilft; als HTML nur, wo innen nur
 * Text und nur Fett und Kursiv stehen (Markdown in HTML liest der Leser als Text; `<strong><em>a</em></strong>`), sonst
 * der Teil ohne anderes Markdown (`htmlTeile`), maskierte Zeichen und Zeichen, die erst in HTML etwas bedeuten (`<`,
 * `&`), darin als Zeichenreferenz (`htmlInhalt`). Text im
 * Abschnitt, der nicht als Zeichen gelesen würde, sondern als etwas anderes, verliert so nie Zeichen. Hilft auch das
 * nicht, verliert ein Stück eine Marke mit Begrenzer, wo der Leser es dann besser liest (`stueckOhneMarke`): eine
 * Einheit (`inlinemarken.ts`: Formel, Status, Code, ...), an der das Schreiben ihn nach den Regeln vermutet hat, oder
 * Text. Eine verlorene Marke ist besser als verlorener Text. Bleibt nur Leerraum anders ausgezeichnet,
 * verliert er die Marken, die der Leser ihm nicht gibt, und der Abschnitt wird neu geplant: So ergibt das Neuschreiben
 * des Gelesenen dasselbe. Einen Abschnitt mit mehr als `PRUEFEN_BIS` Zeichen Markdown prüft er nicht, dort gilt die erste
 * Anordnung: Der Leser braucht für einen Absatz mehr als linear Zeit (jede Erweiterung sucht ihren Anfang im ganzen
 * Rest), die Prüfung soll das Schreiben langer Absätze nicht quadratisch machen.
 * Damit Prüfen wenig kostet, liest er jede verschiedene Ausgabe eines Abschnitts höchstens einmal, und Anordnungen,
 * die nach ihrem Plan Leerraum außerhalb seiner Marken schreiben, erst, wo keine andere richtig gelesen wird
 * (`abschnittSchreiben`); Anordnungen, die gleich planen, plant er einmal (`Schachtelung.gefragt`).
 * Lesungen merkt er sich je Manager, auch über Speichervorgänge hinweg (`Lesungen`): zur Quelle eines Abschnitts (dem
 * Markdown, wie der Leser es bekommt, mit den Einheiten für ihre Platzhalter), ob er sie richtig liest, und zu seiner
 * Gestalt (jeder Lauf aus Buchstaben und Ziffern als `a`, `gestalt`), was er liest. Abschnitte gleicher Gestalt liest er
 * so einmal, auch in einem langen Absatz.
 *
 * Wie bei Tiptap bleiben: Der Text eines Laufs geht an die Schreibweise der Marke (ein automatischer Link erkennt sich
 * daran), und `!` vor einem Link wird `\!`.
 */
import { attrsEqual, type JSONContent } from '@tiptap/core';
import type { MarkdownManager } from '@tiptap/markdown';
import { BEGRENZER, schliesstZwischen, wirktNeben, type Begrenzer } from './begrenzer';
import { referenzFolgt } from './htmlzeichen';
import { platzhalterEinsetzen } from './inlinemarken';
import { Lesungen } from './lesungen';
import { auswegGelesen, doppeltAusgezeichnet, einheitAllein, gelesenerText, inlineLesen, PRUEFEN_BIS, sicherungsEntwurf, vertritt, type KnotenAlsText } from './umfeld';

type Marke = NonNullable<JSONContent['marks']>[number];

const gleicheMarke = (a: Marke, b: Marke) => a.type === b.type && attrsEqual(a.attrs, b.attrs);
const enthaelt = (marken: readonly Marke[], m: Marke) => marken.some((n) => gleicheMarke(n, m));

/** Stück für die Planung. */
export interface PlanStueck {
  /** Marken eines Textstücks; null für einen Knoten, der kein Text ist. */
  marken: readonly Marke[] | null;
  /** Markdown des Stücks ohne Begrenzer; an seinen Rändern prüft die Planung, ob ein Begrenzer daneben wirkt. */
  markdown: string;
}

export interface PlanRegeln {
  /** Ordnet Marken gleicher Reichweite: der kleinere Rang außen. */
  rang(m: Marke): number;
  /** Begrenzer nach CommonMark der Marke; undefined für Marken ohne solche Begrenzer. */
  begrenzer(m: Marke): Begrenzer | undefined;
  /** Zeichen, mit denen die Marke ihren Inhalt öffnet (`[`, `==`, ...); leer, wo sie keine schreibt (Wiki-Link). */
  oeffnung(m: Marke): string;
  /** Zeichen, mit denen die Marke ihren Inhalt schließt (`](u)`, `==`, ...). */
  schluss(m: Marke): string;
  /** Darf die Öffnung von `innen` direkt auf die von `aussen` folgen? Nein, wo beide zusammen etwas anderes ergeben. */
  vertraegt(aussen: Marke, innen: Marke): boolean;
}

/** Wie der Planer Stellen ordnet, für die es mehr als eine Möglichkeit gibt (siehe oben). */
export interface Anordnung {
  /**
   * Teilt sich ein Begrenzer, der im Wort endet, an einem Link, der in ihm beginnt (`mussTeilen`)? `zugleich`: wo der
   * Link mit ihm endet; `immer`: auch wo der Link weiterläuft; `nie`.
   */
  teilen: 'zugleich' | 'immer' | 'nie';
  /**
   * Marken mit eigenen Zeichen (Rahmen) unter Öffnungen gleicher Reichweite: `wirkung` außen, wo ein Begrenzer daneben
   * nicht wirkte, sonst nach dem Rang; `innen` innerhalb der Begrenzer, `umgekehrt` dazu in umgekehrtem Rang.
   */
  rahmen: 'wirkung' | 'innen' | 'umgekehrt';
  /**
   * Folgen zwei Öffnungen aufeinander, die zusammen etwas anderes ergäben (`regeln.vertraegt`), steht die innere außen
   * (`^[a](u)^` statt `[^a^](u)`, einer Fußnote; `vertraeglich`). Ohne: wie sie kommen, wo der Inhalt das zulässt
   * (`[^a^ b](u "Titel")` ist keine Fußnote, `^[a](u "Titel")^` keine Hochstellung).
   */
  tauschen: boolean;
}

/** Anordnungen in der Reihenfolge, in der sie gelten, wenn der Leser mehrere richtig liest. */
export const ANORDNUNGEN: readonly Anordnung[] = [true, false].flatMap((tauschen) =>
  (['wirkung', 'innen', 'umgekehrt'] as const).flatMap((rahmen) => (['zugleich', 'immer', 'nie'] as const).map((teilen) => ({ teilen, rahmen, tauschen }))),
);

/** Eine Marke von ihrer Öffnung bis zu ihrem Schluss über die Stücke `von` bis `bis`. */
export interface Lauf {
  marke: Marke;
  von: number;
  bis: number;
}

/** Plan für die Stücke eines Textblocks. Leerraum am Rand steht außerhalb der Läufe (siehe oben). */
export interface Schachtelung {
  laeufe: Lauf[];
  /** Je Stück: Läufe, die vor ihm schließen (innen zuerst), und Läufe, die an ihm öffnen (außen zuerst). */
  schritte: { schliessen: number[]; oeffnen: number[] }[];
  /** Läufe, die nach dem letzten Stück schließen (innen zuerst). */
  schluss: number[];
  /** Teile der Anordnung, nach denen der Plan gefragt hat: Anordnungen, die darin übereinstimmen, ergeben ihn genauso. */
  gefragt: ReadonlySet<keyof Anordnung>;
}

interface Oeffnung {
  marke: Marke;
  bis: number;
}

const letztesZeichen = (text: string) => [...text].at(-1) ?? '';

/** Plant Öffnen und Schließen der Marken über die Stücke eines Textblocks als Stapel (siehe oben). */
export function schachtelungPlanen(stuecke: readonly PlanStueck[], regeln: PlanRegeln, anordnung: Anordnung = ANORDNUNGEN[0]): Schachtelung {
  const laeufe: Lauf[] = [];
  const stapel: number[] = [];
  const gefragt = new Set<keyof Anordnung>();
  const wahl = <K extends keyof Anordnung>(teil: K): Anordnung[K] => (gefragt.add(teil), anordnung[teil]);
  // Marken ohne eigene Zeichen (Wiki-Link: Klammern stehen im Text) öffnen und schließen nichts.
  const markenJe = stuecke.map(({ marken }) => (marken ?? []).filter((m) => regeln.oeffnung(m) !== '' || regeln.schluss(m) !== ''));
  const leer = (i: number) => stuecke[i].marken !== null && !stuecke[i].markdown.trim();

  /** Je Stück und Marke das letzte Stück, bis zu dem sie ohne Unterbrechung läuft (von hinten in einem Durchgang). */
  const enden: number[][] = [];
  for (let i = stuecke.length - 1; i >= 0; i--) {
    enden[i] = markenJe[i].map((m) => {
      const weiter = i + 1 < stuecke.length ? markenJe[i + 1].findIndex((n) => gleicheMarke(n, m)) : -1;
      return weiter < 0 ? i : enden[i + 1][weiter];
    });
  }
  /** Letztes Stück ab `i`, bis zu dem die Marke ohne Unterbrechung läuft. */
  const strecke = (i: number, m: Marke) => enden[i][markenJe[i].findIndex((n) => gleicheMarke(n, m))];
  /** Wie `strecke`, höchstens bis zum Schluss der offenen Läufe: Innerhalb von ihnen geöffnet, schließt sie mit ihnen. */
  const reichweite = (i: number, m: Marke) => stapel.reduce((grenze, id) => Math.min(grenze, laeufe[id].bis), strecke(i, m));

  /**
   * Hat die Marke einen Rahmen: eigene Zeichen um ihren Inhalt, die für CommonMark Satzzeichen sind (`[`...`](u)`, `==`,
   * `^`, `~`, Notizen)? Innen an ihnen wirkt ein Begrenzer nach CommonMark.
   */
  const rahmen = (m: Marke) => !regeln.begrenzer(m) && regeln.oeffnung(m) !== '';
  /** Stellt die erste Öffnung mit Rahmen an den Anfang, wenn die erste Begrenzer nach CommonMark hat. */
  const rahmenNachAussen = (liste: Oeffnung[]): Oeffnung[] => {
    const i = liste.findIndex((o) => rahmen(o.marke));
    if (i <= 0 || !regeln.begrenzer(liste[0].marke)) return liste;
    return [liste[i], ...liste.slice(0, i), ...liste.slice(i + 1)];
  };
  /** Wirkt der Begrenzer der Marke, öffnend vor Stück `i` und außen an einem anderen Begrenzer? */
  const wirktVor = (m: Marke, i: number) => {
    const b = regeln.begrenzer(m);
    return !b || i === 0 || wirktNeben(b, stuecke[i - 1].markdown, 'ende');
  };
  /**
   * Markdown direkt hinter dem Schluss eines Laufs, der mit Stück `bis` endet: die Öffnungen der Marken des nächsten
   * Stücks, die außen nicht offen sind (`offen`; nach Reichweite, dann Rang), dann das Stück (`**a)[b)~c~](u)**~)d~)`:
   * hinter `**` steht `~`, nicht `)`).
   */
  const danach = (bis: number, offen: readonly Marke[]) => {
    const j = bis + 1;
    const neu = leer(j) ? [] : markenJe[j].filter((m) => !enthaelt(offen, m));
    neu.sort((a, b) => strecke(j, b) - strecke(j, a) || regeln.rang(a) - regeln.rang(b));
    return neu.map((m) => regeln.oeffnung(m)).join('') + stuecke[j].markdown;
  };
  /** Wirkt der Begrenzer der Marke, schließend hinter Stück `bis` (außen offen: `offen`) und außen an einem anderen? */
  const wirktNach = (m: Marke, bis: number, offen: readonly Marke[]) => {
    const b = regeln.begrenzer(m);
    return !b || bis + 1 >= stuecke.length || wirktNeben(b, danach(bis, offen), 'anfang');
  };
  const offenBis = (stelle: number) => stapel.slice(0, stelle).map((id) => laeufe[id].marke);

  /**
   * Mit `tauschen`: Folgen zwei Öffnungen aufeinander, die zusammen etwas anderes ergäben, steht die innere außen; die
   * äußere reicht dann nur so weit wie sie und öffnet danach neu (`^[a](u)^[b](u)`, für MarkdownCraft ein Link).
   */
  const tauschen = (liste: Oeffnung[]): Oeffnung[] => {
    for (let k = 0; k + 1 < liste.length; k++) {
      const [aussen, innen] = [liste[k], liste[k + 1]];
      if (regeln.vertraegt(aussen.marke, innen.marke)) continue;
      if (!wahl('tauschen')) return liste;
      liste.splice(k, 2, innen, { ...aussen, bis: Math.min(aussen.bis, innen.bis) });
    }
    return liste;
  };

  /**
   * Reihenfolge der Marken, die an Stück `i` öffnen (außen zuerst): nach Reichweite, dann Rang; innerhalb jeder Gruppe
   * gleicher Reichweite stehen Marken mit Rahmen nach `anordnung.rahmen`. Mit `wirkung` steht eine Marke mit Rahmen außen,
   * wo ein Begrenzer nach CommonMark außen an einem anderen nicht wirkte: am Ende einer Gruppe und, wenn vor dem Stück
   * nichts schließt, am Anfang.
   */
  const reihenfolge = (i: number, neu: Oeffnung[], schliesstDavor: boolean): Oeffnung[] => {
    const sortiert = neu.sort((a, b) => b.bis - a.bis || regeln.rang(a.marke) - regeln.rang(b.marke) || b.marke.type.localeCompare(a.marke.type));
    const gruppen: Oeffnung[][] = [];
    for (const o of sortiert) {
      const gruppe = gruppen.at(-1);
      if (gruppe?.[0].bis === o.bis) gruppe.push(o);
      else gruppen.push([o]);
    }
    const innen = (umgekehrt: boolean) =>
      gruppen.flatMap((g) => {
        const mitRahmen = g.filter((o) => rahmen(o.marke));
        return [...g.filter((o) => !rahmen(o.marke)), ...(umgekehrt ? mitRahmen.reverse() : mitRahmen)];
      });
    const nachWirkung = () => {
      // Außen offen sind an einer Gruppe der Stapel und die Gruppen, die weiter reichen.
      const aussen = (k: number) => [...offenBis(stapel.length), ...gruppen.slice(0, k).flat().map((o) => o.marke)];
      const geordnet = gruppen.flatMap((g, k) => (wirktNach(g[0].marke, g[0].bis, aussen(k)) ? g : rahmenNachAussen(g)));
      if (schliesstDavor || !geordnet.length || wirktVor(geordnet[0].marke, i)) return geordnet;
      return rahmenNachAussen(geordnet);
    };
    const moeglich = { wirkung: nachWirkung(), innen: innen(false), umgekehrt: innen(true) };
    // Gefragt ist die Anordnung nur, wo sie die Reihenfolge ändert.
    const gleich = (a: Oeffnung[], b: Oeffnung[]) => a.every((o, k) => o === b[k]);
    if (gleich(moeglich.wirkung, moeglich.innen) && gleich(moeglich.innen, moeglich.umgekehrt)) return tauschen(moeglich.wirkung);
    return tauschen(moeglich[wahl('rahmen')]);
  };

  /** Letztes Zeichen vor Stück `i` im Markdown der Stücke ab `von`, ohne Leerraum am Ende. */
  const letztesZeichenVor = (i: number, von: number) => {
    for (let j = i - 1; j >= von; j--) {
      const text = stuecke[j].markdown.trimEnd();
      if (text) return letztesZeichen(text);
    }
    return '';
  };

  /**
   * Mit `teilen`: Endet der offene Lauf an Stelle `stelle` des Stapels, einer mit Begrenzern nach CommonMark, zugleich mit
   * einer Marke mit Rahmen, die an Stück `i` öffnet, und wirkte sein Begrenzer dort außen an ihrem nicht, schließt er vor
   * dem Stück (mit allem innerhalb von ihm) und öffnet mit ihr neu, innen: `**a**[**b**](u)c` statt `**a[b](u)**c`. Nur
   * wo sein Schluss vor ihrer Öffnung wirkt; er steht vor Leerraum (`**a** [**b**](u)c`), hinter ihm wirkte er nie.
   */
  const mussTeilen = (stelle: number, i: number, kommen: readonly Marke[]) => {
    const lauf = laeufe[stapel[stelle]];
    const b = regeln.begrenzer(lauf.marke);
    if (!b || wirktNach(lauf.marke, lauf.bis, offenBis(stelle))) return false;
    // Ohne Marke mit Rahmen, die so weit reicht, teilt keine Anordnung.
    if (!kommen.some((n) => rahmen(n) && strecke(i, n) >= lauf.bis) || wahl('teilen') === 'nie') return false;
    const reicht = (n: Marke) => (wahl('teilen') === 'zugleich' ? strecke(i, n) === lauf.bis : strecke(i, n) >= lauf.bis);
    const mit = kommen.find((n) => rahmen(n) && reicht(n));
    if (!mit) return false;
    const innen = stapel.slice(stelle + 1).map((id) => regeln.schluss(laeufe[id].marke));
    const davor = innen.length ? letztesZeichen(innen[0]) : letztesZeichenVor(i, lauf.von);
    return schliesstZwischen(b, davor, [...regeln.oeffnung(mit)][0]);
  };

  const schritte = stuecke.map(() => ({ schliessen: [] as number[], oeffnen: [] as number[] }));
  /** Erstes Stück der Folge aus Leerraum direkt vor dem aktuellen; was dort oder hier schließt, schließt vor ihr. */
  let leerSeit = -1;
  const schliessen = (ids: number[], i: number) => {
    const ort = leerSeit >= 0 ? leerSeit : i;
    for (const id of ids) laeufe[id].bis = ort - 1;
    if (ort < stuecke.length) schritte[ort].schliessen.push(...ids);
    return ort;
  };
  stuecke.forEach((_, i) => {
    const marken = markenJe[i];
    const offen = (m: Marke) => stapel.some((id) => gleicheMarke(laeufe[id].marke, m));
    const kommen = marken.filter((m) => !offen(m));
    const erste = stapel.findIndex((id, stelle) => !enthaelt(marken, laeufe[id].marke) || mussTeilen(stelle, i, kommen));
    const zu = erste < 0 ? [] : stapel.splice(erste).reverse();
    const ort = schliessen(zu, i);
    if (leer(i)) {
      // Leerraum allein öffnet nichts: Er stünde ohnehin vor der Öffnung, die Marke öffnet am nächsten Stück.
      leerSeit = leerSeit >= 0 ? leerSeit : i;
      return;
    }
    leerSeit = -1;
    const neu = marken.filter((m) => !offen(m)).map((marke) => ({ marke, bis: reichweite(i, marke) }));
    const oeffnen = reihenfolge(i, neu, zu.length > 0 && ort === i).map(({ marke, bis }) => laeufe.push({ marke, von: i, bis }) - 1);
    stapel.push(...oeffnen);
    schritte[i].oeffnen = oeffnen;
  });
  const rest = stapel.reverse();
  if (leerSeit < 0) {
    for (const id of rest) laeufe[id].bis = stuecke.length - 1;
    return { laeufe, schritte, schluss: rest, gefragt };
  }
  schliessen(rest, stuecke.length);
  return { laeufe, schritte, schluss: [], gefragt };
}

/** Ein Stück des Textblocks und der Index seines Knotens. */
interface Stueck {
  knoten: JSONContent;
  index: number;
  /** Knoten, als den die Maskierung das Stück schreibt: zuerst er selbst, als Vertreter seines Knotens im Umfeld. */
  schreibknoten: JSONContent;
}

/**
 * Leerraum am Rand ausgezeichneten Texts als eigenes Stück; es behält nur die Marken, die auf beiden Seiten weiterlaufen
 * (wie `expelMarkWhitespace` in @tiptap/markdown). Ein Knoten ohne Rand bleibt derselbe Gegenstand. Jedes Stück eines
 * geteilten Knotens vertritt ihn im Umfeld ab seiner Stelle in dessen Text (src/markdown/umfeld.ts): Das erste steht
 * dort, wo er steht (etwa hinter einer Formel), und ein `$` darin zählt wie im ganzen Knoten.
 */
function leerraumAbtrennen(knoten: readonly JSONContent[]): Stueck[] {
  const stuecke = knoten.flatMap((k, index): Stueck[] => {
    if (k.type !== 'text' || !k.marks?.length || !k.text) return [{ knoten: k, index, schreibknoten: k }];
    const kern = k.text.trim();
    if (!kern || kern === k.text) return [{ knoten: k, index, schreibknoten: k }];
    const anfang = k.text.length - k.text.trimStart().length;
    const teile = [k.text.slice(0, anfang), kern, k.text.slice(anfang + kern.length)];
    const versatz = (j: number) => teile.slice(0, j).reduce((summe, t) => summe + t.length, 0);
    return teile.flatMap((text, j) => {
      if (!text) return [];
      const stueck = vertritt({ ...k, text }, k, versatz(j));
      return [{ knoten: stueck, index, schreibknoten: stueck }];
    });
  });
  const kuerzen = (folge: Stueck[]) => {
    let weiter: readonly Marke[] = [];
    for (const stueck of folge) {
      const marken = stueck.knoten.type === 'text' ? (stueck.knoten.marks ?? []) : [];
      if (!marken.length || stueck.knoten.text?.trim()) {
        weiter = marken;
        continue;
      }
      weiter = marken.filter((m) => enthaelt(weiter, m));
      if (weiter.length !== marken.length) stueck.knoten = { ...stueck.knoten, marks: [...weiter] };
    }
  };
  kuerzen(stuecke);
  kuerzen(stuecke.slice().reverse());
  return stuecke;
}

/** Ausschnitt des MarkdownManagers, den das Schreiben hier braucht (in Tiptap nicht öffentlich typisiert). */
interface SchachtelnderManager {
  renderNodesWithMarkBoundaries(knoten: JSONContent[], eltern?: JSONContent, trenner?: string, ebene?: number): string;
  renderNodeToMarkdown(knoten: JSONContent, eltern?: JSONContent, index?: number, ebene?: number): string;
  encodeTextForMarkdown(text: string, knoten: JSONContent, eltern?: JSONContent): string;
  getMarkOpening(art: string, marke: Marke, modus?: string, text?: string): string;
  getMarkClosing(art: string, marke: Marke, modus?: string, text?: string): string;
  getHtmlReopenTags(art: string): { open: string; close: string } | undefined;
  extensionRanks: ReadonlyMap<string, number>;
  /** Zum Lesen (Prüfung): Lexer mit dem Dialekt, Marken aus Inline-Token, der Lexer, den Tokenizer gerade nutzen. */
  createLexer(): { inlineTokens(quelle: string): unknown[] };
  parseInlineTokens(tokens: unknown[]): JSONContent[];
  activeParseLexer: unknown;
  /** Marken für Code (`code`): Ihr Inhalt steht wörtlich, sie fallen nie als Ausweg (`stueckOhneMarke`). */
  codeTypes?: ReadonlySet<string>;
}

/**
 * Gelesener Inhalt, wie er ins Dokument käme: Mit derselben Marke zweimal an einem Knoten (`doppeltAusgezeichnet`) bliebe
 * der ganze Absatz ein Rohblock. Dann zählt jedes Zeichen als anders gelesener Text (`UNGUELTIG`).
 */
const UNGUELTIG = '\u0000';
function gueltigGelesen(inhalt: readonly JSONContent[]): readonly JSONContent[] {
  if (!doppeltAusgezeichnet(inhalt)) return inhalt;
  const laenge = inhalt.reduce((summe, k) => summe + (k.type === 'text' ? [...(k.text ?? '')].length : 1), 0);
  return [{ type: 'text', text: UNGUELTIG.repeat(laenge) }];
}

/** Wie gut der Leser einen Abschnitt liest: Abweichungen, je schwerer zuerst gezählt. */
export interface Befund {
  /** Zeichen, die er anders liest (Sternchen als Text, verlorene Zeichen). */
  text: number;
  /** Zeichen außer Leerraum mit anderen Marken. */
  marken: number;
  /** Leerraum mit anderen Marken. */
  leerraum: number;
  /** Stück der ersten Abweichung, die kein Leerraum ist; -1 ohne. */
  stelle: number;
}

/**
 * Leerraum, den der HTML-Leser (ProseMirror) zusammenfasst oder zum Leerzeichen macht: mehrere Leerzeichen, Tabulator,
 * Zeilenwechsel. Text mit solchem steht nicht als HTML (`htmlTeile`).
 */
const IN_HTML_ZUSAMMENGEFASST = /[\t\n\r\f]| {2}/;

/** Wie viele Läufe der letzte Ausweg je Runde als HTML versucht (siehe `htmlVersuchen`). */
const HTML_VERSUCHE = 8;

/** Wie viele Marken an Stücken der letzte Ausweg je Runde wegzulassen versucht (`stueckOhneMarke`). */
const OHNE_MARKE_VERSUCHE = 4;

/**
 * Wie viele Zeichen Markdown der Leser je Abschnitt höchstens liest, bevor die letzten Auswege (`htmlVersuchen`,
 * `stueckOhneMarke`) keine neue Runde und keinen neuen Versuch mehr beginnen. Ihre Runden schachteln sich (jeder
 * Versuch ohne Marke schreibt den Abschnitt samt HTML); gezählt sind Zeichen, nicht Lesungen, weil die Zeit an ihnen
 * hängt: Ein kurzer Abschnitt darf alle Runden drehen, ein langer wenige, und das Schreiben eines Abschnitts kostet
 * höchstens so viel wie das Lesen dieser Zeichen. Darüber verliert der Rest Text wie ohne diese Auswege.
 * Das Budget ist die einzige Schranke für Speicher und Laufzeit der Auswege: Ohne Budget oder mit 500 000 lief das
 * Schreiben der Notizprobe der Prüfung über den Speicher. Wer es anhebt, misst vorher Zeit und Speicher.
 */
export const AUSWEG_ZEICHEN = 50_000;

/**
 * Geschätzte Bytes eines gelesenen Zeichens in `Lesungen` (in V8 gemessen): je ein Platz in zwei Arrays, die beim
 * Wachsen Reserve haben; seine Marken teilt es mit den anderen Zeichen seines Knotens.
 */
const BYTES_JE_GELESENEM_ZEICHEN = 24;

/** Text, den der Leser in jeder Gestalt gleich gliedert: Buchstaben, Ziffern, Leerzeichen, Satzzeichen ohne Bedeutung. */
const GESTALTBAR = /^[\p{L}\p{N} ,;!?'"()-]*$/u;
const AUSSERHALB_DER_GRUNDEBENE = /[\u{10000}-\u{10FFFF}]/u;

/**
 * Gestalt eines Texts für den Leser: Jeder Lauf aus Buchstaben und Ziffern wird `a`. Die Regeln des Dialekts trennen
 * solche Läufe nur an Zeichen mit Bedeutung: Ein Autolink braucht `.`, `:` oder `@`, eine Zeichenreferenz `&`, und eine
 * Formel endet nach der Pandoc-Regel nicht vor einer Ziffer (`$x$1` ist keine, `$x$a` schon); Begrenzer wirken neben
 * Buchstaben wie neben Ziffern. Ohne solche Zeichen liest der Leser Markdown, das sich nur in den Läufen unterscheidet,
 * gleich gegliedert. Zeichen außerhalb der Grundebene bleiben draußen, weil marked dort einzelne UTF-16-Einheiten
 * sieht. null für anderen Text. Eine Gestalt hat nur ein Abschnitt aus solchem Text (`gestalten`).
 */
export function gestalt(text: string): string | null {
  if (!GESTALTBAR.test(text) || AUSSERHALB_DER_GRUNDEBENE.test(text)) return null;
  return text.replace(/[\p{L}\p{N}]+/gu, 'a');
}

const gleicheListe = (a: readonly string[], b: readonly string[]) => a === b || (a.length === b.length && a.every((x, k) => x === b[k]));

/**
 * Schlüssel einer Lesung: Quelle (siehe `leseQuelle`) und Soll, knapp und eindeutig. Vom Soll stehen darin sein Text,
 * die Zeichen aus mehr als einer UTF-16-Einheit (Stelle und Länge, so etwa ein Knoten als `<art>`), je Lauf von Zeichen
 * mit denselben Marken seine Länge und die Nummer der Marken, und jede verschiedene Markenliste einmal (als JSON): Ein
 * langes Linkziel steht so einmal, nicht je Zeichen. Jeder Teil steht mit seiner Länge davor, so trennt kein Zeichen
 * im Text die Teile. Zeichen eines Knotens teilen ihre Marken (`zeichenVon`), der Vergleich benachbarter Listen kostet
 * dann nichts.
 */
export function lesungSchluessel(quelle: string, soll: Zeichen): string {
  const lang: string[] = [];
  soll.zeichen.forEach((z, i) => z.length !== 1 && lang.push(`${i}:${z.length}`));
  const nummern = new Map<string, number>();
  const laeufe: string[] = [];
  let lauf: { marken: readonly string[]; laenge: number } | null = null;
  const abschliessen = () => {
    if (!lauf) return;
    const liste = JSON.stringify(lauf.marken);
    if (!nummern.has(liste)) nummern.set(liste, nummern.size);
    laeufe.push(`${lauf.laenge}:${nummern.get(liste)}`);
  };
  for (const marken of soll.marken) {
    if (lauf && gleicheListe(lauf.marken, marken)) lauf.laenge++;
    else {
      abschliessen();
      lauf = { marken, laenge: 1 };
    }
  }
  abschliessen();
  return [quelle, soll.zeichen.join(''), lang.join(','), laeufe.join(','), [...nummern.keys()].join('')].map((teil) => `${teil.length}:${teil}`).join('');
}

const RICHTIG: Befund = { text: 0, marken: 0, leerraum: 0, stelle: -1 };
const besser = (a: Befund, b: Befund) => a.text - b.text || a.marken - b.marken || a.leerraum - b.leerraum;
const fehlerfrei = (b: Befund) => !b.text && !b.marken && !b.leerraum;

/** Weicht ein Entwurf nur um den Leerraum ab, den sein Plan außerhalb seiner Marken schreibt (`leerraumVerlust`)? */
const nurUmVerlust = (befund: Befund, verlust: number) => !befund.text && !befund.marken && befund.leerraum === verlust;

/** Entwürfe mit Leerraumverlust in der Reihenfolge, in der der Leser sie liest: der kleinste Verlust zuerst, dann nach Rang. */
export function nachVerlust<E extends { rang: number; verlust: number }>(entwuerfe: readonly E[]): E[] {
  return entwuerfe.filter((e) => e.verlust).sort((a, b) => a.verlust - b.verlust || a.rang - b.rang);
}

/**
 * Liest Entwürfe mit Leerraumverlust (`nachVerlust`), bis keiner mehr besser sein kann. Leerraum, den ein Plan
 * außerhalb einer seiner Marken schreibt, liest der Leser ohne sie; ein Entwurf ohne Textabweichung weicht also
 * mindestens um seinen Verlust ab. Weicht einer genau darum ab (`nurUmVerlust`), ist kein späterer besser: Sein Verlust
 * ist nicht kleiner, bei gleichem gilt der frühere Rang. Widerspricht ein gelesener Befund dem (weniger Leerraum anders,
 * als der Plan schreibt), liest er alle. So wählt er wie beim Lesen aller, solange kein Befund dem Verlust widerspricht,
 * der erst hinter dem Abbruch käme. `versuchen` liest einen Entwurf und gibt seinen Befund, null für eine schon gelesene
 * Ausgabe, `ungelesen`, wo der Leser nicht liest: Diesen Entwurf gibt sie dann zurück, sonst null.
 */
export function mitVerlustLesen<E extends { rang: number; verlust: number }>(entwuerfe: readonly E[], versuchen: (e: E) => Befund | null | 'ungelesen'): E | null {
  let verlustHaelt = true;
  for (const entwurf of nachVerlust(entwuerfe)) {
    const befund = versuchen(entwurf);
    if (befund === 'ungelesen') return entwurf;
    if (!befund) continue;
    if (!befund.text && befund.leerraum < entwurf.verlust) verlustHaelt = false;
    if (verlustHaelt && nurUmVerlust(befund, entwurf.verlust)) break;
  }
  return null;
}

/** Zeichen und ihre Marken (Schlüssel, sortiert), wie das Dokument sie hat oder der Leser sie liest. */
export interface Zeichen {
  zeichen: string[];
  marken: string[][];
}

/** Schlüssel einer Marke für den Vergleich: Art, beim Link das Ziel. */
const markenSchluessel = (m: Marke) => (m.type === 'link' ? `link:${String(m.attrs?.href ?? '')}` : m.type);

/** Steht das Zeichen für einen Knoten, der kein Text ist (`zeichenVon`)? */
const istKnoten = (zeichen: string) => zeichen.length > 2;

/**
 * Zeichen der Knoten, wie der Leser sie wieder liest (`gelesenerText` in src/markdown/umfeld.ts: Text, Rohtext, ein
 * Emoji als sein Zeichen); ein Knoten, den er als Knoten liest, zählt als ein Zeichen ohne Marken (`<art>`).
 */
function zeichenVon(knoten: readonly JSONContent[], alsText: KnotenAlsText | undefined, ziel: Zeichen = { zeichen: [], marken: [] }): Zeichen {
  for (const k of knoten) {
    const text = gelesenerText(k, alsText);
    if (text === null) {
      ziel.zeichen.push(`<${k.type}>`);
      ziel.marken.push([]);
      continue;
    }
    const marken = (k.marks ?? []).map(markenSchluessel).sort();
    for (const z of text) {
      ziel.zeichen.push(z);
      ziel.marken.push(marken);
    }
  }
  return ziel;
}

/** Vergleicht, was der Leser liest, mit dem Dokument; `stueckAn` nennt zu einem Zeichen des Dokuments sein Stück. */
function vergleichen(soll: Zeichen, ist: Zeichen, stueckAn: (zeichen: number) => number): Befund {
  if (soll.zeichen.join('') !== ist.zeichen.join('')) {
    let vorne = 0;
    while (vorne < soll.zeichen.length && soll.zeichen[vorne] === ist.zeichen[vorne]) vorne++;
    let hinten = 0;
    const rest = Math.min(soll.zeichen.length, ist.zeichen.length) - vorne;
    while (hinten < rest && soll.zeichen.at(-1 - hinten) === ist.zeichen.at(-1 - hinten)) hinten++;
    const text = Math.max(soll.zeichen.length, ist.zeichen.length) - vorne - hinten;
    return { text: Math.max(text, 1), marken: 0, leerraum: 0, stelle: stueckAn(Math.min(vorne, soll.zeichen.length - 1)) };
  }
  const befund = { ...RICHTIG };
  // Aufeinanderfolgende Zeichen eines Knotens teilen ihre Marken (`zeichenVon`): je Paar von Listen einmal verglichen.
  let paar: { soll: readonly string[]; ist: readonly string[]; gleich: boolean } | null = null;
  soll.zeichen.forEach((z, i) => {
    if (paar?.soll !== soll.marken[i] || paar.ist !== ist.marken[i]) paar = { soll: soll.marken[i], ist: ist.marken[i], gleich: gleicheListe(soll.marken[i], ist.marken[i]) };
    if (paar.gleich) return;
    if (z.trim()) {
      befund.marken++;
      if (befund.stelle < 0) befund.stelle = stueckAn(i);
    } else befund.leerraum++;
  });
  return befund;
}

/** Markdown eines Abschnitts je Stück, mit dem Index seines Knotens im Elternknoten. */
type Ausgabe = { index: number; text: string }[];

/** Teil des Laufs `id`, der als HTML stehen kann (`htmlVersuchen`). */
interface HtmlKandidat {
  id: number;
  teil: { von: number; bis: number; luecke: { davor: number; dahinter: number }; innen: number[] };
}

/** Marke `m`, die das Stück `i` verliert (`stueckOhneMarke`). */
interface Abnahme {
  i: number;
  m: Marke;
}

/** Was der Leser in einem Abschnitt lesen soll, und je Stück, wo seine Zeichen beginnen. */
interface Soll {
  soll: Zeichen;
  anfaenge: number[];
}

/** Plan einer Anordnung für einen Abschnitt, mit Ausgabe und Leerraum, den er außerhalb seiner Marken schreibt. */
interface Entwurf {
  /** Stelle der Anordnung in `ANORDNUNGEN`: Bei gleichem Befund gilt die frühere. */
  rang: number;
  plan: Schachtelung;
  ausgabe: Ausgabe;
  /** Was der Leser von der Ausgabe liest (`leseQuelle`). */
  quelle: string;
  verlust: number;
}

/** Gelesener Entwurf. */
interface Versuch extends Entwurf {
  befund: Befund;
  ist: Zeichen;
}

const ergaenzt = new WeakSet<MarkdownManager>();

/**
 * Setzt das Schreiben mit Stapel und Prüfung durch den Leser (siehe oben) in den Manager. Mehrfacher Aufruf mit
 * demselben Manager wirkt nur einmal; ohne die erwarteten Teile (andere Tiptap-Version) bleibt er unverändert, die
 * Rundlauftests fallen dann auf. Fehlen nur die Teile zum Lesen, gilt ungeprüft die erste Anordnung.
 */
export function auszeichnungenSchachteln(manager: MarkdownManager, knotenAlsText?: KnotenAlsText): void {
  if (ergaenzt.has(manager)) return;
  const ziel = manager as unknown as SchachtelnderManager;
  const teile = [ziel.renderNodesWithMarkBoundaries, ziel.renderNodeToMarkdown, ziel.encodeTextForMarkdown, ziel.getMarkOpening, ziel.getMarkClosing];
  if (teile.some((teil) => typeof teil !== 'function') || !(ziel.extensionRanks instanceof Map)) return;
  const lesbar = typeof ziel.createLexer === 'function' && typeof ziel.parseInlineTokens === 'function';
  const htmlTags = (art: string) => (typeof ziel.getHtmlReopenTags === 'function' ? ziel.getHtmlReopenTags(art) : undefined);

  const oeffnungen = new WeakMap<Marke, string>();
  const schluesse = new WeakMap<Marke, string>();
  const gemerkt = (speicher: WeakMap<Marke, string>, m: Marke, schreiben: () => string) => {
    if (!speicher.has(m)) speicher.set(m, schreiben());
    return speicher.get(m)!;
  };
  const regeln: PlanRegeln = {
    rang: (m) => ziel.extensionRanks.get(m.type) ?? Number.MAX_SAFE_INTEGER,
    begrenzer: (m) => BEGRENZER[m.type],
    oeffnung: (m) => gemerkt(oeffnungen, m, () => ziel.getMarkOpening(m.type, m)),
    schluss: (m) => gemerkt(schluesse, m, () => ziel.getMarkClosing(m.type, m)),
    vertraegt: (aussen, innen) => {
      const paar = [aussen, innen].flatMap((m) => [m.type, regeln.oeffnung(m), regeln.schluss(m)]).join('\u0000');
      if (!vertraeglich.has(paar)) vertraeglich.set(paar, liestBeide(aussen, innen));
      return vertraeglich.get(paar)!;
    },
  };
  /**
   * Die Regel, welche Öffnungen nicht direkt aufeinander folgen dürfen, kommt vom Leser: Liest er `x` zwischen beiden als
   * Text mit beiden Marken? (`[^x^](u)` ist eine Fußnote.) Je Paar mit seinen Zeichen einmal gefragt.
   */
  const vertraeglich = new Map<string, boolean>();
  /** Ob der Leser eine Quelle mit ihrem Soll fehlerfrei liest (`lesungSchluessel`); und was er in einer Gestalt liest. */
  const markdownLesungen = new Lesungen<boolean>(() => 0);
  const gestaltLesungen = new Lesungen<Zeichen>((ist) => BYTES_JE_GELESENEM_ZEICHEN * ist.zeichen.length);
  const liestBeide = (aussen: Marke, innen: Marke) => {
    const probe = lesbar ? lesen(`${regeln.oeffnung(aussen)}${regeln.oeffnung(innen)}x${regeln.schluss(innen)}${regeln.schluss(aussen)}`) : null;
    if (!probe) return true;
    return probe.zeichen.join('') === 'x' && [aussen, innen].every((m) => probe.marken[0].includes(markenSchluessel(m)));
  };

  /**
   * Quelle des Lesens: Markdown im Text, wie der Leser es bekommt, mit dem Markdown der Einheiten für ihre Platzhalter
   * (`inlinemarken.ts`). Was der Leser liest, hängt nur an ihr; gemerkte Lesungen hängen deshalb an ihr, nie am Markdown
   * mit Platzhaltern (zwei Einheiten gleicher Art mit anderem Inhalt hätten denselben).
   */
  const leseQuelle = (markdown: string) => platzhalterEinsetzen(manager, markdown);

  /**
   * Liest eine Quelle (`leseQuelle`) wie der Leser, ein Zeilenumbruch am Ende wie davor (`inlineLesen`); null, wo das
   * nicht geht. `alsAbsatz`: wie der ganze Absatz ins Dokument käme (`gueltigGelesen`); ein Abschnitt allein ist nie einer.
   */
  const lesen = (quelle: string, alsAbsatz = false): Zeichen | null => {
    const gelesen = inlineLesen(ziel, quelle);
    return gelesen && zeichenVon(alsAbsatz ? gueltigGelesen(gelesen) : gelesen, knotenAlsText);
  };

  ziel.renderNodesWithMarkBoundaries = (knoten, eltern, trenner = '', ebene = 0) => {
    const stuecke = leerraumAbtrennen(knoten.filter((k) => !!k.type));
    const markdown = stuecke.map(({ knoten: k, index, schreibknoten }) =>
      k.type === 'text' ? ziel.encodeTextForMarkdown(k.text ?? '', schreibknoten, eltern) : ziel.renderNodeToMarkdown(k, eltern, index, ebene),
    );
    // Der Plan prüft Begrenzer am Markdown, wie der Leser es sieht: eine Einheit (`inlinemarken.ts`) mit ihrem Markdown,
    // nicht mit ihrem Platzhalter (vor `` ` `` wirkt Kursiv, vor dem Platzhalter nicht).
    const planStuecke = stuecke.map(({ knoten: k }, i): PlanStueck => ({ marken: k.type === 'text' ? (k.marks ?? []) : null, markdown: leseQuelle(markdown[i]) }));

    // Gestalt je Stück (`gestalt`): nur Text, den die Maskierung nicht ändert. Ein Knoten, der kein Text ist, hat keine:
    // Sein Markdown kann Zeichen mit Bedeutung haben, die auch den Text daneben lesen (`$x$` vor `1` statt vor `a`).
    const gestalten = stuecke.map(({ knoten: k }, i) => (k.type === 'text' && markdown[i] === k.text ? gestalt(markdown[i]) : null));

    /**
     * Markdown der Stücke `von` bis vor `bis` nach dem Plan, je Stück mit dem Index seines Knotens; `html`: Läufe als HTML;
     * `inhalt`: Markdown je Stück (sonst seins, etwa seine Gestalt).
     */
    const ausgeben = (von: number, plan: Schachtelung, html: ReadonlySet<number>, inhalt: readonly (string | null)[] = markdown) => {
      const ausgabe: Ausgabe = [];
      const imHtml = new Set<number>();
      for (const id of html) for (let j = plan.laeufe[id].von; j <= plan.laeufe[id].bis; j++) imHtml.add(j);
      const laufText = (lauf: Lauf) => stuecke.slice(von + lauf.von, von + lauf.bis + 1).map(({ knoten: k }) => k.text ?? '').join('');
      const zeichenVonLauf = (id: number, schreiben: SchachtelnderManager['getMarkOpening']) => {
        const lauf = plan.laeufe[id];
        return schreiben.call(ziel, lauf.marke.type, lauf.marke, html.has(id) ? 'html' : 'markdown', laufText(lauf));
      };
      const schliessen = (ids: number[]) => {
        const letzte = ausgabe.at(-1);
        if (letzte) letzte.text += ids.map((id) => zeichenVonLauf(id, ziel.getMarkClosing)).join('');
      };
      plan.schritte.forEach(({ schliessen: zu, oeffnen }, j) => {
        schliessen(zu);
        const i = von + j;
        const text = imHtml.has(j) ? htmlInhalt(inhalt[i] ?? '') : inhalt[i];
        ausgabe.push({ index: stuecke[i].index, text: oeffnen.map((id) => zeichenVonLauf(id, ziel.getMarkOpening)).join('') + text });
      });
      schliessen(plan.schluss);
      return ausgabe;
    };

    /** Markdown eines Abschnitts, wie es im Textblock steht. */
    const alsText = (ausgabe: Ausgabe) => ausrufezeichenMaskieren(nachKnoten(ausgabe), trenner).join(trenner);

    /**
     * Zeichen der Stücke `von` bis vor `bis`, wie der Leser sie lesen soll, und je Stück, wo seine Zeichen beginnen; null,
     * wo der Leser nicht verfügbar ist.
     */
    const sollVon = (von: number, bis: number): Soll | null => {
      const soll: Zeichen = { zeichen: [], marken: [] };
      const anfaenge: number[] = [];
      for (let i = von; i < bis; i++) {
        anfaenge.push(soll.zeichen.length);
        const k = stuecke[i].knoten;
        const einheit = k.type === 'text' ? leseQuelle(k.text ?? '') : '';
        if (k.type !== 'text' || einheit === k.text) {
          zeichenVon([k], knotenAlsText, soll);
          continue;
        }
        // Eine Einheit für ihren Platzhalter: so, wie der Leser sie allein liest, mit den Marken des Platzhalters dazu.
        const innen = lesen(einheitAllein(einheit));
        if (!innen) return null;
        const aussen = (k.marks ?? []).map(markenSchluessel);
        // Je Markenliste innen eine mit den Marken außen: Die Zeichen eines Knotens teilen sie weiter (`zeichenVon`).
        const mitAussen = new Map<readonly string[], string[]>();
        const ergaenzen = (m: string[]) => {
          if (!mitAussen.has(m)) mitAussen.set(m, [...new Set([...m, ...aussen])].sort());
          return mitAussen.get(m)!;
        };
        soll.zeichen.push(...innen.zeichen);
        soll.marken.push(...innen.marken.map((m, j) => (istKnoten(innen.zeichen[j]) ? m : ergaenzen(m))));
      }
      return { soll, anfaenge };
    };

    /** Soll eines Abschnitts in seiner Gestalt; null, wo ein Stück keine hat. */
    const gestaltSoll = (von: number, bis: number): Soll | null => {
      const soll: Zeichen = { zeichen: [], marken: [] };
      const anfaenge: number[] = [];
      for (let i = von; i < bis; i++) {
        const k = stuecke[i].knoten;
        const g = gestalten[i];
        if (g === null) return null;
        anfaenge.push(soll.zeichen.length);
        zeichenVon([{ ...k, text: g }], knotenAlsText, soll);
      }
      return { soll, anfaenge };
    };

    /** Was der Leser in der Gestalt eines Entwurfs liest (gemerkt) und wie gut; null, wo er nicht liest. */
    const gestaltLesen = (von: number, entwurf: Entwurf, gestaltVon: Soll): { befund: Befund; ist: Zeichen } | null => {
      const quelle = leseQuelle(alsText(ausgeben(von, entwurf.plan, new Set(), gestalten)));
      const ist = gestaltLesungen.get(quelle) ?? lesen(quelle);
      if (!ist) return null;
      gestaltLesungen.set(quelle, ist);
      return { befund: vergleichen(gestaltVon.soll, ist, () => 0), ist };
    };

    /**
     * Liest der Leser den Entwurf fehlerfrei? In seiner Gestalt (siehe `gestalt`), sonst nach einer gemerkten Lesung
     * seines Markdowns; undefined, wo das nichts sagt.
     */
    const gemerktRichtig = (von: number, entwurf: Entwurf, soll: Zeichen, gestaltVon: Soll | null): boolean | undefined => {
      if (!gestaltVon) return markdownLesungen.get(lesungSchluessel(entwurf.quelle, soll));
      const gelesen = gestaltLesen(von, entwurf, gestaltVon);
      return gelesen ? fehlerfrei(gelesen.befund) : undefined;
    };

    /** Vergleicht, was der Leser in einem Abschnitt liest, mit dem Soll. */
    const befundVon = (erwartet: Soll, ist: Zeichen): Befund => {
      const stueckAn = (zeichen: number) => {
        let j = erwartet.anfaenge.length - 1;
        while (j > 0 && erwartet.anfaenge[j] > zeichen) j--;
        return j;
      };
      return vergleichen(erwartet.soll, ist, stueckAn);
    };

    /** Liest die Ausgabe eines Abschnitts und vergleicht mit dem Soll; null, wo der Leser nicht liest. */
    /** Wie viele Zeichen der Leser für den Abschnitt, der gerade geschrieben wird, schon gelesen hat (`AUSWEG_ZEICHEN`). */
    let gelesenImAbschnitt = 0;
    // In einem Entwurf der Sicherung am Textblock zählt das Budget aller ihrer Entwürfe zusammen (src/markdown/umfeld.ts).
    const entwurfsBudget = sicherungsEntwurf(eltern);
    const auswegFrei = () => (entwurfsBudget ? entwurfsBudget.gelesen : gelesenImAbschnitt) < AUSWEG_ZEICHEN;

    const lesenUndVergleichen = (erwartet: Soll, ausgabe: Ausgabe): { befund: Befund; ist: Zeichen } | null => {
      const quelle = leseQuelle(alsText(ausgabe));
      gelesenImAbschnitt += quelle.length;
      if (entwurfsBudget) entwurfsBudget.gelesen += quelle.length;
      else auswegGelesen(eltern, gelesenImAbschnitt);
      const ist = lesen(quelle);
      return ist && { befund: befundVon(erwartet, ist), ist };
    };

    /**
     * Zeichen Leerraum, die der Plan außerhalb einer ihrer Marken schreibt (eine Teilung fällt auf ihn): Der Leser liest
     * sie ohne diese Marke, der Befund zählt sie mindestens als Leerraum. Marken ohne eigene Zeichen zählen nicht.
     */
    const leerraumVerlust = (von: number, plan: Schachtelung) => {
      const offen: Marke[][] = plan.schritte.map(() => []);
      for (const lauf of plan.laeufe) for (let j = lauf.von; j <= lauf.bis; j++) offen[j].push(lauf.marke);
      let verlust = 0;
      offen.forEach((laeufe, j) => {
        const k = stuecke[von + j].knoten;
        if (k.type !== 'text' || !k.marks?.length || k.text?.trim()) return;
        if (k.marks.some((m) => regeln.oeffnung(m) !== '' && !enthaelt(laeufe, m))) verlust += [...(k.text ?? '')].length;
      });
      return verlust;
    };

    /**
     * Leerraum, dem der Leser in der Ausgabe Marken nicht gibt, verliert sie hier, wie beim nächsten Lesen: So ergibt das
     * Neuschreiben des Gelesenen dasselbe. true, wenn sich etwas geändert hat; nur wo der Text gleich gelesen wird.
     */
    const leerraumWieGelesen = (von: number, bis: number, erwartet: Soll, ist: Zeichen) => {
      if (ist.zeichen.join('') !== erwartet.soll.zeichen.join('')) return false;
      let geaendert = false;
      for (let i = von; i < bis; i++) {
        const k = stuecke[i].knoten;
        if (k.type !== 'text' || !k.marks?.length || k.text?.trim()) continue;
        const anfang = erwartet.anfaenge[i - von];
        const gelesen = ist.marken.slice(anfang, anfang + [...(k.text ?? '')].length);
        const marken = k.marks.filter((m) => gelesen.every((g) => g.includes(markenSchluessel(m))));
        if (marken.length === k.marks.length) continue;
        stuecke[i].knoten = { ...k, marks: marken };
        planStuecke[i] = { ...planStuecke[i], marken };
        geaendert = true;
      }
      return geaendert;
    };

    /**
     * Bester Plan für einen Abschnitt nach dem Leser (siehe oben). Der Leser liest jede verschiedene Ausgabe höchstens
     * einmal. Eine Anordnung, die Leerraum außerhalb seiner Marken schreibt (`leerraumVerlust`), liest er nie richtig: Er
     * liest zuerst die übrigen, in ihrer Reihenfolge. Liest er keine richtig, kommen die mit Verlust dran
     * (`mitVerlustLesen`). `bekannt`: schon Gelesenes des Abschnitts, aus einem Durchgang vor dem neuen Plan nach
     * `leerraumWieGelesen` oder `stueckOhneMarke`; `ohneMarke`: ob Stücke dabei Marken verlieren dürfen
     * (`stueckOhneMarke`).
     */
    const abschnittSchreiben = (von: number, bis: number, bekannt = new Map<string, Zeichen | null>(), ohneMarke = true): Ausgabe => {
      const teil = planStuecke.slice(von, bis);
      const laenge = teil.reduce((summe, { markdown: md }) => summe + md.length, 0);
      const pruefbar = laenge <= PRUEFEN_BIS && teil.some(({ marken }) => (marken ?? []).some((m) => regeln.oeffnung(m) !== ''));
      const erwartet = pruefbar && lesbar ? sollVon(von, bis) : null;
      if (!erwartet) return ausgeben(von, schachtelungPlanen(teil, regeln), new Set());
      // Je verschiedenem Plan ein Entwurf, erst wenn er gebraucht wird: Stimmt eine Anordnung mit einer früheren in allem
      // überein, wonach deren Plan gefragt hat, ergibt sie denselben.
      const entwuerfe: Entwurf[] = [];
      let naechste = 0;
      const weiterer = (): Entwurf | null => {
        for (; naechste < ANORDNUNGEN.length; naechste++) {
          const anordnung = ANORDNUNGEN[naechste];
          if (entwuerfe.some((e) => [...e.plan.gefragt].every((frage) => ANORDNUNGEN[e.rang][frage] === anordnung[frage]))) continue;
          const plan = schachtelungPlanen(teil, regeln, anordnung);
          const ausgabe = ausgeben(von, plan, new Set());
          const entwurf = { rang: naechste++, plan, ausgabe, quelle: leseQuelle(alsText(ausgabe)), verlust: leerraumVerlust(von, plan) };
          entwuerfe.push(entwurf);
          return entwurf;
        }
        return null;
      };
      const gestaltVon = gestaltSoll(von, bis);
      const versucht = new Set<string>();
      let bestes: Versuch | null = null;
      /** Liest einen Entwurf, dessen Ausgabe noch nicht versucht ist; `ungelesen`, wo der Leser nicht liest. */
      const versuchen = (entwurf: Entwurf): Versuch | 'ungelesen' | null => {
        const { quelle } = entwurf;
        if (versucht.has(quelle)) return null;
        versucht.add(quelle);
        if (!bekannt.has(quelle)) bekannt.set(quelle, lesen(quelle));
        const ist = bekannt.get(quelle);
        if (!ist) return 'ungelesen';
        const versuch = { ...entwurf, befund: befundVon(erwartet, ist), ist };
        if (!bestes || besser(versuch.befund, bestes.befund) < 0 || (besser(versuch.befund, bestes.befund) === 0 && versuch.rang < bestes.rang)) bestes = versuch;
        return versuch;
      };
      for (let entwurf = weiterer(); entwurf; entwurf = weiterer()) {
        if (entwurf.verlust) continue;
        if (gemerktRichtig(von, entwurf, erwartet.soll, gestaltVon)) return entwurf.ausgabe;
        const versuch = versuchen(entwurf);
        if (versuch === 'ungelesen') return entwurf.ausgabe;
        if (!versuch) continue;
        if (!gestaltVon) markdownLesungen.set(lesungSchluessel(versuch.quelle, erwartet.soll), fehlerfrei(versuch.befund));
        if (fehlerfrei(versuch.befund)) return versuch.ausgabe;
      }
      // Hat der Abschnitt eine Gestalt und keine Anordnung ohne Verlust: Weicht die Gestalt der ersten mit Verlust nur um
      // ihn ab, ist sie die Wahl, wie beim Lesen (`mitVerlustLesen`), und das Ergebnis steht in der Gestalt.
      const erster = nachVerlust(entwuerfe)[0];
      if (gestaltVon && !bestes && erster) {
        const gelesen = gestaltLesen(von, erster, gestaltVon);
        if (gelesen && nurUmVerlust(gelesen.befund, erster.verlust)) return leerraumAbschliessen(von, bis, gestaltVon, { ausgabe: erster.ausgabe, ...gelesen }, bekannt, ohneMarke);
      }
      const ungelesen = mitVerlustLesen(entwuerfe, (entwurf) => {
        const versuch = versuchen(entwurf);
        return versuch && versuch !== 'ungelesen' ? versuch.befund : versuch;
      });
      if (ungelesen) return ungelesen.ausgabe;
      if (fehlerfrei(bestes!.befund)) return bestes!.ausgabe;
      const ergebnis = htmlVersuchen(von, erwartet, bestes!);
      const gekuerzt = ohneMarke ? stueckOhneMarke(von, bis, erwartet, ergebnis.befund, bekannt) : null;
      return gekuerzt ?? leerraumAbschliessen(von, bis, erwartet, ergebnis, bekannt, ohneMarke);
    };

    /**
     * Ausgabe eines Abschnitts aus dem besten Ergebnis: Weicht es nur im Leerraum ab, verliert der die Marken, die der
     * Leser ihm nicht gibt (`leerraumWieGelesen`), und der Abschnitt wird neu geschrieben; so ergibt das Neuschreiben des
     * Gelesenen dasselbe. Marken verliert Leerraum nur einmal je Marke: Das endet.
     */
    const leerraumAbschliessen = (
      von: number,
      bis: number,
      erwartet: Soll,
      ergebnis: { ausgabe: Ausgabe; befund: Befund; ist: Zeichen },
      bekannt: Map<string, Zeichen | null>,
      ohneMarke: boolean,
    ) => {
      if (ergebnis.befund.text || ergebnis.befund.marken || !leerraumWieGelesen(von, bis, erwartet, ergebnis.ist)) return ergebnis.ausgabe;
      return abschnittSchreiben(von, bis, bekannt, ohneMarke);
    };

    /** Das Stück `i` ohne die Marke `m`, für die Planung wie für das Soll. */
    const markeAbnehmen = (i: number, m: Marke) => {
      abgenommen = true;
      const k = stuecke[i].knoten;
      const marken = (k.marks ?? []).filter((n) => n !== m);
      stuecke[i].knoten = { ...k, marks: marken };
      planStuecke[i] = { ...planStuecke[i], marken };
    };

    /**
     * Letzter Ausweg: Liest der Leser den Abschnitt auch mit HTML nicht richtig, verliert ein Stück eine Marke mit
     * Begrenzer, wo er ihn dann besser liest. Eine verlorene Marke ist besser als verlorener Text. Das trifft vor allem
     * Einheiten (`inlinemarken.ts`): Ob ein Begrenzer an ihnen wirkt, vermutet das Schreiben nach den Regeln in
     * `begrenzer.ts`, hier entscheidet der Leser. Versucht werden die `OHNE_MARKE_VERSUCHE` Marken an Stücken nächst
     * der ersten Abweichung, je mit dem ganzen Schreiben des Abschnitts außer diesem Ausweg; die beste fällt. Gibt es
     * weitere Stücke derselben Art (`gleicheArt`), fällt die Marke an allen, wo der Leser das noch besser liest: So
     * kostet eine Reihe gleicher Einheiten eine Runde, nicht eine je Einheit. Dann wird der Abschnitt neu geschrieben,
     * wieder mit diesem Ausweg, solange `AUSWEG_ZEICHEN` reicht; jede Runde nimmt eine Marke, das endet. null, wo
     * keine hilft oder das Budget erschöpft ist.
     *
     * Verliert der Abschnitt so noch Text, kommen danach Marken mit eigenen Zeichen ohne Begrenzer dran (* Hoch- und Tiefstellung, Markierung, Spannen, Link; nie Code, dessen Inhalt wörtlich steht und dessen Zäune jede
     * Stelle kennen), wo das Format eine Stelle nicht kennt: Leerraum in `~x~` oder
     * `^x^`, Tiefstellung und Durchstreichen an derselben Stelle (`~~~`). Auch hier ist eine verlorene Marke besser als
     * verlorener Text; Marken mit Begrenzer gehen vor, so bleibt, was dieser Ausweg schon löste, wie es war. Hilft
     * kein Stück allein, verliert der ganze Lauf die Marke (`ganzerLauf`): Leerraum in `~x~` stört am Lauf, nicht am
     * Stück.
     */
    const stueckOhneMarke = (von: number, bis: number, erwartet: Soll, befund: Befund, bekannt: Map<string, Zeichen | null>): Ausgabe | null => {
      if (!auswegFrei() || (!befund.text && !befund.marken)) return null;
      const mitBegrenzer = markeAbnehmenVersuchen(von, bis, erwartet, befund, bekannt, (m) => !!regeln.begrenzer(m), false);
      if (mitBegrenzer || !befund.text || !auswegFrei() || nurBegrenzer) return mitBegrenzer;
      const ohneBegrenzer = (m: Marke) => !regeln.begrenzer(m) && regeln.oeffnung(m) !== '' && !ziel.codeTypes?.has(m.type);
      const imStueck = markeAbnehmenVersuchen(von, bis, erwartet, befund, bekannt, ohneBegrenzer, false);
      if (imStueck || !auswegFrei()) return imStueck;
      return markeAbnehmenVersuchen(von, bis, erwartet, befund, bekannt, ohneBegrenzer, true);
    };

    /**
     * Die Stücke, über die die Marke der Abnahme ohne Unterbrechung läuft, je mit ihr als Abnahme (`stueckOhneMarke`).
     */
    const laufVon = (von: number, bis: number, { i, m }: Abnahme): Abnahme[] => {
      const marke = (j: number) => (stuecke[j].knoten.type === 'text' ? (stuecke[j].knoten.marks ?? []).find((n) => gleicheMarke(n, m)) : undefined);
      let [anfang, ende] = [i, i];
      while (anfang > von && marke(anfang - 1)) anfang--;
      while (ende + 1 < bis && marke(ende + 1)) ende++;
      return Array.from({ length: ende - anfang + 1 }, (_, k) => ({ i: anfang + k, m: marke(anfang + k)! }));
    };

    /**
     * Eine Runde von `stueckOhneMarke` für die Marken, die `zulaessig` nennt, je an einem Stück oder mit `ganzerLauf` an
     * ihrem ganzen Lauf; null, wo keine hilft.
     */
    const markeAbnehmenVersuchen = (
      von: number,
      bis: number,
      erwartet: Soll,
      befund: Befund,
      bekannt: Map<string, Zeichen | null>,
      zulaessig: (m: Marke) => boolean,
      ganzerLauf: boolean,
    ): Ausgabe | null => {
      const stelle = von + Math.max(0, befund.stelle);
      const kandidaten: Abnahme[] = [];
      for (let i = von; i < bis; i++) {
        const k = stuecke[i].knoten;
        if (k.type !== 'text') continue;
        for (const m of k.marks ?? []) if (zulaessig(m)) kandidaten.push({ i, m });
      }
      kandidaten.sort((a, b) => Math.abs(a.i - stelle) - Math.abs(b.i - stelle));
      if (ganzerLauf) return laufOhneMarke(von, bis, erwartet, befund, bekannt, kandidaten);
      const ohne = (abnahmen: readonly Abnahme[]) => ohneMarken(von, bis, erwartet, bekannt, abnahmen);
      let beste: { abnahmen: Abnahme[]; befund: Befund } = { abnahmen: [], befund };
      for (const kandidat of kandidaten.slice(0, OHNE_MARKE_VERSUCHE)) {
        if (!auswegFrei()) break;
        const gelesen = ohne([kandidat]);
        if (gelesen && besser(gelesen, beste.befund) < 0) beste = { abnahmen: [kandidat], befund: gelesen };
      }
      if (!beste.abnahmen.length) return null;
      const art = kandidaten.filter((k) => gleicheArt(k, beste.abnahmen[0]));
      const alle = art.length > 1 && auswegFrei() ? ohne(art) : null;
      if (alle && besser(alle, beste.befund) < 0) beste = { abnahmen: art, befund: alle };
      beste.abnahmen.forEach(({ i, m }) => markeAbnehmen(i, m));
      return abschnittSchreiben(von, bis, bekannt);
    };

    /** Befund des Abschnitts ohne diese Marken, geschrieben ohne `stueckOhneMarke`; danach ist alles wie zuvor. */
    const ohneMarken = (von: number, bis: number, erwartet: Soll, bekannt: Map<string, Zeichen | null>, abnahmen: readonly Abnahme[]): Befund | null => {
      const knoten = stuecke.slice(von, bis).map((s) => s.knoten);
      const geplant = planStuecke.slice(von, bis);
      const schonAbgenommen = abgenommen;
      abnahmen.forEach(({ i, m }) => markeAbnehmen(i, m));
      const gelesen = lesenUndVergleichen(erwartet, abschnittSchreiben(von, bis, bekannt, false));
      knoten.forEach((k, j) => {
        stuecke[von + j].knoten = k;
        planStuecke[von + j] = geplant[j];
      });
      abgenommen = schonAbgenommen;
      return gelesen?.befund ?? null;
    };

    /** `markeAbnehmenVersuchen` mit `ganzerLauf`: je Kandidat sein Lauf, jeder Lauf einmal. */
    const laufOhneMarke = (von: number, bis: number, erwartet: Soll, befund: Befund, bekannt: Map<string, Zeichen | null>, kandidaten: Abnahme[]) => {
      const laeufe = new Map<string, Abnahme[]>();
      for (const kandidat of kandidaten) {
        const lauf = laufVon(von, bis, kandidat);
        laeufe.set(`${lauf[0].i}:${kandidat.m.type}:${JSON.stringify(kandidat.m.attrs ?? {})}`, lauf);
      }
      let beste: { abnahmen: Abnahme[]; befund: Befund } = { abnahmen: [], befund };
      for (const lauf of [...laeufe.values()].slice(0, OHNE_MARKE_VERSUCHE)) {
        if (!auswegFrei()) break;
        const gelesen = ohneMarken(von, bis, erwartet, bekannt, lauf);
        if (gelesen && besser(gelesen, beste.befund) < 0) beste = { abnahmen: lauf, befund: gelesen };
      }
      if (!beste.abnahmen.length) return null;
      beste.abnahmen.forEach(({ i, m }) => markeAbnehmen(i, m));
      return abschnittSchreiben(von, bis, bekannt);
    };

    /** Gleiche Marke an Stücken mit gleichem Markdown und gleichen Marken (`stueckOhneMarke`). */
    const gleicheArt = (a: Abnahme, b: Abnahme) => {
      const [x, y] = [stuecke[a.i].knoten, stuecke[b.i].knoten];
      const [mx, my] = [x.marks ?? [], y.marks ?? []];
      return gleicheMarke(a.m, b.m) && leseQuelle(x.text ?? '') === leseQuelle(y.text ?? '') && mx.length === my.length && mx.every((m) => enthaelt(my, m));
    };

    /**
     * Stück, das in HTML stehen kann: Text ohne Einheit und ohne Marke, deren Schreibweise in seinem Text steht
     * (Wiki-Link, nackte Adresse). Der Leser nimmt zwischen einem öffnenden und dem schließenden Tag alles als HTML
     * (Tiptap, `parseHTMLToken`): Markdown darin, auch ein Rückstrich oder eine Einheit (`$x$`, `` `a` ``), bliebe Text.
     * Maskierte Zeichen stehen dort deshalb als Zeichenreferenz (`htmlInhalt`).
     */
    const inHtmlMoeglich = (i: number) => {
      const k = stuecke[i].knoten;
      if (k.type !== 'text' || leseQuelle(k.text ?? '') !== k.text) return false;
      return (k.marks ?? []).every((m) => regeln.oeffnung(m) !== '' || regeln.schluss(m) !== '');
    };

    /**
     * Teile des Laufs `id`, die als HTML stehen können: innen nur Text, der dort stehen kann (`inHtmlMoeglich`), ohne
     * Leerraum, den der HTML-Leser zusammenfasst (`IN_HTML_ZUSAMMENGEFASST`), und nur Läufe, die selbst HTML sind oder
     * werden können (Fett in Kursiv: `<em><strong>a</strong></em>`); ein solcher Lauf liegt ganz im Teil, `innen` nennt
     * ihn. Leerraum an ihrem Rand steht außerhalb (in HTML ginge er verloren: Der Leser
     * liest jedes Tag-Paar für sich), `luecke` zählt ihn (`laufTeilen`). Ohne Lauf innen und mit nur solchem Text ist das
     * der ganze Lauf.
     */
    const htmlTeile = (von: number, plan: Schachtelung, id: number) => {
      const lauf = plan.laeufe[id];
      const innen = laeufeInnen(plan, id).map((l) => ({ lauf: l, id: plan.laeufe.indexOf(l) }));
      const auchHtml = (l: { lauf: Lauf }) => !!htmlTags(l.lauf.marke.type);
      const frei = (j: number) => inHtmlMoeglich(von + j) && innen.every((l) => j < l.lauf.von || l.lauf.bis < j || auchHtml(l));
      const leer = (j: number) => !stuecke[von + j].knoten.text?.trim();
      const teile: { von: number; bis: number; luecke: { davor: number; dahinter: number }; innen: number[] }[] = [];
      for (let j = lauf.von; j <= lauf.bis; j++) {
        if (!frei(j)) continue;
        const anfang = j;
        let ende = j;
        while (ende < lauf.bis && frei(ende + 1)) ende++;
        j = ende;
        let [a, b] = [anfang, ende];
        while (a <= b && leer(a)) a++;
        while (b >= a && leer(b)) b--;
        if (a > b) continue;
        const beruehrt = innen.filter((l) => l.lauf.von <= b && a <= l.lauf.bis);
        if (beruehrt.some((l) => l.lauf.von < a || b < l.lauf.bis)) continue;
        if (IN_HTML_ZUSAMMENGEFASST.test(stuecke.slice(von + a, von + b + 1).map(({ knoten: k }) => k.text).join(''))) continue;
        teile.push({ von: a, bis: b, luecke: { davor: a - anfang, dahinter: ende - b }, innen: beruehrt.map((l) => l.id) });
      }
      return teile;
    };

    /**
     * Letzter Ausweg (siehe oben): Fett und Kursiv nacheinander als HTML, je der Teil eines Laufs, mit dem es am besten
     * liest, solange es besser wird. Als HTML steht ein Teil samt den Läufen darin, wo innen nur Text und nur Fett und
     * Kursiv stehen (`htmlTeile`); hat ein Lauf anderes Markdown innen, teilt er sich, der Rest bleibt Markdown
     * (`*[a](u)*<em>(b) c.</em>d`). Bei Gleichstand zuerst Läufe, die eine Marke direkt fortsetzen (wie bei Tiptap), dann
     * die Teile nächst der ersten Abweichung, dann kürzere; versucht werden die ersten `HTML_VERSUCHE`. Gibt es weitere
     * Teile derselben Art wie der beste (`htmlArt`), stehen alle als HTML, wo der Leser das noch besser liest: So kostet
     * eine Reihe gleicher Teile eine Runde, nicht eine je Teil. Jede Runde liest es besser, das endet; neue Runden nur,
     * solange `AUSWEG_ZEICHEN` reicht.
     */
    const htmlVersuchen = (von: number, erwartet: Soll, start: Versuch) => {
      let aktuell = { ausgabe: start.ausgabe, befund: start.befund, ist: start.ist, plan: start.plan, html: new Set<number>() };
      /** Liest den Plan mit diesen Läufen als HTML, als nächsten Stand. */
      const lesen = (plan: Schachtelung, html: Set<number>) => {
        const ausgabe = ausgeben(von, plan, html);
        const gelesenes = lesenUndVergleichen(erwartet, ausgabe);
        return gelesenes && { ausgabe, ...gelesenes, plan, html };
      };
      while (auswegFrei() && (aktuell.befund.text || aktuell.befund.marken)) {
        const { plan, html } = aktuell;
        const stelle = aktuell.befund.stelle;
        const fortsetzung = (lauf: Lauf) => Number(plan.laeufe.some((l) => l !== lauf && l.bis === lauf.von - 1 && gleicheMarke(l.marke, lauf.marke)));
        const abstand = (teil: { von: number; bis: number }) => Math.max(0, teil.von - stelle, stelle - teil.bis);
        const kandidaten = htmlKandidaten(von, plan, html)
          .sort((a, b) => fortsetzung(plan.laeufe[b.id]) - fortsetzung(plan.laeufe[a.id]) || abstand(a.teil) - abstand(b.teil) || a.teil.bis - a.teil.von - (b.teil.bis - b.teil.von))
          .slice(0, HTML_VERSUCHE);
        let naechstes: typeof aktuell | null = null;
        let bester: HtmlKandidat | null = null;
        for (const kandidat of kandidaten) {
          const geteilt = laufTeilen(plan, kandidat.id, kandidat.teil.von, kandidat.teil.bis, kandidat.teil.luecke);
          const gelesen = lesen(geteilt.plan, new Set([...html, ...kandidat.teil.innen, geteilt.id]));
          if (gelesen && (!naechstes || besser(gelesen.befund, naechstes.befund) < 0)) [naechstes, bester] = [gelesen, kandidat];
        }
        if (!naechstes || !bester || besser(naechstes.befund, aktuell.befund) >= 0) break;
        const alle = alleGleichenAlsHtml(von, plan, html, bester);
        const gelesen = alle && lesen(alle.plan, alle.html);
        aktuell = gelesen && besser(gelesen.befund, naechstes.befund) < 0 ? gelesen : naechstes;
      }
      return aktuell;
    };

    /** Teile der Läufe, die als HTML stehen können und noch nicht als HTML stehen (`htmlTeile`). */
    const htmlKandidaten = (von: number, plan: Schachtelung, html: ReadonlySet<number>): HtmlKandidat[] =>
      plan.laeufe.flatMap((lauf, id) => (html.has(id) || !htmlTags(lauf.marke.type) ? [] : htmlTeile(von, plan, id).map((teil) => ({ id, teil }))));

    /**
     * Art eines Teils für `htmlVersuchen`: Marke des Laufs, Lücken am Rand und je Stück Gestalt des Texts (`gestalt`,
     * sonst der Text) und Marken. Die Lücken stehen mit drin, weil Leerraum am Rand außerhalb des HTML bleibt und der
     * Teil sich so anders schreibt. Ohne sie fände sich in Proben keine andere Ausgabe: Jeder Teil wird mit seiner
     * eigenen Lücke geteilt (`laufTeilen`), und die Gruppe gilt nur, wo der Leser sie besser liest.
     */
    const htmlArt = (von: number, plan: Schachtelung, { id, teil }: HtmlKandidat) =>
      JSON.stringify([
        plan.laeufe[id].marke.type,
        teil.luecke,
        stuecke.slice(von + teil.von, von + teil.bis + 1).map(({ knoten: k }) => [gestalt(k.text ?? '') ?? k.text, (k.marks ?? []).map((m) => m.type).sort()]),
      ]);

    /**
     * Plan mit allen Teilen der Art von `vorbild` als HTML, nacheinander geteilt; null, wo es weniger als zwei sind.
     * Jeder Teil kommt in einen Lauf als HTML und steht danach nicht mehr zur Wahl: Das endet.
     */
    const alleGleichenAlsHtml = (von: number, start: Schachtelung, startHtml: ReadonlySet<number>, vorbild: HtmlKandidat) => {
      const [art, marke, laenge] = [htmlArt(von, start, vorbild), start.laeufe[vorbild.id].marke.type, vorbild.teil.bis - vorbild.teil.von];
      let [plan, html, anzahl] = [start, new Set(startHtml), 0];
      const gleich = (k: HtmlKandidat) => k.teil.bis - k.teil.von === laenge && plan.laeufe[k.id].marke.type === marke && htmlArt(von, plan, k) === art;
      for (;;) {
        const teil = htmlKandidaten(von, plan, html).find(gleich);
        if (!teil) break;
        const geteilt = laufTeilen(plan, teil.id, teil.teil.von, teil.teil.bis, teil.teil.luecke);
        [plan, html] = [geteilt.plan, new Set([...html, ...teil.teil.innen, geteilt.id])];
        anzahl++;
      }
      return anzahl > 1 ? { plan, html } : null;
    };

    const urspruenglich = { knoten: stuecke.map((s) => s.knoten), plan: [...planStuecke] };
    let abgenommen = false;
    /** Ob `stueckOhneMarke` nur Marken mit Begrenzer abnimmt (`auswegPruefen`). */
    let nurBegrenzer = false;
    const allesSchreiben = (ohneMarke: boolean) =>
      alsText(
        abschnitte(planStuecke).flatMap(([von, bis]) => {
          gelesenImAbschnitt = 0;
          return abschnittSchreiben(von, bis, new Map(), ohneMarke);
        }),
      );

    /**
     * Hat ein Stück eine Marke verloren (`stueckOhneMarke`), gilt das nur, wo der Leser den ganzen Textblock danach
     * richtig liest: Ein Abschnitt allein liest sich anders als im Textblock. Sonst wird er mit weniger Ausweg
     * geschrieben (nur Marken mit Begrenzer, `nurBegrenzer`; dann keiner), und es gilt, was der Leser besser liest, bei
     * gleichem Befund das mit weniger Abnahmen.
     */
    const auswegPruefen = (mit: string): string => {
      const zurueck = () => {
        stuecke.forEach((s, i) => (s.knoten = urspruenglich.knoten[i]));
        planStuecke.splice(0, planStuecke.length, ...urspruenglich.plan);
      };
      zurueck();
      const erwartet = lesbar ? sollVon(0, stuecke.length) : null;
      if (!erwartet) return mit;
      const befund = (markdown: string) => {
        const ist = lesen(leseQuelle(markdown), true);
        return ist && befundVon(erwartet, ist);
      };
      let beste = { markdown: mit, befund: befund(mit) };
      if (!beste.befund?.text) return mit;
      const nurMitBegrenzer = () => {
        nurBegrenzer = true;
        try {
          return allesSchreiben(true);
        } finally {
          nurBegrenzer = false;
        }
      };
      for (const schreiben of [nurMitBegrenzer, () => allesSchreiben(false)]) {
        zurueck();
        const markdown = schreiben();
        const gelesen = befund(markdown);
        if (gelesen && (!beste.befund || besser(gelesen, beste.befund) <= 0)) beste = { markdown, befund: gelesen };
        if (!beste.befund?.text) break;
      }
      return beste.markdown;
    };

    const mitAusweg = allesSchreiben(true);
    return abgenommen ? auswegPruefen(mitAusweg) : mitAusweg;
  };
  ergaenzt.add(manager);
}

/**
 * Läufe innerhalb des Laufs `id`: geöffnet, während er offen ist (an seinem ersten Stück: nach ihm). Im Stapel
 * schließen sie, bevor er schließt.
 */
export function laeufeInnen(plan: Schachtelung, id: number): Lauf[] {
  const lauf = plan.laeufe[id];
  const reihe = plan.schritte[lauf.von].oeffnen;
  return plan.laeufe.filter((l, k) => k !== id && ((l.von > lauf.von && l.von <= lauf.bis) || (l.von === lauf.von && reihe.indexOf(k) > reihe.indexOf(id))));
}

/**
 * Plan, in dem die Marke des Laufs `id` über die Stücke `von` bis `bis` (in seinen Grenzen) einen eigenen Lauf hat;
 * davor und dahinter läuft sie in eigenen Läufen weiter. `luecke`: wie viele Stücke direkt davor und dahinter außerhalb
 * der Marke stehen (Leerraum am Rand steht außerhalb, siehe oben). An den Grenzen darf kein Lauf innerhalb von ihm über
 * sie reichen. Gibt den neuen Plan und die Nummer des Laufs über `von` bis `bis`; der alte bleibt unverändert.
 */
export function laufTeilen(
  plan: Schachtelung,
  id: number,
  von: number,
  bis: number,
  luecke: { davor: number; dahinter: number } = { davor: 0, dahinter: 0 },
): { plan: Schachtelung; id: number } {
  const lauf = plan.laeufe[id];
  const [vorEnde, nachAnfang] = [von - luecke.davor, bis + luecke.dahinter + 1];
  const laeufe = plan.laeufe.map((l) => ({ ...l }));
  const schritte = plan.schritte.map(({ schliessen, oeffnen }) => ({ schliessen: [...schliessen], oeffnen: [...oeffnen] }));
  const schluss = [...plan.schluss];
  // Der Lauf schließt vor dem Stück hinter seinem letzten, nach dem letzten Stück am Ende.
  const schliessenAmEnde = lauf.bis + 1 < schritte.length ? schritte[lauf.bis + 1].schliessen : schluss;
  const weiter = (alt: number, l: Lauf) => {
    const neu = laeufe.push(l) - 1;
    schliessenAmEnde[schliessenAmEnde.indexOf(alt)] = neu;
    return neu;
  };
  let mitte = id;
  if (vorEnde > lauf.von) {
    mitte = weiter(id, { marke: lauf.marke, von, bis: lauf.bis });
    laeufe[id].bis = vorEnde - 1;
    schritte[vorEnde].schliessen.push(id);
    schritte[von].oeffnen.unshift(mitte);
  }
  if (nachAnfang <= lauf.bis) {
    const danach = weiter(mitte, { marke: lauf.marke, von: nachAnfang, bis: lauf.bis });
    laeufe[mitte].bis = bis;
    schritte[bis + 1].schliessen.push(mitte);
    schritte[nachAnfang].oeffnen.unshift(danach);
  }
  return { plan: { laeufe, schritte, schluss, gefragt: plan.gefragt }, id: mitte };
}

/**
 * Abschnitte `[von, bis)` der Stücke, die sich unabhängig lesen: Zwischen zwei Abschnitten steht Leerraum, und keine
 * Marke läuft über die Grenze. Begrenzer wirken neben Leerraum wie am Rand, und was ein Abschnitt öffnet, schließt er.
 */
function abschnitte(stuecke: readonly PlanStueck[]): [number, number][] {
  const grenzen = [0];
  for (let i = 1; i < stuecke.length; i++) {
    const [vorher, hier] = [stuecke[i - 1], stuecke[i]];
    const gemeinsam = (vorher.marken ?? []).some((m) => enthaelt(hier.marken ?? [], m));
    if (!gemeinsam && (/\s/u.test(vorher.markdown.slice(-1)) || /\s/u.test(hier.markdown.charAt(0)))) grenzen.push(i);
  }
  return grenzen.map((von, k) => [von, grenzen[k + 1] ?? stuecke.length]);
}

/** Markdown je Knoten (Index im Elternknoten) in der Reihenfolge der Knoten. */
function nachKnoten(ausgabe: readonly { index: number; text: string }[]): string[] {
  const je = new Map<number, string>();
  for (const { index, text } of ausgabe) je.set(index, (je.get(index) ?? '') + text);
  return [...je.values()];
}

/**
 * Zeichen, die in HTML als Zeichenreferenz stehen: jedes maskierte (`\*`, `\[`, `\\`; in HTML bliebe der Rückstrich ein
 * Zeichen), jedes, mit dem eine Auszeichnung außen um das HTML enden könnte (`^a<em>^</em>^`: Der Leser der
 * Hochstellung sucht ihren Schluss auch im HTML), und die, die erst in HTML etwas bedeuten: `<` (in Markdown Text,
 * wo es keine Form beginnt, `htmlzeichen.ts`; in HTML beginnt es vor einem Buchstaben ein Tag: `(a <b c)`) und `&`
 * (siehe `htmlInhalt`).
 */
const IN_HTML_ALS_REFERENZ = /\\([!-/:-@[-`{-~])|([`*_[\]~=^$<&])/g;

/**
 * Markdown eines Textstücks, wie es in HTML steht: Zeichen mit Bedeutung als Zeichenreferenz (`&#42;`,
 * `IN_HTML_ALS_REFERENZ`). Eine vollständige Zeichenreferenz der Maskierung (`&lt;`, `&amp;`, `&#49;`) gilt dort
 * genauso und bleibt; jedes andere `&` ist in Markdown ein Zeichen, in HTML begänne es auch ohne Semikolon eine
 * (`&para x` ist dort `¶ x`). `>`, Anführungszeichen und Leerzeichen sind im Text von HTML Zeichen wie in Markdown;
 * Zeilenwechsel stehen nie in HTML (`IN_HTML_ZUSAMMENGEFASST`).
 */
export function htmlInhalt(markdown: string): string {
  return markdown.replace(IN_HTML_ALS_REFERENZ, (ganz: string, maskiert: string | undefined, roh: string | undefined, stelle: number) =>
    ganz === '&' && referenzFolgt(markdown.slice(stelle)) ? ganz : `&#${(maskiert ?? roh)!.charCodeAt(0)};`,
  );
}

/** `!` direkt vor einem Link wird `\!` (sonst ein Bild), wie bei Tiptap: zwischen dem Markdown zweier Knoten. */
function ausrufezeichenMaskieren(teile: string[], trenner: string): string[] {
  if (trenner !== '') return teile;
  let vorher = -1;
  teile.forEach((teil, i) => {
    if (!teil) return;
    if (vorher >= 0 && teil.startsWith('[')) {
      const rest = /(\\*)!$/.exec(teile[vorher]);
      if (rest && rest[1].length % 2 === 0) teile[vorher] = `${teile[vorher].slice(0, -1)}\\!`;
    }
    vorher = i;
  });
  return teile;
}
