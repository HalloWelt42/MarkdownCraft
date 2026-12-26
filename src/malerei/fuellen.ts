/**
 * Fläche füllen: Von einem Punkt aus läuft die Farbe über alles, was der Startfarbe ähnlich genug ist.
 * Ergebnis ist eine Maske in Graustufen, die leicht unter die Linien greift, damit kein heller Saum bleibt.
 */

/** Abstand zweier Farben 0 bis 1 (vormultipliziert, mit Deckung). */
function abstandZu(p: Uint8Array, start: number): (i: number) => number {
  const [r, g, b, a] = [p[start], p[start + 1], p[start + 2], p[start + 3]];
  return (i) => Math.max(Math.abs(p[i] - r), Math.abs(p[i + 1] - g), Math.abs(p[i + 2] - b), Math.abs(p[i + 3] - a)) / 255;
}

/** Maske (0 oder 255) der zusammenhängenden Fläche um x, y; `ueberall` nimmt alle ähnlichen Pixel des Blatts. */
export function flaecheFinden(p: Uint8Array, breite: number, hoehe: number, x: number, y: number, schwelle: number, ueberall = false): Uint8Array {
  const maske = new Uint8Array(breite * hoehe);
  const [sx, sy] = [Math.floor(x), Math.floor(y)];
  if (sx < 0 || sy < 0 || sx >= breite || sy >= hoehe) return maske;
  const abstand = abstandZu(p, (sy * breite + sx) * 4);
  const drin = (i: number) => abstand(i * 4) <= schwelle;
  if (ueberall) {
    for (let i = 0; i < maske.length; i++) if (drin(i)) maske[i] = 255;
    return maske;
  }
  // Zeilenweise fluten: ganze Läufe füllen und darüber und darunter neue Anfänge merken.
  const stapel = [sy * breite + sx];
  while (stapel.length) {
    const i = stapel.pop() as number;
    if (maske[i]) continue;
    const zeile = Math.floor(i / breite) * breite;
    let von = i;
    let bis = i;
    while (von > zeile && !maske[von - 1] && drin(von - 1)) von--;
    while (bis < zeile + breite - 1 && !maske[bis + 1] && drin(bis + 1)) bis++;
    maske.fill(255, von, bis + 1);
    for (const dy of [-breite, breite]) {
      if (von + dy < 0 || von + dy >= maske.length) continue;
      let lauf = false;
      for (let k = von + dy; k <= bis + dy; k++) {
        const frei = !maske[k] && drin(k);
        if (frei && !lauf) stapel.push(k);
        lauf = frei;
      }
    }
  }
  return maske;
}

/** Vergrößert die Maske um `pixel` und glättet den Rand. */
export function maskeWeiten(maske: Uint8Array, breite: number, hoehe: number, pixel = 1): Uint8Array {
  let jetzt = maske;
  for (let n = 0; n < pixel; n++) {
    const neu = jetzt.slice();
    for (let y = 0; y < hoehe; y++) {
      for (let x = 0; x < breite; x++) {
        const i = y * breite + x;
        if (jetzt[i]) continue;
        if ((x && jetzt[i - 1]) || (x < breite - 1 && jetzt[i + 1]) || (y && jetzt[i - breite]) || (y < hoehe - 1 && jetzt[i + breite])) neu[i] = 255;
      }
    }
    jetzt = neu;
  }
  // Randpixel nach der Zahl ihrer Nachbarn abstufen.
  const glatt = jetzt.slice();
  for (let y = 1; y < hoehe - 1; y++) {
    for (let x = 1; x < breite - 1; x++) {
      const i = y * breite + x;
      const s = jetzt[i - 1] + jetzt[i + 1] + jetzt[i - breite] + jetzt[i + breite];
      if (s !== 0 && s !== 1020) glatt[i] = (jetzt[i] * 4 + s) >> 3;
    }
  }
  return glatt;
}
