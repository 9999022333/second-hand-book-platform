/**
 * Session-Aware Recommender — 序列感知推荐
 *
 * 核心思想：用户近期交互比早期交互更能反映当前兴趣。
 * 使用时间衰减注意力机制从近期行为序列中提取短期兴趣向量。
 *
 * 短期兴趣 = Σ α_i · f(b_i)
 *   α_i = exp(-β·Δt_i) / Σ exp(-β·Δt_j)  (时间衰减注意力)
 *   f(b_i) = 书籍的特征向量
 *
 * 最终得分 = γ·cos(短期兴趣, 候选特征) + (1-γ)·MF得分
 */

const UserActivity = require('../models/userActivity');
const contentExtractor = require('./contentExtractor');

class SessionAwareRecommender {

  /**
   * @param {number} decayRate   - 时间衰减率 β (默认0.1/天)
   * @param {number} maxSeqLen   - 最大序列长度 (默认20)
   * @param {number} gamma       - 短期兴趣权重 (默认0.3)
   */
  constructor({ decayRate = 0.1, maxSeqLen = 20, gamma = 0.3 } = {}) {
    this.decayRate = decayRate;
    this.maxSeqLen = maxSeqLen;
    this.gamma = gamma;
  }

  /**
   * 获取用户短期兴趣得分
   * @param {string} userId
   * @param {Array}  candidateBooks  - [{_id, type, title, ...}] 候选书籍列表
   * @param {Function} mfPredict     - (userId, itemId) => score
   * @returns {Promise<Map<string, number>>}  bookId → sessionScore
   */
  async getSessionScores(userId, candidateBooks, mfPredict = null) {
    // 1. 获取用户近期交互序列
    const activities = await UserActivity.find({ userId })
      .sort({ timestamp: -1 })
      .limit(this.maxSeqLen)
      .lean();

    if (activities.length === 0) return new Map();

    // 2. 时间衰减注意力权重
    const now = Date.now();
    const weights = [];
    let weightSum = 0;

    for (const act of activities) {
      const ageDays = (now - new Date(act.timestamp || act.createdAt).getTime()) / 86400000;
      const w = Math.exp(-this.decayRate * ageDays);
      weights.push(w);
      weightSum += w;
    }

    // 归一化
    for (let i = 0; i < weights.length; i++) {
      weights[i] /= (weightSum || 1);
    }

    // 3. 计算短期兴趣向量 (加权平均特征)
    // 由于特征向量维度因书籍而异，采用"内核方法"：
    // 直接计算每个候选书与交互序列的加权相似度
    const bookFeatureCache = new Map();
    const activityFeatures = [];

    for (let i = 0; i < activities.length; i++) {
      const act = activities[i];
      const bid = act.bookId?.toString();
      if (!bid) continue;

      let feat = bookFeatureCache.get(bid);
      if (!feat) {
        // 候选列表里有就用现成特征
        const candidate = candidateBooks.find(b => b._id?.toString() === bid);
        if (candidate) {
          feat = candidate._featureVector || contentExtractor.extractBookFeatures(candidate)?.featureVector;
        }
      }
      if (feat) {
        activityFeatures.push({ feature: feat, weight: weights[i] });
      }
    }

    if (activityFeatures.length === 0) return new Map();

    // 4. 计算每个候选书的 session 分
    const gamma = this._getGamma(activities.length);
    const scores = new Map();

    for (const book of candidateBooks) {
      const bid = book._id?.toString();
      if (!bid) continue;

      // 短期相似度
      const cf = book._featureVector || contentExtractor.extractBookFeatures(book)?.featureVector;
      if (!cf) continue;

      let sessionSim = 0;
      for (const { feature, weight } of activityFeatures) {
        const sim = this._cosineSim(cf, feature);
        sessionSim += weight * sim;
      }

      // MF得分（如果有）
      let mfScore = 0;
      if (mfPredict && userId) {
        mfScore = Math.max(0, mfPredict(userId, bid));
      }

      const finalScore = gamma * sessionSim + (1 - gamma) * Math.min(mfScore, 1);
      scores.set(bid, parseFloat(finalScore.toFixed(4)));
    }

    return scores;
  }

  /** 根据序列长度动态调整 γ */
  _getGamma(seqLen) {
    if (seqLen === 0) return 0;
    if (seqLen < 3) return 0.1;
    if (seqLen < 6) return 0.2;
    if (seqLen < 10) return 0.3;
    return Math.min(0.5, this.gamma + (seqLen - 10) * 0.02);
  }

  _cosineSim(v1, v2) {
    if (!v1 || !v2) return 0;
    const keys = new Set([...Object.keys(v1), ...Object.keys(v2)]);
    let dot = 0, m1 = 0, m2 = 0;
    for (const k of keys) {
      const a = v1[k] || 0, b = v2[k] || 0;
      dot += a * b;
      m1 += a * a;
      m2 += b * b;
    }
    const norm = Math.sqrt(m1) * Math.sqrt(m2);
    return norm === 0 ? 0 : dot / norm;
  }
}

module.exports = SessionAwareRecommender;
