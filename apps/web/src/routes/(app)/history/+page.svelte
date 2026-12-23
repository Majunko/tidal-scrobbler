<script lang="ts">
  import {
    ArrowDown,
    ArrowUp,
    ArrowUpDown,
    CircleAlert,
    History,
    LoaderCircle,
    RefreshCw,
    Search,
    X,
  } from '@lucide/svelte';
  import LocalTime from '../../../lib/components/LocalTime.svelte';
  import {
    buildHistoryIndex,
    filterHistoryIndex,
    loadHistory,
    readHistoryRefreshedAt,
    sortHistoryTracks,
    type HistorySortKey,
    type IndexedHistoryTrack,
    type SortDirection,
  } from '../../../lib/history';

  const PAGE_SIZE = 100;

  let entries = $state<IndexedHistoryTrack[] | null>(null);
  let updatedAt = $state<string | null>(null);
  let localRefreshedAt = $state<string | null>(null);
  let loading = $state(true);
  let refreshing = $state(false);
  let error = $state<string | null>(null);
  let query = $state('');
  let sortKey = $state<HistorySortKey>('date');
  let sortDir = $state<SortDirection>('desc');
  let visibleCount = $state(PAGE_SIZE);

  const load = async (force = false): Promise<void> => {
    if (force) refreshing = true;
    else loading = true;
    error = null;
    try {
      const payload = await loadHistory(force);
      entries = buildHistoryIndex(payload.tracks);
      updatedAt = payload.updatedAt;
      localRefreshedAt = readHistoryRefreshedAt();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'Could not load the track history.';
    } finally {
      loading = false;
      refreshing = false;
    }
  };

  $effect(() => {
    void load();
  });

  const toggleSort = (key: HistorySortKey): void => {
    if (sortKey === key) {
      sortDir = sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      sortKey = key;
      sortDir = key === 'date' ? 'desc' : 'asc';
    }
    visibleCount = PAGE_SIZE;
  };

  const ariaSort = (key: HistorySortKey): 'ascending' | 'descending' | undefined => {
    if (sortKey !== key) return undefined;
    return sortDir === 'asc' ? 'ascending' : 'descending';
  };

  const total = $derived(entries?.length ?? 0);
  const filtered = $derived(entries ? filterHistoryIndex(entries, query) : []);
  const sorted = $derived(sortHistoryTracks(filtered, sortKey, sortDir));
  const visible = $derived(sorted.slice(0, visibleCount));
  const remaining = $derived(Math.max(0, sorted.length - visible.length));
  const searching = $derived(query.trim().length > 0);
</script>

