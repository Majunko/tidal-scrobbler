<script lang="ts">
  import { enhance } from '$app/forms';
  import { Check, CircleCheck, LoaderCircle, X } from '@lucide/svelte';

  interface Candidate {
    id: string;
    fullTitle: string;
    artists: string[];
    titleOk: boolean;
    artistOk: boolean;
  }

  interface Item {
    id: number;
    line: string;
    status: 'review' | 'notfound';
    candidates: Candidate[];
  }

  interface Props {
    data: { mode: 'demo' | 'live'; items: Item[] };
  }

  let { data }: Props = $props();

  // `${itemId}:${action}` while a submission is in flight.
  let busy = $state<string | null>(null);

  const submitFor =
    (itemId: number) =>
    (input: { submitter?: HTMLElement | null }) => {
      const action = input.submitter?.hasAttribute('formaction') ? 'dismiss' : 'pick';
      busy = `${itemId}:${action}`;
      return async ({ update }: { update: () => Promise<void> }) => {
        await update();
        busy = null;
      };
    };
</script>

<svelte:head>
  <title>Review · tidal-scrobbler</title>
</svelte:head>

<h1 class="text-2xl font-semibold tracking-tight">Review queue</h1>
<p class="mt-2 text-sm text-muted">
  These tracks matched more than one candidate, matched a different artist, or were not found on
  Tidal. Pick the right one or dismiss it. Choosing a candidate adds it to the playlist. Not-found
  tracks stay here until they show up in your listening history or you dismiss them.
</p>

{#if data.items.length === 0}
  <div
    class="mt-8 flex items-start gap-3 rounded-xl border border-line bg-panel p-6 text-sm text-muted"
  >
    <CircleCheck size={18} class="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
    <p>
      Nothing to review. <a class="text-accent underline" href="/import">Import a list</a> to fill the
      queue.
    </p>
  </div>
{:else}
  <ul class="mt-8 space-y-5">
    {#each data.items as item (item.id)}
      <li class="rounded-xl border border-line bg-panel p-5">
        <p class="flex flex-wrap items-center gap-2 font-medium">
          <span>{item.line}</span>
          {#if item.status === 'notfound'}
            <span
              class="rounded-full border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[11px] font-normal text-red-300"
            >
              Not found on Tidal
            </span>
          {/if}
        </p>

        <form
          method="POST"
          action="?/pick"
          class="mt-4 space-y-2"
          use:enhance={submitFor(item.id)}
        >
          <input type="hidden" name="itemId" value={item.id} />

          {#if item.candidates.length === 0}
            <p class="text-sm text-muted">
              No Tidal candidates were found. It will be dropped automatically when it appears in
              your listening history, or dismiss it now.
            </p>
          {/if}

          {#each item.candidates as candidate, index}
            <label
              class="flex cursor-pointer items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm transition hover:border-line/80 has-[:checked]:border-accent/60 has-[:checked]:bg-accent/5"
            >
              <input
                type="radio"
                name="tidalId"
                value={candidate.id}
                checked={item.status === 'review' && index === 0}
                required
                class="radio-dot"
              />
              <span class="flex-1">
                <span class="block">{candidate.fullTitle || '?'}</span>
                <span class="block text-xs text-muted">
                  {candidate.artists.join(', ') || 'unknown artist'}
                </span>
              </span>
              <span
                class="inline-flex items-center gap-1 text-xs {candidate.titleOk
                  ? 'text-accent'
                  : 'text-red-400'}"
              >
                {#if candidate.titleOk}
                  <Check size={12} aria-hidden="true" />
                {:else}
                  <X size={12} aria-hidden="true" />
                {/if}
                title {candidate.titleOk ? 'OK' : 'NO'}
              </span>
              <span
                class="inline-flex items-center gap-1 text-xs {candidate.artistOk
                  ? 'text-accent'
                  : 'text-red-400'}"
              >
                {#if candidate.artistOk}
                  <Check size={12} aria-hidden="true" />
                {:else}
                  <X size={12} aria-hidden="true" />
                {/if}
                artist {candidate.artistOk ? 'OK' : 'NO'}
              </span>
            </label>
          {/each}

          <div class="flex gap-3 pt-2">
            {#if item.candidates.length > 0}
              <button
                type="submit"
                disabled={busy !== null}
                class="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-ink transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {#if busy === `${item.id}:pick`}
                  <LoaderCircle size={14} class="animate-spin" aria-hidden="true" />
                  Adding…
                {:else}
                  <Check size={14} aria-hidden="true" />
                  Use selected
                {/if}
              </button>
            {/if}
            <button
              type="submit"
              formaction="?/dismiss"
              formnovalidate
              disabled={busy !== null}
              class="inline-flex items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm text-muted transition hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {#if busy === `${item.id}:dismiss`}
                <LoaderCircle size={14} class="animate-spin" aria-hidden="true" />
                Dismissing…
              {:else}
                <X size={14} aria-hidden="true" />
                Dismiss
              {/if}
            </button>
          </div>
        </form>
      </li>
    {/each}
  </ul>
{/if}
