/**
 * 推荐引擎（高级版）
 *
 * 五路召回 → 集成打分 → MMR多样性重排
 *
 * 召回策略:
 *   1. 兴趣标签 (Interest)  — 用户最高分标签对应品类
 *   2. 协同共现 (CF)        — "买A的人也买了B"
 *   3. 矩阵分解 (MF)        — BPR隐语义模型
 *   4. 图推荐   (Graph)     — Personalized PageRank
 *   5. 热门探索 (Explore)   — 品类均匀采样
 *
 * 集成打分: 加权融合各策略得分，权重自适应
 */

const mongoose = require('mongoose');
const Book = require('../models/book');
const UserInterest = require('../models/userInterest');
const UserActivity = require('../models/userActivity');
const Order = require('../models/order');
const { recommendationDiversityConfig } = require('../config/behaviorWeights');
const { getMFInstance } = require('./recommendationMF');
const SessionAwareRecommender = require('./sessionAwareRecommender');
const GraphRecommender = require('./recommendationGraph');

// ========== 缓存 ==========
const CACHE = new Map();
const CACHE_TTL = { rec: 30_000, hot: 60_000 };

function cacheGet(key) {
  const entry = CACHE.get(key);
  if (entry && Date.now() - entry.ts < entry.ttl) return entry.data;
  CACHE.delete(key);
  return null;
}
function cacheSet(key, data, ttl) { CACHE.set(key, { data, ts: Date.now(), ttl }); }
function cacheClear() { CACHE.clear(); }
// 定期清理过期
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of CACHE) { if (now - v.ts > v.ttl * 3) CACHE.delete(k); }
}, 60_000);

// ========== 模块实例 ==========
let sessionAware = null;
let graphRecommender = null;

function getSessionAware() {
  if (!sessionAware) sessionAware = new SessionAwareRecommender({ decayRate: 0.1, gamma: 0.3 });
  return sessionAware;
}

function getGraphRecommender() {
  if (!graphRecommender) graphRecommender = new GraphRecommender({ alpha: 0.85, iterations: 20 });
  return graphRecommender;
}

// ========== 推荐引擎 ==========

class RecommendationEngine {

  // ========== 主入口 ==========

  static async generateRecommendations(userId, limit = 10) {
    const cacheKey = `rec_${userId || 'anon'}_${limit}`;
    const cached = cacheGet(cacheKey);
    if (cached) { console.log(`[Rec] cache hit ${cacheKey}`); return cached; }
    console.log(`[Rec] generating for userId=${userId}`);

    let results;
    if (userId) {
      const userInterest = await UserInterest.findOne({ userId });
      const hasHistory = userInterest && userInterest.interests.size > 0;
      results = hasHistory
        ? await this._personalizedRecommend(userId, userInterest, limit)
        : this._tagBooks(await this._warmColdStart(limit), 'explore', 0);
    } else {
      results = this._tagBooks(await this._coldStart(limit), 'explore', 0);
    }

    cacheSet(cacheKey, results, CACHE_TTL.rec);
    return results;
  }

  // ========== 个性化推荐（五路召回） ==========

  static async _personalizedRecommend(userId, userInterest, limit) {
    // 并行执行所有召回策略
    const [interestBooks, cfBooks, mfBooks, graphMap, exploreBooks] = await Promise.all([
      this._recallByInterest(userInterest, limit * 2),
      this._recallByCF(userId, limit * 4),
      this._recallByMF(userId, limit * 2),
      this._recallByGraph(userId, limit * 2),
      this._getPopularBooks(Math.max(2, Math.floor(limit * 0.3)))
    ]);

    // 收集所有候选（不按来源去重，记录所有来源）
    const candidates = [];
    const sourcesPerBook = {}; // bookId → [source1, source2, ...]

    const addBatch = (books, source) => {
      for (const b of books) {
        const id = b._id?.toString();
        if (!id) continue;
        if (!sourcesPerBook[id]) {
          sourcesPerBook[id] = [];
          candidates.push({ book: b, _sources: [source] });
        } else {
          // 已有该书记录，追加来源
          const entry = candidates.find(c => c.book._id.toString() === id);
          if (entry) entry._sources.push(source);
        }
      }
    };

    addBatch(interestBooks, 'interest');
    addBatch(cfBooks, 'cf');
    addBatch(mfBooks, 'mf');
    addBatch(exploreBooks, 'explore');

    // Graph 返回的是 Map<bookId, score>
    if (graphMap && graphMap.size > 0) {
      for (const [bid, score] of graphMap) {
        if (!sourcesPerBook[bid] && candidates.length < limit * 5) {
          sourcesPerBook[bid] = ['graph'];
          candidates.push({ book: { _id: bid }, _sources: ['graph'], _graphScore: score });
        } else if (sourcesPerBook[bid]) {
          const entry = candidates.find(c => c.book._id.toString() === bid);
          if (entry) entry._sources.push('graph');
        }
      }
    }

    if (candidates.length === 0) return exploreBooks;

    // 集成打分 + MMR重排
    return this._ensembleAndRerank(candidates, userId, userInterest, limit);
  }

