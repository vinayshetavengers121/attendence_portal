import { Schema, Types, model } from 'mongoose';

export type DayCategory = 'weekday' | 'working_saturday' | 'weekend_off' | 'holiday';

/** An override for a specific date. Dates without a document fall back to Mon–Fri working, Sat/Sun off. */
export interface IWorkSchedule {
  date: string;
  isWorkingDay: boolean;
  dayCategory: DayCategory;
  label: string;
  updatedBy?: Types.ObjectId;
}

const schema = new Schema<IWorkSchedule>(
  {
    date: { type: String, required: true, unique: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    isWorkingDay: { type: Boolean, required: true },
    dayCategory: { type: String, enum: ['weekday', 'working_saturday', 'weekend_off', 'holiday'], required: true },
    label: { type: String, default: '', trim: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export const WorkSchedule = model<IWorkSchedule>('WorkSchedule', schema);
