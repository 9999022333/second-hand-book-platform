const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const Book = require('../models/book');
const auth = require('../middleware/auth');
const RecommendationEngine = require('../utils/recommendationEngine');

// 配置multer存储
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, './uploads');
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + '-' + file.originalname);
  }
});

const upload = multer({ storage: storage });

// 获取所有书籍
router.get('/', async (req, res) => {
  try {
    const { page = 1, limit = 10, search, sort } = req.query;
    
    let query = { status: 'available' };
    
    // 搜索功能
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { author: { $regex: search, $options: 'i' } },
        { type: { $regex: search, $options: 'i' } }
      ];
      
      // 记录搜索行为
      const userIdHeader = req.header('X-User-Id');
      if (userIdHeader) {
        const mongoose = require('mongoose');
        const UserBehaviorHandler = require('../utils/userBehaviorHandler');
        
        // 处理搜索行为
        await UserBehaviorHandler.handleUserBehavior(
          new mongoose.Types.ObjectId(userIdHeader),
          null, // 搜索时没有具体的bookId
          'search',
          { searchTerm: search }
        );
      }
    }
    
    // 排序功能
    let sortOption = { createdAt: -1 };
    if (sort) {
      if (sort === 'price_asc') {
        sortOption = { price: 1 };
      } else if (sort === 'price_desc') {
        sortOption = { price: -1 };
      } else if (sort === 'date_desc') {
        sortOption = { createdAt: -1 };
      } else if (sort === 'date_asc') {
        sortOption = { createdAt: 1 };
      }
    }
    
    // 分页处理
    const startIndex = (page - 1) * limit;
    const total = await Book.countDocuments(query);
    const books = await Book.find(query)
      .sort(sortOption)
      .skip(startIndex)
      .limit(limit)
      .populate('userId', 'username email');
    
    res.status(200).json({
      books,
      total,
      page: parseInt(page),
      limit: parseInt(limit)
    });
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// 获取推荐书籍
router.get('/recommendations', async (req, res) => {
  try {
    const userIdHeader = req.header('X-User-Id');
    const mongoose = require('mongoose');
    const userId = userIdHeader ? new mongoose.Types.ObjectId(userIdHeader) : null;
    const RecommendationEngine = require('../utils/recommendationEngine');
    
    // 智能混合推荐
    const recommendedBooks = await RecommendationEngine.generateRecommendations(userId, 5);
    
    // 优化的热门推荐
    const popularBooks = await RecommendationEngine.getOptimizedPopularBooks(5);
    
    res.status(200).json({
      popular: popularBooks,
      recommended: recommendedBooks
    });
  } catch (error) {
    console.error('Error getting recommendations:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

// 获取单个书籍
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const book = await Book.findById(id).populate('userId', 'username email');
    
    if (!book) {
      return res.status(404).json({ message: 'Book not found' });
    }
    
    // 记录用户浏览行为 + MF增量更新
    const userIdHeader = req.header('X-User-Id');
    if (userIdHeader) {
      const mongoose = require('mongoose');
      const UserBehaviorHandler = require('../utils/userBehaviorHandler');

      await UserBehaviorHandler.handleUserBehavior(
        new mongoose.Types.ObjectId(userIdHeader),
        id,
        'view'
      );

      // 异步触发MF增量更新（不阻塞响应）
      RecommendationEngine.incrementalMFUpdate(userIdHeader, id, 1).catch(() => {});
    }
    
    res.status(200).json(book);
  } catch (error) {
    console.error('Error getting book:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

// 发布书籍（支持多图片上传）
router.post('/', auth, upload.array('images', 5), async (req, res) => {
  try {
    const { title, author, type, price, description } = req.body;
    const images = req.files.map(file => `/uploads/${file.filename}`);
    
    if (!title || !author || !type || !price) {
      return res.status(400).json({ message: 'Missing required fields' });
    }
    
    const newBook = new Book({
      title,
      author,
      type,
      price: parseFloat(price),
      description,
      images,
      userId: req.user.id
    });
    
    await newBook.save();
    // 推荐缓存失效
    RecommendationEngine.invalidateCache();
    res.status(201).json({ message: 'Book published successfully', book: newBook });
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// 更新书籍
router.put('/:id', auth, upload.array('images', 5), async (req, res) => {
  try {
    const { id } = req.params;
    const book = await Book.findById(id);
    
    if (!book) {
      return res.status(404).json({ message: 'Book not found' });
    }
    
    // 检查权限
    if (book.userId.toString() !== req.user.id) {
      return res.status(403).json({ message: 'You don\'t have permission to update this book' });
    }
    
    const { title, author, type, price, description } = req.body;
    const images = req.files ? req.files.map(file => `/uploads/${file.filename}`) : book.images;
    
    book.title = title || book.title;
    book.author = author || book.author;
    book.type = type || book.type;
    book.price = price ? parseFloat(price) : book.price;
    book.description = description || book.description;
    book.images = images;
    
    await book.save();
    RecommendationEngine.invalidateCache();
    res.status(200).json({ message: 'Book updated successfully', book });
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// 删除书籍
router.delete('/:id', auth, async (req, res) => {
  try {
    const { id } = req.params;
    const book = await Book.findById(id);
    
    if (!book) {
      return res.status(404).json({ message: 'Book not found' });
    }
    
    // 检查权限
    if (book.userId.toString() !== req.user.id) {
      return res.status(403).json({ message: 'You don\'t have permission to delete this book' });
    }
    
    await Book.deleteOne({ _id: id });
    RecommendationEngine.invalidateCache();
    res.status(200).json({ message: 'Book deleted successfully' });
  } catch (error) {
    console.error('Error deleting book:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

// 获取用户发布的书籍
router.get('/user/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const userBooks = await Book.find({ userId });
    
    res.status(200).json(userBooks);
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// 提取书籍内容特征
router.get('/:id/features', async (req, res) => {
  try {
    const { id } = req.params;
    const book = await Book.findById(id);
    
    if (!book) {
      return res.status(404).json({ message: 'Book not found' });
    }
    
    const contentExtractor = require('../utils/contentExtractor');
    const features = contentExtractor.extractBookFeatures(book);
    
    res.status(200).json({
      message: 'Book features extracted successfully',
      features
    });
  } catch (error) {
    console.error('Error extracting book features:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

// 获取相似书籍
router.get('/:id/similar', async (req, res) => {
  try {
    const { id } = req.params;
    const { method = 'cosine', limit = 6 } = req.query;
    
    // 获取目标书籍
    const targetBook = await Book.findById(id);
    if (!targetBook) {
      return res.status(404).json({ message: 'Book not found' });
    }
    
    // 提取目标书籍的特征
    const contentExtractor = require('../utils/contentExtractor');
    const targetFeatures = contentExtractor.extractBookFeatures(targetBook);
    
    // 获取所有可售书籍
    const allBooks = await Book.find({ 
      _id: { $ne: id },
      status: 'available'
    });
    
    // 提取所有书籍的特征
    const booksWithFeatures = allBooks.map(book => {
      const features = contentExtractor.extractBookFeatures(book);
      return {
        ...book.toObject(),
        featureVector: features.featureVector
      };
    });
    
    // 计算相似度并排序
    const similarityCalculator = require('../utils/similarityCalculator');
    const similarBooks = similarityCalculator.findSimilarBooks(
      { ...targetBook.toObject(), featureVector: targetFeatures.featureVector },
      booksWithFeatures,
      { method, limit: parseInt(limit) }
    );
    
    // 提取书籍信息（带百分比便于前端展示）
    const result = similarBooks.map(({ book, similarity }) => ({
      ...book,
      _simScore: parseFloat((similarity * 100).toFixed(1)),
      _simLabel: `相似度 ${(similarity * 100).toFixed(1)}%`
    }));

    res.status(200).json({
      message: 'Similar books found successfully',
      similarBooks: result
    });
  } catch (error) {
    console.error('Error finding similar books:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

module.exports = router;