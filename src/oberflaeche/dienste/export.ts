/**
 * Export der offenen Seite: die Datei herunterladen (Befehle "Exportieren als Markdown" für Markdown, "Exportieren als
 * Text" für wörtlichen Text als .txt bzw. mit seiner Endung), eigenständiges HTML (Bilder eingebettet, ruhiges
 * Druck-CSS, helles Schema), PDF über den eigenen Satz (Exportdialog, pdf/ablauf.ts), Bilder der Seiten als PNG
 * (derselbe Dialog) und Drucken über die Druckansicht (druck/druckansicht.ts) und den Druckdialog. Dazu das
 * Herunterladen einer gespeicherten Datei (Liste "Im Browser" der Startseite) und ein Ordner oder der ganze Bereich als
 * ZIP (Dialog `dialoge/OrdnerZip.svelte`).
 */
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { dokumente } from '../../kern/dokument.svelte';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { anwenden } from '../../themen/darstellung';
import { T } from '../../texte/huelle';
import { druckansichtAktiv, seiteDrucken } from '../druck/druckansicht';
import { dateiName, dokumentArt, ENDUNG_JE_ART, type DokumentArt } from '../../kern/pfade';
import { dialogOeffnen } from '../zustand/dialoge.svelte';
import { melden } from '../zustand/meldungen.svelte';
import { sitzung } from '../zustand/sitzung.svelte';
import { exportDateiname, exportTitelDerSeite, seiteUnbenannt } from './exportname';
import { aktuellerText, quelltextUebernehmen } from './text';

export function herunterladen(name: string, inhalt: Blob): void {
  const url = URL.createObjectURL(inhalt);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  melden(T.meldung.exportiert(name), 'erfolg');
}


const MEDIENTYP = { markdown: 'text/markdown;charset=utf-8', text: 'text/plain;charset=utf-8', handschrift: 'image/svg+xml;charset=utf-8' } as const;

/** Lädt eine gespeicherte Datei Byte für Byte herunter, mit dem Medientyp nach ihrer Endung. */
export function gespeicherteDateiHerunterladen(name: string, daten: Blob): void {
  herunterladen(name, new Blob([daten], { type: MEDIENTYP[dokumentArt(name)] }));
}

/** Lädt die offene Seite als Datei herunter, Zeichen für Zeichen wie gespeichert (wörtlicher Text samt BOM und Zeilenenden). */
export function dateiHerunterladen(): void {
  const dok = dokumente.zustand.aktuell;
  if (!dok) return;
  herunterladen(downloadName(dok.pfad, dok.art), new Blob([aktuellerText()], { type: MEDIENTYP[dok.art] }));
}

/** Gespeicherter Dateiname; ohne Ort oder bei einer neuen, unbenannten Seite der Name aus dem Export. */
function downloadName(pfad: string | undefined, art: DokumentArt): string {
  if (pfad && !(art === 'markdown' && seiteUnbenannt())) return dateiName(pfad);
  return `${exportDateiname()}${ENDUNG_JE_ART[art]}`;
}

/** HTML-Export braucht die gerenderte Bearbeitungsansicht (nicht bei sehr großen Dateien). */
export function htmlExportMoeglich(): boolean {
  return !!sitzung.editor && !dokumente.zustand.aktuell?.nurQuelltext;
}

function alsDatenUrl(blob: Blob): Promise<string> {
  return new Promise((ok, fehler) => {
    const leser = new FileReader();
    leser.onload = () => ok(String(leser.result));
    leser.onerror = () => fehler(leser.error);
    leser.readAsDataURL(blob);
  });
}

async function bilderEinbetten(wurzel: HTMLElement): Promise<void> {
  const bilder = [...wurzel.querySelectorAll('img')].filter((img) => img.src && !img.src.startsWith('data:'));
  await Promise.all(
    bilder.map(async (img) => {
      try {
        const antwort = await fetch(img.src);
        if (antwort.ok) img.src = await alsDatenUrl(await antwort.blob());
      } catch {
        /* fremde Adresse ohne Freigabe: Bild bleibt als Link */
      }
      img.removeAttribute('srcset');
    }),
  );
}

/** Bedienelemente und Bearbeitungsspuren aus dem geklonten Inhalt entfernen. */
function aufraeumen(wurzel: HTMLElement): void {
  wurzel.querySelectorAll('button, .kt-nicht-drucken, [data-drag-handle], .drag-handle, .ProseMirror-gapcursor').forEach((el) => el.remove());
  for (const el of [wurzel, ...wurzel.querySelectorAll<HTMLElement>('[contenteditable]')]) el.removeAttribute('contenteditable');
  wurzel.querySelectorAll('[draggable]').forEach((el) => el.removeAttribute('draggable'));
  wurzel.classList.remove('ProseMirror-focused');
  // Eingeklapptes steht im Export offen da: ohne Knöpfe ließe es sich dort nicht mehr öffnen.
  wurzel.querySelectorAll('.kt-eingeklappt, .kt-zugeklappt').forEach((el) => el.classList.remove('kt-eingeklappt', 'kt-zugeklappt'));
  wurzel.querySelectorAll('.kt-aufklapper').forEach((el) => el.classList.add('kt-offen'));
}

