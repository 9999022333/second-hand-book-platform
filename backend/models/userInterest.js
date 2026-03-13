const mongoose = require('mongoose');

const userInterestSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true
  },
  interests: {
    type: Map,
    of: {
      score: {
        type: Number,
        default: 0
      },
      lastUpdated: {
        type: Date,
        default: Date.now
      }
    },
    default: {}
  },
  totalScore: {
    type: Number,
    default: 0
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// 索引优化
userInterestSchema.index({ userId: 1 });

const UserInterest = mongoose.model('UserInterest', userInterestSchema);

module.exports = UserInterest;
