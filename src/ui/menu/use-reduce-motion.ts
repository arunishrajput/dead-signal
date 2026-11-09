import type { SettingsStore } from '@game/stores/settings.store';
import { useEffect, useState } from 'react';
import { useStore } from 'zustand';

const QUERY = '(prefers-reduced-motion: reduce)';

const systemPrefers = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia(QUERY).matches;

/** The system's `prefers-reduced-motion`, followed live. */
export function useSystemReducedMotion(): boolean {
  const [system, setSystem] = useState(systemPrefers);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(QUERY);
    const update = (): void => setSystem(query.matches);
    query.addEventListener('change', update);
    update();
    return () => query.removeEventListener('change', update);
  }, []);
  return system;
}

/** Whether the menus hold still (GDD §11 Reduce Motion): the setting, or the system's wish. */
export function useReduceMotion(settings: SettingsStore): boolean {
  const setting = useStore(settings, (s) => s.accessibility.reduceMotion);
  const system = useSystemReducedMotion();
  return setting || system;
}
