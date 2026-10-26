/**
 * Renders audio off the main thread (P9.4, P9.6): one-shot synths by kind and seed, and the
 * reverb's impulse responses. Each reply is the request's id and its channels (transferred). A
 * few hundred milliseconds of synthesis at load would otherwise stall the frame.
 */
import type { SynthReply, SynthRequest } from '@engine/audio/dsp/calls';
import { renderCall } from '@engine/audio/dsp/calls';
import { renderImpulse } from '@engine/audio/dsp/impulse';

self.onmessage = (event: MessageEvent<SynthRequest>) => {
  const request = event.data;
  let channels: Float32Array[];
  if (request.kind === 'impulse') {
    const { left, right } = renderImpulse(request.spec, request.sampleRate, request.seed);
    channels = [left, right];
  } else {
    channels = [renderCall(request)];
  }
  const reply: SynthReply = { id: request.id, channels };
  self.postMessage(reply, { transfer: channels.map((c) => c.buffer) });
};
