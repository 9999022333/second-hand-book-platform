import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';

const MySelling = ({ user }) => {
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedBook, setSelectedBook] = useState(null);
  const [orders, setOrders] = useState([]);
  const [orderCounts, setOrderCounts] = useState({});
  const [showModal, setShowModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [orderToDelete, setOrderToDelete] = useState(null);
  const [showBookDeleteModal, setShowBookDeleteModal] = useState(false);
  const [bookToDelete, setBookToDelete] = useState(null);

  // 获取用户发布的书籍列表
  useEffect(() => {
    const fetchBooks = async () => {
      try {
        const response = await axios.get(`/books/user/${user._id}`);
        const booksList = response.data;
        setBooks(booksList);
        
        // 获取每本书的购买申请数量
        const counts = {};
        for (const book of booksList) {
          if (book.status === 'available') {
            try {
              const orderResponse = await axios.get(`/orders/book/${book._id}`);
              counts[book._id] = orderResponse.data.length;
            } catch (err) {
              counts[book._id] = 0;
            }
          } else {
            counts[book._id] = 0;
          }
        }
        setOrderCounts(counts);
      } catch (error) {
        setError('获取书籍列表失败');
      } finally {
        setLoading(false);
      }
    };

    fetchBooks();
  }, [user._id]);

  // 获取书籍的购买申请列表
  const fetchOrders = async (bookId) => {
    try {
      const response = await axios.get(`/orders/book/${bookId}`);
      setOrders(response.data);
      setSelectedBook(bookId);
      setShowModal(true);
    } catch (error) {
      setError('获取购买申请失败');
    }
  };

  // 确认交易
  const handleConfirmOrder = async (orderId) => {
    try {
      await axios.put(`/orders/${orderId}/confirm`);
      // 刷新订单列表
      if (selectedBook) {
        fetchOrders(selectedBook);
      }
    } catch (error) {
      setError('确认交易失败');
    }
  };

  // 完成交易
  const handleCompleteOrder = async (orderId) => {
    try {
      await axios.put(`/orders/${orderId}/complete`);
      // 刷新订单列表和书籍列表
      if (selectedBook) {
        fetchOrders(selectedBook);
      }
      // 刷新书籍列表
      const response = await axios.get(`/books/user/${user._id}`);
      setBooks(response.data);
    } catch (error) {
      setError('完成交易失败');
    }
  };

  // 取消订单
  const handleCancelOrder = async (orderId) => {
    try {
      await axios.put(`/orders/${orderId}/cancel`);
      // 刷新订单列表
      if (selectedBook) {
        fetchOrders(selectedBook);
      }
    } catch (error) {
      setError('取消订单失败');
    }
  };

  // 关闭模态窗口
  const handleCloseModal = () => {
    setShowModal(false);
  };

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
      if (selectedBook) {
        fetchOrders(selectedBook);
      }
      // 刷新订单数量
      const response = await axios.get(`/books/user/${user._id}`);
      const booksList = response.data;
      const counts = {};
      for (const book of booksList) {
        if (book.status === 'available') {
          try {
            const orderResponse = await axios.get(`/orders/book/${book._id}`);
            counts[book._id] = orderResponse.data.length;
          } catch (err) {
            counts[book._id] = 0;
          }
        } else {
          counts[book._id] = 0;
        }
      }
      setOrderCounts(counts);
      setShowDeleteModal(false);
      setOrderToDelete(null);
    } catch (error) {
      setError('删除订单失败');
    }
  };

  // 打开书籍删除确认模态窗口
  const handleOpenBookDeleteModal = (bookId) => {
    setBookToDelete(bookId);
    setShowBookDeleteModal(true);
  };

  // 关闭书籍删除确认模态窗口
  const handleCloseBookDeleteModal = () => {
    setShowBookDeleteModal(false);
    setBookToDelete(null);
  };

  // 删除书籍
  const handleDeleteBook = async () => {
    if (!bookToDelete) return;
    
    try {
      const token = localStorage.getItem('token');
      const headers = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      
      console.log('删除书籍请求:', {
        bookId: bookToDelete,
        token: token ? '***' : '无',
        headers: headers
      });
      
      const response = await axios.delete(`/books/${bookToDelete}`, { headers });
      console.log('删除书籍响应:', response.data);
      
      // 刷新书籍列表
      const booksResponse = await axios.get(`/books/user/${user._id}`);
      setBooks(booksResponse.data);
      // 刷新订单数量
      const booksList = booksResponse.data;
      const counts = {};
      for (const book of booksList) {
        if (book.status === 'available') {
          try {
            const orderResponse = await axios.get(`/orders/book/${book._id}`);
            counts[book._id] = orderResponse.data.length;
          } catch (err) {
            counts[book._id] = 0;
          }
        } else {
          counts[book._id] = 0;
        }
      }
      setOrderCounts(counts);
      setShowBookDeleteModal(false);
      setBookToDelete(null);
    } catch (error) {
      console.error('删除书籍失败:', error);
      console.error('错误响应:', error.response);
      
      let errorMessage = '删除书籍失败，请检查网络连接或重试';
      if (error.response) {
        // 服务器返回了错误响应
        const status = error.response.status;
        const data = error.response.data;
        
        switch (status) {
          case 401:
            errorMessage = '未授权：请重新登录';
            break;
          case 403:
            errorMessage = '无权删除：您不是书籍的所有者';
            break;
          case 404:
            errorMessage = '书籍不存在';
            break;
          case 500:
            errorMessage = '服务器内部错误：' + (data.message || '请稍后重试');
            break;
          default:
            errorMessage = '删除失败：' + (data.message || `状态码 ${status}`);
        }
      } else if (error.request) {
        // 请求已发送但没有收到响应
        errorMessage = '网络错误：无法连接到服务器';
      } else {
        // 请求配置出错
        errorMessage = '请求错误：' + error.message;
      }
      
      setError(errorMessage);
      
      // 3秒后清除错误信息
      setTimeout(() => {
        setError('');
      }, 3000);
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
      <h2>我的出售</h2>
      <div className="mt-4">
        {books.length === 0 ? (
          <div className="alert alert-info">暂无发布的书籍</div>
        ) : (
          <div className="row">
            {books.map((book) => (
              <div key={book._id} className="col-md-4 mb-4">
                <div className="card">
                  {book.images && book.images.length > 0 ? (
                    <img
                      src={`http://localhost:3001${book.images[0]}`}
                      className="card-img-top"
                      alt={book.title}
                      style={{ height: '200px', objectFit: 'cover' }}
                    />
                  ) : (
                    <div className="card-img-top bg-light d-flex align-items-center justify-content-center" style={{ height: '200px' }}>
                      <span className="text-muted">无封面图片</span>
                    </div>
                  )}
                  <div className="card-body">
                    <h5 className="card-title">{book.title}</h5>
                    <p className="card-text text-muted">{book.author}</p>
                    <p className="card-text font-weight-bold">¥{book.price}</p>
                    <p className={`badge ${book.status === 'available' ? 'bg-success' : 'bg-secondary'}`}>
                      {book.status === 'available' ? '可售' : '已售'}
                    </p>
                    <div className="d-flex gap-2 mt-3">
                      {book.status === 'available' && (
                        <div className="position-relative flex-grow-1">
                          <button
                            className="btn btn-primary w-100"
                            onClick={() => fetchOrders(book._id)}
                          >
                            查看购买申请
                          </button>
                          {orderCounts[book._id] > 0 && (
                            <span className="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger">
                              {orderCounts[book._id]}
                              <span className="visually-hidden">未读消息</span>
                            </span>
                          )}
                        </div>
                      )}
                      <button
                        className="btn btn-danger"
                        onClick={() => handleOpenBookDeleteModal(book._id)}
                      >
                        删除
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 购买申请模态窗口 */}
      {showModal && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <div className="modal-dialog modal-lg">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">购买申请</h5>
                <button type="button" className="btn-close" onClick={handleCloseModal}></button>
              </div>
              <div className="modal-body">
                {orders.length === 0 ? (
                  <div className="alert alert-info">暂无购买申请</div>
                ) : (
                  <div className="list-group">
                    {orders.map((order) => (
                      <div key={order._id} className="list-group-item mb-3">
                        <div className="d-flex justify-content-between align-items-start">
                          <div>
                            <h5 className="mb-1">买家：{order.buyerId.username}</h5>
                            <p className="mb-1">邮箱：{order.buyerId.email}</p>
                          </div>
                          <div>
                            <span className={`badge ${getBadgeClass(order.status)}`}>
                              {getStatusText(order.status)}
                            </span>
                          </div>
                        </div>
                        <div className="mt-2 text-muted">
                          申请时间：{new Date(order.createdAt).toLocaleString()}
                        </div>
                        <div className="mt-3">
                          {order.status === 'pending' && (
                            <div className="d-flex gap-2">
                              <button
                                className="btn btn-primary"
                                onClick={() => handleConfirmOrder(order._id)}
                              >
                                确认交易
                              </button>
                              <button
                                className="btn btn-danger"
                                onClick={() => handleCancelOrder(order._id)}
                              >
                                取消订单
                              </button>
                              <button
                                className="btn btn-secondary"
                                onClick={() => handleOpenDeleteModal(order._id)}
                              >
                                删除
                              </button>
                            </div>
                          )}
                          {order.status === 'confirmed' && (
                            <div className="d-flex gap-2">
                              <button
                                className="btn btn-success"
                                onClick={() => handleCompleteOrder(order._id)}
                              >
                                完成交易
                              </button>
                              <button
                                className="btn btn-secondary"
                                onClick={() => handleOpenDeleteModal(order._id)}
                              >
                                删除
                              </button>
                            </div>
                          )}
                          {order.status === 'cancelled' && (
                            <button
                              className="btn btn-secondary"
                              onClick={() => handleOpenDeleteModal(order._id)}
                            >
                              删除
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={handleCloseModal}>
                  关闭
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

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
                <p>您确定要删除此购买申请吗？此操作不可撤销。</p>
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

      {/* 书籍删除确认模态窗口 */}
      {showBookDeleteModal && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <div className="modal-dialog">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">确认删除</h5>
                <button type="button" className="btn-close" onClick={handleCloseBookDeleteModal}></button>
              </div>
              <div className="modal-body">
                <p>您确定要删除此书籍吗？此操作不可撤销。</p>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={handleCloseBookDeleteModal}>
                  取消
                </button>
                <button type="button" className="btn btn-danger" onClick={handleDeleteBook}>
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

export default MySelling;