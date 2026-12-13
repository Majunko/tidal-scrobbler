<script lang="ts">
  import { enhance } from '$app/forms';
  import { Check, LoaderCircle, Pencil, Save, Search, X } from '@lucide/svelte';
  import { filterByTitle } from '../search';
  import { sortPlaylists, type PlaylistSort } from '../sort';
  import type { PlaylistView } from '../playlist-types';

  interface Props {
    playlists: PlaylistView[];
    selected: string | null;
    /** True when the user arrived from "Change playlist": open the list. */
    change: boolean;
    formError?: string;
  }

  let { playlists, selected, change, formError }: Props = $props();

  let query = $state('');
  let sort = $state<PlaylistSort>('modified');
  let saving = $state(false);

  // Seed once from the server data: the user toggles it afterwards.
  // svelte-ignore state_referenced_locally
  let showList = $state(change || !selected);

  const selectedPlaylist = $derived(playlists.find((playlist) => playlist.id === selected) ?? null);
  const visible = $derived(sortPlaylists(filterByTitle(playlists, query), sort));
  const searching = $derived(query.trim().length > 0);
  const hasCounts = $derived(playlists.some((playlist) => typeof playlist.numberOfItems === 'number'));
</script>

{#if selectedPlaylist && !showList}
  <div
    class="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-panel p-5"
  >
    <div>
      <p class="text-sm text-muted">Current playlist</p>
      <p class="mt-1 text-lg font-medium">{selectedPlaylist.title}</p>
    </div>

    <div class="flex gap-3">
      <button
        type="button"
        onclick={() => (showList = true)}
        class="inline-flex items-center gap-1.5 rounded-lg border border-accent/40 px-4 py-2 text-sm text-accent transition hover:bg-accent/10"
      >
        <Pencil size={14} aria-hidden="true" />
        Change playlist
      </button>
      <a
        href="/"
        class="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-ink transition hover:opacity-90"
      >
        <Check size={14} aria-hidden="true" />
        Done
      </a>
    </div>
  </div>
{:else}
  <div class="mt-6 flex flex-col gap-3 sm:flex-row">
    <label class="relative block flex-1">
      <span class="sr-only">Search playlists</span>
      <Search
        size={15}
        class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
        aria-hidden="true"
      />
      <input
        type="search"
        bind:value={query}
        placeholder="Search playlists…"
        autocomplete="off"
        class="w-full rounded-lg border border-line bg-panel py-2 pl-9 pr-3 text-slate-100 outline-none focus:border-accent"
      />
    </label>

    <label class="block sm:w-56">
      <span class="sr-only">Sort playlists</span>
      <select
        bind:value={sort}
        class="w-full rounded-lg border border-line bg-panel px-3 py-2 text-sm text-slate-100 outline-none focus:border-accent"
      >
        <option value="modified">Recently modified</option>
        <option value="name">Name (A–Z)</option>
        {#if hasCounts}
          <option value="tracks">Most tracks</option>
          <option value="tracks-asc">Fewest tracks</option>
        {/if}
      </select>
    </label>
  </div>

  {#if searching}
    <p class="mt-2 text-xs text-muted" aria-live="polite">
      {visible.length} of {playlists.length} playlist(s)
    </p>
  {/if}

  <form
    method="POST"
    class="mt-6 space-y-4"
    use:enhance={() => {
      saving = true;
      return async ({ update }) => {
        await update();
        saving = false;
      };
    }}
  >
    <fieldset
      class="scroll-thin max-h-80 space-y-2 overflow-y-auto rounded-xl border border-line bg-ink/30 p-2"
    >
      <legend class="sr-only">Playlists</legend>
      {#each visible as playlist (playlist.id)}
        <label
          class="flex cursor-pointer items-center gap-3 rounded-lg border border-line bg-panel px-4 py-3 transition hover:border-line/80 has-[:checked]:border-accent/60 has-[:checked]:bg-accent/5"
        >
          <input
            type="radio"
            name="playlistId"
            value={playlist.id}
            checked={selected === playlist.id}
            required
            class="radio-dot"
          />
          <span class="flex-1">{playlist.title}</span>
          <span class="text-xs text-muted">
            {playlist.privacy}{#if playlist.numberOfItems !== null} · {playlist.numberOfItems} tracks{/if}
          </span>
        </label>
      {:else}
        <p class="text-sm text-muted">
          {searching ? 'No playlist matches that search.' : 'No playlists found in this account.'}
        </p>
      {/each}
    </fieldset>

    {#if formError}
      <p class="text-sm text-red-400" role="alert">{formError}</p>
    {/if}

    <div class="flex gap-3">
      <button
        type="submit"
        disabled={saving}
        class="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 font-medium text-ink transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {#if saving}
          <LoaderCircle size={16} class="animate-spin" aria-hidden="true" />
          Saving…
        {:else}
          <Save size={16} aria-hidden="true" />
          Save playlist
        {/if}
      </button>

      {#if selectedPlaylist}
        <button
          type="button"
          onclick={() => (showList = false)}
          class="inline-flex items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm text-muted transition hover:text-slate-200"
        >
          <X size={14} aria-hidden="true" />
          Cancel
        </button>
      {/if}
    </div>
  </form>
{/if}
