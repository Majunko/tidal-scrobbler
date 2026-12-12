<script lang="ts">
  import type { Snippet } from 'svelte';
  import { navigating } from '$app/state';
  import '../app.css';

  let { children }: { children: Snippet } = $props();
</script>

{#if navigating.to}
  <div class="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-accent/15">
    <div class="nav-progress h-full w-1/4 bg-accent"></div>
  </div>
{/if}

{@render children()}
