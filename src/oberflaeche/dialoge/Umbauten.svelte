<!--
  Vorgemerkte Umbauten des offenen Bereichs: je Handlung, was sie ist, wie es um sie steht (wartet auf Netz,
  wird gesendet, braucht eine Entscheidung) und die Tasten der Wahl. Wartende haben "Wiederholen" und, wo es nichts
  kostet, "Verwerfen"; ein Zusammenstoß hat die Lösungen, die die Ablage anbietet.
-->
<script lang="ts">
  import { netz } from '../../kern/netz.svelte';
  import { T } from '../../texte/huelle';
  import Dialog from '../bausteine/Dialog.svelte';
  import { dialogSchliessen } from '../zustand/dialoge.svelte';
  import { beschreibung, umbauStand, waehlen, wahlFolge, wahlTitel, zusammenstossText } from '../dienste/umbauten.svelte';

  const ohneNetz = $derived(netz.zustand !== 'verbunden');
</script>

<Dialog titel={T.umbau.titel} onschliessen={dialogSchliessen}>
  {#if umbauStand.liste.length === 0}
    <p class="text">{T.umbau.leer}</p>
  {:else}
    <p class="text">{ohneNetz ? T.umbau.ohneNetz : T.umbau.mitNetz}</p>
    <ul class="liste">
      {#each umbauStand.liste as u (u.vorgang.id)}
        <li class:frage={!!u.zusammenstoss}>
          <div class="kopf">
            <i class={u.zusammenstoss ? 'fa-solid fa-circle-question' : 'fa-regular fa-clock'} aria-hidden="true"></i>
            <span class="was">{beschreibung(u)}</span>
          </div>
          <p class="stand">{u.zusammenstoss ? zusammenstossText(u) : ohneNetz ? T.speichern.wartet : T.umbau.sendet}</p>
          <div class="wahl">
            {#each u.wahlen as w (w)}
              <button class="kt-knopf" class:primaer={!!u.zusammenstoss && w === u.wahlen[0]} title={wahlFolge(u, w)}
                disabled={umbauStand.waehlt !== null} onclick={() => void waehlen(u, w)}>{wahlTitel(u, w)}</button>
            {/each}
          </div>
        </li>
      {/each}
    </ul>
  {/if}

  {#snippet fuss()}
    <button class="kt-knopf primaer" data-anfang="ja" onclick={dialogSchliessen}>{T.dialog.schliessen}</button>
  {/snippet}
</Dialog>

<style>
  .text { margin: 0 0 var(--kt-abstand-3); color: var(--kt-text-leiste); }
  .liste { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--kt-abstand-2); }
  li {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-1);
    padding: var(--kt-abstand-2) var(--kt-abstand-3);
    border-radius: 4px;
    background: var(--kt-flaeche-code);
  }
  .kopf { display: flex; align-items: baseline; gap: var(--kt-abstand-2); min-width: 0; }
  .kopf i { flex: none; color: var(--kt-platzhalter); }
  .frage .kopf i { color: var(--kt-akzent); }
  .was { font-weight: 600; overflow-wrap: anywhere; }
  .stand { margin: 0; font-size: 0.85rem; color: var(--kt-text-leiste); overflow-wrap: anywhere; }
  .wahl { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--kt-abstand-2); }
</style>
