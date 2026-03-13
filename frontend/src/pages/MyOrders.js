import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';

const MyOrders = ({ user }) => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [orderToDelete, setOrderToDelete] = useState(null);

  // 获取用户订单列表
  useEffect(() => {
    const fetchOrders = async () => {
      try {
        const response = await axios.get(`/orders/user/${user._id}`);
        setOrders(response.data);
      } catch (error) {
        setError('获取订单列表失败');
      } finally {
        setLoading(false);
      }
    };

    fetchOrders();
  }, [user._id]);

  // 打开删除确认模态窗口
  const handleOpenDeleteModal = (orderId) => {
    setOrderToDelete(orderId);
    setShowDeleteModal(true);
  };

  // 关闭删除确认模态窗口
  const handleCloseDeleteModal = () => {
    setShowDeleteModal(false);
    setOrderToDelete(null);
  };

  // 删除订单
  const handleDeleteOrder = async () => {
    if (!orderToDelete) return;
    
    try {
      await axios.delete(`/orders/${orderToDelete}`);
      // 刷新订单列表
      const response = await axios.get(`/orders/user/${user._id}`);
      setOrders(response.data);
      setShowDeleteModal(false);
      setOrderToDelete(null);
    } catch (error) {
      setError('删除订单失败');
    }
  };

  if (loading) {
    return <div className="container mt-5">加载中...</div>;
  }

  if (error) {
    return <div className="container mt-5 alert alert-danger">{error}</div>;
  }

  return (
    <div>
      <h2>我的订单</h2>
      <div className="mt-4">
        {orders.length === 0 ? (
          <div className="alert alert-info">暂无订单</div>
        ) : (
          <div className="list-group">
            {orders.map((order) => (
              <div key={order._id} className="list-group-item mb-3">
                <div className="d-flex justify-content-between align-items-start">
                  <div>
                    <h5 className="mb-1">
                      <Link to={`/book/${order.bookId._id}`}>{order.bookId.title}</Link>
                    </h5>
                    <p className="mb-1">作者：{order.bookId.author}</p>
                    <p className="mb-1">价格：¥{order.bookId.price}</p>
                    <p className="mb-1">卖家：{order.sellerId.username}</p>
                  </div>
                  <div>
                    <span className={`badge ${getBadgeClass(order.status)} mb-2 d-block`}>
                      {getStatusText(order.status)}
                    </span>
                    <button
                      className="btn btn-danger btn-sm"
                      onClick={() => handleOpenDeleteModal(order._id)}
                    >
                      删除
                    </button>
                  </div>
                </div>
                <div className="mt-2 text-muted">
                  申请时间：{new Date(order.createdAt).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 删除确认模态窗口 */}
      {showDeleteModal && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <div className="modal-dialog">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">确认删除</h5>
                <button type="button" className="btn-close" onClick={handleCloseDeleteModal}></button>
              </div>
              <div className="modal-body">
                <p>您确定要删除此订单吗？此操作不可撤销。</p>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={handleCloseDeleteModal}>
                  取消
                </button>
                <button type="button" className="btn btn-danger" onClick={handleDeleteOrder}>
                  确认删除
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// 根据订单状态获取徽章样式
const getBadgeClass = (status) => {
  switch (status) {
    case 'pending':
      return 'bg-warning';
    case 'confirmed':
      return 'bg-info';
    case 'completed':
      return 'bg-success';
    case 'cancelled':
      return 'bg-danger';
    default:
      return 'bg-secondary';
  }
};

// 获取订单状态文本
const getStatusText = (status) => {
  switch (status) {
    case 'pending':
      return '等待确认';
    case 'confirmed':
      return '已确认';
    case 'completed':
      return '已完成';
    case 'cancelled':
      return '已取消';
    default:
      return '未知状态';
  }
};

export default MyOrders;