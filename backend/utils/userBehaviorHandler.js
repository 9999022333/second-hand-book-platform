const UserActivity = require('../models/userActivity');
const User = require('../models/user');
const UserInterest = require('../models/userInterest');
const Book = require('../models/book');
const { behaviorWeights, timeDecayConfig } = require('../config/behaviorWeights');

class UserBehaviorHandler {
  // 处理用户行为
  static async handleUserBehavior(userId, bookId, behaviorType, metadata = {}) {
    try {
      // 记录用户行为
      await UserActivity.create({
        userId,
        bookId,
        type: behaviorType,
        metadata
      });

      // 获取书籍信息
      const book = await Book.findById(bookId);
      if (!book) {
        console.error('Book not found for behavior tracking');
        return;
      }

      // 获取行为权重
      const weight = behaviorWeights[behaviorType] || 1;

      // 更新用户积分
      await this.updateUserPoints(userId, weight);

      // 更新用户兴趣
      await this.updateUserInterests(userId, book.type, weight);

    } catch (error) {
      console.error('Error handling user behavior:', error);
    }
  }

  // 更新用户积分
  static async updateUserPoints(userId, points) {
    try {
      await User.findByIdAndUpdate(userId, {
        $inc: { points }
      });
    } catch (error) {
      console.error('Error updating user points:', error);
    }
  }

  // 更新用户兴趣
  static async updateUserInterests(userId, tag, score) {
    try {
      // 查找或创建用户兴趣记录
      let userInterest = await UserInterest.findOne({ userId });
      if (!userInterest) {
        userInterest = new UserInterest({ userId });
      }

      // 应用时间衰减
      const interests = userInterest.interests || new Map();
      const now = new Date();

      // 对所有兴趣应用时间衰减
      interests.forEach((interest, key) => {
        const timeDiff = (now - new Date(interest.lastUpdated)) / (1000 * 60 * 60 * 24);
        if (timeDiff > 0) {
          const decayedScore = interest.score * Math.pow(timeDecayConfig.decayFactor, timeDiff);
          interests.set(key, {
            score: parseFloat(decayedScore.toFixed(2)),
            lastUpdated: now
          });
        }
      });

      // 更新当前标签的兴趣分数
      const currentInterest = interests.get(tag) || { score: 0, lastUpdated: now };
      const newScore = parseFloat((currentInterest.score * timeDecayConfig.decayFactor + score).toFixed(2));

      interests.set(tag, {
        score: newScore,
        lastUpdated: now
      });

      // 计算总分数
      let totalScore = 0;
      interests.forEach(interest => {
        totalScore += interest.score;
      });

      // 更新用户兴趣记录
      userInterest.interests = interests;
      userInterest.totalScore = parseFloat(totalScore.toFixed(2));
      userInterest.updatedAt = now;

      await userInterest.save();

    } catch (error) {
      console.error('Error updating user interests:', error);
    }
  }

  // 清理过期的用户行为数据
  static async cleanupExpiredActivities() {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - timeDecayConfig.timeWindow);

      await UserActivity.deleteMany({ timestamp: { $lt: cutoffDate } });
      console.log('Expired user activities cleaned up');

    } catch (error) {
      console.error('Error cleaning up expired activities:', error);
    }
  }

  // 应用兴趣时间衰减
  static async applyInterestTimeDecay() {
    try {
      const users = await UserInterest.find();
      const now = new Date();

      for (const userInterest of users) {
        const interests = userInterest.interests || new Map();
        let totalScore = 0;

        interests.forEach((interest, key) => {
          const timeDiff = (now - new Date(interest.lastUpdated)) / (1000 * 60 * 60 * 24);
          if (timeDiff > 0) {
            const decayedScore = interest.score * Math.pow(timeDecayConfig.decayFactor, timeDiff);
            interests.set(key, {
              score: parseFloat(decayedScore.toFixed(2)),
              lastUpdated: now
            });
          }
          totalScore += interests.get(key).score;
        });

        userInterest.interests = interests;
        userInterest.totalScore = parseFloat(totalScore.toFixed(2));
        userInterest.updatedAt = now;

        await userInterest.save();
      }

      console.log('Interest time decay applied');

    } catch (error) {
      console.error('Error applying interest time decay:', error);
    }
  }
}

module.exports = UserBehaviorHandler;
