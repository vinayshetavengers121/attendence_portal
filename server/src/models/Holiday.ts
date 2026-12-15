import { Schema, Types, model } from 'mongoose';

export const HOLIDAY_TYPES = ['festival', 'government', 'company', 'other'] as const;
export type HolidayType = (typeof HOLIDAY_TYPES)[number];

/** A holiday on one date. companyId null means it applies to every company. */
export interface IHoliday {
  date: string;
  name: string;
  type: HolidayType;
  companyId: Types.ObjectId | null;
  isActive: boolean;
  createdBy?: Types.ObjectId;
}

const schema = new Schema<IHoliday>(
  {
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: HOLIDAY_TYPES, default: 'festival', required: true },
    companyId: { type: Schema.Types.ObjectId, ref: 'Company', default: null },
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

// The same date can only be listed once per scope (once for all companies, once per company).
schema.index({ date: 1, companyId: 1 }, { unique: true });

export const Holiday = model<IHoliday>('Holiday', schema);