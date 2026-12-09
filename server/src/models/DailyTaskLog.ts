import { Schema, Types, model } from 'mongoose';

export type TaskStatus = 'completed' | 'in_progress' | 'blocked';

export interface ITask {
  project: string;
  description: string;
  status: TaskStatus;
}

export interface IDailyTaskLog {
  userId: Types.ObjectId;
  date: string;
  tasks: ITask[];
  rawNotes: string;
  aiSummary: string;
  extractedBlockers: string[];
  submittedAt?: Date;
}

const taskSchema = new Schema<ITask>(
  {
    project: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    status: { type: String, enum: ['completed', 'in_progress', 'blocked'], default: 'in_progress', required: true },
  },
  { _id: false },
);

const schema = new Schema<IDailyTaskLog>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    tasks: { type: [taskSchema], default: [] },
    rawNotes: { type: String, default: '' },
    aiSummary: { type: String, default: '' },
    extractedBlockers: { type: [String], default: [] },
    submittedAt: Date,
  },
  { timestamps: true },
);

schema.index({ userId: 1, date: 1 }, { unique: true });
schema.index({ date: 1 });

export const DailyTaskLog = model<IDailyTaskLog>('DailyTaskLog', schema);
