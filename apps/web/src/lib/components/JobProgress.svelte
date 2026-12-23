<script lang="ts">
  import { invalidateAll } from '$app/navigation';
  import { CircleAlert, CircleCheck, LoaderCircle, TriangleAlert } from '@lucide/svelte';
  import { jobPercent } from '../job-progress';
  import type {
    BeatportJobResult,
    BeatportTrackStatus,
    CleanupJobResult,
    ImportJobResult,
    JobView,
  } from '../job-types';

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
  const beatportResult = $derived(
    job && job.kind === 'beatport' ? (job.result as BeatportJobResult | null) : null,
  );

  const headline = $derived.by(() => {
    if (!job) return '';
    if (running || job.status === 'error') return job.message;

    if (cleanupResult) {
      const cleared =
        cleanupResult.reviewDismissed > 0
          ? ` ${cleanupResult.reviewDismissed} review item(s) dropped as listened.`
          : '';
      const failed =
        cleanupResult.historyComplete === false
          ? ' History fetch failed; no new listens were imported.'
          : '';
      if (cleanupResult.removed === 0) {
        return `Nothing to remove — ${cleanupResult.survivors} track(s) stay as they are.${cleared}${failed}`;
      }
      return `Removed ${cleanupResult.removed} track(s). ${cleanupResult.survivors} still on the playlist.${cleared}${failed}`;
    }

    if (importResult) {
      if (importResult.total === 0 && importResult.alreadyInReview > 0) {
        return `${importResult.alreadyInReview} track(s) already in the review queue.`;
      }
      if (importResult.total === 0) return 'Nothing to import.';
      const queued =
        importResult.alreadyInReview > 0
          ? ` ${importResult.alreadyInReview} already in review.`
          : '';
      return `Classified ${importResult.total} track(s): ${importResult.imported} imported, ${importResult.review} to review, ${importResult.notfound} not found.${queued}`;
    }

    if (beatportResult) {
      if (beatportResult.fetched === 0) return 'No tracks fetched from Beatport.';
      return `Fetched ${beatportResult.fetched} unique track(s) from ${beatportResult.urls} list(s): ${beatportResult.listened} already listened, ${beatportResult.onPlaylist} already on the playlist, ${beatportResult.alreadyInReview} already in review, ${beatportResult.pending} to import.`;
    }

    return job.message;
  });

  const showCleanupTable = $derived(
    Boolean(
      cleanupResult &&
        (cleanupResult.removed > 0 ||
          cleanupResult.listened > 0 ||
          cleanupResult.duplicates > 0 ||
          cleanupResult.reviewDismissed > 0 ||
          cleanupResult.historyComplete !== null),
    ),
  );

  type TrackFilter = 'all' | 'listened' | 'duplicate' | 'both';
  let trackFilter = $state<TrackFilter>('all');

  const tracks = $derived(cleanupResult?.tracks ?? []);
  const counts = $derived({
    all: tracks.length,
    listened: tracks.filter((track) => track.listened).length,
    duplicate: tracks.filter((track) => track.duplicate).length,
    both: tracks.filter((track) => track.listened && track.duplicate).length,
  });
  const filters = $derived([
    { value: 'all' as const, label: 'All', count: counts.all },
    { value: 'listened' as const, label: 'Listened', count: counts.listened },
    { value: 'duplicate' as const, label: 'Duplicates', count: counts.duplicate },
    { value: 'both' as const, label: 'Both', count: counts.both },
  ]);
  const visibleTracks = $derived(
    tracks.filter((track) => {
      if (trackFilter === 'listened') return track.listened;
      if (trackFilter === 'duplicate') return track.duplicate;
      if (trackFilter === 'both') return track.listened && track.duplicate;
      return true;
    }),
  );

  const beatportStatusLabels: Record<BeatportTrackStatus, string> = {
    added: 'Added',
    alreadyPresent: 'Already there',
    listened: 'Already listened',
    onPlaylist: 'On the playlist',
    alreadyInReview: 'Already in review',
    review: 'Needs review',
    notfound: 'Not found',
  };

  const beatportStatusClasses: Record<BeatportTrackStatus, string> = {
    added: 'border-accent/40 bg-accent/10 text-accent',
    alreadyPresent: 'border-line text-muted',
    listened: 'border-accent/40 bg-accent/10 text-accent',
    onPlaylist: 'border-line text-muted',
    alreadyInReview: 'border-line text-muted',
    review: 'border-amber-400/40 bg-amber-400/10 text-amber-300',
    notfound: 'border-red-500/30 bg-red-500/10 text-red-300',
  };

  type BeatportFilter = 'all' | BeatportTrackStatus | 'duplicates';
  let beatportFilter = $state<BeatportFilter>('all');

  const beatportTracks = $derived(beatportResult?.tracks ?? []);
  const beatportCounts = $derived({
    all: beatportTracks.length,
    added: beatportTracks.filter((track) => track.status === 'added').length,
    alreadyPresent: beatportTracks.filter((track) => track.status === 'alreadyPresent').length,
    listened: beatportTracks.filter((track) => track.status === 'listened').length,
    onPlaylist: beatportTracks.filter((track) => track.status === 'onPlaylist').length,
    duplicates: beatportTracks.filter((track) => track.duplicate).length,
    alreadyInReview: beatportTracks.filter((track) => track.status === 'alreadyInReview').length,
    review: beatportTracks.filter((track) => track.status === 'review').length,
    notfound: beatportTracks.filter((track) => track.status === 'notfound').length,
  });
  const beatportFilters = $derived(
    [
      { value: 'all' as const, label: 'All', count: beatportCounts.all },
      { value: 'added' as const, label: 'Added', count: beatportCounts.added },
      {
        value: 'alreadyPresent' as const,
        label: 'Already there',
        count: beatportCounts.alreadyPresent,
      },
      { value: 'listened' as const, label: 'Already listened', count: beatportCounts.listened },
      {
        value: 'onPlaylist' as const,
        label: 'On the playlist',
        count: beatportCounts.onPlaylist,
      },
      { value: 'duplicates' as const, label: 'Duplicates', count: beatportCounts.duplicates },
      {
        value: 'alreadyInReview' as const,
        label: 'Already in review',
        count: beatportCounts.alreadyInReview,
      },
      { value: 'review' as const, label: 'Needs review', count: beatportCounts.review },
      { value: 'notfound' as const, label: 'Not found', count: beatportCounts.notfound },
    ].filter((option, index) => index === 0 || option.count > 0),
  );
  const activeBeatportFilter = $derived(
    beatportFilters.some((option) => option.value === beatportFilter) ? beatportFilter : 'all',
  );
  const visibleBeatportTracks = $derived(
    beatportTracks.filter((track) => {
      if (activeBeatportFilter === 'all') return true;
      if (activeBeatportFilter === 'duplicates') return track.duplicate;
      return track.status === activeBeatportFilter;
    }),
  );
