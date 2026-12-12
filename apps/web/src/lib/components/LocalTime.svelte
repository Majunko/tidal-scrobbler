<script lang="ts">
  interface Props {
    iso: string;
    format?: 'date' | 'time' | 'datetime';
    fallback?: string;
  }

  let { iso, format = 'datetime', fallback = '…' }: Props = $props();

  // Rendered on the client only: the server does not know the browser timezone,
  // and formatting it there would either be wrong or cause a hydration mismatch.
  let text = $state('');

  $effect(() => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
      text = '';
      return;
    }

    if (format === 'time') {
      text = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } else if (format === 'date') {
      text = date.toLocaleDateString([], { dateStyle: 'medium' });
    } else {
      text = date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    }
  });
</script>

<time datetime={iso}>{text || fallback}</time>
