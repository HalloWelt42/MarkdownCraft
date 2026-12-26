/**
 * Erreichbarkeit von PNG und Ordner als ZIP: beide Befehle stehen im Register in der Gruppe Datei und damit
 * im Menü Ablage der App; PNG geht wie PDF nur mit offener Textseite und öffnet den Exportdialog mit Dateityp PNG;
 * ZIP geht nur in einem Bereich mit Ordnern und nimmt ohne Ziel den ganzen Bereich, mit Ziel einen Ordner.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { EntwurfBereich, FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import type { Befehl } from '../src/kern/befehle';
import { dokumente } from '../src/kern/dokument.svelte';
import { netz } from '../src/kern/netz.svelte';
import { huellenBefehle } from '../src/oberflaeche/befehle';
import { ordnerZipExportieren } from '../src/oberflaeche/dienste/export';
import { befehlsPunkte, menueAufbauen, type Untermenue } from '../src/oberflaeche/tauri/menue';
import { dialoge, dialogSchliessen } from '../src/oberflaeche/zustand/dialoge.svelte';
import { T } from '../src/texte/huelle';
import { TAURI_TEXTE } from '../src/texte/tauri';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

const befehlMit = (id: string): Befehl => {
  const b = huellenBefehle().find((x) => x.id === id);
  if (!b) throw new Error(`${id} fehlt`);
  return b;
};
const verfuegbar = (id: string) => befehlMit(id).verfuegbar?.() ?? true;

async function ordnerBereich() {
  const fs = await attrappe({ 'Projekte.md': '# Projekte\n', 'Projekte/Plan.md': '# Plan\n' }).bereit();
  await arbeitsbereich.oeffnen(
    new OrdnerArbeitsbereich({ id: `b-${Math.random()}`, name: 'Notizen', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER, beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe() }),
  );
}

beforeEach(() => {
  netz.online = true;
});

afterEach(() => {
  dialogSchliessen();
  dokumente.zustand.aktuell = null;
  arbeitsbereich.schliessen();
  netz.online = true;
});

describe('Befehle für PNG und Ordner als ZIP', () => {
  it('stehen in der Gruppe Datei mit Titel und Symbol, in der App im Menü Ablage gleich nach dem PDF', () => {
    const befehle = huellenBefehle();
    expect(befehlMit('datei.exportPng')).toMatchObject({ gruppe: 'datei', titel: T.befehle.exportPng, symbol: 'fa-solid fa-file-image' });
    expect(befehlMit('datei.exportZip')).toMatchObject({ gruppe: 'datei', titel: T.befehle.exportZip, symbol: 'fa-solid fa-file-zipper' });
    const leiste = menueAufbauen({ befehle, plattform: 'mac', kuerzel: () => null, zuletzt: [] });
    const ablage = leiste.find((m): m is Untermenue => m.art === 'unter' && m.titel === TAURI_TEXTE.menue.ablage)!;
    const ids = befehlsPunkte(ablage.punkte).map((p) => p.id);
    const pdf = ids.indexOf('datei.exportPdf');
    expect(ids.slice(pdf, pdf + 3)).toEqual(['datei.exportPdf', 'datei.exportPng', 'datei.exportZip']);
    expect(befehlsPunkte(ablage.punkte).find((p) => p.id === 'datei.exportZip')?.titel).toBe('Ordner als ZIP exportieren');
  });

  it('PNG mit offener Textseite oder Handschrift und wenn PDF geht; öffnet den Exportdialog mit Dateityp PNG', async () => {
    expect(verfuegbar('datei.exportPng')).toBe(false);
    dokumente.zustand.aktuell = { pfad: 'Seite.md', titel: 'Seite', text: '# Seite\n', zustand: 'gespeichert', nurQuelltext: false, art: 'markdown' };
    expect(verfuegbar('datei.exportPng')).toBe(true);
    await befehlMit('datei.exportPng').ausfuehren();
    expect(dialoge.offen).toEqual({ art: 'pdf', dateityp: 'png' });
    await befehlMit('datei.exportPdf').ausfuehren();
    expect(dialoge.offen).toEqual({ art: 'pdf', dateityp: 'pdf' });
    // Gegenprobe: ohne Netz und ohne Satz im Gerät gibt es weder PDF noch PNG. Handschrift hat beides.
    netz.online = false;
    expect([verfuegbar('datei.exportPdf'), verfuegbar('datei.exportPng')]).toEqual([false, false]);
    netz.online = true;
    dokumente.zustand.aktuell = { pfad: 'Notiz.handschrift.svg', titel: 'Notiz', text: '', zustand: 'gespeichert', nurQuelltext: false, art: 'handschrift' };
    expect([verfuegbar('datei.exportPdf'), verfuegbar('datei.exportPng')]).toEqual([true, true]);
  });

  it('ZIP nur in einem Bereich mit Ordnern: ohne Ziel der ganze Bereich, mit Ziel der Ordner', async () => {
    expect(verfuegbar('datei.exportZip')).toBe(false);
    await arbeitsbereich.oeffnen(new EntwurfBereich('entwurf-1', 'Neu'));
    expect(verfuegbar('datei.exportZip')).toBe(false);
    ordnerZipExportieren('Projekte.md');
    expect(dialoge.offen).toBeNull();
    await ordnerBereich();
    expect(verfuegbar('datei.exportZip')).toBe(true);
    await befehlMit('datei.exportZip').ausfuehren();
    expect(dialoge.offen).toEqual({ art: 'zip', id: null });
    ordnerZipExportieren('Projekte.md');
    expect(dialoge.offen).toEqual({ art: 'zip', id: 'Projekte.md' });
  });
});
