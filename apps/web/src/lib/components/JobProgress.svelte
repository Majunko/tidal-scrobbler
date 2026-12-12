<script lang="ts">
  import { invalidateAll } from '$app/navigation';
  import { jobPercent } from '../job-progress';
  import type { CleanupJobResult, ImportJobResult, JobView } from '../job-types';

  interface Props {
    initial: JobView | null;
  }

  let { initial }: Props = $props();
  let job = $state<JobView | null>(null);

  $effect(() => {
    job = initial;
  });

  $effect(() => {
    const start = initial;
    if (!start || start.status !== 'running') return;

    const source = new EventSource(`/api/jobs/${start.id}/events`);
    source.addEventListener('state', (event) => {
      job = JSON.parse((event as MessageEvent).data) as JobView;
    });
    source.addEventListener('end', () => {
      source.close();
      void invalidateAll();
    });

    return () => source.close();
  });

  const running = $derived(job?.status === 'running');
  const percent = $derived(jobPercent(job));

  const cleanupResult = $derived(
    job && job.kind === 'cleanup' ? (job.result as CleanupJobResult | null) : null,
  );
  const importResult = $derived(
    job && job.kind === 'import' ? (job.result as ImportJobResult | null) : null,
  );

  const headline = $derived.by(() => {
    if (!job) return '';
    if (running || job.status === 'error') return job.message;

    if (cleanupResult) {
      if (cleanupResult.removed === 0) {
        return `Nothing to remove — ${cleanupResult.survivors} track(s) stay as they are.`;
      }
      return `Removed ${cleanupResult.removed} track(s). ${cleanupResult.survivors} still on the playlist.`;
    }

    if (importResult) {
      if (importResult.total === 0) return 'Nothing to import.';
      return `Classified ${importResult.total} track(s): ${importResult.imported} imported, ${importResult.review} to review, ${importResult.notfound} not found.`;
    }

    return job.message;
  });

  const showCleanupTable = $derived(
    Boolean(
      cleanupResult &&
        (cleanupResult.removed > 0 ||
          cleanupResult.listened > 0 ||
          cleanupResult.duplicates > 0),
    ),
  );
</script>

{#if job}
  <div class="mt-6">
    <div class="flex items-baseline justify-between gap-3 text-sm">
      <span class="truncate text-slate-300">{headline}</span>
      {#if running && job.total}
        <span class="shrink-0 tabular-nums text-muted">{job.done}/{job.total}</span>
      {/if}
    </div>

    <div class="mt-2 h-2 overflow-hidden rounded-full bg-ink">
      {#if percent !== null}
        <div
          class="h-full rounded-full transition-[width] duration-300 {job.status === 'error'
            ? 'bg-red-400'
            : 'bg-accent'}"
          style={`width: ${percent}%`}
        ></div>
      {:else}
        <div class="h-full w-1/3 animate-pulse rounded-full bg-accent/60"></div>
      {/if}
    </div>

    {#if cleanupResult && showCleanupTable}
      <dl class="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        {#if cleanupResult.fetched > 0}
          <div><dt class="text-muted">Fetched</dt><dd class="tabular-nums">{cleanupResult.fetched}</dd></div>
        {/if}
        {#if cleanupResult.inserted > 0}
          <div><dt class="text-muted">New listens</dt><dd class="tabular-nums">{cleanupResult.inserted}</dd></div>
        {/if}
        <div><dt class="text-muted">Listened</dt><dd class="tabular-nums">{cleanupResult.listened}</dd></div>
        <div><dt class="text-muted">Duplicates</dt><dd class="tabular-nums">{cleanupResult.duplicates}</dd></div>
        <div><dt class="text-muted">Removed</dt><dd class="tabular-nums">{cleanupResult.removed}</dd></div>
        <div><dt class="text-muted">Still on playlist</dt><dd class="tabular-nums">{cleanupResult.survivors}</dd></div>
      </dl>
    {/if}

    {#if importResult}
      <dl class="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        <div><dt class="text-muted">Lines</dt><dd class="tabular-nums">{importResult.total}</dd></div>
        <div><dt class="text-muted">Imported</dt><dd class="tabular-nums">{importResult.imported}</dd></div>
        <div><dt class="text-muted">Needs review</dt><dd class="tabular-nums">{importResult.review}</dd></div>
        <div><dt class="text-muted">Not found</dt><dd class="tabular-nums">{importResult.notfound}</dd></div>
        <div><dt class="text-muted">Added</dt><dd class="tabular-nums">{importResult.added}</dd></div>
        <div><dt class="text-muted">Already there</dt><dd class="tabular-nums">{importResult.alreadyPresent}</dd></div>
      </dl>
    {/if}

    {#if job.status === 'error'}
      <p class="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
        {job.error}
      </p>
    {/if}
  </div>
{/if}
