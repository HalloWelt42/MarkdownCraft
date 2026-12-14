/** Druck des Kalenders (Fund): Tinte bleibt, Skript fällt weg. */
import { describe, expect, it } from 'vitest';
import { tinteAus } from '../src/oberflaeche/kalender/handlungen';
describe('Kalenderdruck', () => {
  it('behält Tinte und Formen, wirft Skript weg', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><g id="tinte"><path d="M0 0L10 10" stroke="#123"/><script>alert(1)</script></g><g id="formen"><rect x="1" y="1" width="2" height="2" onclick="alert(1)"/></g></svg>';
    const aus = tinteAus(new DOMParser().parseFromString(svg, 'image/svg+xml'));
    expect(aus).toContain('id="tinte"');
    expect(aus).toContain('<path');
    expect(aus).toContain('<rect');
    expect(aus).not.toContain('script');
    expect(aus).not.toContain('onclick');
  });
});
