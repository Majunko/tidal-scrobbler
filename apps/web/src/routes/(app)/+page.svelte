<script lang="ts">
  import JobProgress from '../../lib/components/JobProgress.svelte';
  import type { JobView } from '../../lib/job-types';

  interface Stats {
    history: number;
    playlist: number | null;
    listened: number | null;
    review: number | null;
  }

  interface Props {
    data: {
      mode: 'demo' | 'live';
      configured: boolean;
      playlistName: string | null;
      stats: Stats;
      latest: { name: string; artist: string; date: string } | null;
      job: JobView | null;
    };
  }

  let { data }: Props = $props();

  const running = $derived(data.job?.status === 'running');

  const cards = $derived([
    { label: 'Listening history', value: data.stats.history, suffix: 'tracks' },
    {
      label: 'Playlist',
      value: data.stats.playlist,
      suffix: data.playlistName ?? 'not connected',
    },
    { label: 'Already listened', value: data.stats.listened, suffix: 'on the playlist' },
    { label: 'Needs review', value: data.stats.review, suffix: 'ambiguous matches' },
  ]);
</script>

<svelte:head>
  <title>Dashboard · tidal-scrobbler</title>
</svelte:head>

{#if data.mode === 'demo'}
  <div class="mb-8 rounded-xl border border-accent/30 bg-accent/5 p-4 text-sm">
    You are looking at the <strong class="text-accent">seeded demo</strong>. The numbers and the
    playlist come from sample data, not from your Tidal account.
  </div>
{/if}

<h1 class="text-3xl font-semibold tracking-tight">Dashboard</h1>
{#if data.playlistName}
  <p class="mt-1 flex flex-wrap items-center gap-3 text-muted">
    <span>{data.playlistName}</span>
    {#if data.mode === 'live'}
      <a
        href="/setup/playlist?change=1"
        class="rounded-lg border border-line px-3 py-1 text-xs transition hover:text-slate-200"
      >
        Change playlist
      </a>
    {/if}
  </p>
{/if}

<div class="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
  {#each cards as card}
    <div class="rounded-xl border border-line bg-panel p-5">
      <p class="text-sm text-muted">{card.label}</p>
      <p class="mt-2 text-3xl font-semibold tabular-nums">
        {card.value ?? '—'}
      </p>
      <p class="mt-1 text-xs text-muted">{card.suffix}</p>
    </div>
  {/each}
</div>

{#if data.configured}
  <section class="mt-10 rounded-xl border border-line bg-panel p-6">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 class="text-lg font-medium">Clean playlist</h2>
        <p class="mt-1 text-sm text-muted">
          Imports new listens, then removes tracks you have already heard and duplicates.
        </p>
      </div>

      <form method="POST" action="?/cleanup">
        <button
          type="submit"
          disabled={running}
          class="rounded-lg bg-accent px-4 py-2 font-medium text-ink transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {running ? 'Running…' : 'Clean playlist'}
        </button>
      </form>
    </div>

    <JobProgress initial={data.job} />
  </section>
{/if}

<section class="mt-6 rounded-xl border border-line bg-panel p-6">
  <h2 class="text-lg font-medium">Last listen</h2>
  {#if data.latest}
    <p class="mt-2 text-slate-200">
      <span class="font-medium">{data.latest.name}</span>
      <span class="text-muted"> — {data.latest.artist}</span>
    </p>
    <p class="mt-1 text-xs text-muted">{new Date(data.latest.date).toLocaleString()}</p>
  {:else}
    <p class="mt-2 text-muted">No listening history yet.</p>
  {/if}
</section>

{#if !data.configured}
  <section class="mt-6 rounded-xl border border-amber-500/30 bg-amber-500/5 p-6 text-sm">
    <h2 class="text-base font-medium text-amber-300">Not configured</h2>
    <p class="mt-2 text-muted">
      Connect your own Tidal application and pick a playlist. Credentials and tokens are stored
      encrypted in your database.
    </p>
    <a
      href="/setup"
      class="mt-4 inline-block rounded-lg bg-accent px-4 py-2 font-medium text-ink transition hover:opacity-90"
    >
      Start setup
    </a>
  </section>
{/if}
