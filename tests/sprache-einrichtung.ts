/**
 * Die Prüfungen laufen in deutscher Oberfläche: Der Browser der Testumgebung meldet Deutsch, so wie es eine
 * Nutzerin mit deutschem System sähe. Prüfungen für Englisch setzen die Sprache selbst (tests/sprachen.test.ts).
 */
const SPRACHEN = ['de-DE', 'de'];

if (typeof navigator === 'undefined') {
  Object.defineProperty(globalThis, 'navigator', { value: { language: SPRACHEN[0], languages: SPRACHEN }, configurable: true, writable: true });
} else {
  Object.defineProperty(navigator, 'languages', { value: SPRACHEN, configurable: true });
  Object.defineProperty(navigator, 'language', { value: SPRACHEN[0], configurable: true });
}
