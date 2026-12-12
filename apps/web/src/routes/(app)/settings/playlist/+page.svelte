<script lang="ts">
  import PlaylistStep from '../../../../lib/components/PlaylistStep.svelte';
  import type { PlaylistStepData } from '../../../../lib/playlist-types';

  interface Props {
    data: PlaylistStepData;
    form: { error?: string } | null;
  }

  let { data, form }: Props = $props();
</script>

<PlaylistStep {data} {form} />
