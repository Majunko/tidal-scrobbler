<script lang="ts">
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
    };
  }

  let { data }: Props = $props();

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

<section class="mt-10 rounded-xl border border-line bg-panel p-6">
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

<section class="mt-6 rounded-xl border border-line bg-panel p-6 text-sm text-muted">
  <h2 class="text-lg font-medium text-slate-200">Coming next</h2>
  <ul class="mt-3 list-inside list-disc space-y-1">
    <li>Connect Tidal (PKCE) from the browser</li>
    <li>Run the cleanup with live progress</li>
    <li>Review ambiguous tracks</li>
  </ul>
</section>
