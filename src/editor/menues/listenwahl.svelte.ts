/**
 * Auswahlzustand einer Vorschlagsliste (Slash-Menü, Seitenvorschläge): Einträge, gewählter Eintrag,
 * Pfeiltasten mit Umlauf. Gemeinsam für alle Listen, die der Editor per Tastatur steuert.
 */
export class Listenwahl<E> {
  eintraege: E[] = $state([]);
  gewaehlt = $state(0);
  laedt = $state(false);

  /** `vorwahl` bestimmt den Eintrag, der nach neuer Eingabe gewählt ist (ohne Angabe der erste). */
  constructor(
    private readonly waehlenRueckruf: (eintrag: E) => void,
    private readonly vorwahl: (eintraege: E[]) => number = () => 0,
  ) {}

  setzen(eintraege: E[]): void {
    const warLeer = this.eintraege.length === 0;
    this.eintraege = eintraege;
    if (warLeer || this.gewaehlt >= eintraege.length) this.gewaehlt = this.startIndex();
  }

  zuruecksetzen(): void {
    this.gewaehlt = this.startIndex();
  }

  private startIndex(): number {
    const i = this.vorwahl(this.eintraege);
    return i >= 0 && i < this.eintraege.length ? i : 0;
  }

  weiter(schritt: 1 | -1): void {
    const n = this.eintraege.length;
    if (n === 0) return;
    this.gewaehlt = (this.gewaehlt + schritt + n) % n;
  }

  get aktueller(): E | undefined {
    return this.eintraege[this.gewaehlt];
  }

  waehlen(eintrag: E | undefined = this.aktueller): boolean {
    if (eintrag === undefined) return false;
    this.waehlenRueckruf(eintrag);
    return true;
  }

  /** Tasten für die Liste; `true` heißt: behandelt. */
  taste(ereignis: KeyboardEvent): boolean {
    if (ereignis.key === 'ArrowDown') {
      this.weiter(1);
      return true;
    }
    if (ereignis.key === 'ArrowUp') {
      this.weiter(-1);
      return true;
    }
    if (ereignis.key === 'Enter' || ereignis.key === 'Tab') return this.waehlen();
    return false;
  }
}
