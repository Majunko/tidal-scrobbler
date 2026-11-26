<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    data: { mode: 'demo' | 'live'; authEnabled: boolean };
    children: Snippet;
  }

  let { data, children }: Props = $props();
</script>

<div class="min-h-dvh bg-ink text-slate-200">
  <header class="border-b border-line">
    <div class="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4">
      <div class="flex items-center gap-3">
        <span class="font-semibold tracking-tight">tidal-scrobbler</span>
        {#if data.mode === 'demo'}
          <span class="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-xs text-accent">
            demo
          </span>
        {/if}
      </div>

      <div class="flex items-center gap-4 text-sm">
        {#if data.mode === 'demo'}
          <span class="text-muted">Sample data · no Tidal account connected</span>
        {:else if data.authEnabled}
          <form method="POST" action="/logout">
            <button type="submit" class="text-muted transition hover:text-slate-200">
              Sign out
            </button>
          </form>
        {/if}
      </div>
    </div>
  </header>

  <main class="mx-auto max-w-5xl px-6 py-10">
    {@render children()}
  </main>

  <footer class="mx-auto max-w-5xl px-6 pb-10 text-xs text-muted">
    Personal, non-commercial use. Not affiliated with TIDAL.
    <a class="underline hover:text-slate-300" href="https://tidal.com" rel="noreferrer">tidal.com</a>
  </footer>
</div>
