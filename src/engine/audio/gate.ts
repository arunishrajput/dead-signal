/**
 * A layer's connection that follows its level (P9.9b): attached while it should sound, detached
 * once it has been at zero for `holdS` (its fade-out). Chromium renders only what something
 * downstream pulls, and a gain eased to 0 still sends zeros that count as sound, so a silent bed,
 * a dry rain or a switched-off radio would otherwise cost its whole subgraph every block.
 * Attaching is immediate (the layer's own gain fades it in from 0).
 */
export type Gate = {
  /** Wants the layer audible (`level > 0`) or not. */
  set(level: number): void;
  readonly attached: boolean;
  dispose(): void;
};

export function createGate(from: AudioNode, to: AudioNode, holdS: number): Gate {
  let attached = false;
  let release: ReturnType<typeof setTimeout> | null = null;
  const clear = (): void => {
    if (release === null) return;
    clearTimeout(release);
    release = null;
  };
  return {
    set: (level) => {
      if (level > 0) {
        clear();
        if (!attached) {
          from.connect(to);
          attached = true;
        }
      } else if (attached && release === null) {
        release = setTimeout(() => {
          release = null;
          if (!attached) return;
          from.disconnect(to);
          attached = false;
        }, holdS * 1000);
      }
    },
    get attached() {
      return attached;
    },
    dispose: () => {
      clear();
      if (attached) from.disconnect(to);
      attached = false;
    },
  };
}
