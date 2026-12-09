import { Schema, Types, model } from 'mongoose';

export type AttendanceStatus = 'checked_in' | 'present' | 'short_hours' | 'on_leave' | 'absent';

export interface IAttendance {
  userId: Types.ObjectId;
  date: string;
  checkInTime?: Date;
  checkOutTime?: Date;
  totalMinutes: number;
  status: AttendanceStatus;
  notes?: string;
}

const schema = new Schema<IAttendance>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    checkInTime: Date,
    checkOutTime: Date,
    totalMinutes: { type: Number, default: 0 },
    status: { type: String, enum: ['checked_in', 'present', 'short_hours', 'on_leave', 'absent'], required: true },
    notes: { type: String, default: '' },
  },
  { timestamps: true },
);

schema.index({ userId: 1, date: 1 }, { unique: true });
schema.index({ date: 1 });

export const Attendance = model<IAttendance>('Attendance', schema);
