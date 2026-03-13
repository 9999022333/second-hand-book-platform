const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const Message = require('../models/message');
const auth = require('../middleware/auth');

// 配置multer存储
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, './uploads/messages');
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + '-' + file.originalname);
  }
});

const upload = multer({ storage: storage });

// 发送消息
router.post('/', auth, upload.single('image'), async (req, res) => {
  try {
    const { receiverId, bookId, content, type } = req.body;
    
    if (!receiverId || !bookId || !content) {
      return res.status(400).json({ message: 'Missing required fields' });
    }
    
    let imageUrl = null;
    if (req.file) {
      imageUrl = `/uploads/messages/${req.file.filename}`;
    }
    
    const newMessage = new Message({
      senderId: req.user.id,
      receiverId,
      bookId,
      content,
      type: type || 'text',
      imageUrl
    });
    
    await newMessage.save();
    
    // 填充发送者和接收者信息
    const populatedMessage = await Message.findById(newMessage._id)
      .populate('senderId', 'username')
      .populate('receiverId', 'username')
      .populate('bookId', 'title');
    
    res.status(201).json({ message: 'Message sent successfully', message: populatedMessage });
  } catch (error) {
    console.error('Error sending message:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// 获取与特定用户和书籍的聊天记录
router.get('/:receiverId/:bookId', auth, async (req, res) => {
  try {
    const { receiverId, bookId } = req.params;
    
    const messages = await Message.find({
      $or: [
        { senderId: req.user.id, receiverId, bookId },
        { senderId: receiverId, receiverId: req.user.id, bookId }
      ]
    })
    .populate('senderId', 'username')
    .populate('receiverId', 'username')
    .populate('bookId', 'title')
    .sort({ createdAt: 1 });
    
    // 更新消息状态为已读
    await Message.updateMany(
      {
        senderId: receiverId,
        receiverId: req.user.id,
        bookId,
        status: { $ne: 'read' }
      },
      { $set: { status: 'read' } }
    );
    
    res.status(200).json(messages);
  } catch (error) {
    console.error('Error getting messages:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// 获取用户的所有聊天会话
router.get('/conversations', auth, async (req, res) => {
  try {
    // 获取用户参与的所有消息
    const messages = await Message.find({
      $or: [
        { senderId: req.user.id },
        { receiverId: req.user.id }
      ]
    })
    .populate('senderId', 'username')
    .populate('receiverId', 'username')
    .populate('bookId', 'title');
    
    // 按对话分组
    const conversations = {};
    
    messages.forEach(message => {
      const otherUserId = message.senderId._id.toString() === req.user.id ? 
        message.receiverId._id.toString() : message.senderId._id.toString();
      const bookId = message.bookId._id.toString();
      const conversationKey = `${otherUserId}-${bookId}`;
      
      if (!conversations[conversationKey]) {
        conversations[conversationKey] = {
          id: conversationKey,
          otherUser: message.senderId._id.toString() === req.user.id ? message.receiverId : message.senderId,
          book: message.bookId,
          lastMessage: message,
          unreadCount: 0
        };
      } else {
        // 更新最后一条消息
        if (message.createdAt > conversations[conversationKey].lastMessage.createdAt) {
          conversations[conversationKey].lastMessage = message;
        }
      }
    });
    
    // 计算未读消息数量
    for (const key in conversations) {
      const conversation = conversations[key];
      const unreadCount = await Message.countDocuments({
        senderId: conversation.otherUser._id,
        receiverId: req.user.id,
        bookId: conversation.book._id,
        status: { $ne: 'read' }
      });
      conversation.unreadCount = unreadCount;
    }
    
    // 转换为数组并按最后消息时间排序
    const conversationList = Object.values(conversations).sort((a, b) => 
      b.lastMessage.createdAt - a.lastMessage.createdAt
    );
    
    res.status(200).json(conversationList);
  } catch (error) {
    console.error('Error getting conversations:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

module.exports = router;