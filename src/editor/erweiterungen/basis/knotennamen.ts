/**
 * Namen der Knoten, die mehrere Teile des Basis-Pakets kennen (Gliederung, Klappen, Aufklapper): eine Stelle,
 * damit kein Teil den Namen eines anderen fest einträgt.
 */
export const BASIS_KNOTEN = {
  ueberschrift: 'heading',
  absatz: 'paragraph',
  aufklapper: 'details',
  aufklapperTitel: 'detailsSummary',
  aufklapperInhalt: 'detailsContent',
} as const;
