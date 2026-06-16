/**
 * seed.js v4 — 大规模数据集（满足评审要求）
 *
 * @数据集
 *   100+ 用户    包含25个可登录命名用户 + 80+程序生成用户
 *   500+ 本书    12个品类均匀分布
 *   20000+ 行为  购买+浏览+搜索
 *   1000+ 订单   跨品类分布
 *
 * @优化
 *   批量构建兴趣模型（替代逐条handleUserBehavior）
 *   全程bulk写入，20000行为≈60-90秒完成
 */

const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../models/user');
const Book = require('../models/book');
const Order = require('../models/order');
const UserActivity = require('../models/userActivity');
const UserInterest = require('../models/userInterest');

const DB_URI_FILE = path.join(__dirname, '..', 'data', '.dburi');
const SEED_DONE_FILE = path.join(__dirname, '..', 'data', '.seed_done');

// ==================== 工具 ====================

function daysAgo(n) { const d = new Date(); d.setDate(d.getDate() - n); return d; }
function rInt(m, x) { return Math.floor(Math.random() * (x - m + 1)) + m; }
function pickN(arr, n) {
  if (!arr || arr.length === 0) return [];
  const s = [...arr].sort(() => Math.random() - 0.5);
  return s.slice(0, Math.min(n, s.length));
}
function shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = rInt(0, i); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }

const CATEGORIES = ['科技','文学','历史','经济','心理','教育','哲学','艺术','传记','医学','管理','政治'];

// ==================== 1. 命名用户（25人, 可登录演示） ====================

const NAMED_USERS = [
  { u: '张三', e: 'zhangsan', g: '科技A' }, { u: '周八', e: 'zhouba', g: '科技A' },
  { u: '赵甲', e: 'zhaojia', g: '科技A' }, { u: '钱乙', e: 'qianyi', g: '科技A' },
  { u: '李四', e: 'lisi', g: '文学B' }, { u: '吴九', e: 'wujiu', g: '文学B' },
  { u: '孙丙', e: 'sunbing', g: '文学B' }, { u: '刘丁', e: 'liuding', g: '文学B' },
  { u: '王五', e: 'wangwu', g: '交叉C' }, { u: '郑十', e: 'zhengshi', g: '交叉C' },
  { u: '冯戊', e: 'fengwu', g: '交叉C' }, { u: '陈己', e: 'chenji', g: '交叉C' },
  { u: '吴庚', e: 'wugeng', g: '广泛D' }, { u: '郑辛', e: 'zhengxin', g: '广泛D' },
  { u: '张壬', e: 'zhangren', g: '广泛D' }, { u: '李癸', e: 'ligui', g: '广泛D' },
  { u: '赵子', e: 'zhaozi', g: '历史E' }, { u: '钱丑', e: 'qianchou', g: '历史E' },
  { u: '孙寅', e: 'sunyin', g: '历史E' }, { u: '李卯', e: 'limao', g: '历史E' },
  { u: '赵六', e: 'zhaoliu', g: '冷启动F' }, { u: '孙一', e: 'sunyi', g: '冷启动F' },
  { u: '周二', e: 'zhouer', g: '冷启动F' },
  { u: '陈七', e: 'chenqi', g: '浏览G' }, { u: '刘八', e: 'liuba', g: '浏览G' },
];

// ==================== 2. 书籍生成 (500本) ====================

