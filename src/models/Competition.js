import mongoose from 'mongoose';

const RestrictedLinkSchema = new mongoose.Schema(
  {
    label: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    url: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2048,
    },
  },
  { _id: false }
);

const CompetitionSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
  },

  description: {
    type: String,
    required: true,
  },

  // Explicit free/paid flag. Undefined on legacy records (resolved via registrationFee > 0).
  isPaid: {
    type: Boolean,
    default: undefined,
  },

  registrationFee: {
    type: Number,
    default: 0,
    min: 0,
  },

  // Manual UPI payment configuration (used when event is paid)
  upiId: {
    type: String,
    default: '',
    trim: true,
  },

  paymentInstructions: {
    type: String,
    default: '',
    trim: true,
  },

  paymentQrImageUrl: {
    type: String,
    default: '',
  },

  // Restricted event access links (Google Meet, MS Forms, Google Forms, etc.)
  // Hidden from default queries via select: false; only unlocked via verified server API.
  restrictedAccessLinks: {
    type: [RestrictedLinkSchema],
    default: [],
    select: false,
  },

  date: {
    type: Date,
    default: Date.now,
  },

  registrationStartDate: {
    type: Date,
    default: null,
  },

  registrationEndDate: {
    type: Date,
    default: null,
  },

  startDate: {
    type: Date,
    required: true,
  },

  endDate: {
    type: Date,
    required: true,
  },

  status: {
    type: String,
    enum: ['active', 'inactive'],
    default: 'active',
  },

  registrationOpen: {
    type: Boolean,
    default: true,
  },

  // Approved participants
  participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],

  // Waitlist - users pending approval
  waitlist: [
    {
      user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
      },
      appliedAt: {
        type: Date,
        default: Date.now,
      },
      status: {
        type: String,
        enum: ['pending', 'approved', 'rejected'],
        default: 'pending',
      },
    },
  ],

  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Additive index for upcoming active event queries on homepage and Events page
CompetitionSchema.index({ status: 1, endDate: 1, startDate: 1 });

export default mongoose.models.Competition ||
  mongoose.model('Competition', CompetitionSchema);
