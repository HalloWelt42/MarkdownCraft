/**
 * Schriften des PDF-Satzes: dieselben Familien wie in der App, als TTF mit voller Zeichenabdeckung und
 * selbst ausgeliefert (nichts aus dem Netz). Barlow, Merriweather und JetBrains Mono kommen als vollständige TTF
 * aus npm, STIX Two Math gibt es nur als WOFF2 und wird beim Bau entpackt (vite-schriften.ts). Alle unter der
 * SIL Open Font License 1.1; Einbetten und Teilmengen im PDF sind erlaubt.
 */
import type { Schriftart } from '../themen/darstellung';
import barlow400 from '@expo-google-fonts/barlow/400Regular/Barlow_400Regular.ttf?url';
import barlow400k from '@expo-google-fonts/barlow/400Regular_Italic/Barlow_400Regular_Italic.ttf?url';
import barlow600 from '@expo-google-fonts/barlow/600SemiBold/Barlow_600SemiBold.ttf?url';
import barlow600k from '@expo-google-fonts/barlow/600SemiBold_Italic/Barlow_600SemiBold_Italic.ttf?url';
import merri400 from '@expo-google-fonts/merriweather/400Regular/Merriweather_400Regular.ttf?url';
import merri400k from '@expo-google-fonts/merriweather/400Regular_Italic/Merriweather_400Regular_Italic.ttf?url';
import merri600 from '@expo-google-fonts/merriweather/600SemiBold/Merriweather_600SemiBold.ttf?url';
import merri600k from '@expo-google-fonts/merriweather/600SemiBold_Italic/Merriweather_600SemiBold_Italic.ttf?url';
import mono400 from '@expo-google-fonts/jetbrains-mono/400Regular/JetBrainsMono_400Regular.ttf?url';
import mono400k from '@expo-google-fonts/jetbrains-mono/400Regular_Italic/JetBrainsMono_400Regular_Italic.ttf?url';
import mono600 from '@expo-google-fonts/jetbrains-mono/600SemiBold/JetBrainsMono_600SemiBold.ttf?url';
import mono600k from '@expo-google-fonts/jetbrains-mono/600SemiBold_Italic/JetBrainsMono_600SemiBold_Italic.ttf?url';
import stixMathe from '@fontsource/stix-two-math/files/stix-two-math-latin-400-normal.woff2?ttf';

export interface Schriftfamilie {
  /** Familienname, unter dem der Satz die Schrift findet. */
  familie: string;
  /** Adressen der Schnitte (normal, kursiv, halbfett, halbfett kursiv). */
  dateien: string[];
}

const BARLOW: Schriftfamilie = { familie: 'Barlow', dateien: [barlow400, barlow400k, barlow600, barlow600k] };
const MERRIWEATHER: Schriftfamilie = { familie: 'Merriweather', dateien: [merri400, merri400k, merri600, merri600k] };
const JETBRAINS_MONO: Schriftfamilie = { familie: 'JetBrains Mono', dateien: [mono400, mono400k, mono600, mono600k] };

/** Mathematik und Ersatz für Zeichen, die der Textschrift fehlen (Pfeile, Symbole). */
export const MATHE: Schriftfamilie = { familie: 'STIX Two Math', dateien: [stixMathe] };

/** Textschrift je Einstellung "Schrift" der App; Code immer in JetBrains Mono. */
export const TEXTSCHRIFT: Record<Schriftart, Schriftfamilie> = { sans: BARLOW, serif: MERRIWEATHER, mono: JETBRAINS_MONO };
export const CODESCHRIFT = JETBRAINS_MONO;

const ALLE = [BARLOW, MERRIWEATHER, JETBRAINS_MONO, MATHE];

function familie(name: string, ersatz: Schriftfamilie): Schriftfamilie {
  return ALLE.find((f) => f.familie === name) ?? ersatz;
}

/** Schriften eines Satzes nach Rolle, aus den Familiennamen der Gestaltung. */
export function schriftenFuer(namen: { text: string; code: string; ersatz: string }): Record<'text' | 'code' | 'ersatz', Schriftfamilie> {
  return { text: familie(namen.text, BARLOW), code: familie(namen.code, CODESCHRIFT), ersatz: familie(namen.ersatz, MATHE) };
}
