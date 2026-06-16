/**
 * 推荐排序器（优化版）
 * - 多因子综合排序（相似度+流行度+用户偏好+时效性）
 * - 动态权重自适应（根据用户活跃度微调）
 * - 混合排序（多策略融合）
 */

const UserActivity = require('../models/userActivity');
const contentExtractor = require('./contentExtractor');

// ========== 流行度计算 ==========

async function calculatePopularityScore(bookId, UserActivityModel) {
  try {
    const [views, purchases] = await Promise.all([
      UserActivityModel.countDocuments({ bookId, type: 'view' }),
      UserActivityModel.countDocuments({ bookId, type: 'purchase' })
    ]);
    return views * 1 + purchases * 5;
  } catch {
    return 0;
  }
}

// ========== 用户偏好计算 ==========

function calculateUserPreferenceScore(book, userProfile) {
  if (!userProfile) return 0;
  let score = 0;

  // 类别偏好
  const mainPref = userProfile.readingPreference?.mainPreference || [];
  mainPref.forEach((pref, i) => {
    if (pref.category === book.type) score += (3 - i) * 2;
  });

  // 价格偏好
  const level = userProfile.consumptionAbility?.level || 'medium';
  const p = parseFloat(book.price) || 0;
  if ((level === 'high' && p >= 80) ||
      (level === 'medium' && p >= 30 && p < 80) ||
      (level === 'low' && p < 30)) {
    score += 1;
  }

  return score;
}

// ========== 动态权重 ==========

/**
 * 根据用户活跃度调整权重
 * 活跃用户 → 更看重兴趣匹配
 * 不活跃用户 → 更看重流行度
 */
function getDynamicWeights(userProfile) {
  const defaultWeights = {
    contentSimilarity: 0.35,
    popularity: 0.25,
    userPreference: 0.25,
    recency: 0.15
  };

  if (userProfile?.purchaseHistory?.totalPurchases > 5) {
    // 活跃买家 → 提升偏好权重
    return {
      contentSimilarity: 0.30,
      popularity: 0.20,
      userPreference: 0.35,
      recency: 0.15
    };
  }

  if (userProfile?.purchaseHistory?.totalPurchases === 0) {
    // 无购买 → 提升流行度和时效性
    return {
      contentSimilarity: 0.25,
      popularity: 0.35,
      userPreference: 0.15,
      recency: 0.25
    };
  }

  return defaultWeights;
}

// ========== 综合排序 ==========

async function rankRecommendations(recommendations, userProfile = null) {
  try {
    const weights = getDynamicWeights(userProfile);

    const ranked = await Promise.all(
      recommendations.map(async (item) => {
        const book = item.book;
        const contentSim = parseFloat(item.similarity || item.matchScore || 0);
        const popularityScore = await calculatePopularityScore(book._id, UserActivity);
        const userPrefScore = calculateUserPreferenceScore(book, userProfile);

        // 时效性：近7天 +0.5，近30天 +0.2
        const ageDays = (Date.now() - new Date(book.createdAt || Date.now()).getTime()) / 86400000;
        const recencyScore = ageDays <= 7 ? 0.5 : ageDays <= 30 ? 0.2 : 0;

        // 归一化流行度
        const popNorm = Math.min(popularityScore / 50, 1);

        const totalScore = (
          contentSim * weights.contentSimilarity +
          popNorm * weights.popularity +
          userPrefScore * weights.userPreference +
          recencyScore * weights.recency
        );

        return {
          ...item,
          scores: {
            contentSimilarity: parseFloat(contentSim.toFixed(4)),
            popularityScore,
            userPreferenceScore: userPrefScore,
            recencyScore,
            totalScore: parseFloat(totalScore.toFixed(4))
          }
        };
      })
    );

    ranked.sort((a, b) => b.scores.totalScore - a.scores.totalScore);
    return ranked;
  } catch (error) {
    console.error('Error ranking recommendations:', error);
    return recommendations;
  }
}

// ========== 混合融合排序 ==========

async function hybridRankRecommendations(contentBasedRecs, collaborativeRecs, userProfile = null) {
  try {
    const seen = new Set();
    const merged = [];

    const addUnique = (recs, type) => {
      for (const r of recs) {
        const id = r.book?._id?.toString();
        if (id && !seen.has(id)) {
          seen.add(id);
          merged.push({ ...r, type });
        }
      }
    };

    addUnique(contentBasedRecs, 'content-based');
    addUnique(collaborativeRecs, 'collaborative');

    return rankRecommendations(merged, userProfile);
  } catch (error) {
    console.error('Error hybrid ranking:', error);
    return contentBasedRecs;
  }
}

// ========== 导出 ==========

module.exports = {
  calculatePopularityScore,
  calculateUserPreferenceScore,
  getDynamicWeights,
  rankRecommendations,
  hybridRankRecommendations
};
