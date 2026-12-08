<script lang="ts">
  import { filterByTitle } from '../../../lib/search';

  interface Playlist {
    id: string;
    title: string;
    privacy: string;
  }

  interface Props {
    data: { playlists: Playlist[]; selected: string | null; error: string | null };
    form: { error?: string } | null;
  }

  let { data, form }: Props = $props();

  let query = $state('');
  const visible = $derived(filterByTitle(data.playlists, query));
  const searching = $derived(query.trim().length > 0);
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
{:else}
  <div class="mt-6">
    <label class="block">
      <span class="sr-only">Search playlists</span>
      <input
        type="search"
        bind:value={query}
        placeholder="Search playlists…"
        autocomplete="off"
        class="w-full rounded-lg border border-line bg-panel px-3 py-2 text-slate-100 outline-none focus:border-accent"
      />
    </label>
    {#if searching}
      <p class="mt-2 text-xs text-muted" aria-live="polite">
        {visible.length} of {data.playlists.length} playlist(s)
      </p>
    {/if}
  </div>

  <form method="POST" class="mt-6 space-y-4">
    <fieldset class="space-y-2">
      {#each visible as playlist (playlist.id)}
        <label class="flex cursor-pointer items-center gap-3 rounded-lg border border-line bg-panel px-4 py-3">
          <input
            type="radio"
            name="playlistId"
            value={playlist.id}
            checked={data.selected === playlist.id}
            required
          />
          <span class="flex-1">{playlist.title}</span>
          <span class="text-xs text-muted">{playlist.privacy}</span>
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

    <button
      type="submit"
      class="rounded-lg bg-accent px-4 py-2 font-medium text-ink transition hover:opacity-90"
    >
      Save playlist
    </button>
  </form>
{/if}
