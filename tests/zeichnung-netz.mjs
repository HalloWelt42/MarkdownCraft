// Prüflauf der mitgelieferten Zeichnungs-Anwendung in der echten App (kein Vitest-Test, braucht Bau und Prüfbrowser):
//   node tests/zeichnung-netz.mjs
// Baut die App in einen Wegwerfordner, startet `vite preview` auf einem freien Port und spielt im geteilten Prüfbrowser
// je Farbschema (hell, dunkel) durch: Seite öffnen, "/zeichnung" einfügen, eine Form setzen und beschriften, Speichern.
// Mitgeschnitten wird jede Anfrage (Network.requestWillBeSent). Ergebnis: Rückgabe 0 nur, wenn keine Anfrage den
// eigenen Ursprung verlässt, keine Datei der Anwendung fehlt, die Oberfläche keinen sichtbaren Verweis nach außen zeigt
// (etwa das Zeichen am Ende der Reiterleiste, ausgeblendet über configure) und die gespeicherte .drawio.svg das Diagramm enthält.
// Vorschau und Browser laufen nur so lange wie der Lauf.
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { BEREICH } from "../tools/hilfe-bilder/szenen.mjs";
import { sitzungOeffnen } from "../tools/hilfe-bilder/lib/sitzung.mjs";
import { bereicheAnlegen, vorlageLesen } from "../tools/hilfe-bilder/lib/vorlage.mjs";
import { vorschauStarten } from "../tools/hilfe-bilder/lib/vorschau.mjs";
import { beispiel, VORLAGE } from "../tools/hilfe-bilder/lib/beispiel.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.resolve(HIER, "..");
const SEITE = beispiel("Rezepte");
const BESCHRIFTUNG = "Prüfform";
const EINSTELLUNGEN = "klartext.einstellungen";
/** Darf fehlen: die Konfiguration der Auslieferung gibt es nur im Heimnetz. */
const DARF_FEHLEN = ["/markdowncraft-konfiguration.json"];
const LADE_FRIST_MS = 60000;

const eigene = (adresse, ursprung) => adresse.startsWith(`${ursprung}/`) || /^(data|blob|about):/.test(adresse);

/** Mitte des sichtbaren Elements Nummer `nr` im Rahmen der Zeichnung, umgerechnet in Fensterkoordinaten. */
function imRahmen(css, nr = 0) {
  const rahmen = document.querySelector(".kt-zeichnung-rahmen");
  const innen = rahmen?.contentDocument;
  if (!rahmen || !innen) return null;
  const el = [...innen.querySelectorAll(css)].filter((e) => e.getBoundingClientRect().width > 0)[nr];
  if (!el) return null;
  const a = rahmen.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return { x: a.x + r.x + r.width / 2, y: a.y + r.y + r.height / 2 };
}

/** Sichtbare Verweise im Rahmen der Zeichnung, die den Ursprung der Anwendung verlassen. */
function verweiseNachAussen() {
  const innen = document.querySelector(".kt-zeichnung-rahmen")?.contentDocument;
  if (!innen) return null;
  return [...innen.querySelectorAll("a[href]")]
    .filter((a) => a.getBoundingClientRect().width > 0 && new URL(a.href, innen.baseURI).origin !== innen.defaultView.location.origin)
    .map((a) => a.href);
}

const HTML_ZEICHEN = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const entschluesseln = (text) =>
  text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (ganz, n) =>
    n[0] === "#" ? String.fromCodePoint(n[1] === "x" || n[1] === "X" ? parseInt(n.slice(2), 16) : Number(n.slice(1))) : HTML_ZEICHEN[n] ?? ganz);

/** Diagramm aus einer .drawio.svg: Attribut `content` (mxfile), Seiten wörtlich oder komprimiert (Base64, Deflate). */
function diagrammAusSvg(svg) {
  const content = /\bcontent="([^"]*)"/.exec(svg);
  if (!content) return "";
  const mxfile = entschluesseln(content[1]);
  return mxfile.replace(/(<diagram\b[^>]*>)([^<]+)(<\/diagram>)/g, (_, auf, roh, zu) =>
    auf + entschluesseln(decodeURIComponent(zlib.inflateRawSync(Buffer.from(roh.trim(), "base64")).toString("latin1"))) + zu);
}

