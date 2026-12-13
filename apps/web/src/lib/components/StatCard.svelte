<script lang="ts">
  import type { Component } from 'svelte';

  interface Props {
    label: string;
    value: number | null;
    suffix: string;
    href?: string;
    icon?: Component<{ size?: number | string; strokeWidth?: number; class?: string }>;
  }

  let { label, value, suffix, href, icon }: Props = $props();
</script>

{#snippet body()}
  {@const Icon = icon}
  <p class="flex items-center gap-2 text-sm text-muted">
    {#if icon}
      <span
        class="flex h-8 w-8 items-center justify-center rounded-lg bg-ink/70 text-accent"
        aria-hidden="true"
      >
        <Icon size={16} strokeWidth={1.8} />
      </span>
    {/if}
    {label}
  </p>
  <p class="mt-2 text-3xl font-semibold tabular-nums">
    {value === null ? '—' : value.toLocaleString('en-US')}
  </p>
  <p class="mt-1 text-xs text-muted">{suffix}</p>
{/snippet}

{#if href}
  <a
    {href}
    class="block rounded-xl border border-line bg-panel p-5 transition hover:border-accent/40"
  >
    {@render body()}
  </a>
{:else}
  <div class="rounded-xl border border-line bg-panel p-5">
    {@render body()}
  </div>
{/if}
