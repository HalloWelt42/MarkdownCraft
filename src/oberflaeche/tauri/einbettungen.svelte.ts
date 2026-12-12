/**
 * Eingebettete Seiten eingerichteter Anbindungen in der App. Die Sicherheitsregeln der Webansicht erlauben Seiten
 * fremder Herkunft nur, wenn die App sie beim Start kennt (`src-tauri/src/einbettungen.rs`). Darum meldet die App
 * nach jeder Abfrage des Sync-Dienstes die Herkünfte der eingerichteten Anbindungen; ist eine neue dabei, bieten die
 * Einstellungen den Neustart an.
 */
import type { EinbettungsStand } from '../../ablage/tauri';
import type { Ergebnis } from '../../ablage/schnittstelle';
import type { AnbindungZustand, DienstZustand } from '../../kern/anbindungen.svelte';

export interface EinbettungsQuelle {
  readonly dienst: DienstZustand;
  readonly liste: AnbindungZustand[];
}

export interface EinbettungsMelder {
  einbettungenMelden(herkuenfte: string[]): Promise<Ergebnis<EinbettungsStand>>;
}

/** Stand für die Einstellungen. */
export const einbettungen = $state({ neustartNoetig: false });

/**
 * Herkünfte (`schema://rechner[:port]`) der eingerichteten Anbindungen mit http- oder https-Adresse, sortiert. Dienste
 * außerhalb des Heimnetzes (`extern`, etwa die Kachelquelle) spricht nur der Sync-Dienst an; sie werden nie eingebettet.
 */
export function einbettHerkuenfte(liste: readonly AnbindungZustand[]): string[] {
  const herkuenfte = new Set<string>();
  for (const a of liste) {
    if (!a.eingerichtet || !a.adresse || a.extern) continue;
    try {
      const adresse = new URL(a.adresse);
      if (adresse.protocol === 'https:' || adresse.protocol === 'http:') herkuenfte.add(adresse.origin);
    } catch {
      /* keine vollständige Adresse: nichts einzubetten */
    }
  }
  return [...herkuenfte].sort();
}

/**
 * Meldet die Herkünfte, sobald der Sync-Dienst verbunden ist und sich die Liste ändert (getrennt bleibt die zuletzt
 * gemeldete Liste stehen). Liefert das Abmelden.
 */
export function einbettungenBeobachten(melder: EinbettungsMelder, quelle: EinbettungsQuelle): () => void {
  let gemeldet: string | null = null;
  return $effect.root(() => {
    $effect(() => {
      if (quelle.dienst !== 'verbunden') return;
      const herkuenfte = einbettHerkuenfte(quelle.liste);
      const schluessel = herkuenfte.join(' ');
      if (schluessel === gemeldet) return;
      gemeldet = schluessel;
      void melder.einbettungenMelden(herkuenfte).then((r) => {
        if (r.ok) einbettungen.neustartNoetig = r.wert.neustartNoetig;
      });
    });
  });
}
