<script lang="ts">
  import {
    ArrowRight,
    ClipboardCheck,
    History,
    Info,
    ListMusic,
    LoaderCircle,
    Pencil,
    Sparkles,
    TriangleAlert,
  } from '@lucide/svelte';
  import { enhance } from '$app/forms';
  import JobProgress from '../../lib/components/JobProgress.svelte';
  import LocalTime from '../../lib/components/LocalTime.svelte';
  import StatCard from '../../lib/components/StatCard.svelte';
  import type { JobView } from '../../lib/job-types';
  import type { RemoteStats } from '../../lib/stats-types';

  interface Props {
    data: {
      mode: 'demo' | 'live';
      configured: boolean;
      playlistName: string | null;
      history: number;
      latest: { name: string; artist: string; date: string } | null;
      remote: Promise<RemoteStats>;
      job: JobView | null;
    };
  }

  let { data }: Props = $props();

  const running = $derived(data.job?.status === 'running');
  let submitting = $state(false);
</script>

<svelte:head>
  <title>Dashboard · tidal-scrobbler</title>
</svelte:head>

{#if data.mode === 'demo'}
  <div class="mb-8 flex items-start gap-3 rounded-xl border border-accent/30 bg-accent/5 p-4 text-sm">
    <Info size={18} class="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
    <p>
      You are looking at the <strong class="text-accent">seeded demo</strong>. The numbers and the
      playlist come from sample data, not from your Tidal account.
    </p>
  </div>
{/if}

<h1 class="text-3xl font-semibold tracking-tight">Dashboard</h1>
{#if data.playlistName}
  <p class="mt-1 flex flex-wrap items-center gap-3 text-muted">
    <span>{data.playlistName}</span>
    {#if data.mode === 'live'}
      <a
        href="/settings/playlist?change=1"
        class="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1 text-xs transition hover:text-slate-200"
      >
        <Pencil size={12} aria-hidden="true" />
        Change playlist
      </a>
    {/if}
  </p>
{/if}

<div class="mt-8 grid gap-4 sm:grid-cols-3">
  {#await data.remote}
    <StatCard
      label="Playlist"
      value={null}
      suffix={data.playlistName ?? 'not connected'}
      icon={ListMusic}
    />
    <StatCard
      label="Tracks history"
      value={data.history}
      suffix="listened tracks · click to browse"
      href="/history"
      icon={History}
    />
    <StatCard
      label="Needs review"
      value={null}
      suffix="ambiguous imports"
      href="/review"
      icon={ClipboardCheck}
    />
  {:then remote}
    <StatCard
      label="Playlist"
      value={remote.playlist}
      suffix={data.playlistName ?? 'not connected'}
      icon={ListMusic}
    />
    <StatCard
      label="Tracks history"
      value={data.history}
      suffix="listened tracks · click to browse"
      href="/history"
      icon={History}
    />
    <StatCard
      label="Needs review"
      value={remote.review}
      suffix={remote.review > 0 ? 'click to review' : 'nothing to review'}
      href="/review"
      icon={ClipboardCheck}
    />
  {/await}
</div>

<p class="mt-3 text-xs text-muted">
  {#if data.latest}
    Last listen <LocalTime iso={data.latest.date} />
  {/if}
  {#await data.remote then remote}
    {#if remote.updatedAt}
      {data.latest ? '· ' : ''}playlist stats updated
      <LocalTime iso={remote.updatedAt} format="time" />
    {/if}
    {#if remote.throttled}{data.latest || remote.updatedAt ? '· ' : ''}cached{/if}
  {/await}
</p>

{#if data.configured}
  <section class="mt-8 rounded-xl border border-line bg-panel p-6">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 class="text-lg font-medium">Clean playlist</h2>
        <p class="mt-1 text-sm text-muted">
          Imports new listens, then removes tracks you have already heard and duplicates.
        </p>
        {#await data.remote then remote}
          {#if remote.toRemove !== null}
            <p class="mt-2 text-xs text-muted">
              {remote.toRemove === 0
                ? 'Nothing to remove.'
                : `Would remove ${remote.toRemove.toLocaleString('en-US')} listened or duplicated ${
                    remote.toRemove === 1 ? 'track' : 'tracks'
                  }.`}
            </p>
          {/if}
        {/await}
      </div>

      <form
        method="POST"
        action="?/cleanup"
        use:enhance={() => {
          submitting = true;
          return async ({ update }) => {
            try {
              await update();
            } finally {
              submitting = false;
            }
          };
        }}
      >
        <button
          type="submit"
          disabled={running || submitting}
          class="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 font-medium text-ink transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {#if running || submitting}
            <LoaderCircle size={16} class="animate-spin" aria-hidden="true" />
            {submitting && !running ? 'Starting…' : 'Running…'}
          {:else}
            <Sparkles size={16} aria-hidden="true" />
            Clean playlist
          {/if}
        </button>
      </form>
    </div>

    <JobProgress initial={data.job} />
  </section>
{/if}

{#if !data.configured}
  <section class="mt-6 rounded-xl border border-amber-500/30 bg-amber-500/5 p-6 text-sm">
    <h2 class="flex items-center gap-2 text-base font-medium text-amber-300">
      <TriangleAlert size={18} aria-hidden="true" />
      Not configured
    </h2>
    <p class="mt-2 text-muted">
      Connect your own Tidal application and pick a playlist. Credentials and tokens are stored
      encrypted in your database.
    </p>
    <a
      href="/setup"
      class="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 font-medium text-ink transition hover:opacity-90"
    >
      Start setup
      <ArrowRight size={15} aria-hidden="true" />
    </a>
  </section>
{/if}
