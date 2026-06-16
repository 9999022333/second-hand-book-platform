/**
 * 数据库配置
 *
 * 连接优先级:
 *   1. MONGO_URI 环境变量
 *   2. data/.dburi 文件（seed.js生成的）
 *   3. 启动新的随机端口内存MongoDB
 */
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');

const DB_URI_FILE = path.join(__dirname, '..', 'data', '.dburi');
let memoryServer = null;

const connectDB = async () => {
  try {
    let mongoURI = process.env.MONGO_URI;

    // 如果没设MONGO_URI，尝试读.dburi文件
    if (!mongoURI && fs.existsSync(DB_URI_FILE)) {
      mongoURI = fs.readFileSync(DB_URI_FILE, 'utf-8').trim();
      console.log('使用seed数据库URI:', mongoURI);
    }

    // 如果还没有，启动新的内存MongoDB
    if (!mongoURI) {
      const { MongoMemoryServer } = require('mongodb-memory-server');
      memoryServer = await MongoMemoryServer.create({
        instance: { dbName: 'book_demo' }
      });
      mongoURI = memoryServer.getUri();
      console.log('启动新内存MongoDB:', mongoURI);
    }

    const options = {
      maxPoolSize: 10,
      minPoolSize: 2,
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000
    };

    await mongoose.connect(mongoURI, options);
    console.log('MongoDB 连接成功');

    mongoose.connection.on('error', (err) => {
      console.error('MongoDB 连接错误:', err);
    });
    mongoose.connection.on('disconnected', () => {
      console.log('MongoDB 断开连接');
    });

  } catch (error) {
    console.error('MongoDB 连接失败:', error.message);
    throw error;
  }
};

const disconnectDB = async () => {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
};

module.exports = connectDB;
module.exports.disconnectDB = disconnectDB;
