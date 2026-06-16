const express = require('express');
const router = express.Router();
const Order = require('../models/order');
const Book = require('../models/book');
const auth = require('../middleware/auth');
const RecommendationEngine = require('../utils/recommendationEngine');

// 提交购买申请
router.post('/', auth, async (req, res) => {
  try {
    const { bookId } = req.body;
    
    if (!bookId) {
      return res.status(400).json({ message: 'Missing required fields' });
    }
    
    // 检查书籍是否存在且可售
    const book = await Book.findById(bookId);
    if (!book || book.status !== 'available') {
      return res.status(400).json({ message: 'Book not available' });
    }
    
    // 检查是否已经提交过购买申请
    const existingOrder = await Order.findOne({ bookId, buyerId: req.user.id });
    if (existingOrder) {
      return res.status(400).json({ message: 'You have already submitted a purchase request for this book' });
    }
    
    const newOrder = new Order({
      bookId,
      buyerId: req.user.id,
      sellerId: book.userId,
      price: book.price
    });
    
    await newOrder.save();
    res.status(201).json({ message: 'Purchase request submitted successfully', order: newOrder });
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// 获取书籍的购买申请列表
router.get('/book/:bookId', auth, async (req, res) => {
  try {
    const { bookId } = req.params;
    
    // 检查书籍是否存在且属于当前用户
    const book = await Book.findById(bookId);
    if (!book || book.userId.toString() !== req.user.id) {
      return res.status(403).json({ message: 'You don\'t have permission to view these orders' });
    }
    
    const bookOrders = await Order.find({ bookId }).populate('buyerId', 'username email');
    res.status(200).json(bookOrders);
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// 获取用户的订单列表
router.get('/user/:userId', auth, async (req, res) => {
  try {
    const { userId } = req.params;
    
    // 检查权限
    if (userId !== req.user.id) {
      return res.status(403).json({ message: 'You don\'t have permission to view these orders' });
    }
    
    const userOrders = await Order.find({ buyerId: userId })
      .populate('bookId', 'title author price')
      .populate('sellerId', 'username email');
    
    res.status(200).json(userOrders);
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// 确认交易
router.put('/:id/confirm', auth, async (req, res) => {
  try {
    const { id } = req.params;
    const order = await Order.findById(id).populate('bookId');
    
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }
    
    // 检查权限
    if (order.sellerId.toString() !== req.user.id) {
      return res.status(403).json({ message: 'You don\'t have permission to confirm this order' });
    }
    
    order.status = 'confirmed';
    await order.save();
    
    res.status(200).json({ message: 'Order confirmed successfully', order });
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// 完成交易
router.put('/:id/complete', auth, async (req, res) => {
  try {
    const { id } = req.params;
    const order = await Order.findById(id).populate('bookId');
    
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }
    
    // 检查权限
    if (order.sellerId.toString() !== req.user.id) {
      return res.status(403).json({ message: 'You don\'t have permission to complete this order' });
    }
    
    // 更新订单状态
    order.status = 'completed';
    await order.save();
    
    // 更新书籍状态为已售
    await Book.findByIdAndUpdate(order.bookId, { status: 'sold' });
    
    // 处理购买行为
    const UserBehaviorHandler = require('../utils/userBehaviorHandler');
    await UserBehaviorHandler.handleUserBehavior(
      order.buyerId,
      order.bookId,
      'purchase'
    );

    // MF增量更新（购买权重=5）
    RecommendationEngine.incrementalMFUpdate(order.buyerId.toString(), order.bookId.toString(), 5).catch(() => {});

    res.status(200).json({ message: 'Order completed successfully', order });
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// 取消订单
router.put('/:id/cancel', auth, async (req, res) => {
  try {
    const { id } = req.params;
    const order = await Order.findById(id);
    
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }
    
    // 检查权限（买家或卖家都可以取消）
    if (order.buyerId.toString() !== req.user.id && order.sellerId.toString() !== req.user.id) {
      return res.status(403).json({ message: 'You don\'t have permission to cancel this order' });
    }
    
    order.status = 'cancelled';
    await order.save();
    
    res.status(200).json({ message: 'Order cancelled successfully', order });
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// 删除订单
router.delete('/:id', auth, async (req, res) => {
  try {
    const { id } = req.params;
    const order = await Order.findById(id);
    
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }
    
    // 检查权限（买家或卖家都可以删除）
    if (order.buyerId.toString() !== req.user.id && order.sellerId.toString() !== req.user.id) {
      return res.status(403).json({ message: 'You don\'t have permission to delete this order' });
    }
    
    await order.deleteOne();
    res.status(200).json({ message: 'Order deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

module.exports = router;