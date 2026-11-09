import type { SaveSummary } from '@engine/save/manager';
import { describe, expect, it } from 'vitest';
import {
  chapterLabel,
  gameTime,
  placeName,
  safeThumbnail,
  savedAtLabel,
  slotLabel,
  slotRows,
} from './slot-list';

const ok = (
  slot: string,
  savedAt: number,
  meta: Record<string, string | number | boolean> = {},
  thumbnail?: string,
): SaveSummary => ({ slot, status: 'ok', savedAt, gameVersion: '0.0.0', meta, thumbnail });
const damaged = (slot: string): SaveSummary => ({ slot, status: 'damaged', reason: 'bad' });

describe('chapterLabel', () => {
  it('names the prologue and the nights', () => {
    expect(chapterLabel(0)).toBe('Prologue');
    expect(chapterLabel(1)).toBe('Night 1');
    expect(chapterLabel(7)).toBe('Night 7');
    expect(chapterLabel('3')).toBe('Night 3');
  });

  it('falls back for a missing or odd chapter', () => {
    for (const odd of [undefined, -1, 2.5, 'two', true, Number.NaN, 5000]) {
      expect(chapterLabel(odd)).toBe('Saved game');
    }
  });
});

describe('gameTime', () => {
  it('reads HH:MM and pads it', () => {
    expect(gameTime('23:40')).toBe('23:40');
    expect(gameTime('7:05')).toBe('07:05');
    expect(gameTime(' 00:00 ')).toBe('00:00');
  });

  it('reads minutes since midnight', () => {
    expect(gameTime(23 * 60 + 55)).toBe('23:55');
  });

  it('gives null for anything else', () => {
    for (const odd of [undefined, '24:00', '12:60', 'noon', 1440, -5, false]) {
      expect(gameTime(odd)).toBeNull();
    }
  });
});

describe('placeName, safeThumbnail, slotLabel', () => {
  it('trims places and drops empty ones', () => {
    expect(placeName(' The dhaba ')).toBe('The dhaba');
    expect(placeName('')).toBeNull();
    expect(placeName(3)).toBeNull();
    expect(placeName('x'.repeat(80))).toHaveLength(48);
  });

  it('shows only inline raster images', () => {
    expect(safeThumbnail('data:image/jpeg;base64,AAAA')).toBe('data:image/jpeg;base64,AAAA');
    expect(safeThumbnail('https://example.com/x.jpg')).toBeNull();
    expect(safeThumbnail('data:image/svg+xml;base64,AAAA')).toBeNull();
    expect(safeThumbnail(undefined)).toBeNull();
  });

  it('names the slots', () => {
    expect(slotLabel('slot-1')).toBe('Slot 1');
    expect(slotLabel('slot-3')).toBe('Slot 3');
    expect(slotLabel('auto')).toBe('Autosave');
  });
});

describe('slotRows (load)', () => {
  it('lists every save, the autosave included, newest first, damaged ones last', () => {
    const rows = slotRows('load', [
      ok('slot-1', 100),
      damaged('slot-2'),
      ok('auto', 300),
      ok('slot-3', 200),
    ]);
    expect(rows.map((r) => r.slot)).toEqual(['auto', 'slot-3', 'slot-1', 'slot-2']);
    expect(rows.map((r) => r.state)).toEqual(['ok', 'ok', 'ok', 'damaged']);
    expect(rows[3]?.note).toMatch(/sets it aside/);
  });

  it('reads the meta into the row', () => {
    const [row] = slotRows('load', [
      ok(
        'slot-2',
        5,
        { chapter: 2, time: '23:40', place: 'The dhaba' },
        'data:image/jpeg;base64,QQ==',
      ),
    ]);
    expect(row).toMatchObject({
      slot: 'slot-2',
      slotLabel: 'Slot 2',
      title: 'Night 2',
      time: '23:40',
      place: 'The dhaba',
      savedAt: 5,
      thumbnail: 'data:image/jpeg;base64,QQ==',
    });
  });

  it('lists an older save without meta', () => {
    const [row] = slotRows('load', [ok('slot-1', 5)]);
    expect(row).toMatchObject({ title: 'Saved game', time: null, place: null, thumbnail: null });
  });

  it('skips slots this build does not know and lists nothing when there is nothing', () => {
    expect(slotRows('load', [ok('slot-9', 1)])).toEqual([]);
    expect(slotRows('load', [])).toEqual([]);
  });
});

describe('slotRows (save)', () => {
  it('shows the three manual slots in order, empty ones included, never the autosave', () => {
    const rows = slotRows('save', [ok('auto', 9), ok('slot-2', 1), damaged('slot-3')]);
    expect(rows.map((r) => [r.slot, r.state])).toEqual([
      ['slot-1', 'empty'],
      ['slot-2', 'ok'],
      ['slot-3', 'damaged'],
    ]);
    expect(rows[0]?.title).toBe('Empty');
    expect(rows[2]?.note).toMatch(/replaces it/);
  });
});

describe('savedAtLabel', () => {
  it('says when it was saved', () => {
    const format = new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
    expect(savedAtLabel(Date.UTC(2026, 10, 9, 14, 5), format)).toBe('Saved 9 Nov 2026');
  });
});
