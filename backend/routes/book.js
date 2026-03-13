const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const Book = require('../models/book');
const auth = require('../middleware/auth');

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
    const UserActivity = require('../models/userActivity');
    
    // 热门推荐（基于浏览量）
    // 统计书籍的浏览次数
    const bookViews = await UserActivity.aggregate([
      { $match: { type: 'view' } },
      { $group: { _id: '$bookId', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 }
    ]);
    
    const popularBookIds = bookViews.map(item => item._id);
    let popularBooks;
    
    if (popularBookIds.length > 0) {
      popularBooks = await Book.find({ 
        _id: { $in: popularBookIds },
        status: 'available'
      })
        .populate('userId', 'username email');
      
      // 按浏览次数排序
      popularBooks.sort((a, b) => {
        const aCount = bookViews.find(item => item._id.toString() === a._id.toString())?.count || 0;
        const bCount = bookViews.find(item => item._id.toString() === b._id.toString())?.count || 0;
        return bCount - aCount;
      });
    } else {
      // 如果没有浏览数据，按发布时间排序
      popularBooks = await Book.find({ status: 'available' })
        .sort({ createdAt: -1 })
        .limit(5)
        .populate('userId', 'username email');
    }
    
    let recommendedBooks;
    
    if (userId) {
      // 基于用户行为的推荐
      // 1. 获取用户浏览过的书籍
      const userActivities = await UserActivity.find({ userId, type: 'view' })
        .sort({ createdAt: -1 })
        .limit(10);
      
      const viewedBookIds = userActivities.map(activity => activity.bookId);
      
      if (viewedBookIds.length > 0) {
        // 2. 获取这些书籍的类型
        const viewedBooks = await Book.find({ _id: { $in: viewedBookIds } });
        const bookTypes = [...new Set(viewedBooks.map(book => book.type))];
        
        // 3. 推荐相同类型的书籍
        recommendedBooks = await Book.find({ 
          type: { $in: bookTypes },
          _id: { $nin: viewedBookIds },
          status: 'available'
        })
          .sort({ createdAt: -1 })
          .limit(5)
          .populate('userId', 'username email');
        
        // 如果相同类型的书籍不足5本，补充其他书籍
        if (recommendedBooks.length < 5) {
          const remainingCount = 5 - recommendedBooks.length;
          const additionalBooks = await Book.find({ 
            _id: { $nin: [...viewedBookIds, ...recommendedBooks.map(book => book._id)] },
            status: 'available'
          })
            .sort({ createdAt: -1 })
            .limit(remainingCount)
            .populate('userId', 'username email');
          
          recommendedBooks = [...recommendedBooks, ...additionalBooks];
        }
      } else {
        // 如果用户没有浏览历史，按价格排序推荐
      recommendedBooks = await Book.find({ status: 'available' })
        .sort({ price: 1 })
        .limit(5)
        .populate('userId', 'username email');
      }
    } else {
      // 未登录用户，按价格排序推荐
      recommendedBooks = await Book.find({ status: 'available' })
        .sort({ price: 1 })
        .limit(5)
        .populate('userId', 'username email');
    }
    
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
    
    // 记录用户浏览行为
    const userIdHeader = req.header('X-User-Id');
    if (userIdHeader) {
      const mongoose = require('mongoose');
      const UserActivity = require('../models/userActivity');
      const User = require('../models/user');
      
      // 记录浏览行为
      await UserActivity.create({
        userId: new mongoose.Types.ObjectId(userIdHeader),
        bookId: id,
        type: 'view'
      });
      
      // 增加用户积分（浏览+2分）
      await User.findByIdAndUpdate(
        new mongoose.Types.ObjectId(userIdHeader),
        { $inc: { points: 2 } }
      );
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
    
    await book.remove();
    res.status(200).json({ message: 'Book deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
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
    
    // 提取书籍信息
    const result = similarBooks.map(({ book, similarity }) => ({
      book,
      similarity: similarity.toFixed(4)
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