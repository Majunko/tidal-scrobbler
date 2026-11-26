<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
</script>

<div class="min-h-dvh bg-ink text-slate-200">
  <header class="border-b border-line">
    <div class="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
      <span class="font-semibold tracking-tight">tidal-scrobbler</span>
      <span class="text-xs uppercase tracking-widest text-muted">setup</span>
    </div>
  </header>

  <main class="mx-auto max-w-3xl px-6 py-10">
    {@render children()}
  </main>
</div>
