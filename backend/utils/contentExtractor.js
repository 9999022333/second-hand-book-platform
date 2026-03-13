// 书籍内容特征提取系统

// 从书籍标题中提取关键词
function extractTitleKeywords(title) {
  if (!title) return [];
  
  // 简单的关键词提取，实际应用中可以使用更复杂的NLP技术
  const stopWords = new Set(['的', '了', '和', '与', '或', '是', '在', '有', '为', '以', 'the', 'a', 'an', 'and', 'or', 'is', 'in', 'at', 'to']);
  const words = title.split(/\s+/).filter(word => {
    word = word.toLowerCase().replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '');
    return word.length > 1 && !stopWords.has(word);
  });
  
  return [...new Set(words)]; // 去重
}

// 从书籍描述中提取关键信息
function extractDescriptionFeatures(description) {
  if (!description) return {
    keywords: [],
    sentiment: 0,
    length: 0
  };
  
  // 提取关键词
  const keywords = extractKeywords(description);
  
  // 简单的情感分析
  const sentiment = analyzeSentiment(description);
  
  // 描述长度
  const length = description.length;
  
  return {
    keywords,
    sentiment,
    length
  };
}

// 从文本中提取关键词
function extractKeywords(text) {
  const stopWords = new Set(['的', '了', '和', '与', '或', '是', '在', '有', '为', '以', 'the', 'a', 'an', 'and', 'or', 'is', 'in', 'at', 'to']);
  const words = text.split(/\s+/).filter(word => {
    word = word.toLowerCase().replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '');
    return word.length > 1 && !stopWords.has(word);
  });
  
  // 计算词频
  const wordCounts = {};
  words.forEach(word => {
    wordCounts[word] = (wordCounts[word] || 0) + 1;
  });
  
  // 按词频排序并返回前10个关键词
  return Object.entries(wordCounts)
    .sort(([,a], [,b]) => b - a)
    .slice(0, 10)
    .map(([word, count]) => ({
      word,
      count
    }));
}

// 简单的情感分析
function analyzeSentiment(text) {
  // 简单的情感词典，实际应用中可以使用更复杂的情感分析库
  const positiveWords = new Set(['好', '优秀', '精彩', '棒', '完美', '喜欢', '推荐', '有价值', 'inspiring', 'excellent', 'great', 'wonderful', 'amazing', 'perfect', 'recommend']);
  const negativeWords = new Set(['差', '糟糕', '无聊', '失望', '浪费', '不推荐', 'terrible', 'bad', 'boring', 'disappointing', 'waste', 'poor']);
  
  let positiveCount = 0;
  let negativeCount = 0;
  
  const words = text.split(/\s+/);
  words.forEach(word => {
    word = word.toLowerCase().replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '');
    if (positiveWords.has(word)) {
      positiveCount++;
    } else if (negativeWords.has(word)) {
      negativeCount++;
    }
  });
  
  // 计算情感得分：(积极词数 - 消极词数) / 总词数
  const totalWords = words.length;
  if (totalWords === 0) return 0;
  
  return (positiveCount - negativeCount) / totalWords;
}

// 从作者信息中提取特征
function extractAuthorFeatures(author) {
  if (!author) return {
    authorName: '',
    authorKeywords: []
  };
  
  // 提取作者名称
  const authorName = author.trim();
  
  // 从作者名称中提取关键词
  const authorKeywords = extractTitleKeywords(authorName);
  
  return {
    authorName,
    authorKeywords
  };
}

// 综合提取书籍内容特征
function extractBookFeatures(book) {
  if (!book) return null;
  
  const { title, author, type, description, price } = book;
  
  // 提取标题特征
  const titleKeywords = extractTitleKeywords(title);
  
  // 提取描述特征
  const descriptionFeatures = extractDescriptionFeatures(description);
  
  // 提取作者特征
  const authorFeatures = extractAuthorFeatures(author);
  
  // 提取类型特征
  const categoryFeature = type || '未知';
  
  // 提取价格特征
  const priceFeature = price || 0;
  
  // 综合特征
  const features = {
    titleKeywords,
    descriptionFeatures,
    authorFeatures,
    category: categoryFeature,
    price: priceFeature,
    // 生成特征向量（用于相似度计算）
    featureVector: generateFeatureVector(titleKeywords, descriptionFeatures, authorFeatures, categoryFeature, priceFeature)
  };
  
  return features;
}

// 生成特征向量
function generateFeatureVector(titleKeywords, descriptionFeatures, authorFeatures, category, price) {
  // 简单的特征向量生成，实际应用中可以使用更复杂的方法
  const vector = {};
  
  // 添加标题关键词
  titleKeywords.forEach(keyword => {
    vector[`title_${keyword}`] = 1;
  });
  
  // 添加描述关键词
  descriptionFeatures.keywords.forEach(({ word, count }) => {
    vector[`desc_${word}`] = count;
  });
  
  // 添加作者关键词
  authorFeatures.authorKeywords.forEach(keyword => {
    vector[`author_${keyword}`] = 1;
  });
  
  // 添加类别特征
  vector[`category_${category}`] = 1;
  
  // 添加价格特征（归一化）
  vector['price'] = Math.min(price / 1000, 1); // 价格归一化到0-1之间
  
  // 添加情感特征
  vector['sentiment'] = descriptionFeatures.sentiment;
  
  return vector;
}

module.exports = {
  extractTitleKeywords,
  extractDescriptionFeatures,
  extractAuthorFeatures,
  extractBookFeatures,
  generateFeatureVector
};