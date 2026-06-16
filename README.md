# 📚 二手书交易平台

> 程序设计项目 — 基于 Node.js + React 的全栈二手书交易系统

## 项目定位

面向高校学生的二手书交易平台，支持用户注册登录、书籍发布浏览、在线聊天、智能推荐等功能。

## 技术栈

| 层级 | 技术 |
|------|------|
| **前端** | React 18 + React Router 6 + Axios + Bootstrap 5 |
| **后端** | Node.js + Express |
| **数据库** | MongoDB + Mongoose |
| **推荐引擎** | 协同过滤 + 基于图的推荐 + 会话感知推荐 |

## 功能概览

- 🔐 **用户系统** — 注册 / 登录 / 个人信息管理
- 📖 **书籍管理** — 发布、浏览、搜索、分类筛选二手书
- 💬 **消息聊天** — 买家和卖家实时沟通
- 🛒 **订单系统** — 下单、状态跟踪、交易管理
- 🤖 **智能推荐** — 基于用户行为和书籍内容的个性化推荐
- 📊 **数据统计** — 平台运营数据可视化

## 快速启动

### 前置要求

- Node.js >= 18
- MongoDB >= 6.0（默认连接 `127.0.0.1:27018`）

### 1. 启动数据库

```bash
# 确保本地 MongoDB 实例运行在 27018 端口
mongod --port 27018
```

### 2. 启动后端

```bash
cd backend
cp .env.example .env         # 配置环境变量
npm install
npm run dev                  # 开发模式（热重载）
```

API 服务默认运行在 **http://localhost:3001**

### 3. 启动前端

```bash
cd frontend
npm install
npm start                    # 开发模式（热重载）
```

前端页面默认运行在 **http://localhost:3000**

### 4. 填充测试数据（可选）

```bash
cd backend
node seed/seed.js            # 导入示例书籍和用户数据
```

## 项目结构

```
book/
├── backend/                 # 后端服务
│   ├── config/              # 配置文件（数据库、推荐权重等）
│   ├── middleware/           # 中间件（认证、错误处理等）
│   ├── models/              # Mongoose 数据模型
│   ├── routes/              # API 路由
│   ├── scripts/             # 工具脚本
│   ├── seed/                # 测试数据填充
│   ├── utils/               # 工具模块
│   │   ├── recommendationEngine.js  # 推荐引擎核心
│   │   ├── recommendationGraph.js   # 图推荐算法
│   │   ├── recommendationMF.js      # 矩阵分解推荐
│   │   ├── recommendationRanker.js  # 推荐排序
│   │   ├── sessionAwareRecommender.js # 会话感知推荐
│   │   ├── userBehaviorHandler.js   # 用户行为追踪
│   │   ├── similarityCalculator.js  # 相似度计算
│   │   └── ...
│   └── app.js              # 应用入口
│
├── frontend/               # 前端应用
│   └── src/
│       ├── components/     # 通用组件
│       ├── pages/          # 页面组件
│       ├── services/       # API 请求层
│       └── App.js          # 应用入口
│
├── DEMO_GUIDE.md           # 演示指南
├── PPT_SCRIPT.md           # 答辩讲稿
└── SPEECH_SCRIPT.md        # 演示脚本
```

## API 接口示例

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/user/register` | 用户注册 |
| POST | `/api/user/login` | 用户登录 |
| GET | `/api/book/list` | 获取书籍列表 |
| GET | `/api/book/detail/:id` | 获取书籍详情 |
| POST | `/api/order/create` | 创建订单 |
| GET | `/api/message/list` | 获取消息列表 |

完整接口文档可查看 `backend/routes/` 目录。

## 部署

项目已配置 Vercel（前后端）和 Netlify（前端）部署文件，详见：

- `backend/vercel.json`
- `frontend/vercel.json`
- `frontend/netlify.toml`

## 注意事项

- 后端默认连接 `mongodb://127.0.0.1:27018/`，如需修改见 `backend/config/db.js`
- 前端通过环境变量 `REACT_APP_API_URL` 配置后端地址
- 删除 `node_modules` 后再打包发版，接收方执行 `npm install` 即可恢复
