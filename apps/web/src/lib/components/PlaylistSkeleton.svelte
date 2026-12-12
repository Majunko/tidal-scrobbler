<div class="mt-6" aria-busy="true">
  <div class="flex flex-col gap-3 sm:flex-row">
    <div class="h-10 flex-1 animate-pulse rounded-lg bg-panel"></div>
    <div class="h-10 animate-pulse rounded-lg bg-panel sm:w-56"></div>
  </div>

  <div class="mt-6 space-y-2">
    {#each Array.from({ length: 5 }) as _, index (index)}
      <div class="h-14 animate-pulse rounded-lg border border-line bg-panel"></div>
    {/each}
  </div>

  <p class="sr-only" role="status">Loading playlists…</p>
</div>
