import type { ReactElement } from 'react';
import { memo } from 'react';
import styles from './Jhola.module.css';
import type { Cell } from './jhola-model';
import { cellLabel, itemDefOf, itemText } from './jhola-model';

export type JholaCellProps = {
  readonly cell: Cell;
  /** The item's rendered picture, once drawn (`play.icons`). */
  readonly icon: string | undefined;
  readonly selected: boolean;
  /** The first item of a combine in progress. */
  readonly source: boolean;
  readonly onSelect: (key: string) => void;
  readonly onActivate: (key: string) => void;
  readonly onUse: (key: string) => void;
};

/**
 * One thing on the cloth (P11.4): a pocket of the bag, a hand, or a place in the pouch, with the
 * item's picture, its count or what's left of it. An option of the jhola's list: focusing it
 * selects it (roving focus), clicking it chooses it (a combine's second item), a double click
 * uses it.
 */
export const JholaCell = memo(function JholaCell({
  cell,
  icon,
  selected,
  source,
  onSelect,
  onActivate,
  onUse,
}: JholaCellProps): ReactElement {
  const item = cell.item;
  const def = item ? itemDefOf(item) : null;
  const classes = item ? styles.cell : `${styles.cell} ${styles.empty}`;
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the panel takes the keys for every cell (arrows, Enter, C, E)
    <div
      role="option"
      aria-selected={selected}
      aria-label={cellLabel(cell)}
      tabIndex={selected ? 0 : -1}
      className={classes}
      data-nav=""
      data-key={cell.key}
      data-place={cell.place}
      data-selected={selected || undefined}
      data-source={source || undefined}
      onFocus={() => onSelect(cell.key)}
      onClick={() => onActivate(cell.key)}
      onDoubleClick={() => onUse(cell.key)}
    >
      {item &&
        (icon ? (
          <img className={styles.icon} src={icon} alt="" draggable={false} />
        ) : (
          // Before its picture is drawn: the name's first letter, stitched.
          <span className={styles.placeholder} aria-hidden="true">
            {itemText(item).name.slice(0, 1)}
          </span>
        ))}
      {item && cell.charges !== null && def?.charges !== undefined && (
        <span className={styles.tag} aria-hidden="true">
          {cell.charges}
          <span className={styles.of}>/{def.charges}</span>
        </span>
      )}
      {item && cell.charges === null && cell.count > 1 && (
        <span className={styles.tag} aria-hidden="true">
          {cell.count}
        </span>
      )}
      {source && (
        <span className={styles.plus} aria-hidden="true">
          +
        </span>
      )}
    </div>
  );
});
