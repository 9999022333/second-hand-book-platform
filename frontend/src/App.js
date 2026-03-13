import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, Navigate } from 'react-router-dom';
import axios from 'axios';

// 导入页面组件
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import BookDetail from './pages/BookDetail';
import PublishBook from './pages/PublishBook';
import MyOrders from './pages/MyOrders';
import MySelling from './pages/MySelling';
import ChatList from './pages/ChatList';
import Chat from './pages/Chat';

// 全局样式
const globalStyles = {
  body: {
    backgroundColor: '#f8f9fa',
    minHeight: '100vh'
  },
  container: {
    paddingBottom: '2rem'
  }
};

// 设置axios默认配置
axios.defaults.baseURL = process.env.REACT_APP_API_URL || 'http://localhost:3001/api';

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // 检查用户登录状态
  useEffect(() => {
    const checkLoginStatus = async () => {
      const token = localStorage.getItem('token');
      const storedUser = localStorage.getItem('user');
      
      if (token) {
        axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
        
        // 先从localStorage恢复用户信息
        if (storedUser) {
          setUser(JSON.parse(storedUser));
        }
        
        // 然后尝试刷新用户信息
        try {
          const response = await axios.get('/users/me');
          setUser(response.data);
          localStorage.setItem('user', JSON.stringify(response.data));
        } catch (error) {
          // 只有当错误状态码是401（未授权）时，才清除token
          if (error.response && error.response.status === 401) {
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            delete axios.defaults.headers.common['Authorization'];
            setUser(null);
          }
        }
      }
      setLoading(false);
    };

    checkLoginStatus();
  }, []);

  // 登录处理
  const handleLogin = (userData, token) => {
    setUser(userData);
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(userData));
    axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
  };

  // 登出处理
  const handleLogout = () => {
    setUser(null);
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    delete axios.defaults.headers.common['Authorization'];
  };

  if (loading) {
    return <div className="container mt-5">加载中...</div>;
  }

  return (
    <Router>
      <div style={globalStyles.body}>
        <nav className="navbar navbar-expand-lg navbar-light bg-white shadow-sm">
          <div className="container">
            <Link className="navbar-brand fw-bold" to="/">二手书交易平台</Link>
            <button className="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#navbarNav">
              <span className="navbar-toggler-icon"></span>
            </button>
            <div className="collapse navbar-collapse" id="navbarNav">
              <ul className="navbar-nav me-auto">
                <li className="nav-item">
                  <Link className="nav-link" to="/">首页</Link>
                </li>
                {user && (
                  <>
                    <li className="nav-item">
                      <Link className="nav-link" to="/publish">发布书籍</Link>
                    </li>
                    <li className="nav-item">
                      <Link className="nav-link" to="/my-orders">我的订单</Link>
                    </li>
                    <li className="nav-item">
                      <Link className="nav-link" to="/my-selling">我的出售</Link>
                    </li>
                    <li className="nav-item">
                      <Link className="nav-link" to="/chat">消息</Link>
                    </li>
                  </>
                )}
              </ul>
              <ul className="navbar-nav">
                {user ? (
                  <li className="nav-item">
                    <button className="btn btn-link nav-link" onClick={handleLogout}>登出</button>
                  </li>
                ) : (
                  <>
                    <li className="nav-item">
                      <Link className="nav-link" to="/login">登录</Link>
                    </li>
                    <li className="nav-item">
                      <Link className="nav-link" to="/register">注册</Link>
                    </li>
                  </>
                )}
              </ul>
            </div>
          </div>
        </nav>

        <div className="container mt-4" style={globalStyles.container}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={user ? <Navigate to="/" /> : <Login onLogin={handleLogin} />} />
            <Route path="/register" element={user ? <Navigate to="/" /> : <Register />} />
            <Route path="/book/:id" element={<BookDetail user={user} />} />
            <Route path="/publish" element={user ? <PublishBook user={user} /> : <Navigate to="/login" />} />
            <Route path="/my-orders" element={user ? <MyOrders user={user} /> : <Navigate to="/login" />} />
            <Route path="/my-selling" element={user ? <MySelling user={user} /> : <Navigate to="/login" />} />
            <Route path="/chat" element={user ? <ChatList user={user} /> : <Navigate to="/login" />} />
            <Route path="/chat/:receiverId/:bookId" element={user ? <Chat user={user} /> : <Navigate to="/login" />} />
          </Routes>
        </div>

        {/* 页脚 */}
        <footer className="bg-light border-top mt-5 py-3">
          <div className="container text-center">
            <p className="text-muted">© 2026 二手书交易平台</p>
          </div>
        </footer>
      </div>
    </Router>
  );
}

export default App;