/**
 * 定时任务管理器（优化版）
 * - 每日凌晨：兴趣衰减、数据清理、MF全量重训练
 * - 每6小时：图数据重建
 */
const cron = require('node-cron');
const UserBehaviorHandler = require('./userBehaviorHandler');
const { timeDecayConfig, dataCleanupConfig } = require('../config/behaviorWeights');
const Message = require('../models/message');
const Order = require('../models/order');
const UserActivity = require('../models/userActivity');

class Scheduler {

  static initialize() {
    console.log('[Scheduler] 初始化定时任务...');
    this.scheduleDailyTasks();
    this.scheduleGraphRebuild();
  }

  // 每日凌晨任务
  static scheduleDailyTasks() {
    cron.schedule('0 1 * * *', async () => {
      console.log('[Scheduler] 执行每日定时任务...');
      try {
        // 1. 兴趣时间衰减
        await UserBehaviorHandler.applyInterestTimeDecay();

        // 2. 清理过期行为数据
        await UserBehaviorHandler.cleanupExpiredActivities();

        // 3. 清理过期聊天记录
        await this.cleanupChatMessages();

        // 4. 归档过期订单
        await this.archiveOldOrders();

        // 5. MF模型全量重训练
        await this.retrainMFModel();

        console.log('[Scheduler] 每日任务全部完成');
      } catch (error) {
        console.error('[Scheduler] 每日任务出错:', error);
      }
    });

    console.log('[Scheduler] 每日任务已注册 (01:00)');
  }

  // 每6小时重建图数据
  static scheduleGraphRebuild() {
    cron.schedule('0 */6 * * *', async () => {
      console.log('[Scheduler] 开始重建推荐图...');
      try {
        const GraphRecommender = require('./recommendationGraph');
        const graph = new GraphRecommender();
        await graph.buildGraph(true);
        console.log('[Scheduler] 图重建完成');
      } catch (error) {
        console.error('[Scheduler] 图重建失败:', error);
      }
    });

    console.log('[Scheduler] 图重建任务已注册 (每6小时)');
  }

  /** MF模型全量重训练 */
  static async retrainMFModel() {
    try {
      console.log('[Scheduler] 开始MF模型重训练...');
      const start = Date.now();

      // 收集训练数据
      const purchases = await Order.find({ status: 'completed' }).lean();
      const views = await UserActivity.find({ type: 'view' })
        .sort({ timestamp: -1 })
        .limit(10000)
        .lean();

      const interactions = [];

      // 购买行为 = weight 5
      for (const o of purchases) {
        interactions.push({
          userId: o.buyerId.toString(),
          itemId: o.bookId.toString(),
          weight: 5
        });
      }

      // 浏览行为 = weight 1
      for (const v of views) {
        interactions.push({
          userId: v.userId.toString(),
          itemId: v.bookId.toString(),
          weight: 1
        });
      }

      if (interactions.length < 10) {
        console.log('[Scheduler] 训练数据不足,跳过MF训练');
        return;
      }

      const { MatrixFactorization } = require('./recommendationMF');
      const mf = new MatrixFactorization({ k: 20, lr: 0.01, reg: 0.02, epochs: 15 });
      await mf.train(interactions, 15);
      await mf.save();

      // 替换单例
      const mfMod = require('./recommendationMF');
      mfMod.resetMFInstance();

      console.log(`[Scheduler] MF训练完成, 耗时 ${(Date.now() - start) / 1000}s`);
    } catch (error) {
      console.error('[Scheduler] MF训练失败:', error.message);
    }
  }

  static async cleanupChatMessages() {
    try {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - dataCleanupConfig.chatRetentionDays);
      const result = await Message.deleteMany({ createdAt: { $lt: cutoff } });
      console.log(`[Scheduler] 清理了 ${result.deletedCount} 条过期聊天记录`);
    } catch (error) {
      console.error('[Scheduler] 清理聊天记录失败:', error);
    }
  }

  static async archiveOldOrders() {
    try {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - dataCleanupConfig.orderArchiveDays);
      const oldOrders = await Order.find({
        status: 'completed',
        updatedAt: { $lt: cutoff }
      });
      console.log(`[Scheduler] 找到 ${oldOrders.length} 个待归档订单`);
    } catch (error) {
      console.error('[Scheduler] 归档订单失败:', error);
    }
  }

  /** 手动触发所有任务（测试用） */
  static async triggerAllTasks() {
    console.log('[Scheduler] 手动触发所有任务...');
    try {
      await UserBehaviorHandler.applyInterestTimeDecay();
      await UserBehaviorHandler.cleanupExpiredActivities();
      await this.cleanupChatMessages();
      await this.archiveOldOrders();
      await this.retrainMFModel();
      console.log('[Scheduler] 手动触发完成');
    } catch (error) {
      console.error('[Scheduler] 手动触发失败:', error);
    }
  }

  /** 手动触发MF训练 */
  static async triggerMFTraining() {
    await this.retrainMFModel();
  }
}

module.exports = Scheduler;
