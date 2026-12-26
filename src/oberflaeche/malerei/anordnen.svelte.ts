/**
 * Bausteine anordnen: ziehen aus dem Vorrat oder zwischen den Leisten, oder antippen und dann mit Tasten
 * verschieben. Ein mitgelieferter Arbeitsplatz bekommt beim ersten Ändern eine eigene Fassung unter derselben Kennung.
 */
import {
  arbeitsplatzFinden, arbeitsplatzKopie, bausteinEntfernen, bausteinSetzen, istMitgeliefert, ZONEN, type Arbeitsplatz, type BausteinId, type Zone,
} from '../../malerei/arbeitsplatz';
import { eigenesWeg, type MalereiWahl } from '../../malerei/wahl';
import { platzName } from './namen';
import { wegMelden } from './weg';

export interface Stelle {
  zone: Zone;
  index: number;
}
/** Ab diesem Weg wird aus dem Antippen ein Ziehen. */
const ZIEHEN_AB = 6;

export class Anordnen {
  ziel = $state.raw<Stelle | null>(null);
  gewaehlt = $state.raw<Stelle | null>(null);
  gezogen = $state.raw<{ id: BausteinId; x: number; y: number } | null>(null);
  /** Hierhin legt ein Tipp im Vorrat den Baustein. */
  zone = $state<Zone>('oben');

  constructor(private readonly wahl: MalereiWahl) {}

  get platz(): Arbeitsplatz {
    return arbeitsplatzFinden(this.wahl.arbeitsplatz, this.wahl.eigenePlaetze);
  }
  /** Weicht der Platz vom mitgelieferten ab? */
  get geaendert(): boolean {
    return istMitgeliefert(this.wahl.arbeitsplatz) && this.wahl.eigenePlaetze.some((a) => a.id === this.wahl.arbeitsplatz);
  }
  get eigener(): boolean {
    return !istMitgeliefert(this.wahl.arbeitsplatz);
  }

  aendern(tun: (a: Arbeitsplatz) => Arbeitsplatz): void {
    const neu = tun($state.snapshot(this.platz) as Arbeitsplatz);
    const i = this.wahl.eigenePlaetze.findIndex((a) => a.id === neu.id);
    if (i >= 0) this.wahl.eigenePlaetze[i] = neu;
    else this.wahl.eigenePlaetze.push(neu);
  }
  waehlen(id: string): void {
    this.wahl.arbeitsplatz = id;
    this.gewaehlt = null;
  }
  verdoppeln(name: string): void {
    const neu = arbeitsplatzKopie($state.snapshot(this.platz) as Arbeitsplatz, name);
    this.wahl.eigenePlaetze.push(neu);
    this.waehlen(neu.id);
  }
  /** Mitgelieferte fallen auf ihren Stand zurück, eigene verschwinden. */
  verwerfen(): void {
    const id = this.wahl.arbeitsplatz, name = platzName(this.platz);
    const zurueck = eigenesWeg(this.wahl, 'eigenePlaetze', id);
    this.waehlen(istMitgeliefert(id) ? id : 'standard');
    wegMelden(name, istMitgeliefert(id), () => { zurueck(); this.waehlen(id); });
  }

  ort(id: BausteinId): Zone | null {
    return ZONEN.find((z) => this.platz.zonen[z].includes(id)) ?? null;
  }
  dazu(id: BausteinId): void {
    this.aendern((a) => bausteinSetzen(a, id, this.zone, a.zonen[this.zone].length));
  }
  entfernen(): void {
    const g = this.gewaehlt;
    if (!g) return;
    this.aendern((a) => bausteinEntfernen(a, g.zone, g.index));
    this.gewaehlt = null;
  }
  /** Den gewählten Baustein in seiner Leiste um eine Stelle rücken. */
  ruecken(um: 1 | -1): void {
    const g = this.gewaehlt;
    const liste = g && this.platz.zonen[g.zone];
    if (!g || !liste || g.index + um < 0 || g.index + um >= liste.length) return;
    this.aendern((a) => bausteinSetzen(a, a.zonen[g.zone][g.index], g.zone, g.index + um + (um > 0 ? 1 : 0), g));
    this.gewaehlt = { zone: g.zone, index: g.index + um };
  }
  inZone(zone: Zone): void {
    const g = this.gewaehlt;
    if (!g || g.zone === zone) return;
    this.aendern((a) => bausteinSetzen(a, a.zonen[g.zone][g.index], zone, a.zonen[zone].length, g));
    this.gewaehlt = { zone, index: this.platz.zonen[zone].length - 1 };
  }

  /** Beginnt das Ziehen; bleibt der Zeiger liegen, zählt es als Antippen. */
  fassen(e: PointerEvent, id: BausteinId, von?: Stelle): void {
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY };
    let zieht = false;
    const bewegt = (z: PointerEvent) => {
      if (z.pointerId !== e.pointerId) return;
      zieht ||= Math.hypot(z.clientX - start.x, z.clientY - start.y) > ZIEHEN_AB;
      if (!zieht) return;
      this.gezogen = { id, x: z.clientX, y: z.clientY };
      this.ziel = this.stelleAn(z.clientX, z.clientY);
    };
    const ende = (z: PointerEvent) => {
      if (z.pointerId !== e.pointerId) return;
      for (const [name, f] of [['pointermove', bewegt], ['pointerup', ende], ['pointercancel', ende]] as const) window.removeEventListener(name, f);
      const ziel = this.ziel;
      this.ziel = null;
      this.gezogen = null;
      if (z.type === 'pointercancel') return;
      if (!zieht) {
        if (von) this.gewaehlt = this.gewaehlt?.zone === von.zone && this.gewaehlt.index === von.index ? null : von;
        else this.dazu(id);
      } else if (ziel) {
        this.gewaehlt = null;
        this.aendern((a) => bausteinSetzen(a, id, ziel.zone, ziel.index, von));
      } else if (von) {
        // Aus allen Leisten herausgezogen heißt entfernt.
        this.gewaehlt = null;
        this.aendern((a) => bausteinEntfernen(a, von.zone, von.index));
      }
    };
    for (const [name, f] of [['pointermove', bewegt], ['pointerup', ende], ['pointercancel', ende]] as const) window.addEventListener(name, f);
  }

  private stelleAn(x: number, y: number): Stelle | null {
    const leiste = document.elementsFromPoint(x, y).find((el): el is HTMLElement => el instanceof HTMLElement && !!el.dataset.zone);
    if (!leiste) return null;
    const zone = leiste.dataset.zone as Zone;
    const stehend = zone === 'links' || zone === 'rechts';
    const teile = [...leiste.querySelectorAll<HTMLElement>('[data-index]')];
    const vor = teile.findIndex((t) => {
      const r = t.getBoundingClientRect();
      // Bricht eine Leiste um, zählt zuerst die Zeile.
      return stehend ? y < r.top + r.height / 2 : y < r.top || (y <= r.bottom && x < r.left + r.width / 2);
    });
    return { zone, index: vor < 0 ? teile.length : vor };
  }
}
