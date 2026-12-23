<script lang="ts">
  import { LoaderCircle, LogIn } from '@lucide/svelte';
  import { enhance } from '$app/forms';

  interface Props {
    data: { next: string };
    form: { error?: string; next?: string } | null;
  }

  let { data, form }: Props = $props();
  let signingIn = $state(false);
</script>

<svelte:head>
  <title>Sign in · tidal-scrobbler</title>
</svelte:head>

<main class="min-h-dvh bg-ink text-slate-200 grid place-items-center px-6">
  <div class="w-full max-w-sm">
    <h1 class="text-2xl font-semibold tracking-tight">tidal-scrobbler</h1>
    <p class="mt-1 text-sm text-muted">Self-hosted playlist cleanup.</p>

    <form
      method="POST"
      class="mt-8 space-y-4"
      use:enhance={() => {
        signingIn = true;
        return async ({ update }) => {
          try {
            await update();
          } finally {
            signingIn = false;
          }
        };
      }}
    >
      <input type="hidden" name="next" value={data.next} />

      <label class="block">
        <span class="text-sm text-muted">Password</span>
        <input
          type="password"
          name="password"
          required
          class="mt-1 w-full rounded-lg border border-line bg-panel px-3 py-2 text-slate-100 outline-none focus:border-accent"
        />
      </label>

      {#if form?.error}
        <p class="text-sm text-red-400" role="alert">{form.error}</p>
      {/if}

      <button
        type="submit"
        disabled={signingIn}
        class="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 font-medium text-ink transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {#if signingIn}
          <LoaderCircle size={16} class="animate-spin" aria-hidden="true" />
          Signing in…
        {:else}
          <LogIn size={16} aria-hidden="true" />
          Sign in
        {/if}
      </button>
    </form>
  </div>
</main>
