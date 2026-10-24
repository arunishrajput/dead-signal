/**
 * Logging (ARCHITECTURE §19): levels, namespaces and a ring buffer of recent entries, shown in the
 * debug overlay and attached to the fatal-error screen. Not for per-frame use: each entry allocates.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const RANK: Readonly<Record<LogLevel | 'off', number>> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
  off: 4,
};

export type LogEntry = {
  /** `performance.now()` at write time. */
  readonly timeMs: number;
  readonly level: LogLevel;
  /** Subsystem: `render`, `scheduler`, `events`, `flags`… */
  readonly ns: string;
  readonly message: string;
  /** Extra context (often an Error). Kept by reference: don't pass large or mutable objects. */
  readonly data: unknown;
};

export type Logger = {
  readonly debug: (message: string, data?: unknown) => void;
  readonly info: (message: string, data?: unknown) => void;
  readonly warn: (message: string, data?: unknown) => void;
  readonly error: (message: string, data?: unknown) => void;
};

type ConsoleLike = Pick<Console, 'debug' | 'info' | 'warn' | 'error'>;

export type LogOptions = {
  /** Ring buffer size (default 500). */
  readonly capacity?: number;
  /** Entries below this level are discarded (default `info`). */
  readonly level?: LogLevel;
  /** Entries at or above this level are mirrored to the console (default `info` in dev, else `warn`). */
  readonly consoleLevel?: LogLevel | 'off';
  readonly now?: () => number;
  readonly console?: ConsoleLike;
};

export type Log = {
  logger(ns: string): Logger;
  write(level: LogLevel, ns: string, message: string, data?: unknown): void;
  /** The newest `count` entries (default all), oldest first. */
  tail(count?: number): LogEntry[];
  level: LogLevel;
  consoleLevel: LogLevel | 'off';
  clear(): void;
};

export function createLog(options: LogOptions = {}): Log {
  const capacity = options.capacity ?? 500;
  const now = options.now ?? (() => performance.now());
  const out = options.console ?? console;
  const ring: (LogEntry | undefined)[] = new Array(capacity);
  let next = 0;
  let size = 0;

  const log: Log = {
    level: options.level ?? 'info',
    consoleLevel: options.consoleLevel ?? (import.meta.env.DEV ? 'info' : 'warn'),
    write(level, ns, message, data) {
      if (RANK[level] < RANK[log.level]) return;
      const entry: LogEntry = { timeMs: now(), level, ns, message, data };
      ring[next] = entry;
      next = (next + 1) % capacity;
      size = Math.min(size + 1, capacity);
      if (RANK[level] >= RANK[log.consoleLevel]) {
        const text = `[${ns}] ${message}`;
        if (data === undefined) out[level](text);
        else out[level](text, data);
      }
    },
    logger(ns) {
      return {
        debug: (message, data) => log.write('debug', ns, message, data),
        info: (message, data) => log.write('info', ns, message, data),
        warn: (message, data) => log.write('warn', ns, message, data),
        error: (message, data) => log.write('error', ns, message, data),
      };
    },
    tail(count = size) {
      const n = Math.min(Math.max(count, 0), size);
      const result: LogEntry[] = [];
      for (let i = n; i > 0; i--) {
        const entry = ring[(next - i + capacity) % capacity];
        if (entry) result.push(entry);
      }
      return result;
    },
    clear() {
      ring.fill(undefined);
      next = 0;
      size = 0;
    },
  };
  return log;
}

/** One line per entry: `12.345s WARN  [render] message: detail`. */
export function formatEntry(entry: LogEntry): string {
  const seconds = (entry.timeMs / 1000).toFixed(3);
  const detail =
    entry.data instanceof Error
      ? `: ${entry.data.message}`
      : entry.data === undefined
        ? ''
        : `: ${safeStringify(entry.data)}`;
  return `${seconds}s ${entry.level.toUpperCase().padEnd(5)} [${entry.ns}] ${entry.message}${detail}`;
}

function safeStringify(value: unknown): string {
  try {
    return typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));
  } catch {
    return String(value);
  }
}

/**
 * The app-wide log. A deliberate singleton (CONVENTIONS §3): global error capture, the debug
 * overlay and the fatal screen all need the same ring buffer.
 */
export const log: Log = createLog();
