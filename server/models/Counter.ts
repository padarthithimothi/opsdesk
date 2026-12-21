import mongoose, { type Model, Schema } from 'mongoose';

interface ICounter {
  _id: string;
  seq: number;
}

const counterSchema = new Schema<ICounter>(
  {
    _id: {
      type: String,
      required: true,
    },
    seq: {
      type: Number,
      required: true,
      default: 1000,
    },
  },
  { versionKey: false }
);

export const Counter: Model<ICounter> =
  (mongoose.models.Counter as Model<ICounter>) ||
  mongoose.model<ICounter>('Counter', counterSchema);

/**
 * Atomically increments and returns a readable ticket ID (e.g. OPD-1001).
 */
export async function generateTicketId(): Promise<string> {
  const counter = await Counter.findByIdAndUpdate(
    'ticketId',
    { $inc: { seq: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  // If upsert just initialized seq at 1, bump to start cleanly at 1001
  if (counter.seq < 1001) {
    const initialized = await Counter.findByIdAndUpdate(
      'ticketId',
      { $set: { seq: 1001 } },
      { new: true }
    );
    return `OPD-${initialized?.seq ?? 1001}`;
  }

  return `OPD-${counter.seq}`;
}
