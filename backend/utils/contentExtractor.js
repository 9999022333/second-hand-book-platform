/**
 * 书籍内容特征提取系统（优化版）
 * 支持多元特征：关键词N-Gram、价格分层、情感分析、风格检测
 */

// 中文/英文停用词
const STOP_WORDS = new Set([
  '的', '了', '和', '与', '或', '是', '在', '有', '为', '以',
  '之', '不', '这', '那', '都', '而', '及', '但', '被', '到',
  '让', '从', '对', '用', '去', '能', '会', '很', '也', '就',
  'the', 'a', 'an', 'and', 'or', 'is', 'in', 'at', 'to', 'of',
  'for', 'it', 'on', 'with', 'as', 'by', 'be', 'this', 'that'
]);

// 情感词典
const POSITIVE_WORDS = new Set([
  '好', '优秀', '精彩', '经典', '棒', '完美', '喜欢', '推荐', '有价值',
  '必读', '深刻', '实用', '易懂', '精辟', '权威', '系统', '全面',
  'inspiring', 'excellent', 'great', 'wonderful', 'amazing',
  'perfect', 'recommend', 'classic', 'must-read', 'insightful'
]);

const NEGATIVE_WORDS = new Set([
  '差', '糟糕', '无聊', '失望', '浪费', '不推荐', '一般', '垃圾',
  '粗糙', '错误', '混乱', '过时', '浅显', '枯燥', '难懂',
  'terrible', 'bad', 'boring', 'disappointing', 'waste', 'poor'
]);

// 价格层级划分
const PRICE_TIERS = [
  { name: 'budget', max: 30 },
  { name: 'low', max: 60 },
  { name: 'medium', max: 120 },
  { name: 'high', max: 200 },
  { name: 'premium', max: Infinity }
];

// ---------- 分词工具 ----------

/** 提取中英文单词（支持二元分词） */
function tokenize(text) {
  if (!text || typeof text !== 'string') return [];
  const tokens = [];

  // 提取英文单词
  const engWords = text.match(/[a-zA-Z][a-zA-Z0-9#.+\-]{1,}/g) || [];
  engWords.forEach(w => tokens.push(w.toLowerCase()));

  // 提取中文（单字过滤停用词后组装成双字词）
  const chars = text.match(/[一-鿿]/g) || [];
  const filtered = chars.filter(c => !STOP_WORDS.has(c));
  // 双字词
  for (let i = 0; i < filtered.length - 1; i++) {
    tokens.push(filtered[i] + filtered[i + 1]);
  }

  return [...new Set(tokens)];
}

/** 作者名处理：保留完整姓名，不分词 */
function tokenizeAuthor(author) {
  if (!author) return [];
  // 移除中间分隔符，保留完整姓名
  const cleaned = author.replace(/[·・\s]+/g, '');
  // 提取中文字符串作为完整姓名
  const match = cleaned.match(/[一-鿿]{2,}/);
  if (match) return [match[0]];
  // 非中文名字（如英文）按空格分割
  return [author.trim()];
}

/** 提取关键词及词频 */
function extractKeywords(text, topN = 12) {
  const words = tokenize(text);
  const freq = {};
  words.forEach(w => { freq[w] = (freq[w] || 0) + 1; });

  const total = words.length || 1;
  return Object.entries(freq)
    .map(([word, count]) => ({ word, count, tf: count / total }))
    .sort((a, b) => b.count - a.count)
    .slice(0, topN);
}

/** 标题关键词提取（含书名号内容识别） */
function extractTitleKeywords(title) {
  if (!title) return [];
  // 提取《》内的核心词
  const bracketMatch = title.match(/[《》""「」『』](.+?)[》""」』]/);
  const coreTitle = bracketMatch ? bracketMatch[1] : title;
  return tokenize(coreTitle);
}

/** 简单情感分析 */
function analyzeSentiment(text) {
  if (!text) return 0;
  const words = text.split(/[\s,，。.！!？?;；]+/);
  let posCount = 0, negCount = 0;
  words.forEach(w => {
    if (POSITIVE_WORDS.has(w)) posCount++;
    if (NEGATIVE_WORDS.has(w)) negCount++;
  });
  const total = words.length || 1;
  // 归一化到 [-1, 1]
  return parseFloat(((posCount - negCount) / total).toFixed(4));
}

/** 获取价格层级 */
function getPriceTier(price) {
  for (const tier of PRICE_TIERS) {
    if (price <= tier.max) return tier.name;
  }
  return 'premium';
}

// ---------- 主特征提取 ----------

function extractBookFeatures(book) {
  if (!book) return null;
  const { title, author, type, description, price } = book;

  const titleKeywords = extractTitleKeywords(title);
  const descFeatures = extractKeywords(description || '');
  const authorTokens = tokenizeAuthor(author || '');
  const category = (type || '未知').trim();
  const numericPrice = parseFloat(price) || 0;
  const priceTier = getPriceTier(numericPrice);
  const sentiment = analyzeSentiment(description || '');

  // 从描述中检测书籍风格/版次
  const edition = detectEdition(description || '');
  const hasISBN = /ISBN|978[\dXx]/.test(description || '');

  const features = {
    titleKeywords,
    descriptionKeywords: descFeatures.map(d => d.word),
    authorKeywords: authorTokens,
    category,
    priceTier,
    price: numericPrice,
    sentiment,
    edition,
    hasISBN
  };

  features.featureVector = generateFeatureVector(features);
  return features;
}

/** 生成特征向量（用于相似度计算） */
function generateFeatureVector(features) {
  const vec = {};

  // 类别 - one-hot 风格编码（权重高）
  vec[`cat_${features.category}`] = 2.0;

  // 价格层级
  vec[`price_${features.priceTier}`] = 1.0;
  vec['price_norm'] = Math.min(features.price / 300, 1);

  // 标题关键词（权重 1.5）
  features.titleKeywords.forEach((kw, i) => {
    const weight = i < 2 ? 1.5 : 1.0;
    vec[`title_${kw}`] = weight;
  });

  // 描述关键词（权重 0.6，限制前8个）
  features.descriptionKeywords.slice(0, 8).forEach(kw => {
    vec[`desc_${kw}`] = 0.6;
  });

  // 作者（权重 0.4 — 降低避免碎片化标签主导）
  features.authorKeywords.forEach(kw => {
    vec[`author_${kw}`] = 0.4;
  });

  // 情感特征
  vec['sentiment'] = features.sentiment;

  // 是否有ISBN
  if (features.hasISBN) vec['has_isbn'] = 1;

  return vec;
}

/** 检测版次 */
function detectEdition(text) {
  const match = text.match(/第[\d一二三四五六七八九十]+[版次]/);
  return match ? match[0] : '';
}

module.exports = {
  extractBookFeatures,
  extractTitleKeywords,
  extractKeywords,
  analyzeSentiment,
  getPriceTier,
  tokenize,
  generateFeatureVector
};
