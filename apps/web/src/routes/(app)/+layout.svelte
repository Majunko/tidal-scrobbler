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
    `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 transition ${
      isActive(href)
        ? 'bg-panel text-slate-100'
        : 'text-muted hover:bg-panel/60 hover:text-slate-200'
    }`;
</script>

<div class="min-h-dvh bg-ink text-slate-200">
  <header
    class="sticky top-0 z-40 border-b border-line bg-ink/85 backdrop-blur supports-[backdrop-filter]:bg-ink/70"
  >
    <div
      class="mx-auto grid max-w-5xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-6 py-3"
    >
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

      <nav
        class="-mx-1 flex items-center gap-1 overflow-x-auto px-1 text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        aria-label="Main"
      >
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
            <span
              class="ml-0.5 rounded-full bg-accent/15 px-2 py-0.5 text-xs tabular-nums text-accent"
              aria-hidden="true"
            >
              {data.reviewCount}
            </span>
            <span class="sr-only">, {data.reviewCount} pending</span>
          {/if}
        </a>
      </nav>

      <div class="flex items-center gap-1 text-sm">
        <a
          href="/settings"
          class={linkClass('/settings')}
          aria-current={isActive('/settings') ? 'page' : undefined}
          aria-label="Settings"
        >
          <svg
            class="h-4 w-4 sm:hidden"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            aria-hidden="true"
          >
            <path stroke-linecap="round" d="M4 7h9M19 7h1M4 17h3M13 17h7" />
            <circle cx="15.5" cy="7" r="2.5" />
            <circle cx="9.5" cy="17" r="2.5" />
          </svg>
          <span class="hidden sm:inline">Settings</span>
        </a>

        {#if data.authEnabled}
          <form method="POST" action="/logout">
            <button
              type="submit"
              aria-label="Sign out"
              class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-muted transition hover:bg-panel/60 hover:text-slate-200"
            >
              <svg
                class="h-4 w-4 sm:hidden"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                aria-hidden="true"
              >
                <path stroke-linecap="round" d="M15 12H5m0 0 3-3m-3 3 3 3" />
                <path stroke-linecap="round" d="M11 5H7a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4" />
              </svg>
              <span class="hidden sm:inline">Sign out</span>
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
