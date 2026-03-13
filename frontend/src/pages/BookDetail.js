import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useParams, useNavigate } from 'react-router-dom';

const BookDetail = ({ user }) => {
  const { id } = useParams();
  const [book, setBook] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    const fetchBookDetail = async () => {
      try {
        const token = localStorage.getItem('token');
        const userId = localStorage.getItem('userId');
        const headers = {};
        
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }
        
        if (userId) {
          headers['X-User-Id'] = userId;
        }
        
        const response = await axios.get(`/books/${id}`, { headers });
        setBook(response.data);
      } catch (error) {
        setError('获取书籍详情失败');
      } finally {
        setLoading(false);
      }
    };

    fetchBookDetail();
  }, [id]);

  // 提交购买申请
  const handlePurchase = async () => {
    if (!user) {
      navigate('/login');
      return;
    }

    try {
      await axios.post('/orders', { bookId: id });
      setSuccess('购买申请已提交，等待卖家确认');
    } catch (error) {
      setError(error.response?.data?.message || '提交购买申请失败');
    }
  };

  if (loading) {
    return <div className="container mt-5">加载中...</div>;
  }

  if (error) {
    return <div className="container mt-5 alert alert-danger">{error}</div>;
  }

  if (!book) {
    return <div className="container mt-5 alert alert-warning">书籍不存在</div>;
  }

  return (
    <div className="row">
      <div className="col-12 col-md-6">
        {book.images && book.images.length > 0 ? (
          <div className="d-flex flex-column gap-3">
            {book.images.map((image, index) => (
              <img
                key={index}
                src={`http://localhost:3001${image}`}
                className="img-fluid rounded"
                alt={`${book.title} ${index + 1}`}
              />
            ))}
          </div>
        ) : (
          <div className="bg-light d-flex align-items-center justify-content-center" style={{ height: '400px' }}>
            <span className="text-muted">无封面图片</span>
          </div>
        )}
      </div>
      <div className="col-12 col-md-6">
        <h1>{book.title}</h1>
        <p className="text-muted">作者：{book.author}</p>
        <p className="text-muted">类型：{book.type}</p>
        <p className="text-muted">发布时间：{new Date(book.createdAt).toLocaleString()}</p>
        <p className="text-muted">卖家：{book.userId?.username || '未知'}</p>
        <h2 className="text-danger mt-4">¥{book.price}</h2>
        <div className="mt-4">
          <p>{book.description || '暂无描述'}</p>
        </div>
        <div className="mt-6 d-flex gap-3">
          {book.status === 'available' ? (
            <>
              <button className="btn btn-primary btn-lg" onClick={handlePurchase}>
                申请购买
              </button>
              {user ? (
                book.userId ? (
                  user._id !== book.userId._id ? (
                    <button 
                      className="btn btn-success btn-lg"
                      onClick={() => navigate(`/chat/${book.userId._id}/${book._id}`)}
                    >
                      联系卖家
                    </button>
                  ) : (
                    <button className="btn btn-secondary btn-lg" disabled>
                      自己的书
                    </button>
                  )
                ) : (
                  <button className="btn btn-secondary btn-lg" disabled>
                    卖家信息缺失
                  </button>
                )
              ) : (
                <button 
                  className="btn btn-success btn-lg"
                  onClick={() => navigate('/login')}
                >
                  登录后联系
                </button>
              )}
            </>
          ) : (
            <button className="btn btn-secondary btn-lg" disabled>
              已售出
            </button>
          )}
        </div>
        {success && (
          <div className="mt-3 alert alert-success">{success}</div>
        )}
        {error && (
          <div className="mt-3 alert alert-danger">{error}</div>
        )}
      </div>
    </div>
  );
};

export default BookDetail;