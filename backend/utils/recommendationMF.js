/**
 * Matrix Factorization with BPR (Bayesian Personalized Ranking)
 *
 * 将用户和书籍映射到 k 维隐语义空间，通过 BPR 损失优化排序质量。
 *
 * 模型: x_ui = μ + b_u + b_i + p_u · q_i^T
 *
 * BPR 损失: 对于 (u, i, j) 三元组（用户 u 对 i 有交互，对 j 无交互）
 *   L = -ln σ(x_ui - x_uj) + λ·reg
 *
 * 全量训练 + 增量更新 + 持久化
 */

const fs = require('fs');
const path = require('path');

const MODEL_DIR = path.join(__dirname, '..', 'data', 'mf_model');
const MODEL_FILE = path.join(MODEL_DIR, 'model.json');
const META_FILE = path.join(MODEL_DIR, 'meta.json');

// ========== Sigmoid ==========
function sigmoid(x) {
  if (x > 36) return 1;
  if (x < -36) return 0;
  return 1 / (1 + Math.exp(-x));
}

// ========== Matrix Factorization ==========

class MatrixFactorization {
  /**
   * @param {number} k          - 隐因子维度
   * @param {number} lr         - 学习率
   * @param {number} reg        - 正则化系数
   * @param {number} negSample  - 每个正样本配多少个负样本
   * @param {number} biasReg    - 偏置项的正则化系数
   */
  constructor({
    k = 20,
    lr = 0.01,
    reg = 0.02,
    negSample = 4,
    biasReg = 0.01
  } = {}) {
    this.k = k;
    this.lr = lr;
    this.reg = reg;
    this.negSample = negSample;
    this.biasReg = biasReg;

    // 全局均值
    this.mu = 0;

    // 偏置项
    this.userBias = {};   // userId_string → bias
    this.itemBias = {};   // itemId_string → bias

    // 隐因子矩阵
    this.userFactors = {};  // userId_string → Float64Array(k)
    this.itemFactors = {};  // itemId_string → Float64Array(k)

    // ID ↔ 内部索引映射（用于高效训练）
    this.userIds = [];    // index → userId_string
    this.itemIds = [];    // index → itemId_string
    this.userIndex = {};  // userId_string → index
    this.itemIndex = {};  // itemId_string → index

    this._trained = false;
    this.lastLoss = 0;
  }

  // ========== 初始化 ==========

  _initUser(userId) {
    if (this.userFactors[userId]) return;
    const idx = this.userIds.length;
    this.userIds.push(userId);
    this.userIndex[userId] = idx;
    this.userFactors[userId] = this._randomVec();
    this.userBias[userId] = 0;
  }

  _initItem(itemId) {
    if (this.itemFactors[itemId]) return;
    const idx = this.itemIds.length;
    this.itemIds.push(itemId);
    this.itemIndex[itemId] = idx;
    this.itemFactors[itemId] = this._randomVec();
    this.itemBias[itemId] = 0;
  }

  _randomVec() {
    const vec = new Float64Array(this.k);
    for (let i = 0; i < this.k; i++) {
      vec[i] = (Math.random() - 0.5) * 0.1;
    }
    return vec;
  }

  // ========== 预测 ==========

  predict(userId, itemId) {
    const pu = this.userFactors[userId];
    const qi = this.itemFactors[itemId];
    if (!pu || !qi) return 0;

    let score = this.mu + (this.userBias[userId] || 0) + (this.itemBias[itemId] || 0);
    for (let f = 0; f < this.k; f++) {
      score += pu[f] * qi[f];
    }
    return score;
  }

  // ========== 全量训练 ==========

  /**
   * @param {Array} interactions - [{userId, itemId, weight}] (weight: view=1, purchase=5, search=2)
   * @param {number} epochs      - 迭代轮数
   */
  async train(interactions, epochs = 20) {
    if (!interactions || interactions.length === 0) {
      console.warn('[MF] 无训练数据');
      return;
    }

    console.log(`[MF] 开始训练: ${interactions.length} 条交互, ${epochs} 轮`);

    // 1. 收集所有 user/item ID
    const userSet = new Set();
    const itemSet = new Set();
    for (const { userId, itemId } of interactions) {
      userSet.add(userId);
      itemSet.add(itemId);
    }

    // 2. 初始化因子
    for (const uid of userSet) this._initUser(uid);
    for (const iid of itemSet) this._initItem(iid);

    // 3. 计算全局均值
    let totalWeight = 0;
    let weightedSum = 0;
    for (const { weight } of interactions) {
      weightedSum += weight;
      totalWeight++;
    }
    this.mu = totalWeight > 0 ? weightedSum / totalWeight : 0;

    // 4. 构建正样本集合 (user → Set<item>)
    const positiveItems = new Map(); // userId → Set<itemId>
    for (const { userId, itemId } of interactions) {
      if (!positiveItems.has(userId)) positiveItems.set(userId, new Set());
      positiveItems.get(userId).add(itemId);
    }

    // 5. 物品流行度分布（用于负采样）
    const itemPop = new Map();
    for (const { itemId } of interactions) {
      itemPop.set(itemId, (itemPop.get(itemId) || 0) + 1);
    }
    const popItems = [...itemPop.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id);

    // 6. BPR 训练
    for (let epoch = 0; epoch < epochs; epoch++) {
      let loss = 0;
      let count = 0;

      // 打乱交互顺序
      const shuffled = [...interactions];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }

      for (const { userId, itemId, weight } of shuffled) {
        const posItem = itemId;
        const negItems = this._sampleNegatives(userId, posItem, positiveItems, popItems);
        const w = weight || 1;

        for (const negItem of negItems) {
          const x_ui = this.predict(userId, posItem);
          const x_uj = this.predict(userId, negItem);
          const diff = x_ui - x_uj;

          // BPR 损失: -ln σ(diff)
          loss += -Math.log(sigmoid(diff) + 1e-10);
          count++;

          // SGD 更新: gradient = (σ(-diff)) * w
          const grad = sigmoid(-diff) * w;
          this._sgdUpdate(userId, posItem, negItem, grad);
        }
      }

      if (epoch % 5 === 0 || epoch === epochs - 1) {
        const avgLoss = loss / Math.max(count, 1);
        this.lastLoss = avgLoss;
        console.log(`[MF] Epoch ${epoch + 1}/${epochs}, loss=${avgLoss.toFixed(4)}`);
      }
    }

