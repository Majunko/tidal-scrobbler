<script lang="ts">
  import {
    Activity,
    ArrowRight,
    CircleCheck,
    CloudDownload,
    KeyRound,
    ListMusic,
    LoaderCircle,
    TriangleAlert,
  } from '@lucide/svelte';
  import { enhance } from '$app/forms';
  import JobProgress from '../../../lib/components/JobProgress.svelte';
  import type { JobView } from '../../../lib/job-types';

  interface Props {
    data: {
      mode: 'demo' | 'live';
      configured: boolean;
      urls: string;
      reviewCount: number;
      job: JobView | null;
    };
    form: { error?: string; success?: string } | null;
  }

  let { data, form }: Props = $props();

  const running = $derived(data.job?.status === 'running');
  let savingLogin = $state(false);
  let starting = $state(false);
</script>

<svelte:head>
  <title>Beatport · tidal-scrobbler</title>
</svelte:head>

<h1 class="text-2xl font-semibold tracking-tight">Beatport top 100</h1>
<p class="mt-2 max-w-3xl text-sm text-muted">
  Add one or more genre top-100 URLs. Each list is downloaded, duplicates are collapsed, tracks you
  already listened to or that are already on the playlist are skipped, and the rest is searched on
  Tidal. Ambiguous matches land in the review queue, exactly like a pasted import.
</p>

{#if form?.error}
  <p
    class="mt-4 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
  >
    <TriangleAlert size={16} class="mt-0.5 shrink-0" aria-hidden="true" />
    {form.error}
  </p>
{/if}
{#if form?.success}
  <p
    class="mt-4 flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300"
  >
    <CircleCheck size={16} class="mt-0.5 shrink-0" aria-hidden="true" />
    {form.success}
  </p>
{/if}

<section class="mt-8 rounded-xl border border-line bg-panel p-6">
  <h2 class="flex items-center gap-2 text-lg font-medium">
    <KeyRound size={18} class="text-accent" aria-hidden="true" />
    Beatport login
  </h2>
  {#if data.configured}
    <p class="mt-1 text-sm text-muted">
      A login is saved. Beatport has no API keys for personal use, so these credentials are used to
      obtain an API token; both are encrypted in your database.
    </p>
  {:else}
    <p class="mt-1 text-sm text-muted">
      Beatport does not offer personal API keys, so the app signs in with your normal account to
      obtain a token. The username and password are encrypted in your database and only used for
      this.
    </p>
  {/if}

  <details class="mt-4" open={!data.configured}>
    <summary class="cursor-pointer text-sm text-slate-300">
      {data.configured ? 'Update login' : 'Add login'}
    </summary>

    <form
      method="POST"
      action="?/credentials"
      class="mt-4 max-w-md space-y-4"
      use:enhance={() => {
        savingLogin = true;
        return async ({ update }) => {
          try {
            await update();
          } finally {
            savingLogin = false;
          }
        };
      }}
    >
      <label class="block">
        <span class="text-sm text-muted">Username or email</span>
        <input
          type="text"
          name="username"
          required
          autocomplete="username"
          class="mt-1 w-full rounded-lg border border-line bg-ink px-3 py-2 text-slate-100 outline-none focus:border-accent"
        />
      </label>

      <label class="block">
        <span class="text-sm text-muted">Password</span>
        <input
          type="password"
          name="password"
          required
          autocomplete="current-password"
          class="mt-1 w-full rounded-lg border border-line bg-ink px-3 py-2 text-slate-100 outline-none focus:border-accent"
        />
      </label>

      <button
        type="submit"
        disabled={savingLogin}
        class="inline-flex items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm transition hover:border-accent/40 hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {#if savingLogin}
          <LoaderCircle size={14} class="animate-spin" aria-hidden="true" />
          Saving…
        {:else}
          <KeyRound size={14} aria-hidden="true" />
          Save login
        {/if}
      </button>
    </form>
  </details>
</section>

<section class="mt-6 rounded-xl border border-line bg-panel p-6">
  <h2 class="flex items-center gap-2 text-lg font-medium">
    <ListMusic size={18} class="text-accent" aria-hidden="true" />
    Genre lists
  </h2>
  <p class="mt-1 text-sm text-muted">
    One URL per line, up to 20. Only <code class="text-slate-300">/genre/&lt;name&gt;/&lt;id&gt;/top-100</code>
    links are accepted; <code class="text-slate-300">#</code> starts a comment.
  </p>

  <form
    method="POST"
    action="?/start"
    class="mt-4 space-y-4"
    use:enhance={() => {
      starting = true;
      return async ({ update }) => {
        try {
          await update();
        } finally {
          starting = false;
        }
      };
    }}
  >
    <label class="block">
      <span class="sr-only">Beatport top-100 URLs</span>
      <textarea
        name="urls"
        rows="5"
        spellcheck="false"
        class="w-full rounded-lg border border-line bg-ink px-3 py-2 font-mono text-sm text-slate-100 outline-none focus:border-accent"
      >{data.urls}</textarea>
    </label>

    <button
      type="submit"
      disabled={running || starting || !data.configured}
      class="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 font-medium text-ink transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
    >
      {#if running || starting}
        <LoaderCircle size={16} class="animate-spin" aria-hidden="true" />
        {starting && !running ? 'Starting…' : 'Running…'}
      {:else}
        <CloudDownload size={16} aria-hidden="true" />
        Fetch and import
      {/if}
    </button>
    {#if !data.configured}
      <span class="ml-2 text-xs text-muted">Save your Beatport login first.</span>
    {/if}
  </form>
</section>

{#if data.job}
  <section class="mt-6 rounded-xl border border-line bg-panel p-6">
    <h2 class="flex items-center gap-2 text-lg font-medium">
      <Activity size={18} class="text-accent" aria-hidden="true" />
      Progress
    </h2>
    <JobProgress initial={data.job} />
    {#if data.job.status !== 'running' && data.reviewCount > 0}
      <a href="/review" class="mt-5 inline-flex items-center gap-1.5 text-sm text-accent underline">
        Open the review queue
        <ArrowRight size={14} aria-hidden="true" />
      </a>
    {/if}
  </section>
{/if}
