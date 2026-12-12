/** Namen der Knoten dieser Baugruppe im Schema; einzige Stelle. */
export const KNOTEN = {
  bild: 'bild',
  bildImText: 'bildImText',
  video: 'video',
  audio: 'audio',
  pdf: 'pdf',
  anhang: 'anhang',
  einbettung: 'einbettung',
  status: 'status',
  spalten: 'spalten',
  spalte: 'spalte',
} as const;

export type KnotenName = (typeof KNOTEN)[keyof typeof KNOTEN];
