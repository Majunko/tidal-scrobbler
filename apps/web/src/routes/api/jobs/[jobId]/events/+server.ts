import { error } from '@sveltejs/kit';
import { getJobSnapshot, subscribeJob } from '../../../../../lib/server/jobs';
import type { RequestHandler } from './$types';

/**
 * Server-sent events with the job state. The first frame is the current
 * snapshot, so a page reload mid-job shows the right progress immediately.
 */
export const GET: RequestHandler = async ({ params, request }) => {
  const id = params.jobId;
  if (!getJobSnapshot(id)) throw error(404, 'Job not found');

  const encoder = new TextEncoder();
  let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;
  let closed = false;
  let unsubscribe: () => void = () => {};
  let heartbeat: ReturnType<typeof setInterval> | undefined;

  const close = (): void => {
    if (closed) return;
    closed = true;
    unsubscribe();
    if (heartbeat) clearInterval(heartbeat);
    try {
      controllerRef?.close();
    } catch {
      // already closed by the client
    }
  };

  const send = (event: string, data: unknown): void => {
    if (closed || !controllerRef) return;
    controllerRef.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
  };

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controllerRef = controller;

      unsubscribe = subscribeJob(id, (snapshot) => {
        send('state', snapshot);
        if (snapshot.status !== 'running') {
          send('end', { status: snapshot.status });
          close();
        }
      });

      const current = getJobSnapshot(id);
      if (current) {
        send('state', current);
        if (current.status !== 'running') {
          send('end', { status: current.status });
          close();
        }
      }

      if (!closed) heartbeat = setInterval(() => send('ping', {}), 15_000);
      request.signal.addEventListener('abort', close);
    },

    cancel() {
      close();
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream',
      'cache-control': 'no-store',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
};
