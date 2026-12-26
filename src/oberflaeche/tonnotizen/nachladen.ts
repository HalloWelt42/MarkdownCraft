/** Ruft, sobald das Ende einer rollenden Liste fast zu sehen ist (Nachladen statt Blättern). */
export function amEnde(marke: HTMLElement, rueckruf: () => void): { destroy(): void } {
  if (typeof IntersectionObserver === 'undefined') return { destroy: () => undefined };
  const beobachter = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && rueckruf(), { rootMargin: '400px' });
  beobachter.observe(marke);
  return { destroy: () => beobachter.disconnect() };
}
