import mongoose, { type Model, Schema } from 'mongoose';
import { ACTIVITY_ACTIONS, type ActivityAction } from '../config/constants.js';

export interface IActivityLog {
  ticket: mongoose.Types.ObjectId;
  performedBy: mongoose.Types.ObjectId;
  action: ActivityAction;
  oldValue: string | null;
  newValue: string | null;
  timestamp: Date;
}

const activityLogSchema = new Schema<IActivityLog>(
  {
    ticket: {
      type: Schema.Types.ObjectId,
      ref: 'Ticket',
      required: true,
    },
    performedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    action: {
      type: String,
      required: true,
      enum: {
        values: ACTIVITY_ACTIONS,
        message: 'Invalid activity action',
      },
    },
    oldValue: {
      type: String,
      default: null,
    },
    newValue: {
      type: String,
      default: null,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
);

activityLogSchema.index({ ticket: 1, timestamp: -1 });
activityLogSchema.index({ timestamp: -1 });

export const ActivityLog: Model<IActivityLog> =
  (mongoose.models.ActivityLog as Model<IActivityLog>) ||
  mongoose.model<IActivityLog>('ActivityLog', activityLogSchema);
