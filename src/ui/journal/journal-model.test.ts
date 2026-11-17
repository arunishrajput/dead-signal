import { describe, expect, it } from 'vitest';
import { journalView, stepTab, trackerView } from './journal-model';

describe('the diary', () => {
  it('lists open objectives newest first, the optional last, and done ones apart', () => {
    const view = journalView(
      {
        objectives: {
          'objective:prologue.rest': 'done',
          'objective:story.tales': 'active',
          'objective:n1.midnight': 'done',
          'objective:n1.riddle': 'active',
        },
        opened: [
          'objective:prologue.rest',
          'objective:story.tales',
          'objective:n1.midnight',
          'objective:n1.riddle',
        ],
        notes: ['note:n1.gate-chained', 'note:n1.mast-lights'],
      },
      ['tale:03', 'tale:01'],
    );
    expect(view.now.map((o) => o.id)).toEqual(['objective:n1.riddle', 'objective:story.tales']);
    expect(view.now[1]?.optional).toBe(true);
    expect(view.done.map((o) => o.id)).toEqual([
      'objective:n1.midnight',
      'objective:prologue.rest',
    ]);
    expect(view.now[0]?.title).toBe('Answer the riddle');
    expect(view.tales).toHaveLength(25);
    expect(view.talesFound).toBe(2);
    expect(view.tales[0]).toMatchObject({
      number: 1,
      found: true,
      title: 'The Truck That Kept Running',
    });
    expect(view.tales[1]?.found).toBe(false);
    expect(view.notes.map((n) => n.id)).toEqual(['note:n1.mast-lights', 'note:n1.gate-chained']);
  });

  it('shows ids it no longer knows instead of failing', () => {
    const view = journalView(
      {
        objectives: { 'objective:old.gone': 'active' },
        opened: ['objective:old.gone'],
        notes: ['note:old.x'],
      },
      ['tale:99'],
    );
    expect(view.now[0]?.title).toBe('objective:old.gone');
    expect(view.notes[0]?.text).toBe('note:old.x');
    expect(view.talesFound).toBe(0);
  });

  it('steps between pages, wrapping', () => {
    expect(stepTab('objectives', 1)).toBe('tales');
    expect(stepTab('notes', 1)).toBe('objectives');
    expect(stepTab('objectives', -1)).toBe('notes');
  });
});

describe('the completion tracker (P16.7)', () => {
  it('counts papers read, broadcasts heard and shrine lamps lit against their wholes', () => {
    const t = trackerView(
      ['doc:vikram-log', 'doc:vikram-log', 'doc:gone'],
      ['tale:01', 'tale:02', 'tale:03'],
      ['poi:sthaan-old-road', 'poi:dhaba'],
    );
    expect(t.papers.n).toBe(1);
    expect(t.papers.total).toBeGreaterThanOrEqual(19);
    // Tale 1 is a tape; 2 and 3 were on the air (of the 12 broadcast tales).
    expect(t.broadcasts).toEqual({ n: 2, total: 12 });
    expect(t.shrines).toEqual({ n: 1, total: 8 });
  });
});
