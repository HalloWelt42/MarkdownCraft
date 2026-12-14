<!--
  Wahl der Vorlage zum Abschreiben: Blätter, Stapel und Hefte des Bereichs Handschrift, wie die Übersicht
  sie zeigt. Ohne Handschrift ein kurzer Hinweis, wie eine entsteht.
-->
<script lang="ts">
  import MenueEintrag from '../../editor/menues/MenueEintrag.svelte';
  import type { BereichEintrag } from '../../kern/handschrift';
  import { T } from '../../texte/huelle';
  import Schwebend from '../bausteine/Schwebend.svelte';
  import { ART_SYMBOL } from '../logik/arten';
  import { abschrift, vorlagen, vorlageWaehlen } from '../zustand/abschreiben.svelte';
  import { sichtbarerStapel, sichtbaresHeft } from '../handschrift/dienst';
  import { hefte } from '../handschrift/hefte.svelte';

  const SYMBOL: Record<BereichEintrag['art'], string> = {
    blatt: ART_SYMBOL.handschrift,
    stapel: 'fa-solid fa-layer-group',
    heft: 'fa-solid fa-book',
  };

  const eintraege = $derived(vorlagen());

  function angabe(e: BereichEintrag): string {
    if (e.art === 'blatt') return T.abschreiben.blatt;
    if (e.art === 'stapel') return T.abschreiben.stapel(sichtbarerStapel(e.ordner)?.blaetter.length ?? 0);
    const heft = sichtbaresHeft(e.ordner);
    return T.abschreiben.heft(heft ? hefte.seiten(heft).length : 0);
  }

  function schliessen(): void {
    abschrift.wahlOffen = false;
  }
</script>

<Schwebend anker={abschrift.anker} onschliessen={schliessen} lage="unten-rechts" beschriftung={T.abschreiben.vorlageWaehlen} klasse="vorlagewahl">
  <div class="kt-menue-kopf">{T.abschreiben.vorlageWaehlen}</div>
  {#each eintraege as e (e.id)}
    <MenueEintrag symbol={SYMBOL[e.art]} titel={e.titel} klasse={{ aktiv: abschrift.vorlage?.id === e.id }} onclick={() => vorlageWaehlen(e)}>
      {#snippet unter()}{angabe(e)}{/snippet}
    </MenueEintrag>
  {:else}
    <p class="leer">{T.abschreiben.keineVorlage}</p>
  {/each}
</Schwebend>

<style>
  :global(.vorlagewahl) { max-height: min(28rem, 70vh); overflow-y: auto; width: 16rem; max-width: 100%; }
  .leer { margin: 0; padding: var(--kt-abstand-2) var(--kt-abstand-3); max-width: 18rem; color: var(--kt-text-gedimmt); font-size: 0.9rem; }
</style>
