/**
 * Graph-Based Recommender — Personalized PageRank
 *
 * 构建用户-书籍二分图，通过随机游走发现高阶关联。
 * 边权重: view=1, purchase=5, search=2
 *
 * 对目标用户 u，从 u 交互过的书籍节点出发做随机游走，
 * 各节点的访问概率即推荐分数。
 */

const UserActivity = require('../models/userActivity');
const Order = require('../models/order');
const { behaviorWeights } = require('../config/behaviorWeights');

class GraphRecommender {

  constructor({ alpha = 0.85, iterations = 20, topN = 50 } = {}) {
    this.alpha = alpha;         // 跳回概率
    this.iterations = iterations;
    this.topN = topN;

    // 内存图
    this._graph = null;        // { bookId: { neighborBookId: weight, ... }, ... }
    this._lastBuilt = 0;
    this._buildInterval = 6 * 60 * 60 * 1000; // 6小时重建一次
  }

  // ========== 图构建 ==========

  /**
   * 从数据库构建共现图（可选强制重建）
   */
  async buildGraph(force = false) {
    const now = Date.now();
    if (!force && this._graph && (now - this._lastBuilt) < this._buildInterval) {
      return;
    }

    console.log('[Graph] 开始构建共现图...');
    const start = Date.now();

    try {
      // 获取所有完成订单
      const orders = await Order.find({ status: 'completed' }).lean();
      if (orders.length === 0) {
        console.warn('[Graph] 无订单数据');
        this._graph = new Map();
        this._lastBuilt = now;
        return;
      }

      // 按买家聚合书籍
      const userBooks = new Map(); // userId → Set<bookId>
      for (const order of orders) {
        const uid = order.buyerId.toString();
        const bid = order.bookId.toString();
        if (!userBooks.has(uid)) userBooks.set(uid, new Set());
        userBooks.get(uid).add(bid);
      }

      // 构建共现图：如果两个书被同一人买过，则它们之间有一条边
      const graph = new Map(); // bookId → Map<neighborId, weight>

      for (const [userId, bookSet] of userBooks) {
        const books = [...bookSet];
        for (let i = 0; i < books.length; i++) {
          for (let j = i + 1; j < books.length; j++) {
            const a = books[i], b = books[j];
            this._addEdge(graph, a, b, 1);
          }
        }
      }

      // 加入view行为的高阶关联（同一用户浏览过的书也建立弱连接）
      // 限制数量避免图爆炸
      const recentViews = await UserActivity.find({ type: 'view' })
        .sort({ timestamp: -1 })
        .limit(5000)
        .lean();

      const viewUserBooks = new Map();
      for (const v of recentViews) {
        const uid = v.userId.toString();
        const bid = v.bookId.toString();
        if (!viewUserBooks.has(uid)) viewUserBooks.set(uid, new Set());
        viewUserBooks.get(uid).add(bid);
      }

      for (const [uid, bookSet] of viewUserBooks) {
        const books = [...bookSet];
        // 只对 >1 的建立弱边
        for (let i = 0; i < books.length; i++) {
          for (let j = i + 1; j < books.length; j++) {
            this._addEdge(graph, books[i], books[j], 0.3);
          }
        }
      }

      this._graph = graph;
      this._lastBuilt = Date.now();
      console.log(`[Graph] 图构建完成: ${graph.size} 节点, ${Date.now() - start}ms`);
    } catch (error) {
      console.error('[Graph] 构建失败:', error.message);
      if (!this._graph) this._graph = new Map();
    }
  }

  _addEdge(graph, a, b, weight) {
    if (a === b) return;
    if (!graph.has(a)) graph.set(a, new Map());
    if (!graph.has(b)) graph.set(b, new Map());
    const curA = graph.get(a).get(b) || 0;
    const curB = graph.get(b).get(a) || 0;
    graph.get(a).set(b, curA + weight);
    graph.get(b).set(a, curB + weight);
  }

  // ========== Personalized PageRank ==========

  /**
   * 为目标用户运行PPR
   * @param {string} userId
   * @param {Array}  seedBookIds - 用户交互过的书籍ID（如不传则从数据库拉取）
   * @returns {Map<string, number>} bookId → pprScore
   */
  async recommend(userId, seedBookIds = null, topN = this.topN) {
    // 确保图已构建
    await this.buildGraph(false);

    if (!this._graph || this._graph.size === 0) {
      return new Map();
    }

    // 获取种子节点
    let seeds = seedBookIds;
    if (!seeds) {
      const activities = await UserActivity.find({ userId })
        .sort({ timestamp: -1 })
        .limit(30)
        .lean();
      seeds = [...new Set(activities.map(a => a.bookId?.toString()).filter(Boolean))];
    }

    if (!seeds || seeds.length === 0) return new Map();

    // 过滤：只保留在图中存在的种子
    const validSeeds = seeds.filter(s => this._graph.has(s));
    if (validSeeds.length === 0) return new Map();

    const seedWeight = 1 / validSeeds.length;

    // PPR 迭代
    const scores = new Map();
    const teleportSet = new Set(validSeeds);

    // 初始化种子节点
    for (const seed of validSeeds) {
      scores.set(seed, seedWeight);
    }

    for (let iter = 0; iter < this.iterations; iter++) {
      const newScores = new Map();

      for (const [node, score] of scores) {
        const neighbors = this._graph.get(node);
        if (!neighbors || neighbors.size === 0) {
          // 孤立节点：分数均分给所有种子
          for (const s of validSeeds) {
            newScores.set(s, (newScores.get(s) || 0) + score * seedWeight);
          }
          continue;
        }

        // 计算邻居总权重
        let totalWeight = 0;
        for (const w of neighbors.values()) totalWeight += w;

        // 以 (1-α) 概率游走到邻居
        for (const [neighbor, w] of neighbors) {
          const walkProb = score * (1 - this.alpha) * (w / totalWeight);
          newScores.set(neighbor, (newScores.get(neighbor) || 0) + walkProb);
        }
      }

      // 以 α 概率跳回种子
      for (const seed of validSeeds) {
        newScores.set(seed, (newScores.get(seed) || 0) + scoreSum(scores) * this.alpha * seedWeight);
      }

      // 更新分数
      scores.clear();
      for (const [node, s] of newScores) {
        scores.set(node, s);
      }
    }

    // 去除种子节点本身，按分数排序取 topN
    const seedSet = new Set(validSeeds);
    const results = [...scores.entries()]
      .filter(([id]) => !seedSet.has(id))
      .sort((a, b) => b[1] - a[1])
      .slice(0, topN);

    return new Map(results);
  }
}

function scoreSum(map) {
  let sum = 0;
  for (const v of map.values()) sum += v;
  return sum || 1;
}

module.exports = GraphRecommender;
