<script lang="ts">
  import { KeyRound } from '@lucide/svelte';

  interface Props {
    data: { minLength: number; maxLength: number };
    form: { error?: string } | null;
  }

  let { data, form }: Props = $props();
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

    <form method="POST" class="mt-6 space-y-4">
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
        class="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 font-medium text-ink transition hover:opacity-90"
      >
        <KeyRound size={16} aria-hidden="true" />
        Create password
      </button>
    </form>
  </div>
</main>