async function warteBis(sitzung, ausdruck, frist, was) {
  const ende = Date.now() + frist;
  for (;;) {
    const wert = await sitzung.werte(ausdruck).catch(() => null);
    if (wert) return wert;
    if (Date.now() > ende) throw new Error(`Zeitüberschreitung: ${was}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** Läuft in der Seite: liest Dateien des Bereichs aus dem privaten Dateisystem. */
function bereichLesen(id, seite) {
  return (async () => {
    const wurzel = await navigator.storage.getDirectory();
    const ordner = await (await wurzel.getDirectoryHandle("bereiche")).getDirectoryHandle(id);
    const text = async (o, name) => (await (await o.getFileHandle(name)).getFile()).text();
    const zeichnungen = [];
    try {
      const assets = await ordner.getDirectoryHandle("assets");
      for await (const [name] of assets.entries()) if (name.endsWith(".drawio.svg")) zeichnungen.push({ name, svg: await text(assets, name) });
    } catch { /* noch kein Anhang */ }
    return { markdown: await text(ordner, `${seite}.md`), zeichnungen };
  })();
}

async function durchspielen(sitzung, ursprung, vorlage, art, protokoll) {
  const s = sitzung.schnittstelle;
  await sitzung.rufe("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
  await sitzung.rufe("Page.navigate", { url: `${ursprung}/favicon.svg` });
  await warteBis(sitzung, "document.readyState === 'complete'", LADE_FRIST_MS, "Ursprung");
  await sitzung.rufe("Storage.clearDataForOrigin", { origin: ursprung, storageTypes: "all" });
  await bereicheAnlegen(sitzung, [{ ...BEREICH, dateien: vorlage }]);
  await sitzung.werte(`localStorage.setItem(${JSON.stringify(EINSTELLUNGEN)}, ${JSON.stringify(JSON.stringify({ farbschema: art }))}); true`);
  protokoll.beginn = protokoll.anfragen.length;
  await sitzung.rufe("Page.navigate", { url: `${ursprung}/lokal/${BEREICH.id}/${SEITE}` });
  await warteBis(sitzung, "!!document.querySelector('.ProseMirror p')", LADE_FRIST_MS, "Seite");
  await sitzung.einrichten();

  // Öffnen: neue Zeichnung über das Slash-Menü am Ende der Seite
  await s.klick({ css: ".ProseMirror p", nr: -1 }, { stelle: { x: 0.99, y: 0.5 } });
  await s.taste("End");
  await s.taste("Enter");
  await s.tippe("/zeichnung");
  await s.warte(".slash");
  await s.taste("Enter");
  await warteBis(sitzung, "!!document.querySelector('.kt-medien-dialog button.primaer:not([disabled])')", LADE_FRIST_MS, "Zeichnung bereit");
  const adresse = await sitzung.werte("document.querySelector('.kt-zeichnung-rahmen').src");
  const ui = new URL(adresse).searchParams.get("ui");
  await warteBis(sitzung, `!!document.querySelector(".kt-zeichnung-rahmen").contentDocument?.querySelector(".geTabContainer .geActivePage")`, LADE_FRIST_MS, "Reiterleiste");
  const aussen = await sitzung.werte(`(${verweiseNachAussen})()`);

  // Zeichnen: Doppelklick auf die Fläche öffnet die Formauswahl, das Rechteck (zweite Form) setzen und beschriften
  const flaeche = await warteBis(sitzung, `(${imRahmen})(".geDiagramContainer")`, LADE_FRIST_MS, "Fläche der Zeichnung");
  await s.warte(1000);
  await s.klick({ x: flaeche.x, y: flaeche.y - 150 }, { anzahl: 2 });
  const rechteck = await warteBis(sitzung, `(${imRahmen})(".geShapePicker a.geItem", 1)`, 10000, "Formauswahl");
  await s.klick(rechteck);
  await s.warte(500);
  await s.tippe(BESCHRIFTUNG);
  await s.klick({ x: flaeche.x + 250, y: flaeche.y + 250 });
  await s.warte(1500);

  // Speichern
  await s.klick({ css: ".kt-medien-dialog button.primaer" });
  await warteBis(sitzung, "!document.querySelector('.kt-medien-dialog')", LADE_FRIST_MS, "Dialog geschlossen");
  await warteBis(sitzung, `(${bereichLesen})(${JSON.stringify(BEREICH.id)}, ${JSON.stringify(SEITE)}).then((b) => b.markdown.includes(".drawio.svg"))`, 10000, "Seite gespeichert");
  const bereich = await sitzung.werte(`(${bereichLesen})(${JSON.stringify(BEREICH.id)}, ${JSON.stringify(SEITE)})`);
  const zeichnung = bereich.zeichnungen[0];
  const diagramm = zeichnung ? diagrammAusSvg(zeichnung.svg) : "";
  const anfragen = protokoll.anfragen.slice(protokoll.beginn);
  return {
    art,
    ui,
    anfragen: anfragen.length,
    zeichnungsAnfragen: anfragen.filter((a) => a.startsWith(`${ursprung}/zeichnung/`)).length,
    fremde: anfragen.filter((a) => !eigene(a, ursprung)),
    aussen,
    datei: zeichnung?.name ?? null,
    svg: /<svg[\s>]/.test(zeichnung?.svg ?? ""),
    diagramm: diagramm.includes("<mxfile") && diagramm.includes("<mxGraphModel") && diagramm.includes(`value="${BESCHRIFTUNG}"`),
    verweis: bereich.markdown.split("\n").find((z) => z.includes(".drawio.svg")) ?? null,
  };
}

async function main() {
  const vorschau = await vorschauStarten(WURZEL);
  const sitzung = await sitzungOeffnen();
  const protokoll = { anfragen: [], fehlend: [], beginn: 0 };
  const adressen = new Map();
  sitzung.beiEreignis((m) => {
    if (m.method === "Network.requestWillBeSent") {
      protokoll.anfragen.push(m.params.request.url);
      adressen.set(m.params.requestId, m.params.request.url);
    }
    if (m.method === "Network.responseReceived" && m.params.response.status >= 400) protokoll.fehlend.push(`${m.params.response.status} ${m.params.response.url}`);
    if (m.method === "Network.loadingFailed" && !m.params.canceled) protokoll.fehlend.push(`${m.params.errorText} ${adressen.get(m.params.requestId)}`);
  });
  let gut = false;
  try {
    await sitzung.rufe("Network.enable");
    await sitzung.rufe("Network.setCacheDisabled", { cacheDisabled: true });
    const vorlage = vorlageLesen(VORLAGE);
    const ergebnisse = [];
    for (const art of ["hell", "dunkel"]) ergebnisse.push(await durchspielen(sitzung, vorschau.adresse, vorlage, art, protokoll));
    const fehlend = [...new Set(protokoll.fehlend)].filter((f) => !DARF_FEHLEN.some((d) => f.endsWith(d)));
    console.log(JSON.stringify({ ursprung: vorschau.adresse, ergebnisse, fehlend }, null, 2));
    gut = fehlend.length === 0 && ergebnisse.every((e) => e.fremde.length === 0 && e.aussen?.length === 0 && e.zeichnungsAnfragen > 0 && e.svg && e.diagramm && e.verweis);
    console.log(gut ? "Zeichnung: ohne fremde Anfragen und Verweise nach außen geöffnet, gezeichnet und als .drawio.svg gespeichert" : "Zeichnung: Prüfung fehlgeschlagen");
  } finally {
    await sitzung.schliessen();
    vorschau.beenden();
  }
  process.exit(gut ? 0 : 1);
}

main().catch((fehler) => {
  console.error(fehler);
  process.exit(1);
});
