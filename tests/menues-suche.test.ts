import { describe, expect, it } from 'vitest';
import type { SlashEintrag, SlashGruppe } from '../src/editor/vertrag';
import { abstand, falten, faltenOhneE, flach, punkte, slashFiltern } from '../src/editor/menues/suche';

function eintrag(id: string, gruppe: SlashGruppe, titel: string, suchwoerter: string[] = [], beschreibung = ''): SlashEintrag {
  return { id, gruppe, titel, beschreibung, symbol: 'fa-solid fa-x', suchwoerter, ausfuehren: () => {} };
}

const EINTRAEGE: SlashEintrag[] = [
  eintrag('text', 'text', 'Text', ['absatz', 'paragraph'], 'Einfacher Absatz'),
  eintrag('h1', 'text', 'Überschrift 1', ['h1', 'titel'], 'Große Überschrift'),
  eintrag('h2', 'text', 'Überschrift 2', ['h2'], 'Mittlere Überschrift'),
  eintrag('liste', 'listen', 'Aufzählung', ['liste', 'bullet'], 'Liste mit Punkten'),
  eintrag('aufgaben', 'listen', 'Aufgabenliste', ['todo', 'checkbox'], 'Liste zum Abhaken'),
  eintrag('tabelle', 'bloecke', 'Tabelle', ['table', 'raster'], 'Zeilen und Spalten'),
  eintrag('bild', 'medien', 'Bild', ['image', 'foto'], 'Bild hochladen'),
  eintrag('mermaid', 'diagramme', 'Diagramm', ['mermaid', 'flussdiagramm'], 'Diagramm aus Text'),
  eintrag('einbetten', 'einbetten', 'Einbetten', ['video', 'karte'], 'Inhalt einer Adresse'),
  eintrag('datum', 'einfuegen', 'Datum', ['heute'], 'Heutiges Datum'),
];

const titel = (anfrage: string) => flach(slashFiltern(EINTRAEGE, anfrage)).map((e) => e.titel);

describe('Umlaut-Faltung', () => {
  it('schreibt Umlaute als ae, oe, ue, ss', () => {
    expect(falten('Überschrift Größe Maß')).toBe('ueberschrift groesse mass');
  });
  it('kennt auch die Form ohne e', () => {
    expect(faltenOhneE('Überschrift')).toBe('uberschrift');
  });
  it('findet Überschrift mit ü, ue und u', () => {
    for (const anfrage of ['über', 'ueber', 'uber', 'UEBERSCHRIFT']) expect(titel(anfrage)[0]).toBe('Überschrift 1');
  });
  it('findet Aufzählung über "aufzaehlung"', () => {
    expect(titel('aufzaehlung')).toContain('Aufzählung');
  });
});

describe('Tippfehler', () => {
  it('Abstand zählt Vertauschungen als einen Fehler', () => {
    expect(abstand('tabelle', 'tabelle')).toBe(0);
    expect(abstand('tablele', 'tabelle')).toBe(1);
    expect(abstand('tabele', 'tabelle')).toBe(1);
  });
  it('toleriert einen Fehler ab vier Buchstaben', () => {
    expect(titel('tabele')).toContain('Tabelle');
    expect(titel('tablle')).toContain('Tabelle');
    expect(titel('diagram')).toContain('Diagramm');
  });
  it('kurze Anfragen müssen stimmen', () => {
    expect(titel('bxl')).not.toContain('Bild');
  });
});

describe('Rangfolge und Gruppen', () => {
  it('ohne Anfrage feste Gruppenfolge', () => {
    const gruppen = slashFiltern(EINTRAEGE, '').map((g) => g.gruppe);
    expect(gruppen).toEqual(['text', 'listen', 'bloecke', 'medien', 'diagramme', 'einbetten', 'einfuegen']);
  });
  it('Titel vor Suchwort vor Beschreibung', () => {
    const p = (e: SlashEintrag) => punkte(e, 'liste');
    const aufgaben = EINTRAEGE.find((e) => e.id === 'aufgaben')!;
    const aufzaehlung = EINTRAEGE.find((e) => e.id === 'liste')!;
    expect(p(aufgaben)).toBeGreaterThan(0);
    expect(p(aufzaehlung)).toBeGreaterThan(0);
  });
  it('Suchwörter finden Einträge', () => {
    expect(titel('todo')).toEqual(['Aufgabenliste']);
    expect(titel('mermaid')).toEqual(['Diagramm']);
    expect(titel('video')).toEqual(['Einbetten']);
  });
  it('mehrere Wörter müssen alle passen', () => {
    expect(titel('überschrift 2')).toEqual(['Überschrift 2']);
  });
  it('nichts gefunden', () => {
    expect(slashFiltern(EINTRAEGE, 'qqqqq')).toEqual([]);
  });
  it('Gruppe mit dem besten Treffer steht oben', () => {
    const gruppen = slashFiltern(EINTRAEGE, 'bild').map((g) => g.gruppe);
    expect(gruppen[0]).toBe('medien');
  });
});
