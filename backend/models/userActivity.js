const mongoose = require('mongoose');

const userActivitySchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  bookId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Book',
    required: true
  },
  type: {
    type: String,
    enum: ['view', 'purchase', 'add_to_cart', 'wishlist', 'search'],
    required: true
  },
  timestamp: {
    type: Date,
    default: Date.now
  },
  metadata: {
    type: Object,
    default: {}
  }
});

// 索引优化
userActivitySchema.index({ userId: 1, bookId: 1, type: 1 });
userActivitySchema.index({ bookId: 1, type: 1, timestamp: -1 });
userActivitySchema.index({ userId: 1, type: 1, timestamp: -1 });

const UserActivity = mongoose.model('UserActivity', userActivitySchema);

module.exports = UserActivity;