{#snippet sortIcon(column: HistorySortKey)}
  {#if sortKey === column}
    {#if sortDir === 'asc'}
      <ArrowUp size={12} aria-hidden="true" />
    {:else}
      <ArrowDown size={12} aria-hidden="true" />
    {/if}
  {:else}
    <ArrowUpDown size={12} class="opacity-40" aria-hidden="true" />
  {/if}
{/snippet}

<svelte:head>
  <title>Tracks history · tidal-scrobbler</title>
</svelte:head>

<h1 class="text-2xl font-semibold tracking-tight">Tracks history</h1>
<p class="mt-2 max-w-3xl text-sm text-muted">
  Every track you have listened to. The full history is downloaded once and searched in your
  browser; the date and time are the first registered listen, shown in your local time.
</p>

<div class="mt-6 flex flex-wrap items-center gap-3">
  <label class="relative min-w-0 flex-1">
    <span class="sr-only">Search tracks by title, artist or album</span>
    <Search
      size={16}
      class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
      aria-hidden="true"
    />
    <input
      type="search"
      bind:value={query}
      oninput={() => (visibleCount = PAGE_SIZE)}
      placeholder="Search by title, artist or album…"
      autocomplete="off"
      spellcheck="false"
      class="w-full rounded-lg border border-line bg-panel py-2 pr-3 pl-9 text-sm text-slate-100 outline-none placeholder:text-muted focus:border-accent"
    />
  </label>
  <button
    type="button"
    onclick={() => load(true)}
    disabled={loading || refreshing}
    class="inline-flex items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm text-muted transition hover:border-accent/40 hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-60"
  >
    {#if refreshing}
      <LoaderCircle size={14} class="animate-spin" aria-hidden="true" />
      Refreshing…
    {:else}
      <RefreshCw size={14} aria-hidden="true" />
      Refresh
    {/if}
  </button>
</div>

{#if error}
  <div
    class="mt-6 flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
  >
    <CircleAlert size={16} class="mt-0.5 shrink-0" aria-hidden="true" />
    <p class="flex-1">{error}</p>
    <button type="button" onclick={() => load()} class="underline">Retry</button>
  </div>
{:else if loading}
  <p class="mt-8 flex items-center gap-2 text-sm text-muted" aria-live="polite">
    <LoaderCircle size={16} class="animate-spin" aria-hidden="true" />
    Downloading your history…
  </p>
{:else if total === 0}
  <div
    class="mt-8 flex items-start gap-3 rounded-xl border border-line bg-panel p-6 text-sm text-muted"
  >
    <History size={18} class="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
    <p>
      No tracks yet. Run <a class="text-accent underline" href="/">Clean playlist</a> to import your
      listening history.
    </p>
  </div>
{:else}
  <div class="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted">
    <p aria-live="polite">
      {#if searching}
        {filtered.length.toLocaleString('en-US')} of {total.toLocaleString('en-US')} track(s) match
      {:else}
        {total.toLocaleString('en-US')} track(s)
      {/if}
    </p>
    {#if updatedAt || localRefreshedAt}
      <p class="flex flex-wrap items-center gap-x-3 gap-y-1">
        {#if updatedAt}
          <span>History last updated <LocalTime iso={updatedAt} zone /></span>
        {/if}
        {#if localRefreshedAt}
          <span>Local copy refreshed <LocalTime iso={localRefreshedAt} zone /></span>
        {/if}
      </p>
    {/if}
  </div>

  {#if filtered.length === 0}
    <div
      class="mt-4 flex items-start gap-3 rounded-xl border border-line bg-panel p-6 text-sm text-muted"
    >
      <X size={18} class="mt-0.5 shrink-0" aria-hidden="true" />
      <p>
        No tracks match “{query.trim()}”.
        <button type="button" onclick={() => (query = '')} class="text-accent underline">
          Clear search
        </button>
      </p>
    </div>
  {:else}
    <div class="mt-3 overflow-x-auto rounded-xl border border-line bg-panel">
      <table class="w-full min-w-[44rem] border-collapse text-sm">
        <thead>
          <tr class="border-b border-line text-left text-xs text-muted">
            <th scope="col" aria-sort={ariaSort('name')} class="px-4 py-2 font-medium">
              <button
                type="button"
                onclick={() => toggleSort('name')}
                class="inline-flex items-center gap-1 rounded transition hover:text-slate-200"
              >
                Title
                {@render sortIcon('name')}
              </button>
            </th>
            <th scope="col" aria-sort={ariaSort('artist')} class="px-3 py-2 font-medium">
              <button
                type="button"
                onclick={() => toggleSort('artist')}
                class="inline-flex items-center gap-1 rounded transition hover:text-slate-200"
              >
                Artist
                {@render sortIcon('artist')}
              </button>
            </th>
            <th scope="col" aria-sort={ariaSort('album')} class="px-3 py-2 font-medium">
              <button
                type="button"
                onclick={() => toggleSort('album')}
                class="inline-flex items-center gap-1 rounded transition hover:text-slate-200"
              >
                Album
                {@render sortIcon('album')}
              </button>
            </th>
            <th scope="col" aria-sort={ariaSort('date')} class="px-3 py-2 font-medium">
              <button
                type="button"
                onclick={() => toggleSort('date')}
                class="inline-flex items-center gap-1 rounded transition hover:text-slate-200"
              >
                First listened
                {@render sortIcon('date')}
              </button>
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-line">
          {#each visible as track (`${track.artist}|${track.name}`)}
            <tr>
              <td class="max-w-80 truncate px-4 py-2.5 font-medium text-slate-100">
                {track.name}
              </td>
              <td class="max-w-64 truncate px-3 py-2.5 text-muted" title={track.artist}>
                {track.artist}
              </td>
              <td class="max-w-56 truncate px-3 py-2.5 text-muted" title={track.album}>
                {track.album || '—'}
              </td>
              <td class="whitespace-nowrap px-3 py-2.5 text-xs tabular-nums text-muted">
                <LocalTime iso={track.date} />
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    {#if remaining > 0}
      <button
        type="button"
        onclick={() => (visibleCount += PAGE_SIZE)}
        class="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm text-muted transition hover:border-accent/40 hover:text-slate-200"
      >
        Show {Math.min(PAGE_SIZE, remaining).toLocaleString('en-US')} more ({remaining.toLocaleString(
          'en-US',
        )} left)
      </button>
    {/if}
  {/if}
{/if}
