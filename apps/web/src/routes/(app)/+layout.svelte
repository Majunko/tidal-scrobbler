<script lang="ts">
  import { page } from '$app/state';
  import type { Snippet } from 'svelte';

  interface Props {
    data: { mode: 'demo' | 'live'; authEnabled: boolean; reviewCount: number };
    children: Snippet;
  }

  let { data, children }: Props = $props();

  const path = $derived(page.url.pathname);

  const isActive = (href: string): boolean =>
    href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`);

  /** Muted links turn into a soft pill for the current section. */
  const linkClass = (href: string): string =>
    `rounded-lg px-2.5 py-1.5 transition ${
      isActive(href)
        ? 'bg-panel text-slate-100'
        : 'text-muted hover:bg-panel/60 hover:text-slate-200'
    }`;
</script>

<div class="min-h-dvh bg-ink text-slate-200">
  <header class="border-b border-line">
    <div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-3">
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

      <nav class="flex flex-wrap items-center gap-1 text-sm" aria-label="Main">
        <a href="/" class={linkClass('/')} aria-current={isActive('/') ? 'page' : undefined}>
          Dashboard
        </a>
        {#if data.mode === 'live'}
          <a
            href="/beatport"
            class={linkClass('/beatport')}
            aria-current={isActive('/beatport') ? 'page' : undefined}
          >
            Beatport
          </a>
        {/if}
        <a
          href="/import"
          class={linkClass('/import')}
          aria-current={isActive('/import') ? 'page' : undefined}
        >
          Import
        </a>
        <a
          href="/review"
          class={linkClass('/review')}
          aria-current={isActive('/review') ? 'page' : undefined}
        >
          Review
          {#if data.reviewCount > 0}
            <span class="ml-1 rounded-full bg-accent/15 px-2 py-0.5 text-xs tabular-nums text-accent">
              {data.reviewCount}
            </span>
          {/if}
        </a>

        <span class="mx-1 hidden h-4 w-px bg-line sm:block" aria-hidden="true"></span>

        <a
          href="/settings"
          class={linkClass('/settings')}
          aria-current={isActive('/settings') ? 'page' : undefined}
        >
          Settings
        </a>

        {#if data.authEnabled}
          <form method="POST" action="/logout">
            <button
              type="submit"
              class="rounded-lg px-2.5 py-1.5 text-muted transition hover:bg-panel/60 hover:text-slate-200"
            >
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
