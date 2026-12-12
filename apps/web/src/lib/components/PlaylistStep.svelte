<script lang="ts">
  import PlaylistPicker from './PlaylistPicker.svelte';
  import PlaylistSkeleton from './PlaylistSkeleton.svelte';
  import type { PlaylistStepData } from '../playlist-types';

  interface Props {
    data: PlaylistStepData;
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
