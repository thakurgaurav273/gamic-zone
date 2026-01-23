import mongoose, { Schema, Document } from 'mongoose';

export interface IPaymentEvent extends Document {
  provider: 'razorpay';
  event: string;
  entityType?: 'reservation' | 'session' | 'order';
  entityId?: string;
  orderId?: string;
  paymentId?: string;
  status?: string;
  amount?: number;
  currency?: string;
  notes?: Record<string, any>;
  rawPayload?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentEventSchema = new Schema<IPaymentEvent>(
  {
    provider: {
      type: String,
      required: true,
      default: 'razorpay',
    },
    event: {
      type: String,
      required: true,
      index: true,
    },
    entityType: {
      type: String,
      enum: ['reservation', 'session', 'order'],
    },
    entityId: {
      type: String,
      index: true,
    },
    orderId: {
      type: String,
      index: true,
    },
    paymentId: {
      type: String,
      index: true,
    },
    status: {
      type: String,
    },
    amount: {
      type: Number,
    },
    currency: {
      type: String,
    },
    notes: {
      type: Schema.Types.Mixed,
    },
    rawPayload: {
      type: Schema.Types.Mixed,
    },
  },
  {
    timestamps: true,
  }
);

PaymentEventSchema.index({ createdAt: -1 });

export const PaymentEventModel = mongoose.model<IPaymentEvent>('PaymentEvent', PaymentEventSchema);
