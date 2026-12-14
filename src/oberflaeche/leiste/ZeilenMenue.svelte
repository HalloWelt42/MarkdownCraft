<!--
  Menü einer Baumzeile: mit Tabs zuerst "In neuem Tab öffnen", dann Unterseite, Handschrift-Notiz darunter (nicht am Telefon), Umbenennen, Duplizieren,
  Verschieben, Favorit, Symbol ändern (am Telefon nicht in der Ansicht Lesen und nicht bei Handschrift, die dort
  nur gelesen wird), Link, bei einem Ordner "Als ZIP exportieren", Papierkorb.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import type { Knoten } from '../../kern/vertrag';
  import { arbeitsbereich } from '../../kern/arbeitsbereich.svelte';
  import { T } from '../../texte/huelle';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import { dialogOeffnen } from '../zustand/dialoge.svelte';
  import { sitzung } from '../zustand/sitzung.svelte';
  import * as aktion from '../dienste/aktionen';
  import { imDateimanagerZeigen, kannImDateimanagerZeigen } from '../dienste/dateimanager';
  import Tasten from '../bausteine/Tasten.svelte';
  import { istHandschriftKnoten } from '../../kern/seitenbaum';
  import { istTelefon } from '../schreibseite/geraet';
  import { symbolDatei } from '../../kern/seitensymbol';
  import { inNeuemTab, tabsAn } from '../dienste/tabs.svelte';
  import { ordnerZipExportieren, zipExportMoeglich } from '../dienste/export';

  interface Props {
    knoten: Knoten;
    anker: HTMLElement | null;
    onschliessen: () => void;
    /** Öffnet die Wahl des Symbols an der Zeile. */
    onsymbol: () => void;
  }

  let { knoten, anker, onschliessen, onsymbol }: Props = $props();

  const faehig = $derived(arbeitsbereich.zustand.bereich?.faehigkeiten);
  const schreiben = $derived(!!faehig?.schreiben);
  const ordner = $derived(schreiben && !!faehig?.ordner);
  const seite = $derived(knoten.art === 'seite');
  const pfad = $derived(aktion.seitenPfadVon(knoten));
  const favorit = $derived(arbeitsbereich.zustand.favoriten.includes(pfad));
  const telefonLesen = $derived(istTelefon() && (sitzung.ansicht === 'lesen' || istHandschriftKnoten(knoten) || !!knoten.heft));
  const symbol = $derived(schreiben && !!symbolDatei(knoten) && !telefonLesen);

  function tun(handlung: () => unknown): void {
    onschliessen();
    void handlung();
  }
</script>

<Schwebend {anker} {onschliessen} lage="unten-links" beschriftung={T.baum.menue}>
  {#if tabsAn() && aktion.oeffnetAlsSeite(knoten)}
    <MenueEintrag symbol="fa-regular fa-window-restore" titel={T.tabs.neuerTab} role="menuitem" onclick={() => tun(() => inNeuemTab(pfad))} />
    <hr class="kt-trenner" />
  {/if}
  <!-- Ein Heft bekommt Seiten nur über seine eigenen Handlungen, keine Unterseiten. -->
  {#if ordner && knoten.art !== 'datei' && !istHandschriftKnoten(knoten) && !knoten.heft}
    <MenueEintrag symbol="fa-solid fa-plus" titel={T.baum.unterseite} role="menuitem" onclick={() => tun(() => aktion.neueSeite(knoten.id))} />
    {#if !istTelefon()}
      <MenueEintrag symbol="fa-solid fa-signature" titel={T.schreibseite.unterNotiz} role="menuitem" onclick={() => tun(() => aktion.neueHandschrift(knoten.id))} />
    {/if}
    <MenueEintrag symbol="fa-solid fa-file-import" titel={T.importieren.hierher} role="menuitem" onclick={() => tun(() => dialogOeffnen({ art: 'importieren', eltern: knoten.id }))} />
  {/if}
  {#if schreiben}
    <MenueEintrag symbol="fa-solid fa-pen" titel={T.baum.umbenennen} role="menuitem" onclick={() => tun(() => (sitzung.umbenennenId = knoten.id))}>
      {#snippet rechts()}<Tasten kuerzel="F2" />{/snippet}
    </MenueEintrag>
  {/if}
  {#if ordner && seite}
    <MenueEintrag symbol="fa-regular fa-copy" titel={T.baum.duplizieren} role="menuitem" onclick={() => tun(() => aktion.duplizieren(knoten.id))} />
  {/if}
  {#if ordner}
    <MenueEintrag symbol="fa-solid fa-right-left" titel={T.baum.verschieben} role="menuitem" onclick={() => tun(() => dialogOeffnen({ art: 'verschieben', id: knoten.id }))} />
  {/if}
  {#if seite}
    <MenueEintrag symbol={favorit ? 'fa-solid fa-star' : 'fa-regular fa-star'} titel={favorit ? T.baum.favoritAus : T.baum.favoritAn} role="menuitem" onclick={() => tun(() => aktion.favoritUmschalten(pfad))} />
  {/if}
  {#if symbol}
    <MenueEintrag symbol="fa-regular fa-face-smile" titel={T.baum.symbol} role="menuitem" onclick={() => tun(onsymbol)} />
  {/if}
  <MenueEintrag symbol="fa-solid fa-link" titel={T.baum.linkKopieren} role="menuitem" onclick={() => tun(() => aktion.linkKopieren(pfad))} />
  {#if knoten.ordner && zipExportMoeglich()}
    <MenueEintrag symbol="fa-solid fa-file-zipper" titel={T.baum.alsZip} role="menuitem" onclick={() => tun(() => ordnerZipExportieren(knoten.id))} />
  {/if}
  {#if kannImDateimanagerZeigen()}
    <MenueEintrag symbol="fa-regular fa-folder-open" titel={T.leiste.imDateimanager} role="menuitem" onclick={() => tun(() => imDateimanagerZeigen(pfad))} />
  {/if}
  {#if schreiben}
    <hr class="kt-trenner" />
    <MenueEintrag klasse="gefahr" symbol="fa-regular fa-trash-can" titel={T.baum.papierkorb} role="menuitem" onclick={() => tun(() => aktion.inPapierkorb(knoten.id))}>
      {#snippet rechts()}<Tasten kuerzel="Delete" />{/snippet}
    </MenueEintrag>
  {/if}
</Schwebend>
