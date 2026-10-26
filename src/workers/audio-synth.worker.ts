/**
 * Renders one-shot synths off the main thread (P9.4): each request is a call kind and seed, each
 * reply its samples (transferred). A few hundred milliseconds of synthesis at load would otherwise
 * stall the frame.
 */
import type { CallRequest } from '@engine/audio/dsp/calls';
import { renderCall } from '@engine/audio/dsp/calls';

self.onmessage = (event: MessageEvent<CallRequest>) => {
  const { id, ...request } = event.data;
  const samples = renderCall(request);
  self.postMessage({ id, samples }, { transfer: [samples.buffer] });
};
