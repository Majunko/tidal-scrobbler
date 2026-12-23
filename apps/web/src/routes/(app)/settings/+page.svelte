<script lang="ts">
  import { Database, KeyRound, ListMusic, LoaderCircle, Pencil, Save } from '@lucide/svelte';
  import { enhance } from '$app/forms';

  interface Props {
    data: {
      managedByEnv: boolean;
      playlistName: string | null;
      minLength: number;
      maxLength: number;
      dbBackend: 'sqlite' | 'postgres';
      backendSource: 'env' | 'bootstrap' | 'default';
      databaseUrlConfigured: boolean;
    };
    form: {
      error?: string;
      success?: string;
      database?: string;
      databaseError?: string;
    } | null;
  }

  let { data, form }: Props = $props();
  let testingDatabase = $state(false);
  let changingPassword = $state(false);
</script>

<svelte:head>
  <title>Settings · tidal-scrobbler</title>
</svelte:head>

<h1 class="text-3xl font-semibold tracking-tight">Settings</h1>

<section class="mt-8 rounded-xl border border-line bg-panel p-6">
  <div class="flex flex-wrap items-center justify-between gap-4">
    <div>
      <h2 class="flex items-center gap-2 text-lg font-medium">
        <ListMusic size={18} class="text-accent" aria-hidden="true" />
        Playlist
      </h2>
      <p class="mt-1 text-sm text-muted">{data.playlistName ?? 'No playlist selected yet.'}</p>
    </div>
    <a
      href="/settings/playlist?change=1"
      class="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm transition hover:border-accent/40 hover:text-slate-200"
    >
      <Pencil size={14} aria-hidden="true" />
      Change playlist
    </a>
  </div>
</section>

<section class="mt-6 rounded-xl border border-line bg-panel p-6">
  <div class="flex flex-wrap items-center justify-between gap-4">
    <div>
      <h2 class="flex items-center gap-2 text-lg font-medium">
        <Database size={18} class="text-accent" aria-hidden="true" />
        Database
      </h2>
      <p class="mt-1 text-sm text-muted">
        {data.dbBackend === 'postgres' ? 'PostgreSQL / Supabase' : 'SQLite'} · configured by
        {data.backendSource === 'env'
          ? 'the environment'
          : data.backendSource === 'bootstrap'
            ? 'the setup wizard'
            : 'the default'}
        {#if data.dbBackend === 'postgres' && !data.databaseUrlConfigured}
          · <span class="text-amber-400">connection string missing</span>
        {/if}
      </p>
    </div>
    <form
      method="POST"
      action="?/testDatabase"
      use:enhance={() => {
        testingDatabase = true;
        return async ({ update }) => {
          try {
            await update();
          } finally {
            testingDatabase = false;
          }
        };
      }}
    >
      <button
        type="submit"
        disabled={testingDatabase}
        class="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm transition hover:border-accent/40 hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {#if testingDatabase}
          <LoaderCircle size={14} class="animate-spin" aria-hidden="true" />
          Testing…
        {:else}
          Test connection
        {/if}
      </button>
    </form>
  </div>

  {#if form?.database}
    <p class="mt-3 text-sm text-emerald-400" role="status">{form.database}</p>
  {/if}
  {#if form?.databaseError}
    <p class="mt-3 text-sm text-red-400" role="alert">{form.databaseError}</p>
  {/if}

  <p class="mt-3 text-xs text-muted">
    To move existing SQLite data to PostgreSQL, run
    <code class="rounded bg-ink px-1 py-0.5 text-slate-300">pnpm migrate:postgres</code>
    from the repository root, then set <code class="rounded bg-ink px-1 py-0.5 text-slate-300">DB_BACKEND=postgres</code>
    and <code class="rounded bg-ink px-1 py-0.5 text-slate-300">DATABASE_URL</code>.
  </p>
</section>

<section class="mt-6 rounded-xl border border-line bg-panel p-6">
  <h2 class="flex items-center gap-2 text-lg font-medium">
    <KeyRound size={18} class="text-accent" aria-hidden="true" />
    Password
  </h2>

  {#if data.managedByEnv}
    <p class="mt-2 text-sm text-muted">
      This instance reads the password from <code class="text-slate-300">AUTH_PASSWORD</code>, so it
      cannot be changed here. Edit the variable and restart the container.
    </p>
  {:else}
    <p class="mt-2 text-sm text-muted">
      Changing the password signs out every other browser. This one stays signed in.
    </p>

    <form
      method="POST"
      action="?/password"
      class="mt-5 max-w-md space-y-4"
      use:enhance={() => {
        changingPassword = true;
        return async ({ update }) => {
          try {
            await update();
          } finally {
            changingPassword = false;
          }
        };
      }}
    >
      <label class="block">
        <span class="text-sm text-muted">Current password</span>
        <input
          type="password"
          name="current"
          required
          autocomplete="current-password"
          class="mt-1 w-full rounded-lg border border-line bg-ink px-3 py-2 text-slate-100 outline-none focus:border-accent"
        />
      </label>

      <label class="block">
        <span class="text-sm text-muted">New password</span>
        <input
          type="password"
          name="next"
          required
          minlength={data.minLength}
          maxlength={data.maxLength}
          autocomplete="new-password"
          class="mt-1 w-full rounded-lg border border-line bg-ink px-3 py-2 text-slate-100 outline-none focus:border-accent"
        />
        <span class="mt-1 block text-xs text-muted">At least {data.minLength} characters.</span>
      </label>

      <label class="block">
        <span class="text-sm text-muted">Repeat new password</span>
        <input
          type="password"
          name="confirm"
          required
          minlength={data.minLength}
          maxlength={data.maxLength}
          autocomplete="new-password"
          class="mt-1 w-full rounded-lg border border-line bg-ink px-3 py-2 text-slate-100 outline-none focus:border-accent"
        />
      </label>

      {#if form?.error}
        <p class="text-sm text-red-400" role="alert">{form.error}</p>
      {/if}
      {#if form?.success}
        <p class="text-sm text-emerald-400" role="status">{form.success}</p>
      {/if}

      <button
        type="submit"
        disabled={changingPassword}
        class="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 font-medium text-ink transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {#if changingPassword}
          <LoaderCircle size={16} class="animate-spin" aria-hidden="true" />
          Updating…
        {:else}
          <Save size={16} aria-hidden="true" />
          Update password
        {/if}
      </button>
    </form>
  {/if}
</section>
