const Book = require('../models/book');
const UserInterest = require('../models/userInterest');
const { recommendationDiversityConfig } = require('../config/behaviorWeights');

class RecommendationEngine {
  // 生成智能混合推荐
  static async generateRecommendations(userId, limit = 10) {
    try {
      // 获取用户兴趣
      const userInterest = await UserInterest.findOne({ userId });
      
      let coreInterestBooks = [];
      let explorationBooks = [];
      
      if (userInterest && userInterest.interests.size > 0) {
        // 1. 获取用户核心兴趣标签（前3个）
        const coreTags = this.getCoreInterestTags(userInterest, recommendationDiversityConfig.coreInterestTags);
        
        // 2. 计算核心兴趣和探索内容的数量
        const coreCount = Math.floor(limit * recommendationDiversityConfig.coreInterestRatio);
        const explorationCount = limit - coreCount;
        
        // 3. 获取核心兴趣书籍
        if (coreTags.length > 0) {
          coreInterestBooks = await this.getBooksByTags(coreTags, coreCount);
        }
        
        // 4. 获取探索内容（热门书籍）
        explorationBooks = await this.getPopularBooks(explorationCount);
      } else {
        // 对于新用户，全部推荐热门书籍
        explorationBooks = await this.getPopularBooks(limit);
      }
      
      // 5. 合并推荐结果
      const recommendations = [...coreInterestBooks, ...explorationBooks].slice(0, limit);
      
      return recommendations;
    } catch (error) {
      console.error('Error generating recommendations:', error);
      // 出错时返回热门书籍
      return this.getPopularBooks(limit);
    }
  }

  // 获取用户核心兴趣标签
  static getCoreInterestTags(userInterest, count) {
    const interests = userInterest.interests;
    const tagScores = [];
    
    interests.forEach((interest, tag) => {
      tagScores.push({ tag, score: interest.score });
    });
    
    // 按分数排序并返回前count个标签
    tagScores.sort((a, b) => b.score - a.score);
    return tagScores.slice(0, count).map(item => item.tag);
  }

  // 根据标签获取书籍
  static async getBooksByTags(tags, limit) {
    const books = await Book.find({ 
      type: { $in: tags },
      status: 'available'
    })
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate('userId', 'username email');
    
    return books;
  }

  // 获取热门书籍
  static async getPopularBooks(limit) {
    // 这里可以实现更复杂的热门计算逻辑
    // 暂时按创建时间排序，取最新的书籍
    const books = await Book.find({ status: 'available' })
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('userId', 'username email');
    
    return books;
  }

  // 优化热门推荐算法，综合浏览量和成交量
  static async getOptimizedPopularBooks(limit) {
    try {
      const UserActivity = require('../models/userActivity');
      const Order = require('../models/order');
      
      // 1. 统计书籍的浏览量
      const viewStats = await UserActivity.aggregate([
        { $match: { type: 'view' } },
        { $group: { _id: '$bookId', viewCount: { $sum: 1 } } }
      ]);
      
      // 2. 统计书籍的成交量
      const orderStats = await Order.aggregate([
        { $match: { status: 'completed' } },
        { $group: { _id: '$bookId', orderCount: { $sum: 1 } } }
      ]);
      
      // 3. 计算书籍的热度分数
      const bookScores = {};
      
      // 处理浏览量（权重40%）
      viewStats.forEach(item => {
        bookScores[item._id] = (item.viewCount * 0.4) || 0;
      });
      
      // 处理成交量（权重60%）
      orderStats.forEach(item => {
        if (bookScores[item._id]) {
          bookScores[item._id] += item.orderCount * 0.6;
        } else {
          bookScores[item._id] = item.orderCount * 0.6;
        }
      });
      
      // 4. 按热度分数排序
      const sortedBookIds = Object.entries(bookScores)
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([bookId]) => bookId);
      
      // 5. 获取书籍详情
      const books = await Book.find({ 
        _id: { $in: sortedBookIds },
        status: 'available'
      })
      .populate('userId', 'username email');
      
      // 6. 按热度分数排序返回
      books.sort((a, b) => {
        const scoreA = bookScores[a._id] || 0;
        const scoreB = bookScores[b._id] || 0;
        return scoreB - scoreA;
      });
      
      return books;
    } catch (error) {
      console.error('Error getting optimized popular books:', error);
      // 出错时返回默认热门书籍
      return this.getPopularBooks(limit);
    }
  }
}

module.exports = RecommendationEngine;