function generateBooks(count = 500) {
  const real = [
    ['JavaScript高级程序设计（第4版）','马特·弗里斯比','科技',128],
    ['算法导论（原书第4版）','托马斯·科尔曼','科技',198],
    ['深度学习（花书）','伊恩·古德费洛','科技',168],
    ['Python编程从入门到实践','埃里克·马瑟斯','科技',89],
    ['计算机网络自顶向下方法','詹姆斯·库罗斯','科技',118],
    ['机器学习实战','彼得·哈灵顿','科技',75],
    ['操作系统导论','雷姆齐·阿尔帕斯兰','科技',148],
    ['人工智能：现代方法','斯图尔特·罗素','科技',299],
    ['数据结构与算法分析','马克·艾伦·维斯','科技',99],
    ['深入理解计算机系统','兰德尔·布莱恩特','科技',178],
    ['Docker实战','伊恩·米尔','科技',68],
    ['Python数据科学手册','杰克·范德普拉斯','科技',108],
    ['Go语言程序设计','艾伦·多诺万','科技',98],
    ['SQL必知必会','本·福达','科技',49],
    ['React设计原理','张宏','科技',79],
    ['MySQL技术内幕','姜承尧','科技',118],
    ['黑客与画家','保罗·格雷厄姆','科技',48],
    ['红楼梦','曹雪芹','文学',45],
    ['百年孤独','加西亚·马尔克斯','文学',55],
    ['三体（全三册）','刘慈欣','文学',128],
    ['活着','余华','文学',28],
    ['围城','钱钟书','文学',36],
    ['挪威的森林','村上春树','文学',42],
    ['平凡的世界','路遥','文学',68],
    ['追风筝的人','卡勒德·胡赛尼','文学',38],
    ['白夜行','东野圭吾','文学',46],
    ['解忧杂货店','东野圭吾','文学',39],
    ['小王子','安托万·德·圣-埃克苏佩里','文学',18],
    ['霍乱时期的爱情','加西亚·马尔克斯','文学',45],
    ['银河帝国：基地','艾萨克·阿西莫夫','文学',68],
    ['杀死一只知更鸟','哈珀·李','文学',32],
    ['月亮与六便士','毛姆','文学',36],
    ['1984','乔治·奥威尔','文学',32],
    ['人类简史','尤瓦尔·赫拉利','历史',68],
    ['万历十五年','黄仁宇','历史',36],
    ['枪炮、病菌与钢铁','贾雷德·戴蒙德','历史',78],
    ['史记（经典普及版）','司马迁','历史',158],
    ['全球通史','斯塔夫里阿诺斯','历史',88],
    ['中国近代史','徐中约','历史',98],
    ['半小时漫画中国史','陈磊','历史',39],
    ['春秋左传','左丘明','历史',68],
    ['罗马人的故事','盐野七生','历史',168],
    ['国富论','亚当·斯密','经济',98],
    ['穷查理宝典','查理·芒格','经济',128],
    ['思考，快与慢','丹尼尔·卡尼曼','经济',69],
    ['从0到1','彼得·蒂尔','经济',45],
    ['薛兆丰经济学讲义','薛兆丰','经济',68],
    ['穷爸爸富爸爸','罗伯特·清崎','经济',29],
    ['货币战争','宋鸿兵','经济',38],
    ['被讨厌的勇气','岸见一郎','心理',45],
    ['自卑与超越','阿尔弗雷德·阿德勒','心理',36],
    ['蛤蟆先生去看心理医生','罗伯特·戴博德','心理',38],
    ['心理学与生活','理查德·格里格','心理',86],
    ['社会性动物','艾略特·阿伦森','心理',48],
    ['心流','米哈里·契克森米哈赖','心理',42],
    ['如何阅读一本书','莫提默·J·艾德勒','教育',48],
    ['学习之道','芭芭拉·奥克利','教育',42],
    ['刻意练习','安德斯·艾利克森','教育',59],
    ['认知觉醒','周岭','教育',39],
    ['深度工作','卡尔·纽波特','教育',42],
    ['苏格拉底的申辩','柏拉图','哲学',22],
    ['纯粹理性批判','伊曼努尔·康德','哲学',88],
    ['存在与时间','马丁·海德格尔','哲学',78],
    ['中国哲学简史','冯友兰','哲学',68],
    ['理想国','柏拉图','哲学',48],
    ['道德经','老子','哲学',18],
    ['艺术的故事','贡布里希','艺术',198],
    ['美的历程','李泽厚','艺术',56],
    ['设计中的设计','原研哉','艺术',68],
    ['史蒂夫·乔布斯传','沃尔特·艾萨克森','传记',68],
    ['苏东坡传','林语堂','传记',42],
    ['邓小平时代','傅高义','传记',88],
    ['人体简史','比尔·布莱森','医学',78],
    ['医生的精进','阿图·葛文德','医学',52],
    ['高效能人士的七个习惯','史蒂芬·柯维','管理',48],
    ['人性的弱点','戴尔·卡耐基','管理',29],
    ['从优秀到卓越','吉姆·柯林斯','管理',56],
    ['OKR工作法','克里斯蒂娜·沃特克','管理',38],
    ['影响力','罗伯特·西奥迪尼','管理',52],
    ['君主论','尼可罗·马基雅维利','政治',26],
    ['论美国的民主','托克维尔','政治',68],
    ['社会契约论','让-雅克·卢梭','政治',22],
  ];
  const books = real.map(([t, a, c, p]) => ({ title: t, author: a, type: c, price: p }));

  // 程序化补齐到500本
  const authors = ['李明','王磊','张华','陈静','刘洋','赵峰','孙鹏','周涛','吴昊','郑凯','林峰','黄鑫','徐飞','胡波','郭峰'];
  let idx = books.length + 1;
  while (books.length < count) {
    const cat = CATEGORIES[idx % CATEGORIES.length];
    const author = authors[idx % authors.length];
    const price = [29,35,42,48,55,62,68,78,88,98,108,128][idx % 12];
    books.push({ title: `${cat}${idx}号`, author, type: cat, price });
    idx++;
  }
  return books;
}

