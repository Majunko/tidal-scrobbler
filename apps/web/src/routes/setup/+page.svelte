<script lang="ts">
  import { ArrowRight, Link2, LoaderCircle, RefreshCw, Save } from '@lucide/svelte';
  import { enhance } from '$app/forms';

  interface State {
    hasCredentials: boolean;
    connected: boolean;
    redirectUri: string;
  }

  interface Props {
    data: { state: State };
    form: { error?: string; saved?: boolean } | null;
  }

  let { data, form }: Props = $props();
  let saving = $state(false);
</script>

<svelte:head>
  <title>Setup · tidal-scrobbler</title>
</svelte:head>

<ol class="flex gap-2 text-xs text-muted">
  <li class="rounded-full bg-accent/15 px-3 py-1 text-accent">1 · Credentials</li>
  <li class="rounded-full border border-line px-3 py-1">2 · Connect</li>
  <li class="rounded-full border border-line px-3 py-1">3 · Playlist</li>
  <li class="rounded-full border border-line px-3 py-1">4 · History</li>
</ol>

<h1 class="mt-8 text-2xl font-semibold tracking-tight">Create your Tidal app</h1>
<p class="mt-2 text-sm text-muted">
  Each installation uses its own Tidal application, so you never depend on someone else's
  credentials or quota. It takes about two minutes.
</p>

<ol class="mt-6 space-y-3 text-sm text-slate-300">
  <li>
    1. Open
    <a
      class="text-accent underline"
      href="https://developer.tidal.com/dashboard"
      target="_blank"
      rel="noopener noreferrer"
    >
      developer.tidal.com/dashboard
    </a>
    and create an application.
  </li>
  <li>
    2. Add this exact redirect URI:
    <code class="mt-1 block rounded bg-panel px-3 py-2 text-xs">{data.state.redirectUri}</code>
  </li>
  <li>3. Enable the <code class="rounded bg-panel px-1.5 py-0.5 text-xs">playlists.read</code>
    and <code class="rounded bg-panel px-1.5 py-0.5 text-xs">playlists.write</code> scopes.</li>
  <li>4. Copy the Client ID and Client Secret here.</li>
</ol>

{#if form?.saved}
  <p class="mt-6 rounded-lg border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-accent">
    Credentials saved and encrypted. Now connect your Tidal account.
  </p>
{/if}

<form
  method="POST"
  class="mt-8 space-y-4"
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
  <label class="block">
    <span class="text-sm text-muted">Client ID</span>
    <input
      name="clientId"
      required
      autocomplete="off"
      class="mt-1 w-full rounded-lg border border-line bg-panel px-3 py-2 text-slate-100 outline-none focus:border-accent"
    />
  </label>

  <label class="block">
    <span class="text-sm text-muted">Client secret</span>
    <input
      name="clientSecret"
      type="password"
      required
      autocomplete="off"
      class="mt-1 w-full rounded-lg border border-line bg-panel px-3 py-2 text-slate-100 outline-none focus:border-accent"
    />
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
      Saving…
    {:else}
      <Save size={16} aria-hidden="true" />
      Save credentials
    {/if}
  </button>
</form>

{#if data.state.hasCredentials}
  <div class="mt-10 rounded-xl border border-line bg-panel p-5">
    <h2 class="text-base font-medium">
      {data.state.connected ? 'Tidal account connected' : 'Connect your Tidal account'}
    </h2>
    <p class="mt-1 text-sm text-muted">
      {data.state.connected
        ? 'You can reconnect at any time; this replaces the stored tokens.'
        : 'You will be sent to Tidal to authorize the read and write playlist scopes.'}
    </p>
    <div class="mt-4 flex gap-3">
      <a
        href="/setup/authorize"
        class="inline-flex items-center gap-1.5 rounded-lg border border-accent/40 px-4 py-2 text-sm text-accent transition hover:bg-accent/10"
      >
        {#if data.state.connected}
          <RefreshCw size={14} aria-hidden="true" />
          Reconnect Tidal
        {:else}
          <Link2 size={14} aria-hidden="true" />
          Connect Tidal
        {/if}
      </a>
      {#if data.state.connected}
        <a
          href="/setup/playlist"
          class="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-ink transition hover:opacity-90"
        >
          Continue
          <ArrowRight size={14} aria-hidden="true" />
        </a>
      {/if}
    </div>
  </div>
{/if}
