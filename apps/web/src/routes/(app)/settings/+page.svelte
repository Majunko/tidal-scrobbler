<script lang="ts">
  import { KeyRound, ListMusic, Pencil, Save } from '@lucide/svelte';

  interface Props {
    data: {
      managedByEnv: boolean;
      playlistName: string | null;
      minLength: number;
      maxLength: number;
    };
    form: { error?: string; success?: string } | null;
  }

  let { data, form }: Props = $props();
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

    <form method="POST" action="?/password" class="mt-5 max-w-md space-y-4">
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
        class="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 font-medium text-ink transition hover:opacity-90"
      >
        <Save size={16} aria-hidden="true" />
        Update password
      </button>
    </form>
  {/if}
</section>
