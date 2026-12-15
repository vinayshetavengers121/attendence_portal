import { Schema, Types, model } from 'mongoose';

export type Role = 'employee' | 'admin';

/** What a person can see and approve. Separate from their job title and from the admin Role above. */
export const ACCESS_LEVELS = ['employee', 'team_lead', 'manager', 'executive', 'group_head', 'hr'] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];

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
  /** Plain-text names kept for the existing screens; filled in automatically from departmentId / jobTitleId. */
  department: string;
  designation: string;
  companyId?: Types.ObjectId | null;
  departmentId?: Types.ObjectId | null;
  jobTitleId?: Types.ObjectId | null;
  /** The person's direct boss. Leave requests go to them first. */
  reportsTo?: Types.ObjectId | null;
  accessLevel: AccessLevel;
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
    companyId: { type: Schema.Types.ObjectId, ref: 'Company', default: null },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
    jobTitleId: { type: Schema.Types.ObjectId, ref: 'JobTitle', default: null },
    reportsTo: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    accessLevel: { type: String, enum: ACCESS_LEVELS, default: 'employee', required: true },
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

schema.index({ reportsTo: 1 });

export const User = model<IUser>('User', schema);