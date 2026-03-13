# 部署指南

## 一、开发与启动流程

### 1. 一键安装依赖
```bash
npm run install:all
```

### 2. 一键启动服务
```bash
npm start
```

## 二、环境变量配置

### 后端环境变量 (.env)
```
# Server configuration
PORT=3001

# Database configuration
MONGO_URI=mongodb://localhost:27017/second-hand-book-platform

# JWT configuration
JWT_SECRET=your-secret-key
JWT_EXPIRES_IN=7d

# CORS configuration
CORS_ORIGIN=http://localhost:3000
```

### 前端环境变量 (.env)
```
REACT_APP_API_URL=http://localhost:3001/api
```

## 三、公网访问解决方案

### 1. 前端部署（推荐Vercel）

#### 步骤：
1. 登录Vercel账户
2. 点击"Import Project"
3. 选择"Import from Git Repository"
4. 输入GitHub仓库URL
5. 配置项目设置：
   - Framework Preset: React
   - Build Command: `npm run build`
   - Output Directory: `build`
   - Environment Variables: 添加 `REACT_APP_API_URL` 指向后端公网地址
6. 点击"Deploy"

### 2. 后端部署（推荐Render）

#### 步骤：
1. 登录Render账户
2. 点击"New" -> "Web Service"
3. 选择"Build and deploy from a Git repository"
4. 输入GitHub仓库URL
5. 配置服务设置：
   - Name: second-hand-book-api
   - Environment: Node
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Environment Variables: 添加以下变量：
     - PORT=3001
     - MONGO_URI=mongodb+srv://<username>:<password>@cluster0.example.mongodb.net/second-hand-book-platform?retryWrites=true&w=majority (MongoDB Atlas连接字符串)
     - JWT_SECRET=your-secret-key (使用强随机字符串)
     - JWT_EXPIRES_IN=7d
     - CORS_ORIGIN=前端公网地址
6. 点击"Create Web Service"

### 3. MongoDB Atlas配置

#### 步骤：
1. 登录MongoDB Atlas账户
2. 创建新的集群（选择免费的M0沙箱）
3. 配置安全设置：
   - 添加IP白名单：允许所有IP访问（0.0.0.0/0）
   - 创建数据库用户：设置用户名和密码
4. 获取连接字符串：
   - 点击"Connect" -> "Connect your application"
   - 选择Node.js驱动，复制连接字符串
   - 将连接字符串中的<username>和<password>替换为实际值
   - 将数据库名称设置为second-hand-book-platform

### 3. 部署验证

- 前端应获得一个永久公网地址（例如：`https://your-book-app.vercel.app`）
- 后端应生成对应的公网API地址（例如：`https://second-hand-book-api.onrender.com`）
- 更新前端的 `REACT_APP_API_URL` 环境变量指向后端公网地址
- 重新部署前端以应用新的API地址

## 四、注意事项

1. **数据库配置**：在生产环境中，建议使用MongoDB Atlas等云数据库服务，而不是本地MongoDB
2. **环境变量安全**：不要将敏感信息（如JWT_SECRET）提交到版本控制系统
3. **CORS配置**：确保后端的CORS_ORIGIN设置为前端的公网地址
4. **端口配置**：PaaS平台会自动分配端口，确保代码中使用环境变量获取端口
5. **构建优化**：前端部署时应确保构建成功，无错误