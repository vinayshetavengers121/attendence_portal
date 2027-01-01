import { Schema, Types, model } from 'mongoose';

/** One message shown in a person's notification bell. */
export interface INotification {
  userId: Types.ObjectId;
  /** Short kind, for example "leave_applied", "leave_approved", "leave_rejected", "leave_passed_on". */
  type: string;
  title: string;
  body: string;
  /** Where clicking the notification goes, for example "/team/leaves". Empty = nowhere. */
  link: string;
  /** null = not read yet. */
  readAt: Date | null;
  createdAt?: Date;
}

const schema = new Schema<INotification>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    body: { type: String, default: '', trim: true, maxlength: 1000 },
    link: { type: String, default: '', trim: true, maxlength: 300 },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
);

schema.index({ userId: 1, createdAt: -1 });
schema.index({ userId: 1, readAt: 1 });

export const Notification = model<INotification>('Notification', schema);