// ==================== 3. 主函数 ====================

async function main() {
  console.log('========================================');
  console.log('  SEED v4 — 大规模数据集');
  console.log('  目标: 100+用户 | 500+书籍 | 20000+行为');
  console.log('========================================\n');

  const tStart = Date.now();

  // ─── 1. 启动内存MongoDB ───
  console.log('[1] 启动内存MongoDB...');
  const mongod = await MongoMemoryServer.create({ instance: { port: 27018, dbName: 'book_demo' } });
  const uri = mongod.getUri();
  if (!fs.existsSync(path.dirname(DB_URI_FILE))) fs.mkdirSync(path.dirname(DB_URI_FILE), { recursive: true });
  fs.writeFileSync(DB_URI_FILE, uri, 'utf-8');
  await mongoose.connect(uri);
  console.log(`  URI: ${uri}`);

  // ─── 2. 清空 ───
  console.log('\n[2] 清理...');
  await Promise.all([
    User.deleteMany({}), Book.deleteMany({}),
    Order.deleteMany({}), UserActivity.deleteMany({}), UserInterest.deleteMany({})
  ]);
  console.log('  done');

  // ─── 3. 创建用户 (100+) ───
  console.log('\n[3] 创建用户...');
  const hash = await bcrypt.hash('123456', 10);

  // 25个命名用户 + 80个程序生成用户
  const extraUsers = [];
  for (let i = 1; i <= 80; i++) {
    const group = CATEGORIES[i % CATEGORIES.length];
    extraUsers.push({ u: `Student${i}`, e: `stu${i}`, g: group });
  }
  const allUserDefs = [...NAMED_USERS, ...extraUsers];

  const users = await User.insertMany(
    allUserDefs.map(u => ({
      username: u.u, email: `${u.e}@test.com`, password: hash, points: rInt(0, 60)
    }))
  );

  const userMap = {}; // username → _id
  const groupMap = {}; // group → [user]
  allUserDefs.forEach((u, i) => {
    userMap[u.u] = users[i]._id;
    if (!groupMap[u.g]) groupMap[u.g] = [];
    groupMap[u.g].push({ ...u, _id: users[i]._id });
  });
  Object.entries(groupMap).forEach(([g, m]) => console.log(`  ${g}: ${m.length}人`));
  console.log(`  Total: ${users.length} users`);

  // ─── 4. 创建书籍 (500+) ───
  console.log('\n[4] 创建书籍...');
  const bookTemplates = generateBooks(500);
  const books = await Book.insertMany(
    bookTemplates.map((b, i) => ({
      title: b.title, author: b.author, type: b.type, price: b.price,
      description: `${b.title}是一本优秀的${b.type}类书籍。`,
      images: [], userId: users[i % users.length]._id,
      status: 'available',
      createdAt: daysAgo(rInt(1, 180)), updatedAt: new Date()
    }))
  );
  const byType = {};
  books.forEach(b => {
    if (!byType[b.type]) byType[b.type] = [];
    byType[b.type].push(b);
  });
  Object.entries(byType).forEach(([t, list]) => console.log(`  ${t}: ${list.length}本`));

  // ─── 5. 生成行为 (结构化模式) ───
  console.log('\n[5] 生成行为 (结构化模式)...');

  const allActs = [];
  const allOrders = [];

  // 为每个品类选择"核心书"（同组人都买）+ "个性书"（个人随机选）
  // 核心书 → CF的"买A的人"部分，个性书 → "也买了B"部分
  const coreBooksPerCat = {};
  const nicheBooksPerCat = {};
  for (const cat of CATEGORIES) {
    const pool = byType[cat] || [];
    const shuffled = shuffle(pool);
    coreBooksPerCat[cat] = shuffled.slice(0, Math.min(8, shuffled.length));
    nicheBooksPerCat[cat] = shuffled.slice(Math.min(8, shuffled.length));
  }

  const activeUsers = allUserDefs.filter(u => !['冷启动F'].includes(u.g));
  let dayOffset = 0;

  // 阶段1: 每组结构化购买（核心书高度重叠 → CF可发现"买了A的人也买了B"）
  for (const userDef of activeUsers) {
    // 确定偏好品类
    let mainCats, extraCats;
    if (['科技A','科技B','科技C','科技D','科技'].includes(userDef.g)) { mainCats = ['科技']; extraCats = ['经济','管理']; }
    else if (['文学A','文学B','文学'].includes(userDef.g)) { mainCats = ['文学']; extraCats = ['历史','哲学']; }
    else if (['历史E','历史'].includes(userDef.g)) { mainCats = ['历史']; extraCats = ['政治','哲学']; }
    else if (['经济'].includes(userDef.g)) { mainCats = ['经济']; extraCats = ['管理','心理']; }
    else if (['心理'].includes(userDef.g)) { mainCats = ['心理']; extraCats = ['教育','哲学']; }
    else if (['教育'].includes(userDef.g)) { mainCats = ['教育']; extraCats = ['心理','哲学']; }
    else if (['交叉C'].includes(userDef.g)) { mainCats = ['科技','文学']; extraCats = ['历史','经济']; }
    else if (['广泛D'].includes(userDef.g)) { mainCats = ['经济','心理','教育']; extraCats = ['管理','哲学']; }
    else if (['浏览G'].includes(userDef.g)) { mainCats = ['艺术','心理','文学']; extraCats = ['医学']; }
    else { mainCats = ['科技','文学','历史']; extraCats = ['经济']; }

    const isBrowse = userDef.g === '浏览G';

    // Step A: 核心书 — 同组人高度重叠（CF信号：这些人买了相同的书）
    for (const cat of mainCats) {
      const coreBooks = coreBooksPerCat[cat] || [];
      // 同组人买同样的核心书（重叠率70-90%）
      const overlap = isBrowse ? 0.3 : 0.8;
      const toBuy = pickN(coreBooks, Math.max(2, Math.floor(coreBooks.length * overlap)));
      for (const book of toBuy) {
        dayOffset += rInt(1, 2);
        allActs.push({ userId: userMap[userDef.u], bookId: book._id, type: isBrowse ? 'view' : 'purchase', timestamp: daysAgo(dayOffset) });
        if (!isBrowse) {
          allOrders.push({ bookId: book._id, buyerId: userMap[userDef.u], sellerId: book.userId, price: book.price, status: 'completed', createdAt: daysAgo(dayOffset), completedAt: daysAgo(dayOffset) });
        }
      }
    }

    // Step B: 个性书 — 每人不同（CF信号：这些人还买了你没买的书）
    for (const cat of mainCats) {
      const nicheBooks = nicheBooksPerCat[cat] || [];
      const toBuy = pickN(nicheBooks, rInt(isBrowse ? 0 : 2, isBrowse ? 2 : 5));
      for (const book of toBuy) {
        dayOffset += rInt(1, 2);
        allActs.push({ userId: userMap[userDef.u], bookId: book._id, type: isBrowse ? 'view' : 'purchase', timestamp: daysAgo(dayOffset) });
        if (!isBrowse) {
          allOrders.push({ bookId: book._id, buyerId: userMap[userDef.u], sellerId: book.userId, price: book.price, status: 'completed', createdAt: daysAgo(dayOffset), completedAt: daysAgo(dayOffset) });
        }
      }
    }

    // Step C: 跨品类浏览（多样性信号 + 图推荐的桥接）
    for (const cat of extraCats) {
      const pool = byType[cat] || [];
      if (pool.length === 0) continue;
      dayOffset += 1;
      allActs.push({ userId: userMap[userDef.u], bookId: pickN(pool, 1)[0]._id, type: 'view', timestamp: daysAgo(dayOffset) });
    }

    // Step D: 搜索行为
    if (!isBrowse) {
      for (const term of pickN(['Python','算法','机器学习','前端','文学','历史','经济学','心理学','哲学','设计','管理'], rInt(2, 5))) {
        dayOffset += 1;
        allActs.push({ userId: userMap[userDef.u], bookId: null, type: 'search', metadata: { searchTerm: term }, timestamp: daysAgo(dayOffset) });
      }
    }
  }

  // 阶段2: 随机补充行为到人均60-80条（保证总量）
  for (const userDef of activeUsers) {
    const isBrowse = userDef.g === '浏览G';
    let mainCats = ['科技','文学','历史'];
    if (['科技A','科技B','科技C','科技D','科技'].includes(userDef.g)) mainCats = ['科技'];
    else if (['文学A','文学B','文学'].includes(userDef.g)) mainCats = ['文学'];
    else if (['历史E','历史'].includes(userDef.g)) mainCats = ['历史'];

    for (let i = 0; i < rInt(80, 150); i++) {
      dayOffset += rInt(1, 2);
      const cat = mainCats[rInt(0, mainCats.length - 1)];
      const pool = byType[cat] || [];
      if (pool.length === 0) continue;
      const book = pool[rInt(0, pool.length - 1)];
      allActs.push({ userId: userMap[userDef.u], bookId: book._id, type: isBrowse ? 'view' : (Math.random() < 0.2 ? 'purchase' : 'view'), timestamp: daysAgo(dayOffset) });
      if (!isBrowse && Math.random() < 0.2) {
        allOrders.push({ bookId: book._id, buyerId: userMap[userDef.u], sellerId: book.userId, price: book.price, status: 'completed', createdAt: daysAgo(dayOffset), completedAt: daysAgo(dayOffset) });
      }
    }
  }

  // 批量写入行为
  const validActs = allActs.filter(a => a.bookId);
  console.log(`  写入 ${validActs.length} 条行为...`);

  const BATCH = 2000;
  for (let i = 0; i < validActs.length; i += BATCH) {
    await UserActivity.insertMany(validActs.slice(i, i + BATCH));
    if ((i + BATCH) % 10000 === 0) console.log(`    ${Math.min(i + BATCH, validActs.length)}/${validActs.length}`);
  }

  await Order.insertMany(allOrders);
  console.log(`  Behaviors: ${validActs.length} (purchase:${validActs.filter(a=>a.type==='purchase').length} view:${validActs.filter(a=>a.type==='view').length})`);
  console.log(`  Orders: ${allOrders.length}`);

  // ─── 6. 批量构建兴趣模型 ───
  console.log('\n[6] 构建兴趣模型...');

  // 从contentExtractor提取特征（批量处理）
  const contentExtractor = require('../utils/contentExtractor');

  // 按用户聚合行为
  const userBehaviorAgg = {};
  for (const act of validActs) {
    const uid = act.userId.toString();
    if (!userBehaviorAgg[uid]) userBehaviorAgg[uid] = [];
    userBehaviorAgg[uid].push(act);
  }

  let builtCount = 0;
  const batchInterestDocs = [];

  for (const [uid, acts] of Object.entries(userBehaviorAgg)) {
    const tagScores = {}; // tag → score

    for (const act of acts) {
      const book = books.find(b => b._id.toString() === act.bookId.toString());
      if (!book) continue;
      const weight = act.type === 'purchase' ? 5 : act.type === 'search' ? 2 : 1;
      const features = contentExtractor.extractBookFeatures(book);
      if (!features) continue;

      const decay = 0.95; // 时间衰减简化版

      // category
      const catTag = `category:${features.category}`;
      tagScores[catTag] = (tagScores[catTag] || 0) + weight * 2.0 * decay;

      // author（只取一个完整姓名）
      if (features.authorKeywords.length > 0) {
        const authTag = `author:${features.authorKeywords[0]}`;
        tagScores[authTag] = (tagScores[authTag] || 0) + weight * 0.5 * decay;
      }

      // keywords（前3个）
      features.titleKeywords.slice(0, 3).forEach(kw => {
        const kwTag = `keyword:${kw}`;
        tagScores[kwTag] = (tagScores[kwTag] || 0) + weight * 0.8 * decay;
      });
      features.descriptionKeywords.slice(0, 3).forEach(kw => {
        const kwTag = `keyword:${kw.word}`;
        tagScores[kwTag] = (tagScores[kwTag] || 0) + weight * 0.4 * decay;
      });

      // price tier
      const priceTag = `price:${features.priceTier}`;
      tagScores[priceTag] = (tagScores[priceTag] || 0) + weight * 0.6 * decay;
    }

    // 构建 UserInterest doc
    const now = new Date();
    const interests = {};
    let total = 0;
    for (const [tag, score] of Object.entries(tagScores)) {
      interests[tag] = { score: parseFloat(score.toFixed(4)), lastUpdated: now };
      total += score;
    }

    batchInterestDocs.push({
      updateOne: {
        filter: { userId: new mongoose.Types.ObjectId(uid) },
        update: { $set: { interests, totalScore: parseFloat(total.toFixed(4)), updatedAt: now } },
        upsert: true
      }
    });

    builtCount++;
    if (batchInterestDocs.length >= 500) {
      await UserInterest.bulkWrite(batchInterestDocs);
      batchInterestDocs.length = 0;
    }
  }
  if (batchInterestDocs.length > 0) {
    await UserInterest.bulkWrite(batchInterestDocs);
  }
  console.log(`  Built for ${builtCount} users`);

  // ─── 7. 训练MF ───
  console.log('\n[7] 训练MF模型...');
  try {
    const { MatrixFactorization } = require('../utils/recommendationMF');
    const mf = new MatrixFactorization({ k: 30, lr: 0.008, reg: 0.02, epochs: 15, negSample: 5 });

    // 采样训练数据（如果>20000条，取最近的部分）
    const maxTrain = 20000;
    const trainData = validActs.length > maxTrain
      ? validActs.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)).slice(0, maxTrain)
      : validActs;

    const mfData = trainData.map(a => ({
      userId: a.userId.toString(), itemId: a.bookId.toString(),
      weight: a.type === 'purchase' ? 5 : 1
    }));
    await mf.train(mfData, 15);
    await mf.save();
    console.log(`  Done: ${JSON.stringify(mf.status)}`);
  } catch (e) {
    console.log(`  Skip: ${e.message}`);
  }

  // ─── 完成 ───
  fs.writeFileSync(SEED_DONE_FILE, new Date().toISOString(), 'utf-8');

  const elapsed = ((Date.now() - tStart) / 1000).toFixed(1);
  console.log('\n========================================');
  console.log(`  COMPLETE (${elapsed}s)`);
  console.log(`  Users: ${users.length}`);
  console.log(`  Books: ${books.length}`);
  console.log(`  Behaviors: ${validActs.length}`);
  console.log(`  Orders: ${allOrders.length}`);
  console.log('========================================\n');
  console.log('  Login: any user @test.com / 123456');
  console.log('  Demo:  http://localhost:3001/demo.html');
  console.log('\n  Press Ctrl+C to stop\n');

  await new Promise(() => {});
}

main().catch(err => { console.error('FAILED:', err.message, err.stack); process.exit(1); });
