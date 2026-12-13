<script lang="ts">
  import { AudioLines, ExternalLink, LogOut, Settings } from '@lucide/svelte';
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
    `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 transition sm:px-2.5 ${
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
      class="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2 px-6 py-3 sm:flex-nowrap"
    >
      <div class="mr-auto flex items-center gap-3 whitespace-nowrap sm:mr-0">
        <a
          href="/"
          class="inline-flex items-center gap-2 font-semibold tracking-tight transition hover:text-accent"
        >
          <AudioLines size={18} strokeWidth={2} class="text-accent" aria-hidden="true" />
          tidal-scrobbler
        </a>
        {#if data.mode === 'demo'}
          <span class="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-xs text-accent">
            demo
          </span>
        {/if}
      </div>

      <nav
        class="order-last flex w-full flex-wrap items-center justify-between gap-1 text-[13px] sm:order-none sm:w-auto sm:flex-nowrap sm:justify-start sm:text-sm"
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
          <Settings class="h-4 w-4 sm:hidden" size={16} strokeWidth={1.8} aria-hidden="true" />
          <span class="hidden sm:inline">Settings</span>
        </a>

        {#if data.authEnabled}
          <form method="POST" action="/logout">
            <button
              type="submit"
              aria-label="Sign out"
              class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-muted transition hover:bg-panel/60 hover:text-slate-200"
            >
              <LogOut class="h-4 w-4 sm:hidden" size={16} strokeWidth={1.8} aria-hidden="true" />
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
    <a
      class="inline-flex items-center gap-1 underline hover:text-slate-300"
      href="https://tidal.com"
      rel="noreferrer"
    >
      tidal.com
      <ExternalLink size={12} aria-hidden="true" />
    </a>
  </footer>
</div>
