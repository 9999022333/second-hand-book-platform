// 书籍内容相似度计算算法

// 计算余弦相似度
function cosineSimilarity(vector1, vector2) {
  // 获取所有特征的集合
  const allFeatures = new Set([...Object.keys(vector1), ...Object.keys(vector2)]);
  
  let dotProduct = 0;
  let magnitude1 = 0;
  let magnitude2 = 0;
  
  // 计算点积和向量模长
  for (const feature of allFeatures) {
    const value1 = vector1[feature] || 0;
    const value2 = vector2[feature] || 0;
    
    dotProduct += value1 * value2;
    magnitude1 += value1 * value1;
    magnitude2 += value2 * value2;
  }
  
  // 计算模长的平方根
  magnitude1 = Math.sqrt(magnitude1);
  magnitude2 = Math.sqrt(magnitude2);
  
  // 避免除以零
  if (magnitude1 === 0 || magnitude2 === 0) {
    return 0;
  }
  
  // 计算余弦相似度
  return dotProduct / (magnitude1 * magnitude2);
}

// 计算欧几里得距离
function euclideanDistance(vector1, vector2) {
  // 获取所有特征的集合
  const allFeatures = new Set([...Object.keys(vector1), ...Object.keys(vector2)]);
  
  let sumOfSquares = 0;
  
  // 计算距离的平方和
  for (const feature of allFeatures) {
    const value1 = vector1[feature] || 0;
    const value2 = vector2[feature] || 0;
    const difference = value1 - value2;
    sumOfSquares += difference * difference;
  }
  
  // 计算欧几里得距离
  const distance = Math.sqrt(sumOfSquares);
  
  // 将距离转换为相似度（值越大表示越相似）
  return 1 / (1 + distance);
}

// 计算曼哈顿距离
function manhattanDistance(vector1, vector2) {
  // 获取所有特征的集合
  const allFeatures = new Set([...Object.keys(vector1), ...Object.keys(vector2)]);
  
  let sumOfAbsDifferences = 0;
  
  // 计算绝对差的和
  for (const feature of allFeatures) {
    const value1 = vector1[feature] || 0;
    const value2 = vector2[feature] || 0;
    sumOfAbsDifferences += Math.abs(value1 - value2);
  }
  
  // 将距离转换为相似度
  return 1 / (1 + sumOfAbsDifferences);
}

// 计算杰卡德相似度
function jaccardSimilarity(vector1, vector2) {
  // 获取所有特征的集合
  const features1 = new Set(Object.keys(vector1));
  const features2 = new Set(Object.keys(vector2));
  
  // 计算交集和并集
  const intersection = new Set([...features1].filter(feature => features2.has(feature)));
  const union = new Set([...features1, ...features2]);
  
  // 避免除以零
  if (union.size === 0) {
    return 0;
  }
  
  // 计算杰卡德相似度
  return intersection.size / union.size;
}

// 计算书籍之间的相似度
function calculateBookSimilarity(book1, book2, method = 'cosine') {
  if (!book1 || !book2) {
    return 0;
  }
  
  // 确保书籍有特征向量
  if (!book1.featureVector || !book2.featureVector) {
    return 0;
  }
  
  switch (method) {
    case 'cosine':
      return cosineSimilarity(book1.featureVector, book2.featureVector);
    case 'euclidean':
      return euclideanDistance(book1.featureVector, book2.featureVector);
    case 'manhattan':
      return manhattanDistance(book1.featureVector, book2.featureVector);
    case 'jaccard':
      return jaccardSimilarity(book1.featureVector, book2.featureVector);
    default:
      return cosineSimilarity(book1.featureVector, book2.featureVector);
  }
}

// 计算与目标书籍最相似的书籍列表
function findSimilarBooks(targetBook, bookList, options = {}) {
  const { 
    method = 'cosine', 
    limit = 10, 
    minSimilarity = 0.1 
  } = options;
  
  if (!targetBook || !targetBook.featureVector || !Array.isArray(bookList)) {
    return [];
  }
  
  // 计算每本书与目标书籍的相似度
  const similarities = bookList.map(book => {
    // 跳过目标书籍本身
    if (book._id && targetBook._id && book._id.toString() === targetBook._id.toString()) {
      return null;
    }
    
    const similarity = calculateBookSimilarity(targetBook, book, method);
    
    // 过滤相似度低于阈值的书籍
    if (similarity < minSimilarity) {
      return null;
    }
    
    return {
      book,
      similarity
    };
  }).filter(Boolean); // 过滤掉null值
  
  // 按相似度排序
  similarities.sort((a, b) => b.similarity - a.similarity);
  
  // 返回前N本最相似的书籍
  return similarities.slice(0, limit);
}

module.exports = {
  cosineSimilarity,
  euclideanDistance,
  manhattanDistance,
  jaccardSimilarity,
  calculateBookSimilarity,
  findSimilarBooks
};