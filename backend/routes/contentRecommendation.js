const express = require('express');
const router = express.Router();
const Order = require('../models/order');
const Book = require('../models/book');
const auth = require('../middleware/auth');

// 基于内容的推荐
router.get('/user/:userId', auth, async (req, res) => {
  try {
    const { userId } = req.params;
    const { limit = 10 } = req.query;
    
    // 检查权限
    if (userId !== req.user.id) {
      return res.status(403).json({ message: 'You don\'t have permission to view this recommendation' });
    }
    
    // 获取用户的购买历史
    const orders = await Order.find({ 
      buyerId: userId, 
      status: 'completed' 
    }).populate('bookId', 'title author type price description');
    
    if (orders.length === 0) {
      return res.status(200).json({ 
        message: 'No purchase history found',
        recommendations: []
      });
    }
    
    // 提取用户购买过的书籍
    const purchasedBooks = orders.map(order => order.bookId);
    const purchasedBookIds = purchasedBooks.map(book => book._id.toString());
    
    // 提取所有可售书籍
    const allBooks = await Book.find({ 
      _id: { $nin: purchasedBookIds },
      status: 'available'
    });
    
    // 提取书籍特征并计算相似度
    const contentExtractor = require('../utils/contentExtractor');
    const similarityCalculator = require('../utils/similarityCalculator');
    
    // 提取已购买书籍的特征
    const purchasedBooksWithFeatures = purchasedBooks.map(book => ({
      ...book.toObject(),
      featureVector: contentExtractor.extractBookFeatures(book).featureVector
    }));
    
    // 提取所有可售书籍的特征
    const allBooksWithFeatures = allBooks.map(book => ({
      ...book.toObject(),
      featureVector: contentExtractor.extractBookFeatures(book).featureVector
    }));
    
    // 计算每本书与用户购买历史的相似度
    const bookSimilarities = allBooksWithFeatures.map(book => {
      // 计算与每本已购买书籍的相似度
      const similarities = purchasedBooksWithFeatures.map(purchasedBook => {
        return similarityCalculator.calculateBookSimilarity(
          { featureVector: purchasedBook.featureVector },
          { featureVector: book.featureVector }
        );
      });
      
      // 取最高相似度作为该书籍的推荐分数
      const maxSimilarity = Math.max(...similarities);
      
      return {
        book,
        similarity: maxSimilarity
      };
    });
    
    // 按相似度排序
    bookSimilarities.sort((a, b) => b.similarity - a.similarity);
    
    // 取前20本推荐书籍（用于后续排序）
    const topRecommendations = bookSimilarities.slice(0, 20).map(({ book, similarity }) => ({
      book,
      similarity: similarity.toFixed(4)
    }));
    
    // 获取用户画像
    let userProfile = null;
    try {
      // 这里简化处理，实际应用中应该调用用户画像API
      // 例如：const profileResponse = await axios.get(`/api/analytics/user-profile/${userId}`);
      // userProfile = profileResponse.data.profile;
    } catch (error) {
      console.error('Error getting user profile:', error);
    }
    
    // 综合排序推荐结果
    const recommendationRanker = require('../utils/recommendationRanker');
    const rankedRecommendations = await recommendationRanker.rankRecommendations(topRecommendations, userProfile);
    
    // 取最终推荐结果
    const recommendations = rankedRecommendations.slice(0, parseInt(limit));
    
    res.status(200).json({
      message: 'Content-based recommendations generated successfully',
      recommendations
    });
  } catch (error) {
    console.error('Error generating content-based recommendations:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

// 基于用户兴趣标签的推荐
router.get('/user/:userId/tags', auth, async (req, res) => {
  try {
    const { userId } = req.params;
    const { limit = 10 } = req.query;
    
    // 检查权限
    if (userId !== req.user.id) {
      return res.status(403).json({ message: 'You don\'t have permission to view this recommendation' });
    }
    
    // 获取用户的购买历史
    const orders = await Order.find({ 
      buyerId: userId, 
      status: 'completed' 
    }).populate('bookId', 'title author type price description');
    
    if (orders.length === 0) {
      return res.status(200).json({ 
        message: 'No purchase history found',
        recommendations: []
      });
    }
    
    // 提取用户兴趣标签
    const contentExtractor = require('../utils/contentExtractor');
    const interestTags = new Set();
    
    orders.forEach(order => {
      const book = order.bookId;
      const features = contentExtractor.extractBookFeatures(book);
      
      // 添加标题关键词
      features.titleKeywords.forEach(keyword => interestTags.add(keyword));
      
      // 添加描述关键词
      features.descriptionFeatures.keywords.forEach(({ word }) => interestTags.add(word));
      
      // 添加类别
      interestTags.add(features.category);
    });
    
    // 获取所有可售书籍
    const purchasedBookIds = orders.map(order => order.bookId._id.toString());
    const allBooks = await Book.find({ 
      _id: { $nin: purchasedBookIds },
      status: 'available'
    });
    
    // 计算每本书与用户兴趣标签的匹配度
    const tagMatches = allBooks.map(book => {
      const features = contentExtractor.extractBookFeatures(book);
      let matchScore = 0;
      
      // 检查标题关键词匹配
      features.titleKeywords.forEach(keyword => {
        if (interestTags.has(keyword)) {
          matchScore += 1;
        }
      });
      
      // 检查描述关键词匹配
      features.descriptionFeatures.keywords.forEach(({ word }) => {
        if (interestTags.has(word)) {
          matchScore += 0.5;
        }
      });
      
      // 检查类别匹配
      if (interestTags.has(features.category)) {
        matchScore += 2;
      }
      
      return {
        book,
        matchScore
      };
    });
    
    // 按匹配度排序
    tagMatches.sort((a, b) => b.matchScore - a.matchScore);
    
    // 取前20本推荐书籍（用于后续排序）
    const topRecommendations = tagMatches.slice(0, 20).map(({ book, matchScore }) => ({
      book,
      matchScore: matchScore.toFixed(2)
    }));
    
    // 综合排序推荐结果
    const recommendationRanker = require('../utils/recommendationRanker');
    const rankedRecommendations = await recommendationRanker.rankRecommendations(topRecommendations, null);
    
    // 取最终推荐结果
    const recommendations = rankedRecommendations.slice(0, parseInt(limit));
    
    res.status(200).json({
      message: 'Tag-based recommendations generated successfully',
      recommendations,
      interestTags: Array.from(interestTags)
    });
  } catch (error) {
    console.error('Error generating tag-based recommendations:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

module.exports = router;