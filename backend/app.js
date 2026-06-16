const express = require('express');
const cors = require('cors');
const path = require('path');
const dotenv = require('dotenv');
const connectDB = require('./config/db');

// 加载环境变量
dotenv.config();

// 导入路由
const userRoutes = require('./routes/user');
const bookRoutes = require('./routes/book');
const orderRoutes = require('./routes/order');
const messageRoutes = require('./routes/message');

// 导入定时任务
const Scheduler = require('./utils/scheduler');

const app = express();

// 中间件配置
const corsOrigin = process.env.CORS_ORIGIN || 'http://localhost:3000';
console.log('CORS Origin:', corsOrigin);

app.use(cors({
  origin: function(origin, callback) {
    if (!origin) return callback(null, true);

    // 允许 localhost 所有端口（开发环境 + demo页面共用）
    if (/^https?:\/\/localhost(:\d+)?$/.test(origin)) {
      return callback(null, true);
    }

    const allowedOrigin = corsOrigin.replace(/\/$/, '');
    const requestOrigin = origin.replace(/\/$/, '');

    if (requestOrigin === allowedOrigin) {
      callback(null, true);
    } else {
      console.log('CORS blocked:', origin, 'vs', corsOrigin);
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 静态文件服务
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use(express.static(path.join(__dirname, 'public')));
// 前端 React 构建产物
app.use(express.static(path.join(__dirname, '..', 'frontend', 'build')));

// 路由配置
app.use('/api/users', userRoutes);
app.use('/api/books', bookRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/messages', messageRoutes);

// 数据集统计接口
app.get('/api/stats', async (req, res) => {
  try {
    const User = require('./models/user');
    const Book = require('./models/book');
    const UserActivity = require('./models/userActivity');
    const { getMFInstance } = require('./utils/recommendationMF');

    const [userCount, bookCount, actCount, mf] = await Promise.all([
      User.countDocuments({}),
      Book.countDocuments({}),
      UserActivity.countDocuments({}),
      getMFInstance().catch(() => null)
    ]);

    res.json({
      users: userCount,
      books: bookCount,
      behaviors: actCount,
      mf: mf ? {
        k: mf.k,
        lastLoss: mf.lastLoss || 0,
        trained: mf.isTrained,
        userCount: mf.userCount,
        itemCount: mf.itemCount
      } : null,
      strategies: 5
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 健康检查
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

// 404处理
app.use((req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

// 错误处理
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ message: 'Internal server error', error: err.message });
});

// 连接数据库
const connectWithRetry = async () => {
  const maxRetries = 5;
  let retries = 0;
  
  while (retries < maxRetries) {
    try {
      await connectDB();
      console.log('MongoDB connected successfully');
      return;
    } catch (error) {
      retries++;
      console.error(`MongoDB connection attempt ${retries} failed:`, error.message);
      if (retries < maxRetries) {
        console.log(`Retrying in 5 seconds...`);
        await new Promise(resolve => setTimeout(resolve, 5000));
      } else {
        console.error('Max retries reached. Could not connect to MongoDB.');
        throw error;
      }
    }
  }
};

// 启动服务器
const startServer = async () => {
  try {
    await connectWithRetry();
    
    // Replit 和其他平台使用 PORT 环境变量
    const PORT = process.env.PORT || 3001;
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running on port ${PORT}`);
      console.log(`API Base URL: http://localhost:${PORT}/api`);
      
      // 初始化定时任务
      Scheduler.initialize();
      console.log('定时任务已初始化');
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();

module.exports = app;