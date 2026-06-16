/**
 * 用户行为处理器（优化版）
 * - 多维兴趣追踪：类别 + 作者 + 关键词 + 价格层级
 * - 时间衰减 + 积分更新
 */

const UserActivity = require('../models/userActivity');
const User = require('../models/user');
const UserInterest = require('../models/userInterest');
const Book = require('../models/book');
const contentExtractor = require('./contentExtractor');
const { behaviorWeights, timeDecayConfig } = require('../config/behaviorWeights');

class UserBehaviorHandler {

  /** 处理用户行为（外部入口） */
  static async handleUserBehavior(userId, bookId, behaviorType, metadata = {}) {
    try {
      // 1. 记录原始行为
      await UserActivity.create({ userId, bookId, type: behaviorType, metadata });

      // 2. 获取书籍信息
      const book = await Book.findById(bookId);
      if (!book) return;

      // 3. 获取行为权重
      const weight = behaviorWeights[behaviorType] || 1;

      // 4. 更新积分
      await this.updateUserPoints(userId, weight);

      // 5. 多维兴趣更新
      await this.updateUserInterests(userId, book, weight);

    } catch (error) {
      console.error('Error handling user behavior:', error);
    }
  }

  /** 批量处理用户行为（高效） */
  static async handleBatchBehaviors(behaviors) {
    // behaviors: [{ userId, bookId, type, metadata }]
    if (!Array.isArray(behaviors) || behaviors.length === 0) return;

    try {
      // 批量写Activity
      const activityDocs = behaviors.map(b => ({
        userId: b.userId, bookId: b.bookId, type: b.type, metadata: b.metadata || {}
      }));
      await UserActivity.insertMany(activityDocs);

      // 按userId聚合书籍去重
      const userBookMap = new Map();
      for (const b of behaviors) {
        const key = `${b.userId}_${b.bookId}`;
        if (!userBookMap.has(key)) {
          userBookMap.set(key, { userId: b.userId, bookId: b.bookId, type: b.type });
        }
      }

      // 获取所有涉及的书籍
      const bookIds = [...new Set(behaviors.map(b => b.bookId))];
      const books = await Book.find({ _id: { $in: bookIds } });
      const bookMap = new Map(books.map(b => [b._id.toString(), b]));

      // 聚合更新兴趣（避免重复save）
      const userInterestUpdates = new Map();
      for (const { userId, bookId, type } of userBookMap.values()) {
        const book = bookMap.get(bookId.toString());
        if (!book) continue;
        const weight = behaviorWeights[type] || 1;
        const key = userId.toString();
        if (!userInterestUpdates.has(key)) {
          userInterestUpdates.set(key, { userId, books: [], target: null });
        }
        userInterestUpdates.get(key).books.push({ book, weight });
      }

      for (const entry of userInterestUpdates.values()) {
        entry.target = await UserInterest.findOne({ userId: entry.userId });
        if (!entry.target) {
          entry.target = new UserInterest({ userId: entry.userId });
        }
      }

      // 执行兴趣更新
      for (const entry of userInterestUpdates.values()) {
        for (const { book, weight } of entry.books) {
          await this._applyInterestUpdate(entry.target, book, weight);
        }
        entry.target.updatedAt = new Date();
        await entry.target.save();
      }

    } catch (error) {
      console.error('Error batch handling behaviors:', error);
    }
  }

  /** 更新用户积分 */
  static async updateUserPoints(userId, points) {
    try {
      await User.findByIdAndUpdate(userId, { $inc: { points } });
    } catch (error) {
      console.error('Error updating user points:', error);
    }
  }

  /** 多维兴趣更新 */
  static async updateUserInterests(userId, book, weight) {
    try {
      let userInterest = await UserInterest.findOne({ userId });
      if (!userInterest) {
        try {
          userInterest = new UserInterest({ userId, interests: new Map() });
          await userInterest.save();
        } catch (e) {
          // 并发创建时可能重复键冲突，重试查询
          if (e.code === 11000) {
            userInterest = await UserInterest.findOne({ userId });
            if (!userInterest) throw e;
          } else { throw e; }
        }
      }
      await this._applyInterestUpdate(userInterest, book, weight);
      userInterest.updatedAt = new Date();
      await userInterest.save();
    } catch (error) {
      console.error('Error updating user interests:', error);
    }
  }

