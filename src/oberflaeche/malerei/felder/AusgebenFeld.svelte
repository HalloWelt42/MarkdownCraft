<!-- Exportieren: erst entsteht die Datei, dann öffnet ein eigener Tipp das Teilen-Menü. -->
<script lang="ts">
  import { jpegMitAufloesung } from '../../../export/jpeg';
  import { mitAufloesung } from '../../../export/png';
  import { arbeitsbereich } from '../../../kern/arbeitsbereich.svelte';
  import { oraSchreiben } from '../../../malerei/format/ora';
  import { istSichtbar } from '../../../malerei/gruppen';
  import { druckDpi } from '../../../malerei/konstruktion/masse';
  import { MODUS_SVG } from '../../../malerei/mischmodi';
  import { svgSchreiben, type SvgEbene } from '../../../malerei/svg/schreiben';
  import { M } from '../../../texte/malerei';
  import { dateiAusgeben, teilen, teilenAngeboten } from '../../dienste/ausgabe';
  import { melden } from '../../zustand/meldungen.svelte';
  import { artVon, bilderIn, datenAdresse, schriftRegeln } from '../mittel';
  import { laengeText } from '../namen';
  import type { Studio } from '../studio.svelte';

  let { studio }: { studio: Studio } = $props();
  const ARTEN = ['png', 'pngOhne', 'jpeg', 'ora', 'svg', 'svgAlles'] as const;
  type Art = (typeof ARTEN)[number];
  let laeuft = $state(false);
  let fertig = $state.raw<File | null>(null);

  /** Nur Konstruktionen haben Linien, die ein SVG tragen kann. */
  const zeichnungen = $derived(studio.bild.ebenen.filter((e) => e.zeichnung?.length && istSichtbar(studio.bild, e)));
  const gemalt = $derived(studio.bild.ebenen.some((e) => !e.zeichnung && istSichtbar(studio.bild, e)));
  const angeboten = $derived(ARTEN.filter((a) => (a === 'svg' ? zeichnungen.length > 0 : a !== 'svgAlles' || (zeichnungen.length > 0 && gemalt))));
  const titel = $derived(arbeitsbereich.knoten(studio.ordner)?.titel ?? M.neuerName);
  /** Zwei Arten mit gleicher Endung heißen verschieden, sonst überschreibt eine die andere. */
  const name = (art: Art, endung: string): string => `${titel}${art === 'pngOhne' || art === 'svgAlles' ? ` ${M.ausgabe.zusatz[art]}` : ''}.${endung}`;

  async function datei(art: Art): Promise<File | null> {
    if (art === 'ora') {
      const d = await studio.ebenenDateien();
      const zip = d && oraSchreiben(studio.bild, d.dateien, d.gesamt, d.klein, M.ebenen.hintergrund);
      return zip && new File([zip as BlobPart], `${titel}.ora`, { type: 'image/openraster' });
    }
    if (art === 'svg' || art === 'svgAlles') return svg(art === 'svgAlles');
    const jpeg = art === 'jpeg';
    const inhalt = await studio.gesamtDatei(jpeg ? 'jpeg' : 'png', art === 'pngOhne');
    if (!inhalt) return null;
    const daten = new Uint8Array(await inhalt.arrayBuffer());
    const dpi = druckDpi(studio.bild.massstab);
    const fertige = dpi ? (jpeg ? jpegMitAufloesung : mitAufloesung)(daten, dpi) : daten;
    return new File([fertige as BlobPart], name(art, jpeg ? 'jpg' : 'png'), { type: inhalt.type });
  }
  /** Mit `alles` kommen gemalte Ebenen als Bild dazwischen und der Hintergrund darunter. */
  async function svg(alles: boolean): Promise<File> {
    const { breite, hoehe, massstab, schriften, hintergrund, hintergrundSichtbar } = studio.bild;
    const pngs = alles || zeichnungen.some((e) => e.maske?.an) ? (await studio.ebenenDateien('eigene'))?.dateien : undefined;
    const ebenen: SvgEbene[] = [];
    for (const e of studio.bild.ebenen) {
      if (!istSichtbar(studio.bild, e) || (!e.zeichnung && !alles)) continue;
      const png = e.zeichnung ? undefined : pngs?.get(e.datei);
      const maske = e.maske?.an ? pngs?.get(e.maske.datei) : undefined;
      const grund = { ...(maske ? { maske: await datenAdresse(maske, 'image/png') } : {}), name: e.name, deckkraft: e.deckkraft, ...(e.modus === 'normal' ? {} : { mischung: e.modus === 'addieren' ? 'plus-lighter' : MODUS_SVG[e.modus] }) };
      if (e.zeichnung) ebenen.push({ ...grund, objekte: e.zeichnung });
      else if (png) ebenen.push({ ...grund, bild: await datenAdresse(png, 'image/png') });
    }
    const objekte = zeichnungen.flatMap((e) => e.zeichnung ?? []);
    const bilder = new Map<string, string>();
    for (const d of bilderIn(objekte)) {
      const daten = await studio.beilageLesen(d);
      if (daten) bilder.set(d, await datenAdresse(daten, artVon(d)));
    }
    const text = svgSchreiben(ebenen, breite, hoehe, {
      text: (px) => laengeText(px, massstab), bild: (d) => bilder.get(d), schriften: await schriftRegeln(objekte, schriften, studio.beilageLesen),
      ...(alles && hintergrundSichtbar ? { hintergrund } : {}), dpi: druckDpi(massstab) ?? undefined,
    });
    return new File([text], name(alles ? 'svgAlles' : 'svg', 'svg'), { type: 'image/svg+xml' });
  }
  async function erstellen(art: Art): Promise<void> {
    laeuft = true;
    fertig = null;
    const f = await datei(art).catch(() => null);
    laeuft = false;
    if (!f) melden(M.ausgabe.fehler, 'fehler');
    else if (teilenAngeboten(f)) fertig = f;
    else await dateiAusgeben(f, M.felder.ausgeben);
  }
</script>

<div class="mal-inhalt">
  {#each angeboten as art (art)}<button type="button" class="kt-knopf" disabled={laeuft} onclick={() => void erstellen(art)}>{M.ausgabe[art]}</button>{/each}
  {#if laeuft}<p class="mal-hinweis" role="status">{M.ausgabe.erstellt}</p>{/if}
  {#if fertig}
    <button type="button" class="kt-knopf primaer" onclick={() => fertig && void teilen(fertig)}><i class="fa-solid fa-arrow-up-from-bracket" aria-hidden="true"></i>{M.ausgabe.teilen}</button>
    <p class="mal-hinweis mal-name">{fertig.name}</p>
  {/if}
</div>
