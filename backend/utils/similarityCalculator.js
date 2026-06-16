/**
 * 书籍相似度计算（优化版）
 * - 加权混合相似度（内容40% + 类别30% + 作者20% + 价格10%）
 * - 4种基础距离算法
 * - 简单LRU缓存
 */

// ========== 基础距离/相似度算法 ==========

/** 余弦相似度 */
function cosineSimilarity(v1, v2) {
  const keys = new Set([...Object.keys(v1), ...Object.keys(v2)]);
  let dot = 0, mag1 = 0, mag2 = 0;
  for (const k of keys) {
    const a = v1[k] || 0, b = v2[k] || 0;
    dot += a * b;
    mag1 += a * a;
    mag2 += b * b;
  }
  const norm = Math.sqrt(mag1) * Math.sqrt(mag2);
  return norm === 0 ? 0 : dot / norm;
}

/** 欧几里得距离 → 相似度 */
function euclideanDistance(v1, v2) {
  const keys = new Set([...Object.keys(v1), ...Object.keys(v2)]);
  let sum = 0;
  for (const k of keys) {
    const diff = (v1[k] || 0) - (v2[k] || 0);
    sum += diff * diff;
  }
  return 1 / (1 + Math.sqrt(sum));
}

/** 曼哈顿距离 → 相似度 */
function manhattanDistance(v1, v2) {
  const keys = new Set([...Object.keys(v1), ...Object.keys(v2)]);
  let sum = 0;
  for (const k of keys) {
    sum += Math.abs((v1[k] || 0) - (v2[k] || 0));
  }
  return 1 / (1 + sum);
}

/** 杰卡德相似度 */
function jaccardSimilarity(v1, v2) {
  const s1 = new Set(Object.keys(v1));
  const s2 = new Set(Object.keys(v2));
  const inter = new Set([...s1].filter(x => s2.has(x)));
  const union = new Set([...s1, ...s2]);
  return union.size === 0 ? 0 : inter.size / union.size;
}

// ========== 加权混合相似度 ==========

/**
 * 加权混合相似度
 * 将特征向量拆分为不同语义组，分别计算相似度后加权融合
 */
function weightedHybridSimilarity(fv1, fv2) {
  if (!fv1 || !fv2) return 0;

  // 按前缀拆分特征组
  const groups = [
    { prefix: 'cat_',  weight: 0.30, label: '类别' },
    { prefix: 'title_', weight: 0.20, label: '标题' },
    { prefix: 'desc_', weight: 0.10, label: '描述' },
    { prefix: 'author_', weight: 0.15, label: '作者' },
    { prefix: 'price_', weight: 0.10, label: '价格层级' },
  ];

  let totalScore = 0;
  let totalWeight = 0;

  for (const group of groups) {
    const gv1 = filterKeys(fv1, group.prefix);
    const gv2 = filterKeys(fv2, group.prefix);
    const sim = cosineSimilarity(gv1, gv2);
    totalScore += sim * group.weight;
    totalWeight += group.weight;
  }

  // 兜底：全局余弦（包括价格归一化值、情感等）
  const globalKeys = new Set([...Object.keys(fv1), ...Object.keys(fv2)]);
  const globalFv1 = {}, globalFv2 = {};
  for (const k of globalKeys) {
    if (!groups.some(g => k.startsWith(g.prefix))) {
      globalFv1[k] = fv1[k] || 0;
      globalFv2[k] = fv2[k] || 0;
    }
  }
  const globalSim = cosineSimilarity(globalFv1, globalFv2);
  const globalWeight = 0.15;
  totalScore += globalSim * globalWeight;
  totalWeight += globalWeight;

  return totalWeight > 0 ? totalScore / totalWeight : 0;
}

function filterKeys(obj, prefix) {
  const result = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith(prefix)) result[k] = v;
  }
  return result;
}

// ========== LRU缓存 ==========

const SIMILARITY_CACHE = new Map();
const CACHE_MAX = 2000;
let cacheHits = 0, cacheMisses = 0;

function cacheKey(id1, id2, method) {
  return id1 < id2 ? `${id1}|${id2}|${method}` : `${id2}|${id1}|${method}`;
}

function getCached(id1, id2, method) {
  const key = cacheKey(id1, id2, method);
  if (SIMILARITY_CACHE.has(key)) {
    cacheHits++;
    return SIMILARITY_CACHE.get(key);
  }
  cacheMisses++;
  return null;
}

function setCache(id1, id2, method, value) {
  const key = cacheKey(id1, id2, method);
  if (SIMILARITY_CACHE.size >= CACHE_MAX) {
    const firstKey = SIMILARITY_CACHE.keys().next().value;
    SIMILARITY_CACHE.delete(firstKey);
  }
  SIMILARITY_CACHE.set(key, value);
}

function getCacheStats() {
  return { size: SIMILARITY_CACHE.size, hits: cacheHits, misses: cacheMisses };
}

function clearCache() {
  SIMILARITY_CACHE.clear();
  cacheHits = 0;
  cacheMisses = 0;
}

// ========== 主API ==========

/** 计算两本书之间的相似度（外部入口） */
function calculateBookSimilarity(book1, book2, method = 'hybrid') {
  if (!book1 || !book2) return 0;
  if (!book1.featureVector || !book2.featureVector) {
    return book1.category === book2.category ? 0.3 : 0;
  }

  // 使用缓存
  const id1 = book1._id?.toString?.() || '';
  const id2 = book2._id?.toString?.() || '';
  if (id1 && id2) {
    const cached = getCached(id1, id2, method);
    if (cached !== null) return cached;
  }

  let sim;
  switch (method) {
    case 'cosine':
      sim = cosineSimilarity(book1.featureVector, book2.featureVector);
      break;
    case 'euclidean':
      sim = euclideanDistance(book1.featureVector, book2.featureVector);
      break;
    case 'manhattan':
      sim = manhattanDistance(book1.featureVector, book2.featureVector);
      break;
    case 'jaccard':
      sim = jaccardSimilarity(book1.featureVector, book2.featureVector);
      break;
    case 'hybrid':
    default:
      sim = weightedHybridSimilarity(book1.featureVector, book2.featureVector);
  }

  if (id1 && id2) setCache(id1, id2, method, sim);
  return parseFloat(sim.toFixed(4));
}

/** 找与目标书最相似的N本书 */
function findSimilarBooks(targetBook, bookList, options = {}) {
  const { method = 'hybrid', limit = 10, minSimilarity = 0.05 } = options;

  if (!targetBook || !Array.isArray(bookList)) return [];
  const targetId = targetBook._id?.toString?.();

  const scored = [];
  for (let i = 0; i < bookList.length; i++) {
    const book = bookList[i];
    if (book._id?.toString?.() === targetId) continue;
    const sim = calculateBookSimilarity(targetBook, book, method);
    if (sim >= minSimilarity) {
      scored.push({ book, similarity: sim });
    }
  }

  scored.sort((a, b) => b.similarity - a.similarity);
  return scored.slice(0, limit);
}

module.exports = {
  cosineSimilarity,
  euclideanDistance,
  manhattanDistance,
  jaccardSimilarity,
  weightedHybridSimilarity,
  calculateBookSimilarity,
  findSimilarBooks,
  getCacheStats,
  clearCache
};
