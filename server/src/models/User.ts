import { Schema, model } from 'mongoose';

export type Role = 'employee' | 'admin';

export interface ILeaveBalance {
  casual: number;
  sick: number;
  earned: number;
}

export interface IUser {
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  department: string;
  designation: string;
  dailyTargetMinutes: number;
  leaveBalance: ILeaveBalance;
  /** false = deactivated: cannot sign in and is hidden from rosters, but history is kept. */
  isActive: boolean;
}

const schema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['employee', 'admin'], default: 'employee', required: true },
    department: { type: String, default: '' },
    designation: { type: String, default: '' },
    dailyTargetMinutes: { type: Number, default: 480 },
    isActive: { type: Boolean, default: true },
    leaveBalance: {
      casual: { type: Number, default: 10 },
      sick: { type: Number, default: 8 },
      earned: { type: Number, default: 12 },
    },
  },
  { timestamps: true },
);

export const User = model<IUser>('User', schema);