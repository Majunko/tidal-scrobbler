<script lang="ts">
  import type { Snippet } from 'svelte';
  import { onNavigate } from '$app/navigation';
  import { navigating } from '$app/state';
  import '../app.css';

  let { children }: { children: Snippet } = $props();

  type ViewTransitionDocument = Document & {
    startViewTransition?: (callback: () => Promise<void> | void) => { finished: Promise<void> };
  };

  const depth = (pathname: string): number => pathname.split('/').filter(Boolean).length;

  /**
   * View Transitions instead of Svelte transitions: the latter keep both pages
   * mounted, which delays the new content and causes scroll jumps.
   */
  onNavigate((navigation) => {
    const doc = document as ViewTransitionDocument;
    if (!doc.startViewTransition) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const from = navigation.from?.url.pathname ?? '';
    const to = navigation.to?.url.pathname ?? '';
    const goingBack =
      navigation.type === 'popstate' ? navigation.delta < 0 : depth(to) < depth(from);

    document.documentElement.dataset.nav = goingBack ? 'back' : 'forward';

    return new Promise<void>((resolve) => {
      doc.startViewTransition?.(async () => {
        resolve();
        await navigation.complete;
      });
    });
  });
</script>

{#if navigating.to}
  <div class="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-accent/15">
    <div class="nav-progress h-full w-1/4 bg-accent"></div>
  </div>
{/if}

{@render children()}
