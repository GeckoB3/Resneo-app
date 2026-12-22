import type { LeaveType } from '@/types/availability-manage';

/**
 * Why a calendar is off (UX audit SE-14). Three of these are the stored `leave_type`. Training has no
 * value of its own, so it is stored as `other` with a note that starts "Training", which any version
 * of either app shows as it is. The same rules as the web's `src/lib/calendar/leave-reasons.ts`.
 */
export type LeaveReason = 'annual' | 'sick' | 'training' | 'other';

export const LEAVE_REASONS: readonly { value: LeaveReason; label: string }[] = [
  { value: 'annual', label: 'Holiday' },
  { value: 'sick', label: 'Sick' },
  { value: 'training', label: 'Training' },
  { value: 'other', label: 'Other' },
];

const TRAINING_NOTE = /^training(?:$|:\s*)/i;

export function reasonFromLeave(leave: { leave_type: LeaveType | string; notes: string | null }): { reason: LeaveReason; notes: string } {
  const notes = leave.notes ?? '';
  if (leave.leave_type === 'other' && TRAINING_NOTE.test(notes.trim())) {
    return { reason: 'training', notes: notes.trim().replace(TRAINING_NOTE, '') };
  }
  const reason = LEAVE_REASONS.find((r) => r.value !== 'training' && r.value === leave.leave_type)?.value;
  return { reason: reason ?? 'other', notes };
}

export function leaveFromReason(reason: LeaveReason, notes: string): { leave_type: LeaveType; notes: string | null } {
  const text = notes.trim();
  if (reason !== 'training') return { leave_type: reason, notes: text || null };
  return { leave_type: 'other', notes: text ? `Training: ${text}` : 'Training' };
}

/** "Holiday", "Training" and so on, for a list. */
export function leaveReasonLabel(leave: { leave_type: LeaveType | string; notes: string | null }): string {
  const { reason } = reasonFromLeave(leave);
  return LEAVE_REASONS.find((r) => r.value === reason)?.label ?? 'Other';
}
