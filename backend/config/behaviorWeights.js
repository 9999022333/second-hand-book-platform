// 行为权重配置
const behaviorWeights = {
  // 浏览内容/基础点击行为
  view: 1,
  // 购买商品/完成交易行为
  purchase: 5,
  // 主动搜索特定标签行为
  search: 2,
  // 其他行为
  add_to_cart: 1,
  wishlist: 1
};

// 时间衰减配置
const timeDecayConfig = {
  // 衰减系数
  decayFactor: 0.9,
  // 时间窗口（天）
  timeWindow: 30,
  // 历史数据处理方式：'clear'（清零）或 'halve'（减半）
  historicalDataHandling: 'clear'
};

// 推荐多样性配置
const recommendationDiversityConfig = {
  // 核心兴趣内容占比
  coreInterestRatio: 0.8,
  // 探索内容占比
  explorationRatio: 0.2,
  // 核心兴趣标签数量
  coreInterestTags: 3
};

// 数据清理配置
const dataCleanupConfig = {
  // 聊天记录保留天数
  chatRetentionDays: 3,
  // 聊天记录清理周期（天）
  chatCleanupInterval: 15,
  // 订单归档保留天数
  orderArchiveDays: 90,
  // 订单归档周期（天）
  orderArchiveInterval: 15
};

module.exports = {
  behaviorWeights,
  timeDecayConfig,
  recommendationDiversityConfig,
  dataCleanupConfig
};
