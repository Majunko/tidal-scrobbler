<script lang="ts">
  import { Database, KeyRound, LoaderCircle } from '@lucide/svelte';
  import { enhance } from '$app/forms';

  interface Props {
    data: {
      minLength: number;
      maxLength: number;
      backend: 'sqlite' | 'postgres';
      backendLocked: boolean;
      databaseUrlConfigured: boolean;
      databaseSsl: string;
    };
    form: { error?: string } | null;
  }

  let { data, form }: Props = $props();
  let backend = $state<'sqlite' | 'postgres'>('sqlite');
  let ssl = $state('require');
  let creating = $state(false);

  $effect.pre(() => {
    // Follow the server's initial choice (and any form re-render).
    backend = data.backend;
    ssl = data.databaseSsl;
  });
</script>

<svelte:head>
  <title>First run · tidal-scrobbler</title>
</svelte:head>

<main class="min-h-dvh bg-ink text-slate-200 grid place-items-center px-6 py-10">
  <div class="w-full max-w-sm">
    <h1 class="text-2xl font-semibold tracking-tight">tidal-scrobbler</h1>
    <p class="mt-1 text-sm text-muted">Self-hosted playlist cleanup.</p>

    <div class="mt-6 rounded-lg border border-line bg-panel px-4 py-3 text-sm text-muted">
      <p class="font-medium text-slate-200">First run</p>
      <p class="mt-2">
        The setup token was printed in the server log. Look for
        <code class="rounded bg-ink px-1 py-0.5 text-xs text-slate-300">tidal-scrobbler first run</code>
        in <code class="rounded bg-ink px-1 py-0.5 text-xs text-slate-300">docker compose logs</code>
        or your terminal. The password you create here is stored as a scrypt hash in the database.
      </p>
    </div>

    <form
      method="POST"
      class="mt-6 space-y-5"
      use:enhance={() => {
        creating = true;
        return async ({ update }) => {
          try {
            await update();
          } finally {
            creating = false;
          }
        };
      }}
    >
      <fieldset>
        <legend class="flex items-center gap-2 text-sm font-medium text-slate-200">
          <Database size={16} class="text-accent" aria-hidden="true" />
          Database
        </legend>
        <p class="mt-1 text-xs text-muted">
          SQLite keeps everything in the data volume. PostgreSQL works with a self-hosted
          server or a Supabase connection string and creates the tables automatically.
        </p>

        {#if data.backendLocked}
          <input type="hidden" name="backend" value={data.backend} />
          <p class="mt-3 rounded-lg border border-line bg-panel px-3 py-2 text-xs text-muted">
            The backend is fixed by <code class="text-slate-300">DB_BACKEND</code> in the
            environment. Change it there to switch.
          </p>
        {:else}
          <div class="mt-3 grid grid-cols-2 gap-2">
            <label
              class="cursor-pointer rounded-lg border px-3 py-2 text-sm transition {backend === 'sqlite'
                ? 'border-accent bg-accent/10 text-slate-100'
                : 'border-line bg-panel text-muted hover:border-accent/40'}"
            >
              <input type="radio" name="backend" value="sqlite" bind:group={backend} class="sr-only" />
              SQLite
              <span class="mt-0.5 block text-xs text-muted">Local file, zero setup</span>
            </label>
            <label
              class="cursor-pointer rounded-lg border px-3 py-2 text-sm transition {backend === 'postgres'
                ? 'border-accent bg-accent/10 text-slate-100'
                : 'border-line bg-panel text-muted hover:border-accent/40'}"
            >
              <input
                type="radio"
                name="backend"
                value="postgres"
                bind:group={backend}
                class="sr-only"
              />
              PostgreSQL
              <span class="mt-0.5 block text-xs text-muted">Self-hosted or Supabase</span>
            </label>
          </div>
        {/if}

        {#if backend === 'postgres'}
          <label class="mt-4 block">
            <span class="text-sm text-muted">Connection string</span>
            <input
              type="password"
              name="databaseUrl"
              autocomplete="off"
              spellcheck="false"
              placeholder={data.databaseUrlConfigured
                ? 'Configured — leave blank to keep it'
                : 'postgresql://user:pass@host:5432/db'}
              class="mt-1 w-full rounded-lg border border-line bg-panel px-3 py-2 font-mono text-sm text-slate-100 outline-none focus:border-accent"
            />
            <span class="mt-1 block text-xs text-muted">
              For Supabase use the pooler connection string (Connect → PostgreSQL → URI).
            </span>
          </label>

          <label class="mt-3 block">
            <span class="text-sm text-muted">TLS</span>
            <select
              name="ssl"
              bind:value={ssl}
              class="mt-1 w-full rounded-lg border border-line bg-panel px-3 py-2 text-sm text-slate-100 outline-none focus:border-accent"
            >
              <option value="require">Require</option>
              <option value="verify-full">Verify full certificate</option>
              <option value="disable">Disable (local server only)</option>
            </select>
          </label>
        {/if}
      </fieldset>

      <label class="block">
        <span class="text-sm text-muted">Setup token</span>
        <input
          type="password"
          name="token"
          required
          autocomplete="off"
          spellcheck="false"
          class="mt-1 w-full rounded-lg border border-line bg-panel px-3 py-2 font-mono text-slate-100 outline-none focus:border-accent"
        />
      </label>

      <label class="block">
        <span class="text-sm text-muted">New password</span>
        <input
          type="password"
          name="password"
          required
          minlength={data.minLength}
          maxlength={data.maxLength}
          autocomplete="new-password"
          class="mt-1 w-full rounded-lg border border-line bg-panel px-3 py-2 text-slate-100 outline-none focus:border-accent"
        />
        <span class="mt-1 block text-xs text-muted">At least {data.minLength} characters.</span>
      </label>

      <label class="block">
        <span class="text-sm text-muted">Repeat password</span>
        <input
          type="password"
          name="confirm"
          required
          minlength={data.minLength}
          maxlength={data.maxLength}
          autocomplete="new-password"
          class="mt-1 w-full rounded-lg border border-line bg-panel px-3 py-2 text-slate-100 outline-none focus:border-accent"
        />
      </label>

      {#if form?.error}
        <p class="text-sm text-red-400" role="alert">{form.error}</p>
      {/if}

      <button
        type="submit"
        disabled={creating}
        class="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 font-medium text-ink transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {#if creating}
          <LoaderCircle size={16} class="animate-spin" aria-hidden="true" />
          Creating…
        {:else}
          <KeyRound size={16} aria-hidden="true" />
          Create password
        {/if}
      </button>
    </form>
  </div>
</main>
