<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
</script>

<div class="min-h-dvh bg-ink text-slate-200">
  <header class="border-b border-line">
    <div class="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
      <a
        href="/"
        class="inline-flex items-center gap-2 font-semibold tracking-tight transition hover:text-accent"
      >
        <img
          src="/logo.png"
          alt=""
          width="24"
          height="24"
          class="h-6 w-6 rounded-md object-cover"
          aria-hidden="true"
        />
        tidal-scrobbler
      </a>
      <span class="text-xs uppercase tracking-widest text-muted">setup</span>
    </div>
  </header>

  <main class="mx-auto max-w-5xl px-6 py-10">
    {@render children()}
  </main>
</div>
