<script lang="ts">
  import { enhance } from '$app/forms';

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
  These tracks matched more than one candidate, or matched a different artist. Pick the right one
  or dismiss it. Choosing a candidate adds it to the playlist.
</p>

{#if data.items.length === 0}
  <div class="mt-8 rounded-xl border border-line bg-panel p-6 text-sm text-muted">
    Nothing to review. <a class="text-accent underline" href="/import">Import a list</a> to fill the
    queue.
  </div>
{:else}
  <ul class="mt-8 space-y-5">
    {#each data.items as item (item.id)}
      <li class="rounded-xl border border-line bg-panel p-5">
        <p class="font-medium">{item.line}</p>

        <form
          method="POST"
          action="?/pick"
          class="mt-4 space-y-2"
          use:enhance={submitFor(item.id)}
        >
          <input type="hidden" name="itemId" value={item.id} />

          {#each item.candidates as candidate, index}
            <label
              class="flex cursor-pointer items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm transition hover:border-line/80 has-[:checked]:border-accent/60 has-[:checked]:bg-accent/5"
            >
              <input
                type="radio"
                name="tidalId"
                value={candidate.id}
                checked={index === 0}
                required
                class="radio-dot"
              />
              <span class="flex-1">
                <span class="block">{candidate.fullTitle || '?'}</span>
                <span class="block text-xs text-muted">
                  {candidate.artists.join(', ') || 'unknown artist'}
                </span>
              </span>
              <span class="text-xs {candidate.titleOk ? 'text-accent' : 'text-red-400'}">
                title {candidate.titleOk ? 'OK' : 'NO'}
              </span>
              <span class="text-xs {candidate.artistOk ? 'text-accent' : 'text-red-400'}">
                artist {candidate.artistOk ? 'OK' : 'NO'}
              </span>
            </label>
          {/each}

          <div class="flex gap-3 pt-2">
            <button
              type="submit"
              disabled={busy !== null}
              class="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-ink transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy === `${item.id}:pick` ? 'Adding…' : 'Use selected'}
            </button>
            <button
              type="submit"
              formaction="?/dismiss"
              disabled={busy !== null}
              class="rounded-lg border border-line px-4 py-2 text-sm text-muted transition hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy === `${item.id}:dismiss` ? 'Dismissing…' : 'Dismiss'}
            </button>
          </div>
        </form>
      </li>
    {/each}
  </ul>
{/if}
