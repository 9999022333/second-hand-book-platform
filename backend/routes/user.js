const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/user');
const UserInterest = require('../models/userInterest');
const Order = require('../models/order');
const Book = require('../models/book');
const auth = require('../middleware/auth');

// 注册
router.post('/register', async (req, res) => {
  try {
    const { username, password, email } = req.body;
    
    if (!username || !password || !email) {
      return res.status(400).json({ message: 'Missing required fields' });
    }
    
    // 检查用户是否已存在
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: 'User already exists' });
    }
    
    // 加密密码
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);
    
    const newUser = new User({
      username,
      password: hashedPassword,
      email
    });
    
    await newUser.save();
    
    // 生成JWT token
    const token = jwt.sign({ id: newUser._id }, process.env.JWT_SECRET || 'your-secret-key', { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
    
    res.status(201).json({ message: 'User registered successfully', user: newUser, token });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

// 登录
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    
    if (!email || !password) {
      return res.status(400).json({ message: 'Missing required fields' });
    }
    
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }
    
    // 验证密码
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }
    
    // 生成JWT token
    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET || 'your-secret-key', { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
    
    res.status(200).json({ message: 'Login successful', user, token });
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// 获取用户信息
router.get('/:id', auth, async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findById(id);
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    
    res.status(200).json(user);
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// 获取当前用户信息
router.get('/me', auth, async (req, res) => {
  try {
    console.log('User ID from token:', req.user.id);
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    res.status(200).json(user);
  } catch (error) {
    console.error('Error getting current user:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

// 获取用户兴趣画像
router.get('/interests/:userId', auth, async (req, res) => {
  try {
    const { userId } = req.params;
    if (userId !== req.user.id) {
      return res.status(403).json({ message: '无权查看' });
    }

    const interest = await UserInterest.findOne({ userId }).populate('userId', 'username').lean();
    if (!interest || !interest.interests || Object.keys(interest.interests).length === 0) {
      return res.status(200).json({ interests: [], totalScore: 0, message: '暂无兴趣数据' });
    }

    const entries = Object.entries(interest.interests)
      .map(([tag, val]) => ({ tag, score: val.score, dimension: tag.split(':')[0], name: tag.split(':')[1] }))
      .sort((a, b) => b.score - a.score);

    const dimSummary = {};
    entries.forEach(e => {
      if (!dimSummary[e.dimension]) dimSummary[e.dimension] = 0;
      dimSummary[e.dimension] += e.score;
    });

    res.status(200).json({
      interests: entries.slice(0, 30),
      dimensionSummary: dimSummary,
      totalScore: interest.totalScore
    });
  } catch (error) {
    console.error('Error getting interests:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

// 推荐准确性评估
router.get('/eval/:userId', auth, async (req, res) => {
  try {
    const { userId } = req.params;
    if (userId !== req.user.id) return res.status(403).json({ message: '无权查看' });

    const RecommendationEngine = require('../utils/recommendationEngine');
    const recs = await RecommendationEngine.generateRecommendations(userId, 5);
    const books = recs || [];

    const interest = await UserInterest.findOne({ userId }).lean();
    const topCats = interest ? Object.entries(interest.interests || {})
      .filter(([t]) => t.startsWith('category:'))
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, 2)
      .map(([t]) => t.replace('category:', '')) : [];

    const details = books.map(b => {
      const reasons = [];
      let matchScore = 0;
      if (topCats.includes(b.type)) { reasons.push('品类匹配'); matchScore += 60; }
      if (b._recSource === 'interest' || b._recSource === 'cf') { reasons.push('精准算法'); matchScore += 25; }
      else if (b._recSource === 'mf') { reasons.push('语义推理'); matchScore += 20; }
      else if (b._recSource === 'graph') { reasons.push('关联扩展'); matchScore += 15; }
      else { reasons.push('热度推荐'); matchScore += 10; }
      return { title: b.title, type: b.type, source: b._recSource, score: b._recScore, reasons, matchScore: Math.min(matchScore, 100) };
    });

    const matchAvg = details.reduce((s, d) => s + d.matchScore, 0) / Math.max(details.length, 1);
    const uniqueCats = new Set(details.map(d => d.type));
    const uniqueSources = new Set(details.map(d => d.source));

    res.json({
      details,
      metrics: {
        avgMatchScore: parseFloat(matchAvg.toFixed(1)),
        categoryAlignment: topCats.length > 0 ? parseFloat((details.filter(d => topCats.includes(d.type)).length / details.length * 100).toFixed(0)) : 0,
        diversity: uniqueCats.size + '种品类',
        sourceCoverage: uniqueSources.size + '种策略'
      }
    });
  } catch (error) {
    console.error('评估失败:', error.message);
    res.status(500).json({ message: '评估失败', error: error.message });
  }
});

module.exports = router;