</script>

{#if job}
  <div class="mt-6">
    <div class="flex items-center justify-between gap-3 text-sm">
      <span class="flex min-w-0 items-center gap-2">
        {#if running}
          <LoaderCircle class="shrink-0 animate-spin text-accent" size={15} aria-hidden="true" />
        {:else if job.status === 'error'}
          <CircleAlert class="shrink-0 text-red-400" size={15} aria-hidden="true" />
        {:else}
          <CircleCheck class="shrink-0 text-accent" size={15} aria-hidden="true" />
        {/if}
        <span class="truncate text-slate-300">{headline}</span>
      </span>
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
        {#if cleanupResult.historyComplete !== null}
          <div><dt class="text-muted">Fetched</dt><dd class="tabular-nums">{cleanupResult.fetched}</dd></div>
          <div><dt class="text-muted">New listens</dt><dd class="tabular-nums">{cleanupResult.inserted}</dd></div>
        {/if}
        <div><dt class="text-muted">Listened</dt><dd class="tabular-nums">{cleanupResult.listened}</dd></div>
        <div><dt class="text-muted">Duplicates</dt><dd class="tabular-nums">{cleanupResult.duplicates}</dd></div>
        <div><dt class="text-muted">Removed</dt><dd class="tabular-nums">{cleanupResult.removed}</dd></div>
        <div><dt class="text-muted">Still on playlist</dt><dd class="tabular-nums">{cleanupResult.survivors}</dd></div>
        {#if cleanupResult.reviewDismissed > 0}
          <div>
            <dt class="text-muted">Review cleared</dt>
            <dd class="tabular-nums">{cleanupResult.reviewDismissed}</dd>
          </div>
        {/if}
      </dl>
    {/if}

    {#if cleanupResult && cleanupResult.historyComplete === false}
      <p
        class="mt-4 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-300"
      >
        <TriangleAlert class="mt-0.5 shrink-0" size={16} aria-hidden="true" />
        The listening history could not be fetched, so no new listens were imported and the history
        count is unchanged. The cursor was left untouched: run Clean playlist again to retry.
      </p>
    {/if}

    {#if cleanupResult && cleanupResult.tracks.length > 0}
      <details class="mt-5 rounded-xl border border-line bg-ink/20 p-4">
        <summary class="cursor-pointer text-sm text-slate-300">
          Show {cleanupResult.tracks.length} removed track(s)
        </summary>

        <div class="mt-4 flex flex-wrap gap-2">
          {#each filters as option (option.value)}
            <button
              type="button"
              onclick={() => (trackFilter = option.value)}
              aria-pressed={trackFilter === option.value}
              class="rounded-full border px-3 py-1 text-xs transition {trackFilter === option.value
                ? 'border-accent/60 bg-accent/10 text-accent'
                : 'border-line text-muted hover:text-slate-200'}"
            >
              {option.label}
              <span class="tabular-nums">{option.count}</span>
            </button>
          {/each}
        </div>

        <ul class="scroll-thin mt-3 max-h-64 space-y-1 overflow-y-auto pr-1">
          {#each visibleTracks as track (`${track.name}|${track.artist}`)}
            <li class="flex items-center justify-between gap-3 rounded px-2 py-1 text-sm">
              <span class="min-w-0 flex-1 truncate">
                {track.name}
                <span class="text-muted">— {track.artist}</span>
              </span>
              <span class="flex shrink-0 items-center gap-1">
                {#if track.listened}
                  <span
                    class="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] text-accent"
                  >
                    Listened
                  </span>
                {/if}
                {#if track.duplicate}
                  <span
                    class="rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[11px] text-amber-300"
                  >
                    Duplicate
                  </span>
                {/if}
                {#if track.removedCount > 1}
                  <span class="text-xs tabular-nums text-muted">×{track.removedCount}</span>
                {/if}
              </span>
            </li>
          {:else}
            <li class="px-2 py-1 text-sm text-muted">No tracks in this group.</li>
          {/each}
        </ul>

        {#if cleanupResult.tracksTruncated}
          <p class="mt-2 text-xs text-muted">Showing the first 500 removed tracks.</p>
        {/if}
      </details>
    {/if}

    {#if importResult}
      <dl class="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        <div><dt class="text-muted">Lines</dt><dd class="tabular-nums">{importResult.total}</dd></div>
        <div><dt class="text-muted">Imported</dt><dd class="tabular-nums">{importResult.imported}</dd></div>
        {#if importResult.duplicates > 0}
          <div><dt class="text-muted">Duplicate ids</dt><dd class="tabular-nums">{importResult.duplicates}</dd></div>
        {/if}
        <div><dt class="text-muted">Needs review</dt><dd class="tabular-nums">{importResult.review}</dd></div>
        <div><dt class="text-muted">Not found</dt><dd class="tabular-nums">{importResult.notfound}</dd></div>
        <div><dt class="text-muted">Added</dt><dd class="tabular-nums">{importResult.added}</dd></div>
        <div><dt class="text-muted">Already there</dt><dd class="tabular-nums">{importResult.alreadyPresent}</dd></div>
        {#if importResult.alreadyInReview > 0}
          <div><dt class="text-muted">Already in review</dt><dd class="tabular-nums">{importResult.alreadyInReview}</dd></div>
        {/if}
      </dl>
    {/if}

    {#if beatportResult}
      <dl class="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        <div><dt class="text-muted">Lists</dt><dd class="tabular-nums">{beatportResult.urls}</dd></div>
        {#if beatportResult.failed > 0}
          <div>
            <dt class="text-amber-300">Failed lists</dt>
            <dd class="tabular-nums text-amber-300">{beatportResult.failed}</dd>
          </div>
        {/if}
        <div><dt class="text-muted">Unique tracks</dt><dd class="tabular-nums">{beatportResult.fetched}</dd></div>
        {#if beatportResult.duplicates > 0}
          <div><dt class="text-muted">Duplicates</dt><dd class="tabular-nums">{beatportResult.duplicates}</dd></div>
        {/if}
        <div><dt class="text-muted">Already listened</dt><dd class="tabular-nums">{beatportResult.listened}</dd></div>
        <div><dt class="text-muted">On the playlist</dt><dd class="tabular-nums">{beatportResult.onPlaylist}</dd></div>
        {#if beatportResult.alreadyInReview > 0}
          <div><dt class="text-muted">Already in review</dt><dd class="tabular-nums">{beatportResult.alreadyInReview}</dd></div>
        {/if}
        <div><dt class="text-muted">Added</dt><dd class="tabular-nums">{beatportResult.added}</dd></div>
        <div><dt class="text-muted">Already there</dt><dd class="tabular-nums">{beatportResult.alreadyPresent}</dd></div>
        <div><dt class="text-muted">Needs review</dt><dd class="tabular-nums">{beatportResult.review}</dd></div>
        <div><dt class="text-muted">Not found</dt><dd class="tabular-nums">{beatportResult.notfound}</dd></div>
      </dl>

      {#if beatportResult.tracks.length > 0}
        <details class="mt-5 rounded-xl border border-line bg-ink/20 p-4">
          <summary class="cursor-pointer text-sm text-slate-300">
            Show {beatportResult.tracks.length} Beatport track(s)
          </summary>

          <div class="mt-4 flex flex-wrap gap-2">
            {#each beatportFilters as option (option.value)}
              <button
                type="button"
                onclick={() => (beatportFilter = option.value)}
                aria-pressed={activeBeatportFilter === option.value}
                class="rounded-full border px-3 py-1 text-xs transition {activeBeatportFilter === option.value
                  ? 'border-accent/60 bg-accent/10 text-accent'
                  : 'border-line text-muted hover:text-slate-200'}"
              >
                {option.label}
                <span class="tabular-nums">{option.count}</span>
              </button>
            {/each}
          </div>

          <ul class="scroll-thin mt-3 max-h-64 space-y-1 overflow-y-auto pr-1">
            {#each visibleBeatportTracks as track}
              <li class="flex items-center justify-between gap-3 rounded px-2 py-1 text-sm">
                <span class="min-w-0 flex-1 truncate">
                  {track.name}
                  <span class="text-muted">- {track.artist}</span>
                </span>
                <span class="flex shrink-0 items-center gap-1">
                  <span
                    class="rounded-full border px-2 py-0.5 text-[11px] {beatportStatusClasses[
                      track.status
                    ]}"
                  >
                    {beatportStatusLabels[track.status]}
                  </span>
                  {#if track.duplicate}
                    <span
                      class="rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[11px] text-amber-300"
                    >
                      Duplicate
                    </span>
                  {/if}
                </span>
              </li>
            {:else}
              <li class="px-2 py-1 text-sm text-muted">No tracks in this group.</li>
            {/each}
          </ul>

          {#if beatportResult.tracksTruncated}
            <p class="mt-2 text-xs text-muted">Showing the first 500 Beatport tracks.</p>
          {/if}
        </details>
      {/if}
    {/if}

    {#if job.status === 'error'}
      <p
        class="mt-4 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
      >
        <TriangleAlert class="mt-0.5 shrink-0" size={16} aria-hidden="true" />
        {job.error}
      </p>
    {/if}
  </div>
{/if}