/** Stilregeln der laufenden Seite (ohne Schriftdateien, die außerhalb nicht erreichbar sind). */
function seitenStile(): string {
  const regeln: string[] = [];
  for (const blatt of document.styleSheets) {
    try {
      for (const regel of blatt.cssRules) if (!(regel instanceof CSSFontFaceRule)) regeln.push(regel.cssText);
    } catch {
      /* fremdes Stilblatt ohne Lesezugriff */
    }
  }
  return regeln.join('\n');
}

/** Farbwerte des hellen Schemas als :root-Variablen, damit der Export immer ruhig und druckbar ist. */
function helleVariablen(): string {
  const probe = document.createElement('div');
  anwenden({ ...einstellungen, farbschema: 'hell' }, false, probe);
  return `:root{${probe.style.cssText}}`;
}

const EXPORT_STIL = `
html,body{height:auto;margin:0;background:var(--kt-flaeche-inhalt);color:var(--kt-text)}
body{font-family:var(--kt-schrift-text);line-height:var(--kt-zeilenhoehe-text)}
.kt-export{max-width:var(--kt-textbreite);margin:0 auto;padding:var(--kt-inhalt-oben) var(--kt-abstand-5) var(--kt-abstand-6)}
.kt-export-titel{font-size:2.5rem;font-weight:700;line-height:1.2;margin:0 0 1.5rem}
.kt-export img{max-width:100%;height:auto}
@media print{.kt-export{padding:0;max-width:none}@page{margin:18mm 16mm}}
`;

function htmlDokument(titel: string, inhalt: string): string {
  const sicher = titel.replace(/[<>&"]/g, (z) => `&#${z.charCodeAt(0)};`);
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${sicher}</title>
<style>${helleVariablen()}
${seitenStile()}
${EXPORT_STIL}</style>
</head>
<body>
<article class="kt-export">
<h1 class="kt-export-titel">${sicher}</h1>
${inhalt}
</article>
</body>
</html>
`;
}

export async function htmlExportieren(): Promise<void> {
  const editor = sitzung.editor;
  if (!editor) return;
  try {
    quelltextUebernehmen();
    const klon = editor.tiptap.view.dom.cloneNode(true) as HTMLElement;
    aufraeumen(klon);
    await bilderEinbetten(klon);
    herunterladen(`${exportDateiname()}.html`, new Blob([htmlDokument(exportTitelDerSeite(), klon.outerHTML)], { type: 'text/html;charset=utf-8' }));
  } catch {
    melden(T.meldung.exportFehler, 'fehler');
  }
}

export function drucken(): void {
  void seiteDrucken();
}

/** Öffnet den Exportdialog: Seitenbild wählen, PDF erstellen, Vorschau, Herunterladen oder Teilen. */
export function pdfExportieren(): void {
  if (dokumente.zustand.aktuell) dialogOeffnen({ art: 'pdf', dateityp: 'pdf' });
}

/** Derselbe Dialog für Bilder der Seiten: jede Seite des PDF ein PNG, mehrere als ZIP. */
export function pngExportieren(): void {
  if (dokumente.zustand.aktuell) dialogOeffnen({ art: 'pdf', dateityp: 'png' });
}

/** Lässt sich hier ein Ordner als ZIP exportieren? Nur in einem Bereich mit Ordnern (nicht bei einer einzelnen Datei). */
export function zipExportMoeglich(): boolean {
  return !!arbeitsbereich.zustand.bereich?.faehigkeiten.ordner;
}

/** Ordner als ZIP: ein Knoten mit Unterseiten oder, ohne `id`, der ganze Bereich. */
export function ordnerZipExportieren(id: string | null = null): void {
  if (zipExportMoeglich()) dialogOeffnen({ art: 'zip', id });
}

/**
 * Druckt jemand über das Menü des Browsers statt über "Drucken", gibt es keine Druckansicht: dann wenigstens im hellen
 * Schema, danach wieder das eingestellte. Mit Druckansicht bleibt die App, wie sie ist (sie ist im Druck verborgen).
 */
export function druckFarbenVerfolgen(zurueck: () => void): () => void {
  let umgestellt = false;
  const vorher = () => {
    umgestellt = !druckansichtAktiv();
    if (umgestellt) anwenden({ ...einstellungen, farbschema: 'hell' }, false);
  };
  const nachher = () => {
    if (umgestellt) zurueck();
    umgestellt = false;
  };
  window.addEventListener('beforeprint', vorher);
  window.addEventListener('afterprint', nachher);
  return () => {
    window.removeEventListener('beforeprint', vorher);
    window.removeEventListener('afterprint', nachher);
  };
}
