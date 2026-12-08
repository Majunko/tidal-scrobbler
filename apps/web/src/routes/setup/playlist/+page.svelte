<script lang="ts">
  import { filterByTitle } from '../../../lib/search';
  import { sortPlaylists, type PlaylistSort } from '../../../lib/sort';

  interface Playlist {
    id: string;
    title: string;
    privacy: string;
    lastModifiedAt: string | null;
    numberOfItems: number | null;
  }

  interface Props {
    data: {
      playlists: Playlist[];
      selected: string | null;
      error: string | null;
      change: boolean;
    };
    form: { error?: string } | null;
  }

  let { data, form }: Props = $props();

  let query = $state('');
  let sort = $state<PlaylistSort>('modified');
  // Seed once from the server data: the user toggles it afterwards, so we do
  // not want it to follow prop changes.
  // svelte-ignore state_referenced_locally
  let showList = $state(data.change || !data.selected);

  const selectedPlaylist = $derived(
    data.playlists.find((playlist) => playlist.id === data.selected) ?? null,
  );
  const visible = $derived(sortPlaylists(filterByTitle(data.playlists, query), sort));
  const searching = $derived(query.trim().length > 0);
  const hasCounts = $derived(
    data.playlists.some((playlist) => typeof playlist.numberOfItems === 'number'),
  );
</script>

<svelte:head>
  <title>Choose playlist · tidal-scrobbler</title>
</svelte:head>

<h1 class="text-2xl font-semibold tracking-tight">Choose the playlist to clean</h1>
<p class="mt-2 text-sm text-muted">
  Only tracks you have already listened to (and duplicates) are removed. Nothing else is touched.
</p>

{#if data.error}
  <p class="mt-6 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
    {data.error}
  </p>
{:else if selectedPlaylist && !showList}
  <div class="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-panel p-5">
    <div>
      <p class="text-sm text-muted">Current playlist</p>
      <p class="mt-1 text-lg font-medium">{selectedPlaylist.title}</p>
    </div>

    <div class="flex gap-3">
      <button
        type="button"
        onclick={() => (showList = true)}
        class="rounded-lg border border-accent/40 px-4 py-2 text-sm text-accent transition hover:bg-accent/10"
      >
        Change playlist
      </button>
      <a
        href="/"
        class="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-ink transition hover:opacity-90"
      >
        Done
      </a>
    </div>
  </div>
{:else}
  <div class="mt-6 flex flex-col gap-3 sm:flex-row">
    <label class="block flex-1">
      <span class="sr-only">Search playlists</span>
      <input
        type="search"
        bind:value={query}
        placeholder="Search playlists…"
        autocomplete="off"
        class="w-full rounded-lg border border-line bg-panel px-3 py-2 text-slate-100 outline-none focus:border-accent"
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
        {/if}
      </select>
    </label>
  </div>

  {#if searching}
    <p class="mt-2 text-xs text-muted" aria-live="polite">
      {visible.length} of {data.playlists.length} playlist(s)
    </p>
  {/if}

  <form method="POST" class="mt-6 space-y-4">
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
            checked={data.selected === playlist.id}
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
          {searching
            ? 'No playlist matches that search.'
            : 'No playlists found in this account.'}
        </p>
      {/each}
    </fieldset>

    {#if form?.error}
      <p class="text-sm text-red-400" role="alert">{form.error}</p>
    {/if}

    <div class="flex gap-3">
      <button
        type="submit"
        class="rounded-lg bg-accent px-4 py-2 font-medium text-ink transition hover:opacity-90"
      >
        Save playlist
      </button>

      {#if selectedPlaylist}
        <button
          type="button"
          onclick={() => (showList = false)}
          class="rounded-lg border border-line px-4 py-2 text-sm text-muted transition hover:text-slate-200"
        >
          Cancel
        </button>
      {/if}
    </div>
  </form>
{/if}
