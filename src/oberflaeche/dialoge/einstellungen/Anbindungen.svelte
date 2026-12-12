<!--
  Tab "Anbindungen" der Einstellungen: je Anbindung des Sync-Dienstes eine Einrichtungskarte, darunter der
  Zugang für andere Programme. Ohne
  Sync-Dienst (Fassung ohne Heimnetz) nur ein ruhiger Hinweis. In der App steht davor die Karte "Cloud" (Verbinden
  mit einem Code, darunter Adressen und Zertifikat); die Anbindungen folgen erst, wenn die App verbunden ist. Im
  Browser bringt die Auslieferung die Adresse mit und der Proxy meldet an.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { anbindungen } from '../../../kern/anbindungen.svelte';
  import { ANBINDUNG_TEXTE as T } from '../../../texte/kern';
  import { ermittleUmgebung } from '../../../ablage/index';
  import CloudKarte from '../../tauri/CloudKarte.svelte';
  import { zugang } from '../../tauri/zugang.svelte';
  import AnbindungKarte from './AnbindungKarte.svelte';
  import ZugangKarte from './ZugangKarte.svelte';

  onMount(() => void anbindungen.auffrischen());
  const getrennt = $derived(anbindungen.dienst === 'getrennt');
  const app = ermittleUmgebung() === 'tauri';
  // In der App erst, wenn sie mit der Cloud verbunden ist; vorher gibt der Sync-Dienst nichts heraus.
  const sichtbar = $derived(!app || !!zugang.stand?.konto);
</script>

{#if app}<CloudKarte />{/if}
{#if sichtbar}
  {#if anbindungen.dienst === 'fehlt'}
    <p class="hinweis"><i class="fa-solid fa-house-signal" aria-hidden="true"></i><span>{T.ohneDienst}</span></p>
  {:else if anbindungen.dienst === 'unbekannt'}
    <p class="hinweis"><i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i><span>{T.laedt}</span></p>
  {:else}
    <p class="einleitung">{T.einleitung}</p>
    {#each anbindungen.liste as a (a.id)}
      <AnbindungKarte anbindung={a} {getrennt} prueft={anbindungen.prueft.includes(a.id)} onpruefen={() => void anbindungen.pruefen(a.id)} />
    {:else}
      <p class="hinweis">{getrennt ? T.dienstGetrennt : T.keine}</p>
    {/each}
    <ZugangKarte />
  {/if}
{/if}

<style>
  .hinweis {
    display: flex;
    align-items: baseline;
    gap: var(--kt-abstand-2);
    margin: 0;
    padding: var(--kt-abstand-3) 0;
    color: var(--kt-text-gedimmt);
  }
  .hinweis i { color: var(--kt-symbol); }
  .einleitung { margin: 0 0 var(--kt-abstand-1); color: var(--kt-text-gedimmt); font-size: 0.85rem; }
</style>
