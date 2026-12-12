<script lang="ts">
  import type { Snippet } from 'svelte';
  import { onNavigate } from '$app/navigation';
  import { navigating } from '$app/state';
  import '../app.css';

  let { children }: { children: Snippet } = $props();

  type ViewTransitionDocument = Document & {
    startViewTransition?: (callback: () => Promise<void> | void) => { finished: Promise<void> };
  };

  /**
   * Classic cross-fade between pages. View Transitions are still used (instead
   * of Svelte transitions) because they do not keep both pages mounted, so the
   * new content is not delayed and scroll position is preserved.
   */
  onNavigate((navigation) => {
    const doc = document as ViewTransitionDocument;
    if (!doc.startViewTransition) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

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
