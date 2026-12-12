/**
 * Kürzung der Breadcrumbs: Bei mehr als `hoechstens` Gliedern bleiben das erste und die letzten stehen
 * (zusammen höchstens `hoechstens - 1`), die mittleren wandern in ein Auswahlmenü. Bei `hoechstens` 0 bleibt nur das
 * letzte Glied, ohne Auswahlmenü (engster Kopf).
 */

export type Glied<T> = { art: 'glied'; wert: T } | { art: 'verborgen'; werte: T[] };

export function kuerzen<T>(glieder: T[], hoechstens = 3): Glied<T>[] {
  if (hoechstens <= 0) return glieder.slice(-1).map((wert) => ({ art: 'glied', wert }));
  const grenze = Math.max(1, hoechstens);
  if (glieder.length <= grenze) return glieder.map((wert) => ({ art: 'glied', wert }));
  if (grenze === 1) {
    return [
      { art: 'verborgen', werte: glieder.slice(0, -1) },
      { art: 'glied', wert: glieder[glieder.length - 1] },
    ];
  }
  const hinten = Math.max(1, grenze - 2);
  return [
    { art: 'glied', wert: glieder[0] },
    { art: 'verborgen', werte: glieder.slice(1, glieder.length - hinten) },
    ...glieder.slice(glieder.length - hinten).map((wert): Glied<T> => ({ art: 'glied', wert })),
  ];
}
