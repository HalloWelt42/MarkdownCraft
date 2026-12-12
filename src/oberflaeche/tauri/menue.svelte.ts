/**
 * Natives Menü der App: aus `menueAufbauen` (Befehlsregister) mit `@tauri-apps/api/menu` gebaut. Ein Klick ruft
 * `ausfuehren(id)`; ob ein Befehl gerade geht, folgt seinem `verfuegbar()`, und der Haken eines Schalters seinem
 * `an()` (beides reaktiv, ohne Neubau). Neu gebaut wird, wenn sich das Register oder "Zuletzt geöffnet" ändert.
 */
import { CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu, type MenuItemOptions } from '@tauri-apps/api/menu';
import { getVersion } from '@tauri-apps/api/app';
import { alleBefehle, ausfuehren, befehl, beiRegisterAenderung, gueltigesKuerzel, plattform } from '../../kern/befehle';
import type { ZuletztEintrag } from '../../ablage/schnittstelle';
import { befehlsPunkte, menueAufbauen, type MenuePunkt, type Untermenue } from './menue';
import { TAURI_TEXTE as T } from '../../texte/tauri';
import { BEENDEN_MENUEPUNKT } from './beenden';

type Punkt = MenuItem | CheckMenuItem;
type Eintrag = Punkt | Submenu | PredefinedMenuItem;
type Gebaut = { id: string; item: Punkt; an: boolean; haken: boolean | null };

export interface MenueOptionen {
  zuletzt: () => Promise<ZuletztEintrag[]>;
  zuletztOeffnen: (eintrag: Pick<ZuletztEintrag, 'id' | 'seite'>) => void;
}

class NativesMenue {
  /** Befehlspunkte des gebauten Menüs; ihre Verfügbarkeit wird nachgeführt. */
  punkte = $state.raw<Gebaut[]>([]);
  private lauf = 0;
  private version = '';

  constructor(private readonly o: MenueOptionen) {}

  /** Baut das Menü neu; ein späterer Aufruf gewinnt. */
  async bauen(): Promise<void> {
    const lauf = ++this.lauf;
    this.version ||= await getVersion().catch(() => '');
    const zuletzt = await this.o.zuletzt().catch((): ZuletztEintrag[] => []);
    const aufbau = menueAufbauen({ befehle: alleBefehle(), plattform, kuerzel: (b) => gueltigesKuerzel(b.kuerzel), zuletzt });
    const items = new Map<string, Punkt>();
    const menues = await Promise.all(aufbau.map((m) => this.untermenue(m, items)));
    if (lauf !== this.lauf) return;
    const leiste = await Menu.new({ items: menues });
    await leiste.setAsAppMenu();
    if (plattform === 'mac') {
      for (const [i, m] of menues.entries()) {
        if (aufbau[i].rolle === 'fenster') await m.setAsWindowsMenuForNSApp();
        if (aufbau[i].rolle === 'hilfe') await m.setAsHelpMenuForNSApp();
      }
    }
    this.punkte = befehlsPunkte(aufbau).flatMap((p) => {
      const item = items.get(p.id);
      return item ? [{ id: p.id, item, an: verfuegbar(p.id), haken: p.schalter ? angehakt(p.id) : null }] : [];
    });
  }

  private async untermenue(m: Untermenue, items: Map<string, Punkt>): Promise<Submenu> {
    const kinder = await Promise.all(m.punkte.map((p) => this.punkt(p, items)));
    return Submenu.new({ text: m.titel, items: kinder });
  }

  private async punkt(p: MenuePunkt, items: Map<string, Punkt>): Promise<Eintrag> {
    switch (p.art) {
      case 'unter':
        return this.untermenue(p, items);
      case 'trenner':
        return PredefinedMenuItem.new({ item: 'Separator' });
      case 'system':
        return PredefinedMenuItem.new({ item: p.was, text: p.titel });
      case 'ueber':
        return PredefinedMenuItem.new({ item: { About: { name: T.app, version: this.version } }, text: p.titel });
      case 'beenden':
        // Ohne Rückruf: Die Rust-Seite behandelt den Punkt selbst, auch wenn die Oberfläche hängt (`beenden.ts`).
        return MenuItem.new({ id: BEENDEN_MENUEPUNKT, text: p.titel, accelerator: p.beschleuniger });
      case 'leer':
        return MenuItem.new({ text: p.titel, enabled: false });
      case 'zuletzt':
        return MenuItem.new({ id: `zuletzt:${p.id}`, text: p.titel, action: () => this.o.zuletztOeffnen({ id: p.id, seite: p.seite }) });
      case 'befehl': {
        const optionen: MenuItemOptions = {
          id: `befehl:${p.id}`,
          text: p.titel,
          enabled: verfuegbar(p.id),
          action: () => {
            void ausfuehren(p.id);
            // Das System setzt den Haken beim Klick selbst um; er folgt aber allein dem Zustand des Befehls.
            if (p.schalter) void (items.get(p.id) as CheckMenuItem | undefined)?.setChecked(angehakt(p.id)).catch(() => undefined);
          },
        };
        if (p.beschleuniger) optionen.accelerator = p.beschleuniger;
        const item = p.schalter ? await CheckMenuItem.new({ ...optionen, checked: angehakt(p.id) }) : await MenuItem.new(optionen);
        items.set(p.id, item);
        return item;
      }
    }
  }
}

function verfuegbar(id: string): boolean {
  const b = befehl(id);
  return !!b && (!b.verfuegbar || b.verfuegbar());
}

function angehakt(id: string): boolean {
  return !!befehl(id)?.an?.();
}

/**
 * Setzt das Menü und hält es aktuell. `neuBauen` lässt Aufrufer (etwa nach dem Öffnen eines Bereichs) "Zuletzt
 * geöffnet" auffrischen. Liefert das Abmelden.
 */
export function menueStarten(o: MenueOptionen): { neuBauen: () => void; beenden: () => void } {
  const menue = new NativesMenue(o);
  let geplant: ReturnType<typeof setTimeout> | undefined;
  const neuBauen = () => {
    clearTimeout(geplant);
    // Mehrere Änderungen am Register kurz nacheinander (Anmelden der Hülle) ergeben einen Neubau.
    geplant = setTimeout(() => void menue.bauen(), 50);
  };
  const abmelden = beiRegisterAenderung(neuBauen);
  // Je Punkt ein eigener Effekt: Ändert sich der Zustand, fragt nur der betroffene Punkt nach, und nur ein Wechsel geht ans Menü.
  const effekte = $effect.root(() => {
    $effect(() => {
      for (const punkt of menue.punkte) {
        let an = punkt.an;
        $effect(() => {
          const jetzt = verfuegbar(punkt.id);
          if (jetzt === an) return;
          an = jetzt;
          void punkt.item.setEnabled(jetzt).catch(() => undefined);
        });
        const schalter = punkt.item instanceof CheckMenuItem ? punkt.item : null;
        if (!schalter) continue;
        let haken = punkt.haken;
        $effect(() => {
          const jetzt = angehakt(punkt.id);
          if (jetzt === haken) return;
          haken = jetzt;
          void schalter.setChecked(jetzt).catch(() => undefined);
        });
      }
    });
  });
  neuBauen();
  return {
    neuBauen,
    beenden: () => {
      clearTimeout(geplant);
      abmelden();
      effekte();
    },
  };
}
