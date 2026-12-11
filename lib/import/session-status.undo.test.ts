import { canUndo, undoLabel } from './session-status';

describe('canUndo: the server decides (web review B5, P1, P6)', () => {
  it('follows the server: a failed import that wrote rows, and finishing a stopped Undo', () => {
    expect(canUndo({ status: 'failed', undone_at: null, undo_allowed: true, undo_kind: 'window' })).toBe(true);
    expect(canUndo({ status: 'complete', undone_at: null, undo_allowed: true, undo_kind: 'finish' })).toBe(true);
  });

  it('never offers Undo once the server says no, past the 24 hours', () => {
    expect(canUndo({ status: 'complete', undone_at: null, undo_available_until: '2999-01-01T00:00:00Z', undo_allowed: false })).toBe(false);
  });

  it('an older server: a complete import inside its window only', () => {
    const now = new Date('2026-12-11T12:00:00Z');
    expect(canUndo({ status: 'complete', undone_at: null, undo_available_until: '2026-12-12T00:00:00Z' }, now)).toBe(true);
    expect(canUndo({ status: 'complete', undone_at: null, undo_available_until: '2026-12-10T00:00:00Z' }, now)).toBe(false);
  });

  it('a stalled import says what pressing it does', () => {
    expect(undoLabel({ status: 'importing', undone_at: null, undo_kind: 'stalled' })).toBe('Stop and undo');
    expect(undoLabel({ status: 'complete', undone_at: null, undo_kind: 'window' })).toBe('Undo');
  });
});
