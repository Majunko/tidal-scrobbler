<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    data: { mode: 'demo' | 'live'; authEnabled: boolean; reviewCount: number };
    children: Snippet;
  }

  let { data, children }: Props = $props();
</script>

<div class="min-h-dvh bg-ink text-slate-200">
  <header class="border-b border-line">
    <div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-4">
      <div class="flex items-center gap-3">
        <a href="/" class="font-semibold tracking-tight transition hover:text-accent">
          tidal-scrobbler
        </a>
        {#if data.mode === 'demo'}
          <span class="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-xs text-accent">
            demo
          </span>
        {/if}
      </div>

      <nav class="flex items-center gap-5 text-sm">
        <a href="/" class="text-muted transition hover:text-slate-200">Dashboard</a>
        <a href="/import" class="text-muted transition hover:text-slate-200">Import</a>
        <a href="/review" class="text-muted transition hover:text-slate-200">
          Review
          {#if data.reviewCount > 0}
            <span class="ml-1 rounded-full bg-accent/15 px-2 py-0.5 text-xs tabular-nums text-accent">
              {data.reviewCount}
            </span>
          {/if}
        </a>
        {#if data.authEnabled}
          <form method="POST" action="/logout">
            <button type="submit" class="text-muted transition hover:text-slate-200">
              Sign out
            </button>
          </form>
        {/if}
      </nav>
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
