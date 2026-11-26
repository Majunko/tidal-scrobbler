<script lang="ts">
  import { invalidateAll } from '$app/navigation';

  interface JobResult {
    fetched: number;
    inserted: number;
    listened: number;
    duplicates: number;
    removed: number;
    survivors: number;
  }

  interface Job {
    id: string;
    status: 'running' | 'done' | 'error';
    phase: string;
    done: number;
    total: number | null;
    message: string;
    error: string | null;
    result: JobResult | null;
  }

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
      job: Job | null;
    };
  }

  let { data }: Props = $props();
  let job = $state<Job | null>(data.job);

  $effect(() => {
    const initial = data.job;
    if (!initial || initial.status !== 'running') return;

    const source = new EventSource(`/api/jobs/${initial.id}/events`);
    source.addEventListener('state', (event) => {
      job = JSON.parse((event as MessageEvent).data) as Job;
    });
    source.addEventListener('end', () => {
      source.close();
      void invalidateAll();
    });

    return () => source.close();
  });

  const percent = $derived(
    job && job.total ? Math.min(100, Math.round((job.done / job.total) * 100)) : null,
  );
  const running = $derived(job?.status === 'running');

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
  <p class="mt-1 text-muted">{data.playlistName}</p>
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

    {#if job}
      <div class="mt-6">
        <div class="flex items-baseline justify-between text-sm">
          <span class="text-slate-300">{job.message}</span>
          {#if job.total}
            <span class="tabular-nums text-muted">{job.done}/{job.total}</span>
          {/if}
        </div>

        <div class="mt-2 h-2 overflow-hidden rounded-full bg-ink">
          {#if percent !== null}
            <div
              class="h-full rounded-full bg-accent transition-[width] duration-300"
              style={`width: ${percent}%`}
            ></div>
          {:else}
            <div class="h-full w-1/3 animate-pulse rounded-full bg-accent/60"></div>
          {/if}
        </div>

        {#if job.status === 'done' && job.result}
          <dl class="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <div><dt class="text-muted">Fetched</dt><dd class="tabular-nums">{job.result.fetched}</dd></div>
            <div><dt class="text-muted">New listens</dt><dd class="tabular-nums">{job.result.inserted}</dd></div>
            <div><dt class="text-muted">Listened</dt><dd class="tabular-nums">{job.result.listened}</dd></div>
            <div><dt class="text-muted">Duplicates</dt><dd class="tabular-nums">{job.result.duplicates}</dd></div>
            <div><dt class="text-muted">Removed</dt><dd class="tabular-nums">{job.result.removed}</dd></div>
            <div><dt class="text-muted">Left</dt><dd class="tabular-nums">{job.result.survivors}</dd></div>
          </dl>
        {/if}

        {#if job.status === 'error'}
          <p class="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {job.error}
          </p>
        {/if}
      </div>
    {/if}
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
