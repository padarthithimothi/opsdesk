import mongoose, { type Model, Schema } from 'mongoose';

export interface IComment {
  ticket: mongoose.Types.ObjectId;
  user: mongoose.Types.ObjectId;
  message: string;
  createdAt: Date;
}

const commentSchema = new Schema<IComment>(
  {
    ticket: {
      type: Schema.Types.ObjectId,
      ref: 'Ticket',
      required: true,
    },
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    message: {
      type: String,
      required: [true, 'Comment message is required'],
      trim: true,
      minlength: [1, 'Comment cannot be empty'],
      maxlength: [2000, 'Comment cannot exceed 2000 characters'],
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
);

commentSchema.index({ ticket: 1, createdAt: 1 });

export const Comment: Model<IComment> =
  (mongoose.models.Comment as Model<IComment>) ||
  mongoose.model<IComment>('Comment', commentSchema);
