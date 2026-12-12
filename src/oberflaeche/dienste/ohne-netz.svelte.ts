/**
 * Ohne Netz in der Hülle: Ruhe für den Fassungswechsel (offenes Dokument gespeichert, Eingaben), Anlass
 * Seitenwechsel, Grenze des Medienspiegels an den Service Worker, Meldung nach dem Zusammenführen, wenn Zeilen eines
 * anderen Geräts überschrieben wurden, und die Tasten "Anmelden" und "Neue Version".
 */
import { tick, untrack } from 'svelte';
import { zentralerAnschluss } from '../../ablage/index';
import type { AusgangMeldung } from '../../ablage/zentral-ausgang';
import { dateiName } from '../../kern/pfade';
import { dokumente } from '../../kern/dokument.svelte';
import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
import { nochNirgends } from '../../ablage/sicherung';
import { einstellungen } from '../../kern/einstellungen.svelte';
import { eingabeGemeldet, ruhe, ruhig } from '../../kern/ruhe';
import { fassungAnlass, nachFassungSehen, spiegelGrenzeMelden, vorrat } from '../../vorrat/anschluss.svelte';
import { T } from '../../texte/huelle';
import { melden } from '../zustand/meldungen.svelte';
import { dialogSchliessen } from '../zustand/dialoge.svelte';
import { speicherRegister } from './ablage';

/** Neu laden für die Anmeldung des Proxys (Seitenaufrufe gehen zuerst übers Netz und landen dort). */
export function anmelden(): void {
  if (ruhig({ eingabeEgal: true })) location.reload();
  else melden(T.netz.erstSpeichern, 'info');
}

/** Taste "Neue Version": lädt, sobald nichts Ungespeichertes offen ist. Ein offener Dialog schließt vorher. */
export async function neueVersionLaden(): Promise<void> {
  dialogSchliessen();
  await tick();
  if (!(await fassungAnlass('taste'))) melden(T.netz.erstSpeichern, 'info');
}

/** "App aktualisieren" (Einstellungen, Info): beim Server nach einer neuen Version sehen und sie laden. */
export async function appAktualisieren(): Promise<void> {
  dialogSchliessen();
  await tick();
  if (await nachFassungSehen('taste')) return;
  melden(vorrat.neueVersion ? T.netz.erstSpeichern : T.einstellungen.aktuell, 'info');
}

/** Name des Speichers eines zentralen Bereichs (Kennung `<speicher>:<id>`). */
function speicherName(bereich: string): string {
  const id = bereich.slice(0, bereich.indexOf(':'));
  return speicherRegister.nach(id)?.name ?? id;
}

function ueberlappungMelden(m: AusgangMeldung): void {
  const t = m.ergebnis.art === 'gesendet' ? m.ergebnis.text : undefined;
  if (!t || (!t.ueberlappungen && !t.verdraengt)) return;
  melden(T.netz.ueberlappt(dateiName(m.pfad), Math.max(1, t.ueberlappungen ?? 0), speicherName(m.bereich), t.verdraengt ?? null), 'info');
}

/** Ändert sich der gelesene Wert (nicht beim ersten Lesen), ist das ein Anlass für eine wartende neue Version. */
function beiWechsel(lesen: () => string | undefined): void {
  let vorher: string | undefined | null = null;
  $effect(() => {
    const jetzt = lesen();
    untrack(() => {
      if (vorher !== null && jetzt !== vorher) void fassungAnlass('seitenwechsel');
      vorher = jetzt;
    });
  });
}

/** Einmal beim Start der Hülle; liefert das Abbauen. */
export function ohneNetzAnschliessen(): () => void {
  const abbauen: (() => void)[] = [];
  abbauen.push(
    ruhe.bedingung(() => {
      const d = dokumente.zustand.aktuell;
      return !d || d.zustand === 'gespeichert';
    }),
    // Ein neues Dokument, das noch nirgends liegt, fände ein Neuladen nicht wieder: Von selbst lädt dann nichts, man
    // stünde sonst nach "Neues Dokument" wieder auf der Startseite. Die Taste "Neue Version" lädt trotzdem.
    ruhe.bedingung(() => !nochNirgends(arbeitsbereich.zustand.bereich), { nurVonSelbst: true }),
  );
  // Nur Texteingaben zählen (Editor, Felder); Klicks und Tasten zum Wechseln der Seite sind gerade der Anlass.
  const eingabe = () => eingabeGemeldet();
  for (const art of ['beforeinput', 'input'] as const) {
    window.addEventListener(art, eingabe, true);
    abbauen.push(() => window.removeEventListener(art, eingabe, true));
  }

  // Meldung nach dem Senden, je Anschluss einmal angemeldet.
  let angemeldet: unknown = null;
  const anschlussPruefen = () => {
    const a = zentralerAnschluss();
    if (!a || a === angemeldet) return;
    angemeldet = a;
    abbauen.push(a.ausgang.beiAenderung(ueberlappungMelden));
  };
  abbauen.push(speicherRegister.beiAenderung(anschlussPruefen));
  anschlussPruefen();

  abbauen.push(
    $effect.root(() => {
      // Seitenwechsel ist ein Anlass für eine wartende neue Version (nicht das erste Öffnen), ebenso der Wechsel des
      // Bereichs und der Weg zur Startseite: Dort ist oft keine Seite offen, die Seite ändert sich also nicht.
      beiWechsel(() => dokumente.zustand.aktuell?.pfad);
      beiWechsel(() => arbeitsbereich.zustand.bereich?.id);
      // Grenze des Spiegels, sobald der Worker die Seite führt, und bei jeder Änderung der Einstellung.
      $effect(() => {
        const grenze = einstellungen.ohneNetz.bilderBytes;
        if (vorrat.art === 'bereit') untrack(() => spiegelGrenzeMelden(grenze));
      });
    }),
  );
  return () => {
    for (const a of abbauen.splice(0)) a();
  };
}
