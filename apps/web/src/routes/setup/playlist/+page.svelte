<script lang="ts">
  import PlaylistPicker from '../../../lib/components/PlaylistPicker.svelte';
  import PlaylistSkeleton from '../../../lib/components/PlaylistSkeleton.svelte';
  import type { PlaylistView } from '../../../lib/playlist-types';

  interface PlaylistResult {
    playlists: PlaylistView[];
    error: string | null;
  }

  interface Props {
    data: {
      selected: string | null;
      change: boolean;
      playlists: Promise<PlaylistResult>;
    };
    form: { error?: string } | null;
  }

  let { data, form }: Props = $props();
</script>

<svelte:head>
  <title>Choose playlist · tidal-scrobbler</title>
</svelte:head>

<h1 class="text-2xl font-semibold tracking-tight">Choose the playlist to clean</h1>
<p class="mt-2 text-sm text-muted">
  Only tracks you have already listened to (and duplicates) are removed. Nothing else is touched.
</p>

{#await data.playlists}
  <PlaylistSkeleton />
{:then result}
  {#if result.error}
    <p class="mt-6 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
      {result.error}
    </p>
  {:else}
    <PlaylistPicker
      playlists={result.playlists}
      selected={data.selected}
      change={data.change}
      formError={form?.error}
    />
  {/if}
{/await}
