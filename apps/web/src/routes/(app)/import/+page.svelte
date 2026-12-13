<script lang="ts">
  import { ArrowRight, CircleCheck, ClipboardCheck, LoaderCircle, Search, SearchX } from '@lucide/svelte';
  import JobProgress from '../../../lib/components/JobProgress.svelte';
  import type { JobView } from '../../../lib/job-types';

  interface Props {
    data: {
      mode: 'demo' | 'live';
      counts: { review: number; imported: number; notfound: number };
      job: JobView | null;
    };
    form: { error?: string } | null;
  }

  let { data, form }: Props = $props();

  const running = $derived(data.job?.status === 'running');
</script>

<svelte:head>
  <title>Import · tidal-scrobbler</title>
</svelte:head>

<h1 class="text-2xl font-semibold tracking-tight">Import a list</h1>
<p class="mt-2 text-sm text-muted">
  One track per line as <code class="rounded bg-panel px-1.5 py-0.5">Name - Artist</code>. Tracks
  with a single unambiguous match are added to the playlist; the rest land in the review queue.
</p>

<div class="mt-6 flex flex-wrap gap-4 text-sm">
  <a href="/review" class="inline-flex items-center gap-1.5 text-accent underline">
    <ClipboardCheck size={15} aria-hidden="true" />
    Needs review: {data.counts.review}
  </a>
  <span class="inline-flex items-center gap-1.5 text-muted">
    <CircleCheck size={15} aria-hidden="true" />
    Imported: {data.counts.imported}
  </span>
  <span class="inline-flex items-center gap-1.5 text-muted">
    <SearchX size={15} aria-hidden="true" />
    Not found: {data.counts.notfound}
  </span>
</div>

<form method="POST" action="?/start" enctype="multipart/form-data" class="mt-8 space-y-4">
  <label class="block">
    <span class="text-sm text-muted">Paste your list</span>
    <textarea
      name="list"
      rows="10"
      placeholder="Säurebad - Deat Marotta&#10;Grey - Kölsch"
      class="mt-1 w-full rounded-lg border border-line bg-panel px-3 py-2 font-mono text-sm text-slate-100 outline-none focus:border-accent"
    ></textarea>
  </label>

  <label class="block">
    <span class="text-sm text-muted">…or upload a .txt / .csv</span>
    <input
      type="file"
      name="file"
      accept=".txt,.csv,text/plain,text/csv"
      class="mt-1 block w-full text-sm text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-panel file:px-3 file:py-2 file:text-slate-200"
    />
  </label>

  {#if form?.error}
    <p class="text-sm text-red-400" role="alert">{form.error}</p>
  {/if}

  <button
    type="submit"
    disabled={running}
    class="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 font-medium text-ink transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
  >
    {#if running}
      <LoaderCircle size={16} class="animate-spin" aria-hidden="true" />
      Searching…
    {:else}
      <Search size={16} aria-hidden="true" />
      Search on Tidal
    {/if}
  </button>
</form>

{#if data.job}
  <section class="mt-8 rounded-xl border border-line bg-panel p-6">
    <h2 class="text-lg font-medium">Search progress</h2>
    <JobProgress initial={data.job} />
    {#if data.job.status !== 'running' && data.counts.review > 0}
      <a href="/review" class="mt-5 inline-flex items-center gap-1.5 text-sm text-accent underline">
        Review {data.counts.review} ambiguous track(s)
        <ArrowRight size={14} aria-hidden="true" />
      </a>
    {/if}
  </section>
{/if}
