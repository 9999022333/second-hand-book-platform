/**
 * 集成推荐路由（优化版 — 移除Mock数据，使用真实引擎）
 */
const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const RecommendationEngine = require('../utils/recommendationEngine');

// 获取用户集成推荐
router.get('/user/:userId', auth, async (req, res) => {
  try {
    const { userId } = req.params;
    let { limit = 10 } = req.query;
    limit = parseInt(limit) || 10;

    if (userId !== req.user.id) {
      return res.status(403).json({ message: '无权查看此推荐' });
    }

    const recommendations = await RecommendationEngine.generateRecommendations(userId, limit);

    res.status(200).json({
      message: '集成推荐生成成功',
      recommendations
    });
  } catch (error) {
    console.error('集成推荐生成失败:', error);
    res.status(500).json({ message: '服务器内部错误', error: error.message });
  }
});

// 实时更新推荐（用户行为触发）
router.post('/update/:userId', auth, async (req, res) => {
  try {
    const { userId } = req.params;
    const { bookId, action } = req.body;

    if (userId !== req.user.id) {
      return res.status(403).json({ message: '无权更新此推荐' });
    }

    // 记录行为由前端直接调用 /api/books/:id 时通过 X-User-Id header 触发
    // 此处仅失效缓存
    RecommendationEngine.invalidateCache();

    const recommendations = await RecommendationEngine.generateRecommendations(userId, 10);

    res.status(200).json({
      message: '推荐已更新',
      recommendations
    });
  } catch (error) {
    console.error('更新推荐失败:', error);
    res.status(500).json({ message: '服务器内部错误', error: error.message });
  }
});

module.exports = router;
