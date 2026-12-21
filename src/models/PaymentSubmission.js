import mongoose from 'mongoose';

const PaymentSubmissionSchema = new mongoose.Schema(
  {
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Competition',
      required: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    // Identifier of the associated registration/waitlist record
    registrationId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    utrNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    transactionDate: {
      type: Date,
      default: null,
    },
    // Private MongoDB GridFS file reference in bucket "paymentScreenshots"
    screenshotFileId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    screenshotContentType: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['Pending Verification', 'Paid', 'Rejected'],
      default: 'Pending Verification',
      index: true,
    },
    submittedAt: {
      type: Date,
      default: Date.now,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
  },
  {
    timestamps: true,
  }
);

// Atomically prevent duplicate active/verified UTR usage across all registrations
PaymentSubmissionSchema.index(
  { utrNumber: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['Pending Verification', 'Paid'] },
    },
    name: 'unique_active_utr',
  }
);

// Atomically prevent multiple active payment submissions for the same user & event
PaymentSubmissionSchema.index(
  { event: 1, user: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['Pending Verification', 'Paid'] },
    },
    name: 'unique_active_payment_per_registration',
  }
);

export default mongoose.models.PaymentSubmission ||
  mongoose.model('PaymentSubmission', PaymentSubmissionSchema);
