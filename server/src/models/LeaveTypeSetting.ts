import { Schema, model } from 'mongoose';

/** One kind of leave the organisation offers (casual, sick, earned, unpaid, ...). Edited by the admin. */
export interface ILeaveTypeSetting {
  /** Short unique key, lowercase letters, numbers and underscores. Example: "casual". */
  code: string;
  name: string;
  /** Days given to each employee per year. */
  yearlyQuota: number;
  isPaid: boolean;
  allowHalfDay: boolean;
  /** Do unused days roll over into next year? */
  carryForward: boolean;
  /** Most days that can roll over into next year. null = all unused days. Only used when carryForward is on. */
  carryForwardCap: number | null;
  /** Ask for a medical note when a request is longer than this many days. null = never. */
  medicalNoteAfterDays: number | null;
  isActive: boolean;
}

const schema = new Schema<ILeaveTypeSetting>(
  {
    code: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[a-z0-9_]+$/ },
    name: { type: String, required: true, trim: true },
    yearlyQuota: { type: Number, default: 0, min: 0, max: 366 },
    isPaid: { type: Boolean, default: true },
    allowHalfDay: { type: Boolean, default: true },
    carryForward: { type: Boolean, default: false },
    carryForwardCap: { type: Number, default: null, min: 0, max: 366 },
    medicalNoteAfterDays: { type: Number, default: null, min: 1, max: 366 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const LeaveTypeSetting = model<ILeaveTypeSetting>('LeaveTypeSetting', schema);