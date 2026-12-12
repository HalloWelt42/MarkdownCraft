/** Pfeiltasten in Menüs: wandern zwischen den bedienbaren Einträgen mit Umlauf, Pos1/Ende springen. */

export function menueEintraege(wurzel: HTMLElement | null | undefined): HTMLElement[] {
  return [...(wurzel?.querySelectorAll<HTMLElement>('button:not(:disabled), [role="menuitem"]:not([aria-disabled="true"])') ?? [])];
}

/** Behandelt Pfeil hoch/runter, Pos1 und Ende; `true` heißt: behandelt. */
export function menueTaste(e: KeyboardEvent, wurzel: HTMLElement | null | undefined): boolean {
  const liste = menueEintraege(wurzel);
  if (!liste.length) return false;
  const i = liste.indexOf(document.activeElement as HTMLElement);
  let ziel: number | null = null;
  if (e.key === 'ArrowDown') ziel = (i + 1) % liste.length;
  else if (e.key === 'ArrowUp') ziel = (i - 1 + liste.length) % liste.length;
  else if (e.key === 'Home') ziel = 0;
  else if (e.key === 'End') ziel = liste.length - 1;
  if (ziel === null) return false;
  e.preventDefault();
  liste[ziel].focus();
  return true;
}
