<script lang="ts">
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
      <h2 class="text-lg font-medium">Playlist</h2>
      <p class="mt-1 text-sm text-muted">{data.playlistName ?? 'No playlist selected yet.'}</p>
    </div>
    <a
      href="/settings/playlist?change=1"
      class="rounded-lg border border-line px-3 py-1.5 text-sm transition hover:border-accent/40 hover:text-slate-200"
    >
      Change playlist
    </a>
  </div>
</section>

<section class="mt-6 rounded-xl border border-line bg-panel p-6">
  <h2 class="text-lg font-medium">Password</h2>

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
        class="rounded-lg bg-accent px-4 py-2 font-medium text-ink transition hover:opacity-90"
      >
        Update password
      </button>
    </form>
  {/if}
</section>
