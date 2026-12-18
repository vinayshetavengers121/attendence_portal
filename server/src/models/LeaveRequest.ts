import { Schema, Types, model } from 'mongoose';

/** The code of a leave type from the admin's list of leave types (casual, sick, earned, ...). */
export type LeaveType = string;
export type LeaveStatus = 'pending' | 'approved' | 'rejected';

export interface ILeaveRequest {
  userId: Types.ObjectId;
  leaveType: LeaveType;
  /** A half day takes 0.5 off the balance and halves that day's expected hours. */
  isHalfDay: boolean;
  startDate: string;
  endDate: string;
  totalDays: number;
  reason: string;
  /** The leave type asks for a medical note for a request this long. The upload itself comes later. */
  needsMedicalNote: boolean;
  status: LeaveStatus;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
}

const schema = new Schema<ILeaveRequest>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    leaveType: { type: String, required: true, lowercase: true, trim: true },
    isHalfDay: { type: Boolean, default: false },
    startDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    endDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    totalDays: { type: Number, required: true, min: 0.5 },
    reason: { type: String, required: true, trim: true },
    needsMedicalNote: { type: Boolean, default: false },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', required: true },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: Date,
  },
  { timestamps: true },
);

schema.index({ userId: 1, startDate: 1 });
schema.index({ status: 1 });

export const LeaveRequest = model<ILeaveRequest>('LeaveRequest', schema);