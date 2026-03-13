// 推荐效果评估体系
const UserActivity = require('../models/userActivity');
const Order = require('../models/order');

// 记录推荐展示
async function recordRecommendationImpression(userId, recommendations) {
  try {
    if (!userId || !Array.isArray(recommendations)) {
      return;
    }
    
    // 为每个推荐书籍创建展示记录
    const impressions = recommendations.map(rec => ({
      userId,
      bookId: rec.book._id,
      type: 'recommendation_impression',
      timestamp: new Date(),
      metadata: {
        recommendationType: rec.type || 'integrated',
        rank: recommendations.indexOf(rec),
        score: rec.scores?.totalScore || 0
      }
    }));
    
    // 批量创建记录
    await UserActivity.insertMany(impressions);
  } catch (error) {
    console.error('Error recording recommendation impressions:', error);
  }
}

// 记录推荐点击
async function recordRecommendationClick(userId, bookId) {
  try {
    if (!userId || !bookId) {
      return;
    }
    
    await UserActivity.create({
      userId,
      bookId,
      type: 'recommendation_click',
      timestamp: new Date()
    });
  } catch (error) {
    console.error('Error recording recommendation click:', error);
  }
}

// 计算推荐点击率（CTR）
async function calculateCTR(userId, timeRange = 7) {
  try {
    const startTime = new Date();
    startTime.setDate(startTime.getDate() - timeRange);
    
    // 统计展示次数
    const impressions = await UserActivity.countDocuments({
      userId,
      type: 'recommendation_impression',
      timestamp: { $gte: startTime }
    });
    
    // 统计点击次数
    const clicks = await UserActivity.countDocuments({
      userId,
      type: 'recommendation_click',
      timestamp: { $gte: startTime }
    });
    
    // 计算点击率
    const ctr = impressions > 0 ? (clicks / impressions) * 100 : 0;
    
    return {
      ctr: ctr.toFixed(2),
      impressions,
      clicks
    };
  } catch (error) {
    console.error('Error calculating CTR:', error);
    return { ctr: 0, impressions: 0, clicks: 0 };
  }
}

// 计算推荐转化率（CVR）
async function calculateCVR(userId, timeRange = 7) {
  try {
    const startTime = new Date();
    startTime.setDate(startTime.getDate() - timeRange);
    
    // 统计点击次数
    const clicks = await UserActivity.countDocuments({
      userId,
      type: 'recommendation_click',
      timestamp: { $gte: startTime }
    });
    
    // 统计从推荐点击到购买的转化率
    // 这里简化处理，实际应用中需要关联点击和购买行为
    const purchases = await Order.countDocuments({
      buyerId: userId,
      status: 'completed',
      createdAt: { $gte: startTime }
    });
    
    // 计算转化率
    const cvr = clicks > 0 ? (purchases / clicks) * 100 : 0;
    
    return {
      cvr: cvr.toFixed(2),
      clicks,
      purchases
    };
  } catch (error) {
    console.error('Error calculating CVR:', error);
    return { cvr: 0, clicks: 0, purchases: 0 };
  }
}

// 计算推荐准确率
async function calculateAccuracy(userId, timeRange = 7) {
  try {
    const startTime = new Date();
    startTime.setDate(startTime.getDate() - timeRange);
    
    // 统计推荐展示次数
    const impressions = await UserActivity.countDocuments({
      userId,
      type: 'recommendation_impression',
      timestamp: { $gte: startTime }
    });
    
    // 统计推荐点击次数
    const clicks = await UserActivity.countDocuments({
      userId,
      type: 'recommendation_click',
      timestamp: { $gte: startTime }
    });
    
    // 统计推荐购买次数
    const purchases = await Order.countDocuments({
      buyerId: userId,
      status: 'completed',
      createdAt: { $gte: startTime }
    });
    
    // 计算准确率
    const accuracy = impressions > 0 ? ((clicks + purchases) / (impressions * 2)) * 100 : 0;
    
    return {
      accuracy: accuracy.toFixed(2),
      impressions,
      clicks,
      purchases
    };
  } catch (error) {
    console.error('Error calculating accuracy:', error);
    return { accuracy: 0, impressions: 0, clicks: 0, purchases: 0 };
  }
}

// 获取推荐效果综合评估
async function getRecommendationEvaluation(userId, timeRange = 7) {
  try {
    // 计算各项指标
    const ctr = await calculateCTR(userId, timeRange);
    const cvr = await calculateCVR(userId, timeRange);
    const accuracy = await calculateAccuracy(userId, timeRange);
    
    // 综合评分
    const overallScore = (
      parseFloat(ctr.ctr) * 0.4 +
      parseFloat(cvr.cvr) * 0.4 +
      parseFloat(accuracy.accuracy) * 0.2
    );
    
    return {
      overallScore: overallScore.toFixed(2),
      ctr,
      cvr,
      accuracy,
      timeRange,
      evaluatedAt: new Date()
    };
  } catch (error) {
    console.error('Error getting recommendation evaluation:', error);
    return {
      overallScore: 0,
      ctr: { ctr: 0, impressions: 0, clicks: 0 },
      cvr: { cvr: 0, clicks: 0, purchases: 0 },
      accuracy: { accuracy: 0, impressions: 0, clicks: 0, purchases: 0 },
      timeRange,
      evaluatedAt: new Date()
    };
  }
}

// 获取推荐效果趋势
async function getRecommendationTrend(userId, days = 30) {
  try {
    const trendData = [];
    
    // 计算过去N天的每天效果
    for (let i = days - 1; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dateStr = date.toISOString().split('T')[0];
      
      // 计算当天的效果
      const dayStart = new Date(dateStr);
      const dayEnd = new Date(dateStr);
      dayEnd.setDate(dayEnd.getDate() + 1);
      
      // 统计当天的展示次数
      const impressions = await UserActivity.countDocuments({
        userId,
        type: 'recommendation_impression',
        timestamp: { $gte: dayStart, $lt: dayEnd }
      });
      
      // 统计当天的点击次数
      const clicks = await UserActivity.countDocuments({
        userId,
        type: 'recommendation_click',
        timestamp: { $gte: dayStart, $lt: dayEnd }
      });
      
      // 统计当天的购买次数
      const purchases = await Order.countDocuments({
        buyerId: userId,
        status: 'completed',
        createdAt: { $gte: dayStart, $lt: dayEnd }
      });
      
      // 计算当天的各项指标
      const ctr = impressions > 0 ? (clicks / impressions) * 100 : 0;
      const cvr = clicks > 0 ? (purchases / clicks) * 100 : 0;
      const accuracy = impressions > 0 ? ((clicks + purchases) / (impressions * 2)) * 100 : 0;
      
      trendData.push({
        date: dateStr,
        impressions,
        clicks,
        purchases,
        ctr: ctr.toFixed(2),
        cvr: cvr.toFixed(2),
        accuracy: accuracy.toFixed(2)
      });
    }
    
    return trendData;
  } catch (error) {
    console.error('Error getting recommendation trend:', error);
    return [];
  }
}

module.exports = {
  recordRecommendationImpression,
  recordRecommendationClick,
  calculateCTR,
  calculateCVR,
  calculateAccuracy,
  getRecommendationEvaluation,
  getRecommendationTrend
};