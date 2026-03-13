const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const recommendationEvaluation = require('../utils/recommendationEvaluation');

// 获取推荐效果评估
router.get('/user/:userId', auth, async (req, res) => {
  try {
    const { userId } = req.params;
    const { timeRange = 7 } = req.query;
    
    // 检查权限
    if (userId !== req.user.id) {
      return res.status(403).json({ message: 'You don\'t have permission to view this evaluation' });
    }
    
    // 获取推荐效果评估
    const evaluation = await recommendationEvaluation.getRecommendationEvaluation(userId, parseInt(timeRange));
    
    res.status(200).json({
      message: 'Recommendation evaluation retrieved successfully',
      evaluation
    });
  } catch (error) {
    console.error('Error getting recommendation evaluation:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

// 获取推荐效果趋势
router.get('/user/:userId/trend', auth, async (req, res) => {
  try {
    const { userId } = req.params;
    const { days = 30 } = req.query;
    
    // 检查权限
    if (userId !== req.user.id) {
      return res.status(403).json({ message: 'You don\'t have permission to view this trend' });
    }
    
    // 获取推荐效果趋势
    const trend = await recommendationEvaluation.getRecommendationTrend(userId, parseInt(days));
    
    res.status(200).json({
      message: 'Recommendation trend retrieved successfully',
      trend
    });
  } catch (error) {
    console.error('Error getting recommendation trend:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

// 记录推荐展示
router.post('/impression', auth, async (req, res) => {
  try {
    const { recommendations } = req.body;
    const userId = req.user.id;
    
    // 记录推荐展示
    await recommendationEvaluation.recordRecommendationImpression(userId, recommendations);
    
    res.status(200).json({
      message: 'Recommendation impression recorded successfully'
    });
  } catch (error) {
    console.error('Error recording recommendation impression:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

// 记录推荐点击
router.post('/click', auth, async (req, res) => {
  try {
    const { bookId } = req.body;
    const userId = req.user.id;
    
    // 记录推荐点击
    await recommendationEvaluation.recordRecommendationClick(userId, bookId);
    
    res.status(200).json({
      message: 'Recommendation click recorded successfully'
    });
  } catch (error) {
    console.error('Error recording recommendation click:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

module.exports = router;