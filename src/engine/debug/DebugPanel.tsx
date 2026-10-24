import { button, Leva, useControls } from 'leva';
import type { ReactElement } from 'react';
import { useSyncExternalStore } from 'react';
import type { DebugFolder } from './panel';
import { getDebugFolders, subscribeDebugFolders } from './panel';

// leva's `Schema` isn't exported from its root; it's useControls' first parameter minus the
// folder-name and function forms.
type LevaSchema = Exclude<Parameters<typeof useControls>[0], string | (() => unknown)>;
type OnChangeContext = { readonly initial: boolean };

/** leva calls `onChange` once on mount with the initial value; only real edits reach `set`. */
function changes<T>(set: (value: T) => void) {
  return (value: T, _path: string, ctx: OnChangeContext): void => {
    if (!ctx.initial) set(value);
  };
}

/** Maps registry controls to a leva schema. */
function toSchema(folder: DebugFolder): Record<string, unknown> {
  const schema: Record<string, unknown> = {};
  for (const [label, control] of Object.entries(folder)) {
    switch (control.kind) {
      case 'toggle':
        schema[label] = { value: control.get(), onChange: changes(control.set) };
        break;
      case 'number':
        schema[label] = {
          value: control.get(),
          min: control.min,
          max: control.max,
          step: control.step,
          onChange: changes(control.set),
        };
        break;
      case 'select':
        schema[label] = {
          value: control.get(),
          options: [...control.options],
          onChange: changes(control.set),
        };
        break;
      case 'button':
        schema[label] = button(() => control.run());
        break;
    }
  }
  return schema;
}

function Folder({ name, folder }: { readonly name: string; readonly folder: DebugFolder }): null {
  // leva's schema typing can't express a schema built at runtime; the shape is built above.
  useControls(name, () => toSchema(folder) as LevaSchema, [folder]);
  return null;
}

/**
 * The `?debug` leva panel: renders every folder in the debug registry. `mountDebugPanel()` loads it
 * with a dynamic import, so leva ships in its own chunk that a normal session never downloads.
 */
export function DebugPanel(): ReactElement {
  const folders = useSyncExternalStore(subscribeDebugFolders, getDebugFolders);
  return (
    <>
      <Leva collapsed={false} titleBar={{ title: 'Dead Signal debug' }} />
      {folders.map(([name, folder]) => (
        <Folder key={name} name={name} folder={folder} />
      ))}
    </>
  );
}
