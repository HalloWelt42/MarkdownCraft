/** Brücke Datei <-> Dokument: öffentliche Teile für Editor, Kern und Tests. */
export { MarkdownBruecke, type BrueckenTeile, type ErneuernPruefung, type Schreibplan } from './bruecke';
export { erstelleMarkedKern, type MarkedKern } from './marked';
export { ankerAusText, ankerFuerTexte, AnkerVergabe } from './anker';
export { nurVorspannNeu, VORSPANN_ATTRIBUT, vorspannFinden, vorspannLaenge, type Vorspann } from './vorspann';
export { zerlegeText, mitZeilenende, type Zeilenende } from './textform';
export { absatzMaskieren, dialektMaskieren, dialektMaskierungEinsetzen, ueberschriftMaskieren, type EigeneKodierung } from './maskierung';
export { blockFuge, bloeckeVerbinden, type GeschriebenerBlock } from './blockfolge';