    this._trained = true;
    console.log('[MF] 训练完成');
  }

  /** 负采样：优先选热门的用户未交互物品 */
  _sampleNegatives(userId, posItem, positiveItems, popItems) {
    const userPos = positiveItems.get(userId) || new Set();
    const negs = [];
    const attempts = 0;
    const maxAttempts = this.negSample * 10;

    // 先从热门物品采样（bias towards popular — BPR 标准做法）
    for (let i = 0; i < popItems.length && negs.length < this.negSample; i++) {
      const candidate = popItems[i];
      if (candidate !== posItem && !userPos.has(candidate)) {
        negs.push(candidate);
      }
    }

    // 如果热门不够，随机采样
    const allItems = this.itemIds;
    let safety = 0;
    while (negs.length < this.negSample && safety < maxAttempts) {
      const randItem = allItems[Math.floor(Math.random() * allItems.length)];
      if (randItem !== posItem && !userPos.has(randItem) && !negs.includes(randItem)) {
        negs.push(randItem);
      }
      safety++;
    }

    return negs;
  }

  /** 单步 SGD 更新 */
  _sgdUpdate(userId, posItem, negItem, grad) {
    const pu = this.userFactors[userId];
    const qi = this.itemFactors[posItem];
    const qj = this.itemFactors[negItem];

    if (!pu || !qi || !qj) return;

    const lr = this.lr;
    const reg = this.reg;
    const biasReg = this.biasReg;

    // 更新偏置
    this.userBias[userId] += lr * (grad - biasReg * (this.userBias[userId] || 0));
    this.itemBias[posItem] += lr * (grad - biasReg * (this.itemBias[posItem] || 0));
    this.itemBias[negItem] += lr * (-grad - biasReg * (this.itemBias[negItem] || 0));

    // 更新隐因子
    for (let f = 0; f < this.k; f++) {
      const delta = grad * (qi[f] - qj[f]) - reg * pu[f];
      pu[f] += lr * delta;

      const deltaI = grad * pu[f] - reg * qi[f];
      qi[f] += lr * deltaI;

      const deltaJ = -grad * pu[f] - reg * qj[f];
      qj[f] += lr * deltaJ;
    }
  }

  // ========== 增量更新 ==========

  /**
   * 单条新交互到达时的增量更新
   * @param {string} userId
   * @param {string} itemId
   * @param {number} weight - 行为权重
   */
  async incrementalUpdate(userId, itemId, weight = 1) {
    // 初始化因子（如果不存在）
    this._initUser(userId);
    this._initItem(itemId);

    // 采样负样本
    const allItems = this.itemIds.filter(id => id !== itemId);
    if (allItems.length === 0) return;

    const negItems = [];
    const seen = new Set();
    for (let i = 0; i < this.negSample && i < allItems.length; i++) {
      const idx = Math.floor(Math.random() * allItems.length);
      const neg = allItems[idx];
      if (!seen.has(neg)) {
        seen.add(neg);
        negItems.push(neg);
      }
    }

    for (const negItem of negItems) {
      const x_ui = this.predict(userId, itemId);
      const x_uj = this.predict(userId, negItem);
      const diff = x_ui - x_uj;
      const grad = sigmoid(-diff) * weight;
      this._sgdUpdate(userId, itemId, negItem, grad);
    }
  }

  // ========== 推荐接口 ==========

  /** 为用户推荐 Top-N 书籍 */
  recommend(userId, n = 10, filterSet = null) {
    if (!this._trained || !this.userFactors[userId]) return [];

    const candidates = filterSet
      ? filterSet
      : this.itemIds;

    const scores = [];
    for (const itemId of candidates) {
      if (!this.itemFactors[itemId]) continue;
      const score = this.predict(userId, itemId);
      scores.push({ itemId, score });
    }

    scores.sort((a, b) => b.score - a.score);
    return scores.slice(0, n);
  }

  /** 找与目标物品最相似的物品（基于隐因子） */
  similarItems(itemId, n = 10, filterSet = null) {
    const targetVec = this.itemFactors[itemId];
    if (!targetVec) return [];

    const candidates = filterSet
      ? filterSet
      : this.itemIds;

    const scores = [];
    for (const otherId of candidates) {
      if (otherId === itemId) continue;
      const vec = this.itemFactors[otherId];
      if (!vec) continue;

      // 余弦相似度
      let dot = 0, mag1 = 0, mag2 = 0;
      for (let f = 0; f < this.k; f++) {
        dot += targetVec[f] * vec[f];
        mag1 += targetVec[f] * targetVec[f];
        mag2 += vec[f] * vec[f];
      }
      const sim = mag1 > 0 && mag2 > 0 ? dot / (Math.sqrt(mag1) * Math.sqrt(mag2)) : 0;
      if (sim > 0) scores.push({ itemId: otherId, score: sim });
    }

    scores.sort((a, b) => b.score - a.score);
    return scores.slice(0, n);
  }

  // ========== 持久化 ==========

  async save(dir = MODEL_DIR) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    const model = {
      k: this.k,
      lr: this.lr,
      reg: this.reg,
      negSample: this.negSample,
      biasReg: this.biasReg,
      mu: this.mu,
      lastLoss: this.lastLoss,
      userBias: this.userBias,
      itemBias: this.itemBias,
      // Float64Array → Array 序列化
      userFactors: {},
      itemFactors: {}
    };

    for (const [uid, vec] of Object.entries(this.userFactors)) {
      model.userFactors[uid] = Array.from(vec);
    }
    for (const [iid, vec] of Object.entries(this.itemFactors)) {
      model.itemFactors[iid] = Array.from(vec);
    }

    fs.writeFileSync(MODEL_FILE, JSON.stringify(model), 'utf-8');

    const meta = {
      userIds: this.userIds,
      itemIds: this.itemIds,
      trained: this._trained,
      savedAt: new Date().toISOString()
    };
    fs.writeFileSync(META_FILE, JSON.stringify(meta), 'utf-8');

    console.log(`[MF] 模型已保存 (${Object.keys(model.userFactors).length} 用户, ${Object.keys(model.itemFactors).length} 物品)`);
  }

  async load(dir = MODEL_DIR) {
    if (!fs.existsSync(MODEL_FILE)) {
      console.warn('[MF] 模型文件不存在:', MODEL_FILE);
      return false;
    }

    try {
      const raw = fs.readFileSync(MODEL_FILE, 'utf-8');
      const model = JSON.parse(raw);

      this.k = model.k;
      this.lr = model.lr;
      this.reg = model.reg;
      this.negSample = model.negSample;
      this.biasReg = model.biasReg;
      this.mu = model.mu;
      this.lastLoss = model.lastLoss || 0;
      this.userBias = model.userBias;
      this.itemBias = model.itemBias;
      this.userFactors = {};
      this.itemFactors = {};

      for (const [uid, arr] of Object.entries(model.userFactors)) {
        this.userFactors[uid] = Float64Array.from(arr);
      }
      for (const [iid, arr] of Object.entries(model.itemFactors)) {
        this.itemFactors[iid] = Float64Array.from(arr);
      }

      // 重建索引
      if (fs.existsSync(META_FILE)) {
        const meta = JSON.parse(fs.readFileSync(META_FILE, 'utf-8'));
        this.userIds = meta.userIds || [];
        this.itemIds = meta.itemIds || [];
        this.userIndex = {};
        this.itemIndex = {};
        this.userIds.forEach((id, idx) => { this.userIndex[id] = idx; });
        this.itemIds.forEach((id, idx) => { this.itemIndex[id] = idx; });
        this._trained = meta.trained || false;
      } else {
        this._trained = true;
      }

      console.log(`[MF] 模型已加载 (${Object.keys(model.userFactors).length} 用户, ${Object.keys(model.itemFactors).length} 物品)`);
      return true;
    } catch (error) {
      console.error('[MF] 加载模型失败:', error.message);
      return false;
    }
  }

  get isTrained() { return this._trained; }
  get userCount() { return Object.keys(this.userFactors).length; }
  get itemCount() { return Object.keys(this.itemFactors).length; }
  get status() {
    return {
      trained: this._trained,
      users: this.userCount,
      items: this.itemCount,
      k: this.k,
      mu: this.mu.toFixed(4),
      lastLoss: parseFloat(this.lastLoss.toFixed(4))
    };
  }
}

// ========== 单例导出 ==========

let _instance = null;

async function getMFInstance() {
  if (_instance) return _instance;
  _instance = new MatrixFactorization({ k: 20 });
  await _instance.load();
  return _instance;
}

function resetMFInstance() { _instance = null; }

module.exports = {
  MatrixFactorization,
  getMFInstance,
  resetMFInstance
};
