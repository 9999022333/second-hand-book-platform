/**
 * 行为权重与推荐策略配置（高级版）
 */

// 行为权重表
const behaviorWeights = {
  view: 1,
  search: 2,
  purchase: 5,
  add_to_cart: 1,
  wishlist: 1
};

// 时间衰减配置
const timeDecayConfig = {
  decayFactor: 0.9,
  timeWindow: 30,
  historicalDataHandling: 'clear'
};

// 推荐多样性配置
const recommendationDiversityConfig = {
  coreInterestRatio: 0.7,
  explorationRatio: 0.3,
  coreInterestTags: 3,
  mmrLambda: 0.6,
};

// 推荐引擎参数
const recommendationConfig = {
  recallWeights: {
    contentBased: 0.15,
    collaborativeFiltering: 0.15,
    interestBased: 0.15,
    matrixFactorization: 0.30,
    graphBased: 0.10,
    sessionBased: 0.15
  },

  cacheTTL: {
    userRecommend: 30_000,
    hotBooks: 60_000,
    similarBooks: 120_000
  },

  coldStart: {
    maxPerCategory: 4,
    recentDays: 90,
    minCategoryCount: 3
  },

  // ⭐ 矩阵分解参数
  matrixFactorization: {
    k: 20,           // 隐因子维度
    lr: 0.01,        // 学习率
    reg: 0.02,       // 正则化
    epochs: 15,      // 全量训练轮数
    negSample: 4,    // 负采样数量
    biasReg: 0.01,   // 偏置正则化
    autoTrain: true  // 启动时自动训练
  },

  // ⭐ 序列感知参数
  sessionAware: {
    decayRate: 0.1,  // 时间衰减率
    maxSeqLen: 20,   // 最大序列长度
    gamma: 0.3       // 短期兴趣权重
  },

  // ⭐ 图推荐参数
  graphBased: {
    alpha: 0.85,      // PPR跳回概率
    iterations: 20,   // PPR迭代次数
    buildInterval: 6  // 图重建间隔（小时）
  }
};

// 数据清理配置
const dataCleanupConfig = {
  chatRetentionDays: 3,
  chatCleanupInterval: 15,
  orderArchiveDays: 90,
  orderArchiveInterval: 15
};

module.exports = {
  behaviorWeights,
  timeDecayConfig,
  recommendationDiversityConfig,
  recommendationConfig,
  dataCleanupConfig
};
