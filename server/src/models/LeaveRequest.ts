import { Schema, Types, model } from 'mongoose';

export type LeaveType = 'casual' | 'sick' | 'earned' | 'half_day';
export type LeaveStatus = 'pending' | 'approved' | 'rejected';

export interface ILeaveRequest {
  userId: Types.ObjectId;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  totalDays: number;
  reason: string;
  status: LeaveStatus;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
}

const schema = new Schema<ILeaveRequest>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    leaveType: { type: String, enum: ['casual', 'sick', 'earned', 'half_day'], required: true },
    startDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    endDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    totalDays: { type: Number, required: true, min: 0.5 },
    reason: { type: String, required: true, trim: true },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', required: true },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: Date,
  },
  { timestamps: true },
);

schema.index({ userId: 1, startDate: 1 });
schema.index({ status: 1 });

export const LeaveRequest = model<ILeaveRequest>('LeaveRequest', schema);