  /**
   * 核心：多维兴趣更新逻辑
   * 追踪的维度：
   *   category:xxx — 书籍类别
   *   author:xxx   — 作者
   *   keyword:xxx  — 标题/描述关键词
   *   price:xxx    — 价格层级
   */
  static async _applyInterestUpdate(userInterest, book, weight) {
    const features = contentExtractor.extractBookFeatures(book);
    if (!features) return;

    const now = new Date();
    const interests = userInterest.interests || new Map();
    const decayFactor = timeDecayConfig.decayFactor;

    // 对所有已有标签应用时间衰减
    interests.forEach((val, key) => {
      const daysDiff = (now - new Date(val.lastUpdated)) / (1000 * 60 * 60 * 24);
      if (daysDiff > 0) {
        const decayed = val.score * Math.pow(decayFactor, daysDiff);
        interests.set(key, { score: parseFloat(decayed.toFixed(4)), lastUpdated: now });
      }
    });

    // === 更新各个维度的兴趣分数 ===

    // 1. 类别（权重最高）
    this._incInterest(interests, `category:${features.category}`, weight * 3.0, now);

    // 2. 作者（降低权重避免碎片化标签主导兴趣画像）
    features.authorKeywords.slice(0, 1).forEach(kw => {
      this._incInterest(interests, `author:${kw}`, weight * 0.5, now);
    });

    // 3. 标题关键词
    features.titleKeywords.slice(0, 5).forEach(kw => {
      this._incInterest(interests, `keyword:${kw}`, weight * 1.0, now);
    });

    // 4. 描述关键词
    features.descriptionKeywords.slice(0, 8).forEach(kw => {
      this._incInterest(interests, `keyword:${kw}`, weight * 0.6, now);
    });

    // 5. 价格层级
    this._incInterest(interests, `price:${features.priceTier}`, weight * 0.8, now);

    // 计算总分
    let total = 0;
    interests.forEach(v => { total += v.score; });

    userInterest.interests = interests;
    userInterest.totalScore = parseFloat(total.toFixed(4));
  }

  /** 辅助：递增兴趣分数 */
  static _incInterest(interests, tag, score, now) {
    const cur = interests.get(tag) || { score: 0, lastUpdated: now };
    const newScore = parseFloat((cur.score + score).toFixed(4));
    interests.set(tag, { score: newScore, lastUpdated: now });
  }

  /** 清理过期行为数据 */
  static async cleanupExpiredActivities() {
    try {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - timeDecayConfig.timeWindow);
      const result = await UserActivity.deleteMany({ timestamp: { $lt: cutoff } });
      console.log(`清理了 ${result.deletedCount} 条过期行为记录`);
    } catch (error) {
      console.error('Error cleaning up expired activities:', error);
    }
  }

  /** 全量应用兴趣时间衰减 */
  static async applyInterestTimeDecay() {
    try {
      const users = await UserInterest.find();
      const now = new Date();
      const decayFactor = timeDecayConfig.decayFactor;
      let updatedCount = 0;

      for (const ui of users) {
        const interests = ui.interests || new Map();
        let total = 0;
        interests.forEach((val, key) => {
          const days = (now - new Date(val.lastUpdated)) / (1000 * 60 * 60 * 24);
          const newScore = days > 0
            ? parseFloat((val.score * Math.pow(decayFactor, days)).toFixed(4))
            : val.score;
          interests.set(key, { score: newScore, lastUpdated: now });
          total += newScore;
        });
        ui.totalScore = parseFloat(total.toFixed(4));
        ui.updatedAt = now;
        await ui.save();
        updatedCount++;
      }
      console.log(`兴趣衰减已应用于 ${updatedCount} 个用户`);
    } catch (error) {
      console.error('Error applying interest time decay:', error);
    }
  }
}

module.exports = UserBehaviorHandler;
