const express = require('express');
const router = express.Router();
const Order = require('../models/order');
const Book = require('../models/book');
const auth = require('../middleware/auth');

// 购买行为分析
router.get('/purchase-behavior/:userId', auth, async (req, res) => {
  try {
    const { userId } = req.params;
    
    // 检查权限
    if (userId !== req.user.id) {
      return res.status(403).json({ message: 'You don\'t have permission to view this analytics' });
    }
    
    // 获取用户的所有已完成订单
    const orders = await Order.find({ 
      buyerId: userId, 
      status: 'completed' 
    }).populate('bookId', 'title author type price');
    
    if (orders.length === 0) {
      return res.status(200).json({ 
        message: 'No purchase history found',
        analytics: null
      });
    }
    
    // 1. 购买频率分析
    const purchaseFrequency = analyzePurchaseFrequency(orders);
    
    // 2. 购买金额分析
    const purchaseAmount = analyzePurchaseAmount(orders);
    
    // 3. 购买时间模式识别
    const purchaseTimePattern = analyzePurchaseTimePattern(orders);
    
    // 4. 购买类别偏好提取
    const categoryPreference = analyzeCategoryPreference(orders);
    
    res.status(200).json({
      message: 'Purchase behavior analysis completed',
      analytics: {
        purchaseFrequency,
        purchaseAmount,
        purchaseTimePattern,
        categoryPreference,
        totalPurchases: orders.length,
        totalSpent: orders.reduce((sum, order) => sum + order.price, 0)
      }
    });
  } catch (error) {
    console.error('Error analyzing purchase behavior:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

// 分析购买频率
function analyzePurchaseFrequency(orders) {
  // 按月份分组
  const monthlyPurchases = {};
  
  orders.forEach(order => {
    const month = order.completedAt.toISOString().slice(0, 7); // YYYY-MM
    if (!monthlyPurchases[month]) {
      monthlyPurchases[month] = 0;
    }
    monthlyPurchases[month]++;
  });
  
  // 计算平均购买频率
  const months = Object.keys(monthlyPurchases).length;
  const averageMonthlyPurchases = months > 0 ? orders.length / months : 0;
  
  return {
    monthlyPurchases,
    averageMonthlyPurchases,
    totalPurchases: orders.length
  };
}

// 分析购买金额
function analyzePurchaseAmount(orders) {
  const prices = orders.map(order => order.price);
  const totalSpent = prices.reduce((sum, price) => sum + price, 0);
  const averagePurchaseAmount = orders.length > 0 ? totalSpent / orders.length : 0;
  const maxPurchaseAmount = Math.max(...prices, 0);
  const minPurchaseAmount = Math.min(...prices, 0);
  
  // 价格区间分析
  const priceRanges = {
    '0-50': 0,
    '51-100': 0,
    '101-200': 0,
    '201+': 0
  };
  
  prices.forEach(price => {
    if (price <= 50) {
      priceRanges['0-50']++;
    } else if (price <= 100) {
      priceRanges['51-100']++;
    } else if (price <= 200) {
      priceRanges['101-200']++;
    } else {
      priceRanges['201+']++;
    }
  });
  
  return {
    totalSpent,
    averagePurchaseAmount,
    maxPurchaseAmount,
    minPurchaseAmount,
    priceRanges
  };
}

// 分析购买时间模式
function analyzePurchaseTimePattern(orders) {
  // 按星期几分组
  const dayOfWeekPurchases = {
    0: 0, // 周日
    1: 0, // 周一
    2: 0, // 周二
    3: 0, // 周三
    4: 0, // 周四
    5: 0, // 周五
    6: 0  // 周六
  };
  
  // 按小时分组
  const hourlyPurchases = Array(24).fill(0);
  
  orders.forEach(order => {
    const dayOfWeek = order.completedAt.getDay();
    const hour = order.completedAt.getHours();
    
    dayOfWeekPurchases[dayOfWeek]++;
    hourlyPurchases[hour]++;
  });
  
  // 找出最活跃的购买时间
  const mostActiveDay = Object.entries(dayOfWeekPurchases)
    .reduce((max, [day, count]) => count > max.count ? { day, count } : max, { day: 0, count: 0 });
  
  const mostActiveHour = hourlyPurchases.indexOf(Math.max(...hourlyPurchases));
  
  return {
    dayOfWeekPurchases,
    hourlyPurchases,
    mostActiveDay: {
      day: mostActiveDay.day,
      dayName: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][mostActiveDay.day],
      count: mostActiveDay.count
    },
    mostActiveHour
  };
}

// 分析购买类别偏好
function analyzeCategoryPreference(orders) {
  const categoryCounts = {};
  const categorySpent = {};
  
  orders.forEach(order => {
    const category = order.bookId.type;
    if (!categoryCounts[category]) {
      categoryCounts[category] = 0;
      categorySpent[category] = 0;
    }
    categoryCounts[category]++;
    categorySpent[category] += order.price;
  });
  
  // 按购买次数排序
  const sortedByCount = Object.entries(categoryCounts)
    .sort(([,a], [,b]) => b - a)
    .map(([category, count]) => ({ category, count }));
  
  // 按消费金额排序
  const sortedBySpent = Object.entries(categorySpent)
    .sort(([,a], [,b]) => b - a)
    .map(([category, spent]) => ({ category, spent }));
  
  return {
    categoryCounts,
    categorySpent,
    topCategoriesByCount: sortedByCount.slice(0, 3),
    topCategoriesBySpent: sortedBySpent.slice(0, 3)
  };
}

// 用户购买行为画像
router.get('/user-profile/:userId', auth, async (req, res) => {
  try {
    const { userId } = req.params;
    
    // 检查权限
    if (userId !== req.user.id) {
      return res.status(403).json({ message: 'You don\'t have permission to view this profile' });
    }
    
    // 获取用户的所有已完成订单
    const orders = await Order.find({ 
      buyerId: userId, 
      status: 'completed' 
    }).populate('bookId', 'title author type price');
    
    if (orders.length === 0) {
      return res.status(200).json({ 
        message: 'No purchase history found',
        profile: null
      });
    }
    
    // 生成用户兴趣标签
    const interestTags = generateInterestTags(orders);
    
    // 评估消费能力
    const consumptionAbility = evaluateConsumptionAbility(orders);
    
    // 分析阅读偏好
    const readingPreference = analyzeReadingPreference(orders);
    
    // 综合画像
    const userProfile = {
      interestTags,
      consumptionAbility,
      readingPreference,
      purchaseHistory: {
        totalPurchases: orders.length,
        totalSpent: orders.reduce((sum, order) => sum + order.price, 0),
        averagePurchaseAmount: orders.reduce((sum, order) => sum + order.price, 0) / orders.length
      }
    };
    
    res.status(200).json({
      message: 'User purchase profile generated',
      profile: userProfile
    });
  } catch (error) {
    console.error('Error generating user profile:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
});

// 生成用户兴趣标签
function generateInterestTags(orders) {
  const tagCounts = {};
  
  // 从书籍类型生成标签
  orders.forEach(order => {
    const category = order.bookId.type;
    if (!tagCounts[category]) {
      tagCounts[category] = 0;
    }
    tagCounts[category]++;
  });
  
  // 从书籍标题中提取关键词
  orders.forEach(order => {
    const title = order.bookId.title;
    const keywords = extractKeywords(title);
    keywords.forEach(keyword => {
      if (!tagCounts[keyword]) {
        tagCounts[keyword] = 0;
      }
      tagCounts[keyword]++;
    });
  });
  
  // 排序并返回前10个标签
  return Object.entries(tagCounts)
    .sort(([,a], [,b]) => b - a)
    .slice(0, 10)
    .map(([tag, count]) => ({
      tag,
      count,
      weight: count / orders.length // 标签权重
    }));
}

// 从文本中提取关键词
function extractKeywords(text) {
  // 简单的关键词提取，实际应用中可以使用更复杂的NLP技术
  const stopWords = new Set(['的', '了', '和', '与', '或', '是', '在', '有', '为', '以']);
  const words = text.split(/\s+/).filter(word => word.length > 1 && !stopWords.has(word));
  return [...new Set(words)]; // 去重
}

// 评估消费能力
function evaluateConsumptionAbility(orders) {
  const prices = orders.map(order => order.price);
  const totalSpent = prices.reduce((sum, price) => sum + price, 0);
  const averagePurchaseAmount = totalSpent / orders.length;
  const maxPurchaseAmount = Math.max(...prices);
  
  // 基于平均购买金额评估消费能力
  let level;
  if (averagePurchaseAmount >= 200) {
    level = 'high';
  } else if (averagePurchaseAmount >= 100) {
    level = 'medium';
  } else {
    level = 'low';
  }
  
  return {
    level,
    averagePurchaseAmount,
    totalSpent,
    maxPurchaseAmount,
    evaluation: getConsumptionAbilityEvaluation(level)
  };
}

// 获取消费能力评估描述
function getConsumptionAbilityEvaluation(level) {
  switch (level) {
    case 'high':
      return '您的消费能力较高，倾向于购买中高端书籍';
    case 'medium':
      return '您的消费能力中等，注重书籍的性价比';
    case 'low':
      return '您的消费能力较低，更倾向于购买经济型书籍';
    default:
      return '无法评估消费能力';
  }
}

// 分析阅读偏好
function analyzeReadingPreference(orders) {
  const categoryCounts = {};
  
  orders.forEach(order => {
    const category = order.bookId.type;
    if (!categoryCounts[category]) {
      categoryCounts[category] = 0;
    }
    categoryCounts[category]++;
  });
  
  // 计算各类别的占比
  const total = orders.length;
  const categoryPercentages = Object.entries(categoryCounts).map(([category, count]) => ({
    category,
    percentage: (count / total) * 100
  }));
  
  // 找出主要偏好
  const mainPreference = categoryPercentages
    .sort((a, b) => b.percentage - a.percentage)
    .slice(0, 3);
  
  return {
    categoryDistribution: categoryPercentages,
    mainPreference,
    readingStyle: getReadingStyle(mainPreference)
  };
}

// 获取阅读风格描述
function getReadingStyle(preferences) {
  if (preferences.length === 0) {
    return '暂无明显阅读偏好';
  }
  
  const topCategory = preferences[0].category;
  switch (topCategory) {
    case '文学':
      return '您偏好文学类书籍，注重情感表达和故事性';
    case '科技':
      return '您偏好科技类书籍，关注前沿知识和技术发展';
    case '教育':
      return '您偏好教育类书籍，注重自我提升和知识积累';
    case '历史':
      return '您偏好历史类书籍，关注历史事件和人物';
    case '艺术':
      return '您偏好艺术类书籍，注重审美和创意';
    case '经济':
      return '您偏好经济类书籍，关注经济趋势和理财知识';
    case '心理':
      return '您偏好心理类书籍，关注自我认知和心理健康';
    default:
      return `您偏好${topCategory}类书籍`;
  }
}

module.exports = router;