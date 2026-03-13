// 推荐结果排序机制

// 计算书籍的流行度分数
async function calculatePopularityScore(bookId, UserActivity) {
  try {
    // 统计书籍的浏览次数
    const viewCount = await UserActivity.countDocuments({ bookId, type: 'view' });
    
    // 统计书籍的购买次数
    const purchaseCount = await UserActivity.countDocuments({ bookId, type: 'purchase' });
    
    // 计算流行度分数（购买权重高于浏览）
    const popularityScore = (viewCount * 1) + (purchaseCount * 3);
    
    return popularityScore;
  } catch (error) {
    console.error('Error calculating popularity score:', error);
    return 0;
  }
}

// 计算用户对书籍的偏好分数
function calculateUserPreferenceScore(book, userProfile) {
  if (!userProfile) {
    return 0;
  }
  
  let preferenceScore = 0;
  
  // 检查类别偏好
  const categoryPreference = userProfile.readingPreference?.mainPreference || [];
  const bookCategory = book.type;
  
  categoryPreference.forEach((pref, index) => {
    if (pref.category === bookCategory) {
      // 偏好排名越靠前，分数越高
      preferenceScore += (3 - index) * 2;
    }
  });
  
  // 检查价格偏好
  const userConsumptionLevel = userProfile.consumptionAbility?.level || 'medium';
  const bookPrice = book.price || 0;
  
  if (userConsumptionLevel === 'high' && bookPrice >= 100) {
    preferenceScore += 1;
  } else if (userConsumptionLevel === 'medium' && bookPrice >= 50 && bookPrice < 100) {
    preferenceScore += 1;
  } else if (userConsumptionLevel === 'low' && bookPrice < 50) {
    preferenceScore += 1;
  }
  
  // 检查兴趣标签匹配
  const userInterestTags = userProfile.interestTags || [];
  const contentExtractor = require('./contentExtractor');
  const bookFeatures = contentExtractor.extractBookFeatures(book);
  
  bookFeatures.titleKeywords.forEach(keyword => {
    if (userInterestTags.some(tag => tag.tag === keyword)) {
      preferenceScore += 0.5;
    }
  });
  
  return preferenceScore;
}

// 综合排序推荐结果
async function rankRecommendations(recommendations, userProfile = null) {
  try {
    // 导入UserActivity模型
    const UserActivity = require('../models/userActivity');
    
    // 为每本书计算综合分数
    const rankedRecommendations = await Promise.all(
      recommendations.map(async (item) => {
        const book = item.book;
        
        // 获取内容相似度分数
        const contentSimilarity = parseFloat(item.similarity || item.matchScore || 0);
        
        // 计算流行度分数
        const popularityScore = await calculatePopularityScore(book._id, UserActivity);
        
        // 计算用户偏好分数
        const userPreferenceScore = calculateUserPreferenceScore(book, userProfile);
        
        // 计算综合分数（权重可根据实际情况调整）
        const totalScore = (
          contentSimilarity * 0.5 + // 内容相似度权重
          (popularityScore / 10) * 0.2 + // 流行度权重
          userPreferenceScore * 0.3 // 用户偏好权重
        );
        
        return {
          ...item,
          scores: {
            contentSimilarity,
            popularityScore,
            userPreferenceScore,
            totalScore
          }
        };
      })
    );
    
    // 按综合分数排序
    rankedRecommendations.sort((a, b) => b.scores.totalScore - a.scores.totalScore);
    
    return rankedRecommendations;
  } catch (error) {
    console.error('Error ranking recommendations:', error);
    return recommendations;
  }
}

// 多策略融合排序
async function hybridRankRecommendations(contentBasedRecs, collaborativeRecs, userProfile = null) {
  try {
    // 合并推荐结果
    const allRecommendations = [];
    const bookIds = new Set();
    
    // 添加基于内容的推荐
    contentBasedRecs.forEach(rec => {
      if (!bookIds.has(rec.book._id.toString())) {
        bookIds.add(rec.book._id.toString());
        allRecommendations.push({
          ...rec,
          type: 'content-based'
        });
      }
    });
    
    // 添加协同过滤推荐
    collaborativeRecs.forEach(rec => {
      if (!bookIds.has(rec.book._id.toString())) {
        bookIds.add(rec.book._id.toString());
        allRecommendations.push({
          ...rec,
          type: 'collaborative'
        });
      }
    });
    
    // 排序合并后的推荐结果
    const rankedRecs = await rankRecommendations(allRecommendations, userProfile);
    
    return rankedRecs;
  } catch (error) {
    console.error('Error hybrid ranking recommendations:', error);
    // 如果融合失败，返回基于内容的推荐
    return contentBasedRecs;
  }
}

module.exports = {
  calculatePopularityScore,
  calculateUserPreferenceScore,
  rankRecommendations,
  hybridRankRecommendations
};