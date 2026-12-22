import { LEAVE_REASONS, leaveFromReason, leaveReasonLabel, reasonFromLeave } from '@/lib/calendar/leave-reasons';

it('stores every reason so that it reads back the same, note included', () => {
  for (const { value, label } of LEAVE_REASONS) {
    for (const notes of ['', 'Back on Monday 14th']) {
      const stored = leaveFromReason(value, notes);
      expect(reasonFromLeave(stored)).toEqual({ reason: value, notes });
      expect(leaveReasonLabel(stored)).toBe(label);
    }
  }
});

it('stores Training in a way the server and older versions accept', () => {
  expect(leaveFromReason('training', ' Colour course ')).toEqual({ leave_type: 'other', notes: 'Training: Colour course' });
  expect(leaveFromReason('training', '')).toEqual({ leave_type: 'other', notes: 'Training' });
});

it('does not take a note that only mentions training for the reason', () => {
  expect(reasonFromLeave({ leave_type: 'other', notes: 'Training day' }).reason).toBe('other');
  expect(reasonFromLeave({ leave_type: 'annual', notes: 'Training' }).reason).toBe('annual');
  expect(leaveReasonLabel({ leave_type: 'something new', notes: null })).toBe('Other');
});
