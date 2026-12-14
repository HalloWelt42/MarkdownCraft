/** Endgültig gescheitertes Speichern meldet sich sofort, einmal je Dokument und Ursache. */
import { describe, expect, it, vi } from 'vitest';
import { SpeicherStoerung } from '../src/oberflaeche/kopf/speicherstoerung';
import type { SpeicherAnzeige } from '../src/oberflaeche/kopf/speicheranzeige';

const fehler = (ursache: string): SpeicherAnzeige => ({ art: 'fehler', text: 'Nicht gespeichert', ursache });
const speichert: SpeicherAnzeige = { art: 'speichert', text: 'Speichert ...' };
const gespeichert: SpeicherAnzeige = { art: 'gespeichert', text: 'Gespeichert 10:00', titel: '' };
const wartet: SpeicherAnzeige = { art: 'wartet', text: 'Wartet auf Netz', titel: '' };

describe('Meldung bei gescheitertem Speichern', () => {
  it('meldet die Ursache sofort, sobald das Speichern endgültig scheitert', () => {
    const s = new SpeicherStoerung();
    expect(s.weiter('a.md', speichert)).toBeNull();
    expect(s.weiter('a.md', fehler('Der Speicher ist voll.'))).toEqual({ art: 'zeigen', text: 'Der Speicher ist voll.' });
  });

  it('jeder neue Versuch mit derselben Ursache bleibt still', () => {
    const s = new SpeicherStoerung();
    s.weiter('a.md', fehler('voll'));
    for (let i = 0; i < 5; i++) {
      expect(s.weiter('a.md', speichert)).toBeNull();
      expect(s.weiter('a.md', fehler('voll'))).toBeNull();
    }
  });

  it('eine andere Ursache meldet sich neu', () => {
    const s = new SpeicherStoerung();
    s.weiter('a.md', fehler('voll'));
    expect(s.weiter('a.md', fehler('zu groß'))).toEqual({ art: 'zeigen', text: 'zu groß' });
  });

  it('nach gelungenem Speichern meldet sich dieselbe Störung wieder', () => {
    const s = new SpeicherStoerung();
    s.weiter('a.md', fehler('voll'));
    expect(s.weiter('a.md', gespeichert)).toEqual({ art: 'schliessen' });
    expect(s.weiter('a.md', gespeichert)).toBeNull();
    expect(s.weiter('a.md', fehler('voll'))).toEqual({ art: 'zeigen', text: 'voll' });
  });

  it('ein anderes Dokument mit derselben Ursache meldet sich neu', () => {
    const s = new SpeicherStoerung();
    s.weiter('a.md', fehler('voll'));
    expect(s.weiter('b.md', fehler('voll'))).toEqual({ art: 'zeigen', text: 'voll' });
  });

  it('vorübergehende Lagen wie ohne Netz bleiben ruhig', () => {
    const s = new SpeicherStoerung();
    expect(s.weiter('a.md', wartet)).toBeNull();
    expect(s.weiter('a.md', null)).toBeNull();
  });
});

describe('Meldung ohne Frist', () => {
  it('bleibt stehen, auch nach Halten und Weiter, bis man sie schließt', async () => {
    vi.useFakeTimers();
    const { melden, meldungen, meldungHalten, meldungWeiter, meldungSchliessen } = await import('../src/oberflaeche/zustand/meldungen.svelte');
    let zu = 0;
    const id = melden('Speichern hat nicht geklappt.', 'fehler', undefined, { bleibt: true, geschlossen: () => zu++ });
    vi.advanceTimersByTime(600_000);
    meldungHalten(id);
    meldungWeiter(id);
    vi.advanceTimersByTime(600_000);
    expect(meldungen.liste.some((m) => m.id === id)).toBe(true);
    meldungSchliessen(id);
    expect(meldungen.liste.some((m) => m.id === id)).toBe(false);
    expect(zu).toBe(1);
    vi.useRealTimers();
  });
});
