const cron = require('node-cron');
const UserBehaviorHandler = require('./userBehaviorHandler');
const { timeDecayConfig, dataCleanupConfig } = require('../config/behaviorWeights');
const Message = require('../models/message');
const Order = require('../models/order');

class Scheduler {
  // 初始化定时任务
  static initialize() {
    // 每日凌晨执行时间衰减和数据清理
    this.scheduleDailyTasks();
  }

  // 调度每日任务
  static scheduleDailyTasks() {
    // 每日凌晨1点执行
    cron.schedule('0 1 * * *', async () => {
      console.log('执行每日定时任务...');
      
      try {
        // 1. 应用用户兴趣时间衰减
        await UserBehaviorHandler.applyInterestTimeDecay();
        
        // 2. 清理过期的用户行为数据
        await UserBehaviorHandler.cleanupExpiredActivities();
        
        // 3. 清理过期的聊天记录
        await this.cleanupChatMessages();
        
        // 4. 归档过期的订单数据
        await this.archiveOldOrders();
        
        console.log('每日定时任务执行完成');
      } catch (error) {
        console.error('执行定时任务时出错:', error);
      }
    });
  }

  // 清理过期的聊天记录
  static async cleanupChatMessages() {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - dataCleanupConfig.chatRetentionDays);

      const result = await Message.deleteMany({ createdAt: { $lt: cutoffDate } });
      console.log(`清理了 ${result.deletedCount} 条过期聊天记录`);
    } catch (error) {
      console.error('清理聊天记录时出错:', error);
    }
  }

  // 归档过期的订单数据
  static async archiveOldOrders() {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - dataCleanupConfig.orderArchiveDays);

      // 这里可以实现订单归档逻辑
      // 例如将订单移到历史集合或导出到文件
      const oldOrders = await Order.find({ 
        status: 'completed',
        updatedAt: { $lt: cutoffDate }
      });

      console.log(`找到 ${oldOrders.length} 个需要归档的订单`);
      
      // 实际应用中，这里可以实现归档逻辑
      // 例如创建历史订单集合并移动数据
    } catch (error) {
      console.error('归档订单时出错:', error);
    }
  }

  // 手动触发所有定时任务（用于测试）
  static async triggerAllTasks() {
    console.log('手动触发所有定时任务...');
    
    try {
      await UserBehaviorHandler.applyInterestTimeDecay();
      await UserBehaviorHandler.cleanupExpiredActivities();
      await this.cleanupChatMessages();
      await this.archiveOldOrders();
      
      console.log('手动触发任务完成');
    } catch (error) {
      console.error('手动触发任务时出错:', error);
    }
  }
}

module.exports = Scheduler;
