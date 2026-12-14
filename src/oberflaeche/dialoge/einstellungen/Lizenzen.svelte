<!--
  Lizenzen der ausgelieferten Bausteine, im Tab Info der Einstellungen: je Gruppe
  (App-Oberfläche, PDF-Satz im Browser, Desktop-App nur in der Desktop-App, Sync-Dienst) eine aufklappbare Liste mit
  Suche, je Baustein Name, Fassung und Lizenz, aufgeklappt die Lizenz- und Hinweistexte. Bausteine unter Lizenzen, die
  den Quelltext verlangen, nennen, wo genau diese Fassung liegt. Die Listen werden geladen, wenn die Ansicht aufgeht;
  Einträge und Texte entstehen erst beim Aufklappen (die Listen haben hunderte Bausteine).
-->
<script lang="ts">
  import { GRUPPEN, bausteineFiltern, listeLaden, type Baustein, type Gruppe, type Lizenzliste } from '../../../lizenzen/bausteine';
  import { AUSGABE } from '$ausgabe';
  import { ermittleUmgebung } from '../../../kern/umgebung';
  import { T } from '../../../texte/huelle';
  import { tastatur } from '../../../kern/tastaturart';

  type Stand = { art: 'laedt' } | { art: 'fehler' } | { art: 'da'; liste: Lizenzliste };

  // Die App für den Rechner nur in ihr, den Sync-Dienst nur in einer Ausgabe mit ihm (Basic liefert ihn nicht).
  const gruppen = GRUPPEN.filter((g) => (g !== 'desktop' || ermittleUmgebung() === 'tauri') && (g !== 'dienst' || AUSGABE.faehigkeiten.syncDienst));
  let staende = $state<Record<Gruppe, Stand>>({ oberflaeche: { art: 'laedt' }, satzkern: { art: 'laedt' }, desktop: { art: 'laedt' }, dienst: { art: 'laedt' } });
  let offen = $state<Record<string, boolean>>({});
  let suchen = $state<Record<string, string>>({});

  for (const g of gruppen) {
    listeLaden(g).then(
      (liste) => (staende[g] = { art: 'da', liste }),
      () => (staende[g] = { art: 'fehler' }),
    );
  }

  const schluessel = (g: Gruppe, b: Baustein) => `${g}|${b.name}|${b.fassung}|${b.lizenz}|${b.enthaltenIn ?? ''}`;
  const kurz = (adresse: string) => adresse.replace(/^https?:\/\/(www\.)?/, '');
</script>

{#snippet bausteinZeile(g: Gruppe, liste: Lizenzliste, b: Baustein)}
  {@const k = schluessel(g, b)}
  <li>
    <details ontoggle={(e) => (offen[k] = e.currentTarget.open)}>
      <summary>
        <span class="name">{b.name} {b.fassung}</span>
        <span class="kt-gedimmt">{b.lizenz}{#if b.enthaltenIn}{' · '}{T.einstellungen.lizenzEnthaltenIn(b.enthaltenIn)}{/if}</span>
        {#if b.quelltext}<span class="kt-gedimmt quelle"><i class="fa-solid fa-code" aria-hidden="true"></i> {kurz(b.quelltext)}</span>{/if}
      </summary>
      {#if offen[k]}
        {#if b.quelltext}
          <p class="quelltext">
            <a href={b.quelltext} target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-code" aria-hidden="true"></i> {T.einstellungen.lizenzQuelltext}</a>
          </p>
        {/if}
        {#each b.texte as t (t)}<pre>{liste.texte[t]}</pre>{/each}
      {/if}
    </details>
  </li>
{/snippet}

<section class="lizenzen" aria-label={T.einstellungen.lizenzen}>
  <p class="kt-gedimmt">{T.einstellungen.lizenzenText}</p>
  {#each gruppen as g (g)}
    {@const stand = staende[g]}
    <details class="gruppe" ontoggle={(e) => (offen[g] = e.currentTarget.open)}>
      <summary>
        <span class="name">{T.einstellungen.lizenzGruppen[g]}</span>
        {#if stand.art === 'da'}
          <span class="kt-gedimmt">{T.einstellungen.lizenzAnzahl(stand.liste.bausteine.length)}</span>
        {:else if stand.art === 'laedt'}
          <span class="kt-gedimmt"><i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i> {T.einstellungen.lizenzenLaedt}</span>
        {/if}
      </summary>
      {#if offen[g]}
        {#if stand.art === 'fehler'}
          <p class="fehler">{T.einstellungen.lizenzenFehler}</p>
        {:else if stand.art === 'da'}
          {@const treffer = bausteineFiltern(stand.liste, suchen[g] ?? '')}
          <p class="kt-gedimmt herkunft">{stand.liste.herkunft}</p>
          <input
            use:tastatur={'suche'}
            class="kt-eingabe"
            type="search"
            bind:value={suchen[g]}
            placeholder={T.einstellungen.lizenzSuche}
            aria-label={`${T.einstellungen.lizenzSuche}: ${T.einstellungen.lizenzGruppen[g]}`}
          />
          {#if !treffer.length}<p class="kt-gedimmt herkunft">{T.einstellungen.lizenzKeine}</p>{/if}
          <ul>
            {#each treffer as b (schluessel(g, b))}{@render bausteinZeile(g, stand.liste, b)}{/each}
          </ul>
        {/if}
      {/if}
    </details>
  {/each}
</section>

<style>
  .lizenzen {
    display: flex;
    flex-direction: column;
    gap: var(--kt-abstand-2);
    text-align: left;
    width: 100%;
    min-width: 0;
  }
  .lizenzen p {
    margin: 0;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  summary {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 var(--kt-abstand-2);
    min-height: max(var(--kt-zeile, 2rem), var(--kt-tippziel));
    padding: var(--kt-abstand-1) var(--kt-abstand-2);
    border-radius: 4px;
    cursor: pointer;
  }
  summary:hover {
    background: var(--kt-flaeche-hover);
  }
  summary > span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .name {
    font-weight: 600;
  }
  pre {
    margin: var(--kt-abstand-2) 0;
    padding: var(--kt-abstand-3);
    max-height: 20rem;
    overflow: auto;
    border-radius: 4px;
    background: var(--kt-flaeche-leiste);
    font-size: 0.8rem;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .gruppe input {
    width: 100%;
    margin: var(--kt-abstand-2) 0;
  }
  .herkunft,
  .quelltext {
    padding: var(--kt-abstand-1) var(--kt-abstand-2);
    overflow-wrap: anywhere;
  }
  .quelltext a {
    color: var(--kt-link);
  }
  .fehler {
    color: var(--kt-gefahr);
    padding: var(--kt-abstand-1) var(--kt-abstand-2);
  }
</style>
