/**
 * Brücke der Desktop-App ohne Tauri: Menü aus dem Befehlsregister, Kürzel als Beschleuniger, Fenstertitel und
 * Öffnen von außen (Übergaben, Ablegen aufs Fenster).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { Befehl, BefehlsGruppe } from '../src/kern/befehle';
import { befehlsPunkte, beschleuniger, menueAufbauen, type MenuePunkt, type Untermenue } from '../src/oberflaeche/tauri/menue';
import { fensterTitel } from '../src/oberflaeche/tauri/titel';
import { uebergabeAnmelden, type UebergabeAblage, type ZiehenAnzeige } from '../src/oberflaeche/tauri/uebergabe';
import type { AbgelegterEintrag } from '../src/ablage/tauri';
import type { Arbeitsbereich } from '../src/ablage/schnittstelle';
import { TAURI_TEXTE } from '../src/texte/tauri';

const b = (id: string, gruppe: BefehlsGruppe, kuerzel?: string): Befehl => ({ id, titel: id, gruppe, kuerzel: kuerzel ? { alle: kuerzel } : undefined, ausfuehren: () => undefined });

const REGISTER: Befehl[] = [
  b('navigation.palette', 'navigation', 'Mod+K'),
  b('datei.neueSeite', 'datei', 'Mod+N'),
  b('datei.speichern', 'datei', 'Mod+S'),
  b('datei.drucken', 'datei', 'Mod+P'),
  b('datei.ordnerOeffnen', 'datei'),
  b('datei.dateiOeffnen', 'datei', 'Mod+O'),
  b('datei.bereichSchliessen', 'datei'),
  b('bearbeiten.suchen', 'bearbeiten', 'Mod+F'),
  b('bearbeiten.allesMarkieren', 'bearbeiten', 'Mod+A'),
  b('ansicht.leiste', 'ansicht', 'Mod+Shift+B'),
  b('ansicht.schriftGroesser', 'ansicht', 'Mod+='),
  b('ansicht.schriftKleiner', 'ansicht', 'Mod+-'),
  b('ansicht.schriftStandard', 'ansicht', 'Mod+0'),
  b('ansicht.einstellungen', 'ansicht', 'Mod+,'),
  b('ansicht.schema.hell', 'ansicht'),
  b('ansicht.schema.dunkel', 'ansicht'),
  b('ansicht.schema.system', 'ansicht'),
  b('ansicht.dichte.dicht', 'ansicht'),
  b('ansicht.breite.voll', 'ansicht'),
  b('ansicht.neuesFeature', 'ansicht'),
  b('hilfe.oeffnen', 'hilfe', 'F1'),
  b('hilfe.fragezeichen', 'hilfe', '?'),
];

function menue(plattform: 'mac' | 'andere', zuletzt = [{ id: 'z1', name: 'Notizen', art: 'tauri' as const, zuletzt: 1, seite: 'Idee.md' }]) {
  return menueAufbauen({ befehle: REGISTER, plattform, kuerzel: (x) => x.kuerzel?.alle ?? null, zuletzt });
}

function finde(punkte: MenuePunkt[], titel: string): Untermenue {
  const m = punkte.find((p): p is Untermenue => p.art === 'unter' && p.titel === titel);
  if (!m) throw new Error(`Menü ${titel} fehlt`);
  return m;
}

const ids = (punkte: MenuePunkt[]) => befehlsPunkte(punkte).map((p) => p.id);

describe('Menü aus dem Befehlsregister', () => {
  it('wandelt Kürzel in Beschleuniger und lässt Tasten ohne Zusatz weg', () => {
    expect(beschleuniger('Mod+Shift+K')).toBe('CmdOrCtrl+Shift+K');
    expect(beschleuniger('Mod+=')).toBe('CmdOrCtrl+=');
    expect(beschleuniger('Mod+-')).toBe('CmdOrCtrl+-');
    expect(beschleuniger('Mod+,')).toBe('CmdOrCtrl+,');
    expect(beschleuniger('Mod+[')).toBe('CmdOrCtrl+[');
    expect(beschleuniger('Mod+Alt+ArrowUp')).toBe('CmdOrCtrl+Alt+Up');
    expect(beschleuniger('F2')).toBe('F2');
    expect(beschleuniger('?')).toBeNull();
    expect(beschleuniger('k')).toBeNull();
    expect(beschleuniger('Mod+Shift+?')).toBeNull();
    expect(beschleuniger('Hyper+K')).toBeNull();
  });

  it('ordnet jeden Befehl genau einmal ein, auch neue ohne eigenen Platz', () => {
    const leiste = menue('mac');
    const alle = ids(leiste);
    expect(new Set(alle).size).toBe(alle.length);
    expect(alle.sort()).toEqual(REGISTER.map((x) => x.id).sort());
    expect(ids(finde(leiste, TAURI_TEXTE.menue.ansicht).punkte)).toContain('ansicht.neuesFeature');
  });

  it('Mac: App-Menü mit Über, Einstellungen und Beenden; Hauptmenüs in fester Reihenfolge', () => {
    const leiste = menue('mac');
    expect(leiste.map((m) => m.titel)).toEqual(['MarkdownCraft', 'Ablage', 'Bearbeiten', 'Ansicht', 'Gehe zu', 'Fenster', 'Hilfe']);
    const app = leiste[0].punkte;
    expect(app[0]).toEqual({ art: 'ueber', titel: TAURI_TEXTE.menue.ueber });
    expect(ids(app)).toEqual(['ansicht.einstellungen']);
    // Eigener Punkt statt des Systems: Der beendet unter macOS, ohne dass die App vorher sichert.
    expect(app.at(-1)).toEqual({ art: 'beenden', titel: TAURI_TEXTE.menue.beenden, beschleuniger: 'CmdOrCtrl+Q' });
    expect(finde(leiste, 'Fenster').rolle).toBe('fenster');
    expect(finde(leiste, 'Hilfe').rolle).toBe('hilfe');
  });

  it('Ablage: Neu, Öffnen mit "Zuletzt geöffnet", dann der Rest; Trenner nur zwischen Abschnitten', () => {
    const ablage = finde(menue('mac'), 'Ablage').punkte;
    expect(ids(ablage)).toEqual(['datei.neueSeite', 'datei.dateiOeffnen', 'datei.ordnerOeffnen', 'datei.speichern', 'datei.drucken', 'datei.bereichSchliessen']);
    const zuletzt = finde(ablage, TAURI_TEXTE.menue.zuletzt);
    expect(zuletzt.punkte).toEqual([{ art: 'zuletzt', id: 'z1', titel: 'Notizen', seite: 'Idee.md' }]);
    expect(ablage[0].art).not.toBe('trenner');
    expect(ablage.at(-1)?.art).not.toBe('trenner');
    expect(ablage.some((p, i) => p.art === 'trenner' && ablage[i + 1]?.art === 'trenner')).toBe(false);
    expect(befehlsPunkte(ablage).find((p) => p.id === 'datei.dateiOeffnen')?.titel).toBe(TAURI_TEXTE.menueTitel['datei.dateiOeffnen']);
    const leer = finde(finde(menue('mac', []), 'Ablage').punkte, TAURI_TEXTE.menue.zuletzt);
    expect(leer.punkte).toEqual([{ art: 'leer', titel: TAURI_TEXTE.menue.zuletztLeer }]);
  });

  it('Ansicht enthält Darstellung (Farbschema mit System zuerst) und Schriftgröße', () => {
    const ansicht = finde(menue('mac'), 'Ansicht').punkte;
    const darstellung = finde(ansicht, TAURI_TEXTE.menue.darstellung);
    expect(ids(finde(darstellung.punkte, TAURI_TEXTE.menue.farbschema).punkte)).toEqual(['ansicht.schema.system', 'ansicht.schema.hell', 'ansicht.schema.dunkel']);
    expect(ids(ansicht)).toEqual(expect.arrayContaining(['ansicht.schriftGroesser', 'ansicht.schriftKleiner', 'ansicht.schriftStandard']));
  });

  it('Mac zeigt Kürzel, nie doppelt und nie auf Systemtasten; andere Systeme ohne Kürzel', () => {
    const punkte = befehlsPunkte(menue('mac'));
    const taste = (id: string) => punkte.find((p) => p.id === id)?.beschleuniger;
    expect(taste('datei.speichern')).toBe('CmdOrCtrl+S');
    expect(taste('ansicht.einstellungen')).toBe('CmdOrCtrl+,');
    expect(taste('hilfe.oeffnen')).toBe('F1');
    expect(taste('hilfe.fragezeichen')).toBeUndefined();
    expect(taste('bearbeiten.allesMarkieren')).toBeUndefined();
    const tasten = punkte.map((p) => p.beschleuniger).filter(Boolean);
    expect(new Set(tasten).size).toBe(tasten.length);
    expect(befehlsPunkte(menue('andere')).every((p) => !p.beschleuniger)).toBe(true);
  });

  it('Windows und Linux: Einstellungen und Beenden in der Ablage, Über in der Hilfe', () => {
    const leiste = menue('andere');
    expect(leiste.map((m) => m.titel)).toEqual(['Ablage', 'Bearbeiten', 'Ansicht', 'Gehe zu', 'Fenster', 'Hilfe']);
    const ablage = finde(leiste, 'Ablage').punkte;
    expect(ids(ablage)).toContain('ansicht.einstellungen');
    expect(ablage.at(-1)).toEqual({ art: 'beenden', titel: TAURI_TEXTE.menue.beenden });
    expect(finde(leiste, 'Hilfe').punkte.at(-1)).toMatchObject({ art: 'ueber' });
  });
});

describe('Fenstertitel', () => {
  const ordner = { name: 'Notizen', faehigkeiten: { ordner: true } };
  it('zeigt Dateiname, Seite und Bereich oder den Namen der App', () => {
    expect(fensterTitel('MarkdownCraft', null, undefined)).toBe('MarkdownCraft');
    expect(fensterTitel('MarkdownCraft', ordner, 'Idee')).toBe('Idee - Notizen');
    expect(fensterTitel('MarkdownCraft', ordner, undefined)).toBe('Notizen');
    expect(fensterTitel('MarkdownCraft', { name: 'Brief.txt', einzeldatei: 'Brief.txt', faehigkeiten: { ordner: false } }, 'Brief')).toBe('Brief.txt');
    expect(fensterTitel('MarkdownCraft', { name: 'Neues Dokument', faehigkeiten: { ordner: false } }, 'Ohne Titel')).toBe('Ohne Titel');
  });
});

describe('Öffnen von außen', () => {
  const bereich = (id: string) => ({ id, name: id }) as unknown as Arbeitsbereich;

  /** Ein Eintrag, wie ihn die Webansicht beim Ablegen zeigt: Datei mit Namen, Ordner an der Art des Eintrags. */
  type Abgelegt = { name: string; ordner?: boolean };

  /** Zieh-Ereignis mit Übergabe wie in WKWebView (jsdom kennt DataTransfer nicht). */
  function ziehEreignis(art: string, eintraege: Abgelegt[] | null, ziel: EventTarget) {
    const dateien = (eintraege ?? []).map((e) => new File(['x'], e.name));
    const daten = eintraege
      ? {
          types: ['Files'],
          files: dateien,
          items: (eintraege ?? []).map((e, i) => ({ kind: 'file', getAsFile: () => dateien[i], webkitGetAsEntry: () => ({ isDirectory: !!e.ordner }) })),
          dropEffect: 'none',
        }
      : { types: ['text/plain'], files: [], items: [], dropEffect: 'none' };
    const e = new Event(art, { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'dataTransfer', { value: daten });
    ziel.dispatchEvent(e);
    return { e, daten };
  }

  function aufbau(o: { uebergaben?: string[]; abgelegt?: AbgelegterEintrag[]; zug?: 'ordner' | 'dokument' | null } = {}) {
    let uebergabe: (() => void) | null = null;
    let wartend = o.uebergaben ?? [];
    const namenGefragt: string[][] = [];
    const ablage: UebergabeAblage = {
      uebergabenAbholen: vi.fn(async () => {
        const liste = wartend;
        wartend = [];
        return liste;
      }),
      beiUebergabe: async (r) => ((uebergabe = r), () => (uebergabe = null)),
      wiederOeffnen: async (id) => ({ ok: true, wert: bereich(id) }),
      abgelegtOeffnen: async (nr) => (nr === 9 ? { ok: false, fehler: { art: 'nicht_gefunden' } } : { ok: true, wert: bereich(`abgelegt-${nr}`) }),
      ziehenAnsehen: async () => o.zug ?? null,
      ablegenUebernehmen: async (namen) => (namenGefragt.push(namen), o.abgelegt ?? []),
    };
    const geoeffnet: string[] = [];
    const meldungen: string[] = [];
    const anzeigen: (ZiehenAnzeige | null)[] = [];
    const fenster = document.createElement('div');
    document.body.append(fenster);
    const editor = fenster.appendChild(document.createElement('div'));
    editor.className = 'ProseMirror';
    editor.setAttribute('contenteditable', 'true');
    const absatz = editor.appendChild(document.createElement('p'));
    const leiste = fenster.appendChild(document.createElement('nav'));
    // Der Editor nimmt Bilder selbst (wie die Erweiterung für Dateien im Browser).
    editor.addEventListener('drop', (e) => {
      const d = (e as DragEvent).dataTransfer;
      if (d?.files.length && [...d.files].every((f) => f.name.endsWith('.png'))) e.preventDefault();
    });
    const abmelden = uebergabeAnmelden({
      ablage,
      oeffnen: async (b) => (geoeffnet.push(Array.isArray(b) ? `kopie:${b.map((d) => d.name).join(',')}` : b.id), true),
      melden: (text) => meldungen.push(text),
      fehlerText: (f) => `Fehler ${f.art}`,
      anzeigen: (a) => anzeigen.push(a),
      fenster: fenster as unknown as Window,
    });
    return {
      geoeffnet, meldungen, anzeigen, namenGefragt, absatz, leiste,
      abmelden: () => (abmelden(), fenster.remove()),
      uebergabe: (ids: string[]) => ((wartend = ids), uebergabe?.()),
    };
  }

  const fertig = () => new Promise((r) => setTimeout(r, 0));

  it('holt beim Start Wartendes ab und öffnet die jüngste Übergabe', async () => {
    const a = aufbau({ uebergaben: ['alt', 'neu'] });
    await fertig();
    expect(a.geoeffnet).toEqual(['neu']);
    a.uebergabe(['spaeter']);
    await fertig();
    expect(a.geoeffnet).toEqual(['neu', 'spaeter']);
    a.abmelden();
  });

  it('Ordner und Dokumente öffnen an ihrem Ort, auch über dem Editor, der Editor sieht sie nie', async () => {
    const a = aufbau({ zug: 'dokument', abgelegt: [{ nr: 0, name: 'bild.png', art: 'datei' }, { nr: 1, name: 'Brief.txt', art: 'dokument' }] });
    ziehEreignis('dragenter', [{ name: 'bild.png' }, { name: 'Brief.txt' }], a.absatz);
    await fertig();
    expect(a.anzeigen).toEqual(['dokument']);
    let imEditor = 0;
    a.absatz.closest('.ProseMirror')!.addEventListener('drop', () => imEditor++);
    const { e } = ziehEreignis('drop', [{ name: 'bild.png' }, { name: 'Brief.txt' }], a.absatz);
    await fertig();
    expect(e.defaultPrevented).toBe(true);
    expect(imEditor).toBe(0);
    expect(a.anzeigen.at(-1)).toBeNull();
    expect(a.namenGefragt).toEqual([['bild.png', 'Brief.txt']]);
    expect(a.geoeffnet).toEqual(['abgelegt-1']);
    expect(a.meldungen).toEqual([TAURI_TEXTE.ablegen.nurErstes(2)]);
    a.abmelden();
  });

  it('der Hinweis folgt dem Zug über das ganze Fenster, nicht jedem Element', async () => {
    const a = aufbau({ zug: 'ordner' });
    ziehEreignis('dragenter', [{ name: 'Projekte', ordner: true }], a.leiste);
    ziehEreignis('dragenter', [{ name: 'Projekte', ordner: true }], a.absatz);
    ziehEreignis('dragleave', [{ name: 'Projekte', ordner: true }], a.leiste);
    await fertig();
    expect(a.anzeigen).toEqual(['ordner']);
    ziehEreignis('dragleave', [{ name: 'Projekte', ordner: true }], a.absatz);
    expect(a.anzeigen).toEqual(['ordner', null]);
    a.abmelden();
  });

  it('Bilder nimmt der Editor selbst; daneben abgelegt gibt es einen Hinweis, und nichts verlässt die Seite', async () => {
    const a = aufbau();
    const imEditor = ziehEreignis('drop', [{ name: 'bild.png' }], a.absatz);
    expect(imEditor.e.defaultPrevented).toBe(true);
    expect(a.meldungen).toEqual([]);
    const ueber = ziehEreignis('dragover', [{ name: 'bild.png' }], a.leiste);
    expect(ueber.e.defaultPrevented).toBe(true);
    expect(ueber.daten.dropEffect).toBe('copy');
    const daneben = ziehEreignis('drop', [{ name: 'bild.png' }], a.leiste);
    expect(daneben.e.defaultPrevented).toBe(true);
    expect(a.meldungen).toEqual([TAURI_TEXTE.ablegen.nichtOeffenbar]);
    ziehEreignis('drop', [{ name: 'film.mp4' }], a.absatz);
    expect(a.meldungen.at(-1)).toBe(TAURI_TEXTE.ablegen.keineSeite);
    // Ein Link neben dem Editor: kein Ablegen, sonst öffnete die Webansicht ihn selbst.
    const link = ziehEreignis('dragover', null, a.leiste);
    expect(link.e.defaultPrevented && link.daten.dropEffect).toBe('none');
    expect(ziehEreignis('drop', null, a.leiste).e.defaultPrevented).toBe(true);
    // Im Editor bleibt ein Text-Zug seine Sache (Verschieben, Einfügen).
    expect(ziehEreignis('dragover', null, a.absatz).e.defaultPrevented).toBe(false);
    expect(ziehEreignis('drop', null, a.absatz).e.defaultPrevented).toBe(false);
    expect(a.namenGefragt).toEqual([]);
    a.abmelden();
  });

  it('ohne Pfad aus der Ziehablage öffnet ein Dokument als Kopie, Fehler kommen verständlich', async () => {
    const a = aufbau({ abgelegt: [] });
    ziehEreignis('drop', [{ name: 'Brief.md' }], a.leiste);
    await fertig();
    expect(a.geoeffnet).toEqual(['kopie:Brief.md']);
    ziehEreignis('drop', [{ name: 'Projekte', ordner: true }], a.leiste);
    await fertig();
    expect(a.meldungen).toEqual([TAURI_TEXTE.ablegen.ordnerOhnePfad]);
    a.abmelden();
    const b = aufbau({ abgelegt: [{ nr: 9, name: 'Weg', art: 'ordner' }] });
    ziehEreignis('drop', [{ name: 'Weg', ordner: true }], b.leiste);
    await fertig();
    expect(b.meldungen).toEqual(['Fehler nicht_gefunden']);
    b.abmelden();
  });

  it('die App hat den Ablege-Empfänger von Tauri aus, sonst bekäme die Webansicht kein Ziehen', () => {
    const konfiguration = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf-8')) as { app: { windows: { label: string; dragDropEnabled?: boolean }[] } };
    expect(konfiguration.app.windows.find((f) => f.label === 'main')?.dragDropEnabled).toBe(false);
    const rust = readFileSync('src-tauri/src/lib.rs', 'utf-8');
    expect(rust).not.toMatch(/WindowEvent::DragDrop/);
  });
});
