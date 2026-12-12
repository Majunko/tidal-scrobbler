<script lang="ts">
  interface Props {
    label: string;
    value: number | null;
    suffix: string;
    href?: string;
  }

  let { label, value, suffix, href }: Props = $props();
</script>

{#snippet body()}
  <p class="text-sm text-muted">{label}</p>
  <p class="mt-2 text-3xl font-semibold tabular-nums">{value ?? '—'}</p>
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
