const express = require('express');
const router = express.Router();
const Order = require('../models/order');
const Book = require('../models/book');
const UserActivity = require('../models/userActivity');
const auth = require('../middleware/auth');

// 集成推荐系统
router.get('/user/:userId', auth, async (req, res) => {
  try {
    const { userId } = req.params;
    const { limit = 10 } = req.query;
    
    // 检查权限
    if (userId !== req.user.id) {
      return res.status(403).json({ message: 'You don\'t have permission to view this recommendation' });
    }
    
    // 1. 获取用户购买行为分析数据
    const purchaseBehavior = await getPurchaseBehavior(userId);
    
    // 2. 获取用户画像
    const userProfile = await getUserProfile(userId);
    
    // 3. 获取基于内容的推荐
    const contentBasedRecs = await getContentBasedRecommendations(userId, 15);
    
    // 4. 获取基于购买行为的推荐
    const behaviorBasedRecs = await getBehaviorBasedRecommendations(userId, purchaseBehavior, 15);
    
    // 5. 融合推荐结果
    const integratedRecs = await integrateRecommendations(contentBasedRecs, behaviorBasedRecs, userProfile);
    
    // 6. 取最终推荐结果
    const recommendations = integratedRecs.slice(0, parseInt(limit));
    
    res.status(200).json({
      message: 'Integrated recommendations generated successfully',
      recommendations,
      purchaseBehavior: purchaseBehavior ? purchaseBehavior.analytics : null,
      userProfile
    });
  } catch (error) {
    console.error('Error generating integrated recommendations:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

// 获取用户购买行为分析
async function getPurchaseBehavior(userId) {
  try {
    // 这里简化处理，实际应用中应该调用购买行为分析API
    // 例如：const behaviorResponse = await axios.get(`/api/analytics/purchase-behavior/${userId}`);
    // return behaviorResponse.data;
    
    // 模拟购买行为分析数据
    const orders = await Order.find({ 
      buyerId: userId, 
      status: 'completed' 
    });
    
    if (orders.length === 0) {
      return null;
    }
    
    return {
      message: 'Purchase behavior analysis completed',
      analytics: {
        totalPurchases: orders.length,
        totalSpent: orders.reduce((sum, order) => sum + order.price, 0),
        averagePurchaseAmount: orders.reduce((sum, order) => sum + order.price, 0) / orders.length
      }
    };
  } catch (error) {
    console.error('Error getting purchase behavior:', error);
    return null;
  }
}

// 获取用户画像
async function getUserProfile(userId) {
  try {
    // 这里简化处理，实际应用中应该调用用户画像API
    // 例如：const profileResponse = await axios.get(`/api/analytics/user-profile/${userId}`);
    // return profileResponse.data.profile;
    
    // 模拟用户画像数据
    const orders = await Order.find({ 
      buyerId: userId, 
      status: 'completed' 
    }).populate('bookId', 'type price');
    
    if (orders.length === 0) {
      return null;
    }
    
    // 生成简单的用户画像
    const categoryCounts = {};
    let totalSpent = 0;
    
    orders.forEach(order => {
      const category = order.bookId.type;
      if (!categoryCounts[category]) {
        categoryCounts[category] = 0;
      }
      categoryCounts[category]++;
      totalSpent += order.price;
    });
    
    const averagePurchaseAmount = totalSpent / orders.length;
    let consumptionLevel;
    if (averagePurchaseAmount >= 200) {
      consumptionLevel = 'high';
    } else if (averagePurchaseAmount >= 100) {
      consumptionLevel = 'medium';
    } else {
      consumptionLevel = 'low';
    }
    
    // 找出主要偏好类别
    const mainPreference = Object.entries(categoryCounts)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 3)
      .map(([category, count]) => ({
        category,
        percentage: (count / orders.length) * 100
      }));
    
    return {
      interestTags: Object.keys(categoryCounts).map(category => ({
        tag: category,
        count: categoryCounts[category],
        weight: categoryCounts[category] / orders.length
      })),
      consumptionAbility: {
        level: consumptionLevel,
        averagePurchaseAmount,
        totalSpent
      },
      readingPreference: {
        categoryDistribution: Object.entries(categoryCounts).map(([category, count]) => ({
          category,
          percentage: (count / orders.length) * 100
        })),
        mainPreference
      }
    };
  } catch (error) {
    console.error('Error getting user profile:', error);
    return null;
  }
}

// 获取基于内容的推荐
async function getContentBasedRecommendations(userId, limit) {
  try {
    // 这里简化处理，实际应用中应该调用基于内容的推荐API
    // 例如：const contentResponse = await axios.get(`/api/content-recommendation/user/${userId}?limit=${limit}`);
    // return contentResponse.data.recommendations;
    
    // 获取用户购买过的书籍
    const orders = await Order.find({ 
      buyerId: userId, 
      status: 'completed' 
    });
    
    const purchasedBookIds = orders.map(order => order.bookId.toString());
    
    // 获取所有可售书籍
    const allBooks = await Book.find({ 
      _id: { $nin: purchasedBookIds },
      status: 'available'
    }).limit(limit);
    
    // 生成基于内容的推荐
    return allBooks.map(book => ({
      book,
      similarity: (Math.random() * 0.5 + 0.5).toFixed(4), // 模拟相似度
      type: 'content-based'
    }));
  } catch (error) {
    console.error('Error getting content-based recommendations:', error);
    return [];
  }
}

// 获取基于购买行为的推荐
async function getBehaviorBasedRecommendations(userId, purchaseBehavior, limit) {
  try {
    // 获取用户购买过的书籍
    const orders = await Order.find({ 
      buyerId: userId, 
      status: 'completed' 
    }).populate('bookId', 'type');
    
    if (orders.length === 0) {
      return [];
    }
    
    // 提取用户购买过的书籍类型
    const purchasedTypes = [...new Set(orders.map(order => order.bookId.type))];
    
    // 获取相同类型的书籍
    const behaviorBasedBooks = await Book.find({ 
      type: { $in: purchasedTypes },
      _id: { $nin: orders.map(order => order.bookId.toString()) },
      status: 'available'
    }).limit(limit);
    
    // 生成基于行为的推荐
    return behaviorBasedBooks.map(book => ({
      book,
      similarity: (Math.random() * 0.5 + 0.5).toFixed(4), // 模拟相似度
      type: 'behavior-based'
    }));
  } catch (error) {
    console.error('Error getting behavior-based recommendations:', error);
    return [];
  }
}

// 融合推荐结果
async function integrateRecommendations(contentBasedRecs, behaviorBasedRecs, userProfile) {
  try {
    // 合并推荐结果
    const allRecommendations = [];
    const bookIds = new Set();
    
    // 添加基于内容的推荐
    contentBasedRecs.forEach(rec => {
      if (!bookIds.has(rec.book._id.toString())) {
        bookIds.add(rec.book._id.toString());
        allRecommendations.push(rec);
      }
    });
    
    // 添加基于行为的推荐
    behaviorBasedRecs.forEach(rec => {
      if (!bookIds.has(rec.book._id.toString())) {
        bookIds.add(rec.book._id.toString());
        allRecommendations.push(rec);
      }
    });
    
    // 使用推荐排序器对结果进行排序
    const recommendationRanker = require('../utils/recommendationRanker');
    const rankedRecs = await recommendationRanker.rankRecommendations(allRecommendations, userProfile);
    
    return rankedRecs;
  } catch (error) {
    console.error('Error integrating recommendations:', error);
    // 如果融合失败，返回基于内容的推荐
    return contentBasedRecs;
  }
}

// 实时更新推荐
router.post('/update/:userId', auth, async (req, res) => {
  try {
    const { userId } = req.params;
    const { bookId, action } = req.body;
    
    // 检查权限
    if (userId !== req.user.id) {
      return res.status(403).json({ message: 'You don\'t have permission to update this recommendation' });
    }
    
    // 记录用户行为
    if (bookId && action) {
      await UserActivity.create({
        userId,
        bookId,
        type: action
      });
    }
    
    // 重新生成推荐
    const recommendations = await getIntegratedRecommendations(userId, 10);
    
    res.status(200).json({
      message: 'Recommendations updated successfully',
      recommendations
    });
  } catch (error) {
    console.error('Error updating recommendations:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

// 获取集成推荐（内部函数）
async function getIntegratedRecommendations(userId, limit) {
  // 这里复用前面的逻辑
  const purchaseBehavior = await getPurchaseBehavior(userId);
  const userProfile = await getUserProfile(userId);
  const contentBasedRecs = await getContentBasedRecommendations(userId, 15);
  const behaviorBasedRecs = await getBehaviorBasedRecommendations(userId, purchaseBehavior, 15);
  const integratedRecs = await integrateRecommendations(contentBasedRecs, behaviorBasedRecs, userProfile);
  return integratedRecs.slice(0, limit);
}

module.exports = router;