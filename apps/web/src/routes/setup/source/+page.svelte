<script lang="ts">
  import { Check, LoaderCircle } from '@lucide/svelte';
  import { enhance } from '$app/forms';

  interface Props {
    data: { source: 'lastfm' | 'listenbrainz' | null };
    form: { error?: string } | null;
  }

  let { data, form }: Props = $props();
  let saving = $state(false);
</script>

<svelte:head>
  <title>Listening history · tidal-scrobbler</title>
</svelte:head>

<h1 class="text-2xl font-semibold tracking-tight">Where is your listening history?</h1>
<p class="mt-2 text-sm text-muted">
  The history is imported once and kept in your own database. ListenBrainz wins if you configure both.
</p>

<form
  method="POST"
  class="mt-8 space-y-5"
  use:enhance={() => {
    saving = true;
    return async ({ update }) => {
      try {
        await update();
      } finally {
        saving = false;
      }
    };
  }}
>
  <fieldset class="space-y-2">
    <legend class="mb-2 text-sm text-muted">Source</legend>

    <label
      class="flex cursor-pointer items-center gap-3 rounded-lg border border-line bg-panel px-4 py-3 transition hover:border-line/80 has-[:checked]:border-accent/60 has-[:checked]:bg-accent/5"
    >
      <input
        type="radio"
        name="source"
        value="listenbrainz"
        checked={data.source !== 'lastfm'}
        required
        class="radio-dot"
      />
      <span>ListenBrainz</span>
    </label>

    <label
      class="flex cursor-pointer items-center gap-3 rounded-lg border border-line bg-panel px-4 py-3 transition hover:border-line/80 has-[:checked]:border-accent/60 has-[:checked]:bg-accent/5"
    >
      <input
        type="radio"
        name="source"
        value="lastfm"
        checked={data.source === 'lastfm'}
        class="radio-dot"
      />
      <span>Last.fm</span>
    </label>
  </fieldset>

  <label class="block">
    <span class="text-sm text-muted">Username</span>
    <input
      name="username"
      required
      autocomplete="username"
      class="mt-1 w-full rounded-lg border border-line bg-panel px-3 py-2 text-slate-100 outline-none focus:border-accent"
    />
  </label>

  <label class="block">
    <span class="text-sm text-muted">API key (Last.fm) or token (ListenBrainz, optional)</span>
    <input
      name="secret"
      type="password"
      autocomplete="off"
      class="mt-1 w-full rounded-lg border border-line bg-panel px-3 py-2 text-slate-100 outline-none focus:border-accent"
    />
    <span class="mt-1 block text-xs text-muted">
      Stored encrypted. ListenBrainz tokens are optional but raise the rate limit.
    </span>
  </label>

  {#if form?.error}
    <p class="text-sm text-red-400" role="alert">{form.error}</p>
  {/if}

  <button
    type="submit"
    disabled={saving}
    class="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 font-medium text-ink transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
  >
    {#if saving}
      <LoaderCircle size={16} class="animate-spin" aria-hidden="true" />
      Finishing…
    {:else}
      <Check size={16} aria-hidden="true" />
      Finish setup
    {/if}
  </button>
</form>
