import { LeaveTypeSetting } from '../models';

/** Starting leave types. The admin can change or add to these later. */
const defaults = [
  {
    code: 'casual',
    name: 'Casual Leave',
    yearlyQuota: 10,
    isPaid: true,
    allowHalfDay: true,
    carryForward: false,
    medicalNoteAfterDays: null,
  },
  {
    code: 'sick',
    name: 'Sick Leave',
    yearlyQuota: 8,
    isPaid: true,
    allowHalfDay: true,
    carryForward: false,
    medicalNoteAfterDays: 2,
  },
  {
    code: 'earned',
    name: 'Earned (Paid) Leave',
    yearlyQuota: 12,
    isPaid: true,
    allowHalfDay: true,
    carryForward: true,
    medicalNoteAfterDays: null,
  },
];

/** Creates the three starting leave types. Does nothing if any leave type already exists. */
export async function ensureLeaveTypeDefaults(): Promise<boolean> {
  if ((await LeaveTypeSetting.countDocuments()) > 0) return false;
  await LeaveTypeSetting.insertMany(defaults);
  return true;
}