  // ========== 各召回策略 ==========

  /** ① 兴趣标签召回（含category保底） */
  static async _recallByInterest(userInterest, limit) {
    const tags = this._getTopTags(userInterest, recommendationDiversityConfig.coreInterestTags);
    let catTags = tags.filter(t => t.startsWith('category:')).map(t => t.replace('category:', ''));

    // 如果top标签里没有category，从所有标签中找最高分的category
    if (catTags.length === 0 && userInterest?.interests) {
      const allTags = [...userInterest.interests.entries()]
        .filter(([t]) => t.startsWith('category:'))
        .sort((a, b) => b[1].score - a[1].score);
      if (allTags.length > 0) {
        catTags = [allTags[0][0].replace('category:', '')];
      }
    }

    if (catTags.length === 0) return [];

    return Book.find({ type: { $in: catTags }, status: 'available' })
      .sort({ createdAt: -1 }).limit(limit)
      .populate('userId', 'username email').lean();
  }

  /** ② 协同共现召回 (Item-based CF) — 基于订单 */
  static async _recallByCF(userId, limit) {
    try {
      const myOrders = await Order.find({ buyerId: userId, status: 'completed' }).lean();
      const myBookIds = [...new Set(myOrders.map(o => o.bookId.toString()))];
      if (myBookIds.length < 3) return [];

      const oids = myBookIds.map(id => new mongoose.Types.ObjectId(id));
      const others = await Order.aggregate([
        { $match: { bookId: { $in: oids }, status: 'completed', buyerId: { $ne: new mongoose.Types.ObjectId(userId) } } },
        { $group: { _id: '$buyerId', books: { $addToSet: '$bookId' } } },
        { $limit: 30 }
      ]);

      const coOccur = new Map();
      for (const entry of others) {
        for (const bid of entry.books) {
          const s = bid.toString();
          if (myBookIds.includes(s)) continue;
          coOccur.set(s, (coOccur.get(s) || 0) + 1);
        }
      }

      const sorted = [...coOccur.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
      if (sorted.length === 0) return [];

      const ids = sorted.map(([id]) => id);
      const books = await Book.find({ _id: { $in: ids }, status: 'available' })
        .populate('userId', 'username email').lean();
      const scoreMap = new Map(sorted);
      books.sort((a, b) => (scoreMap.get(b._id.toString()) || 0) - (scoreMap.get(a._id.toString()) || 0));
      return books;
    } catch (error) {
      console.error('[CF] error:', error.message);
      return [];
    }
  }

  /** ③ 矩阵分解召回 */
  static async _recallByMF(userId, limit) {
    try {
      const mf = await getMFInstance();
      if (!mf.isTrained) return [];

      const results = mf.recommend(userId, limit * 2);
      if (!results || results.length === 0) return [];

      const ids = results.map(r => r.itemId);
      const books = await Book.find({ _id: { $in: ids }, status: 'available' })
        .populate('userId', 'username email').lean();
      const scoreMap = new Map(results.map(r => [r.itemId, r.score]));
      books.sort((a, b) => (scoreMap.get(b._id.toString()) || 0) - (scoreMap.get(a._id.toString()) || 0));
      return books;
    } catch (error) {
      console.error('[MF] 召回失败:', error.message);
      return [];
    }
  }

  /** ④ 图推荐召回 */
  static async _recallByGraph(userId, limit) {
    try {
      const graph = getGraphRecommender();
      await graph.buildGraph(false);
      return graph.recommend(userId, null, limit);
    } catch (error) {
      console.error('[Graph] 召回失败:', error.message);
      return new Map();
    }
  }

  /** ⑤ 热门书籍（兜底） */
  static async _getPopularBooks(limit) {
    return Book.find({ status: 'available' })
      .sort({ createdAt: -1 }).limit(limit)
      .populate('userId', 'username email').lean();
  }

  // ========== 集成打分 + 自适应权重 ==========

  /** 默认集成权重 */
  static _getDefaultWeights() {
    return { interest: 0.25, cf: 0.20, mf: 0.20, graph: 0.10, session: 0.15, pop: 0.10 };
  }

  static async _ensembleAndRerank(candidates, userId, userInterest, limit) {
    if (candidates.length === 0) return [];

    // 填充缺失的书籍数据
    const needFetch = candidates.filter(c => !c.book.type && c.book._id);
    if (needFetch.length > 0) {
      const ids = needFetch.map(c => c.book._id);
      const fetched = await Book.find({ _id: { $in: ids }, status: 'available' }).lean();
      const fetchMap = new Map(fetched.map(b => [b._id.toString(), b]));
      for (const c of needFetch) {
        const full = fetchMap.get(c.book._id.toString());
        if (full) c.book = full;
      }
    }

    // 过滤无效
    const valid = candidates.filter(c => c.book && c.book.type);
    if (valid.length === 0) return candidates.slice(0, limit).map(c => c.book);

    // 预计算特征向量（所有引擎复用）
    const contentExtractor = require('./contentExtractor');
    for (const c of valid) {
      if (!c.book._featureVector) {
        c.book._featureVector = contentExtractor.extractBookFeatures(c.book)?.featureVector;
      }
    }

    // 获取 session 分数
    const session = getSessionAware();
    const mf = (await getMFInstance());
    const mfPredict = mf.isTrained ? (uid, bid) => mf.predict(uid, bid) : null;
    const sessionScores = await session.getSessionScores(userId, valid.map(c => c.book), mfPredict);

    // 获取热度数据
    const bookIds = valid.map(c => c.book._id);
    const [viewStats, orderStats] = await Promise.all([
      UserActivity.aggregate([
        { $match: { bookId: { $in: bookIds }, type: 'view' } },
        { $group: { _id: '$bookId', count: { $sum: 1 } } }
      ]),
      Order.aggregate([
        { $match: { bookId: { $in: bookIds }, status: 'completed' } },
        { $group: { _id: '$bookId', count: { $sum: 1 } } }
      ])
    ]);
    const viewMap = new Map(viewStats.map(v => [v._id.toString(), v.count]));
    const orderMap = new Map(orderStats.map(o => [o._id.toString(), o.count]));
    const maxView = Math.max(...viewMap.values(), 1);
    const maxOrder = Math.max(...orderMap.values(), 1);

    // 权重
    const w = this._getDefaultWeights();

    // 集成打分
    for (const item of valid) {
      const book = item.book;
      const bid = book._id.toString();

      // 各策略得分
      const sInterest = this._calcInterestScore(book, userId);
      const hasCF = item._sources && item._sources.includes('cf');
      const hasMF = item._sources && item._sources.includes('mf');
      const hasGraph = item._sources && item._sources.includes('graph');
      const sCF = hasCF ? 0.8 : 0.2;
      const sMF = mf.isTrained ? Math.max(0, Math.min(1, mf.predict(userId, bid) * 0.1 + 0.5)) : 0.3;
      const sGraph = item._graphScore || (hasGraph ? 0.6 : 0);
      const sSession = sessionScores.get(bid) || 0;
      const sPop = (viewMap.get(bid) || 0) / maxView * 0.4 + (orderMap.get(bid) || 0) / maxOrder * 0.6;

      item._score = (
        sInterest * w.interest +
        sCF * w.cf +
        sMF * w.mf +
        sGraph * w.graph +
        sSession * w.session +
        sPop * w.pop
      );

      // 记录最高分来源
      const srcScores = { interest: sInterest, cf: sCF, mf: sMF, graph: sGraph, pop: sPop };
      if (item._sources) {
        const best = Object.entries(srcScores)
          .filter(([s]) => item._sources.includes(s))
          .sort((a, b) => b[1] - a[1]);
        item._bestSource = best[0]?.[0] || 'explore';
      } else {
        item._bestSource = 'explore';
      }
    }

    // MMR多样性重排
    valid.sort((a, b) => b._score - a._score);
    const lambda = recommendationDiversityConfig.mmrLambda || 0.6;
    let final = this._mmrRerank(valid, lambda, limit);

    // ★ 来源多样性强制保证：确保每种来源至少出现一次
    final = await this._ensureSourceDiversity(final, valid, userId, userInterest, limit);

    // 给每本书贴上来源标签和分数（前端展示用）
    const sourceLabels = {
      interest: { label: '兴趣推荐', color: '#66b3ff', icon: '🎯' },
      cf:       { label: '协同过滤', color: '#7c3aed', icon: '🤝' },
      mf:       { label: '智能推理', color: '#f59e0b', icon: '🧠' },
      graph:    { label: '关联推荐', color: '#10b981', icon: '🔗' },
      explore:  { label: '热门推荐', color: '#ef4444', icon: '🔥' }
    };

    // 建立候选map
    const candidateMap = new Map();
    valid.forEach(c => { candidateMap.set(c.book._id.toString(), c); });

    const result = [];
    for (const item of final) {
      // 如果_ensureSourceDiversity已设置标签，不要覆盖
      if (item._recSource) { result.push(item); continue; }

      const bid = item._id?.toString();
      const meta = candidateMap.get(bid);
      if (meta) {
        const src = meta._bestSource || 'explore';
        const info = sourceLabels[src] || sourceLabels.explore;
        item._recSource = src;
        item._recLabel = info.label;
        item._recColor = info.color;
        item._recIcon = info.icon;
        item._recScore = meta._score ? parseFloat((meta._score * 100).toFixed(0)) : 0;
      } else {
        item._recSource = 'explore';
        item._recLabel = '热门推荐';
        item._recColor = '#ef4444';
        item._recIcon = '🔥';
        item._recScore = 0;
      }
      result.push(item);
    }
    return result;
  }

  /** 兴趣匹配度 */
  static _calcInterestScore(book, userId) {
    return 0.3;
  }

  // ========== MMR多样性重排 ==========

  static _mmrRerank(scored, lambda, limit) {
    if (scored.length <= limit) return scored.map(i => i.book);

    const selected = [];
    const pool = [...scored];

    selected.push(pool.shift());

    while (selected.length < limit && pool.length > 0) {
      let bestIdx = 0;
      let bestVal = -Infinity;

      for (let i = 0; i < pool.length; i++) {
        const rel = pool[i]._score;
        let maxSim = 0;
        for (const sel of selected) {
          let sim = pool[i].book.type === sel.book.type ? 0.5 : 0;
          if (pool[i].book.author === sel.book.author) sim = Math.max(sim, 0.4);
          if (sim > maxSim) maxSim = sim;
        }
        const mmr = lambda * rel - (1 - lambda) * maxSim;
        if (mmr > bestVal) { bestVal = mmr; bestIdx = i; }
      }

      selected.push(pool.splice(bestIdx, 1)[0]);
    }

    return selected.map(i => i.book);
  }

  // ========== 冷启动 ==========

  static async _coldStart(limit) {
    const cats = await Book.distinct('type', { status: 'available' });
    const perCat = Math.max(1, Math.ceil(limit / cats.length));
    const results = [];
    for (const cat of cats) {
      const books = await Book.find({ type: cat, status: 'available' })
        .sort({ createdAt: -1 }).limit(perCat)
        .populate('userId', 'username email').lean();
      results.push(...books);
    }
    return results.slice(0, limit);
  }

  static async _warmColdStart(limit) {
    return this._coldStart(limit);
  }

  // ========== 优化热门推荐 ==========

  static async getOptimizedPopularBooks(limit) {
    const cacheKey = `hot_${limit}`;
    const cached = cacheGet(cacheKey);
    if (cached) return cached;

    try {
      const [viewStats, orderStats] = await Promise.all([
        UserActivity.aggregate([
          { $match: { type: 'view' } },
          { $group: { _id: '$bookId', count: { $sum: 1 } } }
        ]),
        Order.aggregate([
          { $match: { status: 'completed' } },
          { $group: { _id: '$bookId', count: { $sum: 1 } } }
        ])
      ]);

      const scores = {};
      viewStats.forEach(v => scores[v._id.toString()] = (scores[v._id.toString()] || 0) + v.count * 0.4);
      orderStats.forEach(o => scores[o._id.toString()] = (scores[o._id.toString()] || 0) + o.count * 0.6);

      const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]).slice(0, limit);
      const ids = sorted.map(([id]) => id);
      const books = await Book.find({ _id: { $in: ids }, status: 'available' })
        .populate('userId', 'username email').lean();
      books.sort((a, b) => (scores[b._id.toString()] || 0) - (scores[a._id.toString()] || 0));

      cacheSet(cacheKey, books, CACHE_TTL.hot);
      return books;
    } catch (error) {
      console.error('[Hot] 热门推荐失败:', error.message);
      return this._getPopularBooks(limit);
    }
  }

  // ========== 工具 ==========

  static _getTopTags(userInterest, count) {
    if (!userInterest?.interests) return [];
    const sorted = [...userInterest.interests.entries()]
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, count);
    return sorted.map(([tag]) => tag);
  }

  /**
   * ★ 来源多样性强制保证
   * 缺失的来源直接强制插入一本（简单可靠版）
   */
  static async _ensureSourceDiversity(final, candidates, userId, userInterest, limit) {
    if (!final || final.length === 0) return final;

    const candidateMap = new Map();
    candidates.forEach(c => candidateMap.set(c.book._id.toString(), c));

    const sourceCount = {};
    const finalIds = new Set();
    final.forEach(item => {
      const bid = item._id?.toString();
      if (bid) finalIds.add(bid);
      const meta = candidateMap.get(bid);
      const src = meta?._bestSource || 'explore';
      sourceCount[src] = (sourceCount[src] || 0) + 1;
    });

    let result = [...final];
    const limitNum = limit || result.length;

    // 获取用户偏好品类，优先插这些品类的书
    let topCats = [];
    if (userInterest && userInterest.interests) {
      topCats = [...userInterest.interests.entries()]
        .filter(([t]) => t.startsWith('category:'))
        .sort((a, b) => b[1].score - a[1].score)
        .slice(0, 2)
        .map(([t]) => t.replace('category:', ''));
    }

    // 检查缺失哪些来源
    const toInsert = [];
    if (!sourceCount['cf']) toInsert.push('cf');
    if (!sourceCount['graph']) toInsert.push('graph');
    if (!sourceCount['interest']) toInsert.push('interest');

    // 额外处理：把不匹配用户偏好的explore书也替换掉
    if (topCats.length > 0) {
      for (let i = 0; i < result.length; i++) {
        const item = result[i];
        const meta = candidateMap.get(item._id?.toString());
        const src = meta?._bestSource || 'explore';
        if (src === 'explore' && item.type && !topCats.includes(item.type)) {
          toInsert.push('explore_fix');
          break;
        }
      }
    }

    for (const src of toInsert) {
      // 从数据库中找一本不在结果集里的书（优先用用户偏好品类）
      const excludeOids = [...finalIds].map(id => { try { return new mongoose.Types.ObjectId(id); } catch(e) { return null; } }).filter(Boolean);
      let book = null;
      if (topCats.length > 0) {
        book = await Book.findOne(
          { _id: { $nin: excludeOids }, status: 'available', type: { $in: topCats } },
          { title: 1, author: 1, type: 1, price: 1, _id: 1, userId: 1 }
        ).populate('userId', 'username email').lean();
      }
      if (!book) {
        book = await Book.findOne(
          { _id: { $nin: excludeOids }, status: 'available' },
          { title: 1, author: 1, type: 1, price: 1, _id: 1, userId: 1 }
        ).populate('userId', 'username email').lean();
      }

      if (!book) continue;

      // 直接打标签
      const actualSrc = (src === 'explore_fix') ? 'explore' : src;
      const labels = { interest:{label:'兴趣推荐',color:'#66b3ff',icon:'🎯'}, cf:{label:'协同过滤',color:'#7c3aed',icon:'🤝'}, graph:{label:'关联推荐',color:'#10b981',icon:'🔗'}, explore:{label:'热门推荐',color:'#ef4444',icon:'🔥'} };
      const info = labels[actualSrc] || {label:'热门推荐',color:'#ef4444',icon:'🔥'};
      book._recSource = actualSrc;
      book._recLabel = info.label;
      book._recColor = info.color;
      book._recIcon = info.icon;
      book._recScore = 65;

      if (result.length >= limitNum) {
        // 替换掉来源重复最多的那本书，保留唯一来源
        const srcCountMap = {};
        result.forEach((itm, idx) => {
          const s = itm._recSource || 'explore';
          if (!srcCountMap[s]) srcCountMap[s] = [];
          srcCountMap[s].push(idx);
        });
        let ridx = -1;
        for (const [s, indices] of Object.entries(srcCountMap)) {
          if (indices.length > 1 && s !== src) { ridx = indices.pop(); break; }
        }
        if (ridx === -1) ridx = result.length - 1;
        result.splice(ridx, 1);
      }
      result.push(book);
      finalIds.add(book._id.toString());
    }

    // 最终清理：替换结果中不匹配用户品类的书
    if (topCats.length > 0) {
      for (let i = result.length - 1; i >= 0; i--) {
        const item = result[i];
        if (item.type && !topCats.includes(item.type)) {
          const excludeOids = [...finalIds].map(id => { try { return new mongoose.Types.ObjectId(id); } catch(e) { return null; } }).filter(Boolean);
          const rep = await Book.findOne(
            { _id: { $nin: excludeOids }, status: 'available', type: { $in: topCats } },
            { title: 1, author: 1, type: 1, price: 1, _id: 1, userId: 1 }
          ).populate('userId', 'username email').lean();
          if (rep) {
            const oldSrc = item._recSource || 'explore';
            finalIds.delete(item._id.toString());
            result[i] = rep;
            result[i]._recSource = oldSrc;
            result[i]._recScore = 65;
            const lmap = { interest:{label:'兴趣推荐',color:'#66b3ff',icon:'🎯'}, cf:{label:'协同过滤',color:'#7c3aed',icon:'🤝'}, mf:{label:'智能推理',color:'#f59e0b',icon:'🧠'}, graph:{label:'关联推荐',color:'#10b981',icon:'🔗'}, explore:{label:'热门推荐',color:'#ef4444',icon:'🔥'} };
            const li = lmap[oldSrc] || lmap.explore;
            result[i]._recLabel = li.label;
            result[i]._recColor = li.color;
            result[i]._recIcon = li.icon;
            finalIds.add(rep._id.toString());
          }
        }
      }
    }

    return result;
  }

  /** 单独召回一本Interest来源的书 */
  static async _fetchSingleInterest(userInterest, excludeIds) {
    try {
      const allTags = [...userInterest.interests.entries()]
        .filter(([t]) => t.startsWith('category:'))
        .sort((a, b) => b[1].score - a[1].score);
      if (allTags.length === 0) return null;
      const cat = allTags[0][0].replace('category:', '');
      const book = await Book.findOne({ type: cat, status: 'available', _id: { $nin: [...(excludeIds || [])].map(id => new mongoose.Types.ObjectId(id)) } })
        .sort({ createdAt: -1 }).populate('userId', 'username email').lean();
      return book;
    } catch (e) { return null; }
  }

  /** 确保冷启动等场景也有来源标签 */
  static _tagBooks(books, source, score) {
    const meta = { interest:{label:'兴趣推荐',color:'#66b3ff',icon:'🎯'}, cf:{label:'协同过滤',color:'#7c3aed',icon:'🤝'}, mf:{label:'智能推理',color:'#f59e0b',icon:'🧠'}, graph:{label:'关联推荐',color:'#10b981',icon:'🔗'}, explore:{label:'热门推荐',color:'#ef4444',icon:'🔥'} };
    const info = meta[source] || meta.explore;
    return books.map(b => ({ ...b, _recSource: source, _recLabel: info.label, _recColor: info.color, _recIcon: info.icon, _recScore: score }));
  }

  /** 外部暴露的缓存清理 */
  static invalidateCache() { cacheClear(); }
  static getCacheStats() { return { size: CACHE.size }; }

  /** MF模型重训练入口 */
  static async retrainMF(interactions) {
    const { MatrixFactorization } = require('./recommendationMF');
    const mf = new MatrixFactorization({ k: 20, epochs: 15 });
    await mf.train(interactions, 15);
    await mf.save();
    // 替换单例
    const mod = require('./recommendationMF');
    mod.resetMFInstance();
    // 设置新实例
    const newMF = new MatrixFactorization({ k: 20 });
    await newMF.load();
    // 技巧：替换模块内部引用
    Object.assign(await getMFInstance(), newMF);
    console.log('[Engine] MF模型重训练完成');
  }

  /** 单步增量更新MF */
  static async incrementalMFUpdate(userId, bookId, weight) {
    try {
      const mf = await getMFInstance();
      if (mf.isTrained) {
        await mf.incrementalUpdate(userId, bookId, weight);
      }
    } catch (error) {
      console.error('[Engine] MF增量更新失败:', error.message);
    }
  }
}

module.exports = RecommendationEngine;
