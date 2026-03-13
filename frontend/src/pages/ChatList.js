import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Link, useNavigate } from 'react-router-dom';

const ChatList = ({ user }) => {
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  // 获取聊天会话列表
  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }

    const fetchConversations = async () => {
      try {
        const response = await axios.get('/messages/conversations');
        setConversations(response.data);
      } catch (err) {
        setError('获取聊天会话失败');
      } finally {
        setLoading(false);
      }
    };

    fetchConversations();
  }, [user, navigate]);

  if (loading) {
    return <div className="container mt-5">加载中...</div>;
  }

  return (
    <div className="container mt-4">
      <h2 className="mb-4">我的聊天</h2>
      <div className="row">
        <div className="col-md-8 mx-auto">
          {conversations.length === 0 ? (
            <div className="alert alert-info">暂无聊天记录</div>
          ) : (
            <div className="list-group">
              {conversations.map((conversation) => (
                <Link
                  key={conversation.id}
                  to={`/chat/${conversation.otherUser._id}/${conversation.book._id}`}
                  className="list-group-item list-group-item-action mb-2 rounded"
                >
                  <div className="d-flex justify-content-between align-items-center">
                    <div>
                      <h5 className="mb-1">
                        {conversation.otherUser.username}
                        {conversation.unreadCount > 0 && (
                          <span className="badge bg-danger ml-2">{conversation.unreadCount}</span>
                        )}
                      </h5>
                      <p className="mb-1 text-muted">{conversation.book.title}</p>
                      <p className="mb-0 text-sm text-muted">
                        {conversation.lastMessage.type === 'image' ? 
                          '[图片]' : conversation.lastMessage.content
                        }
                      </p>
                    </div>
                    <div className="text-right">
                      <small className="text-muted">
                        {new Date(conversation.lastMessage.createdAt).toLocaleString()}
                      </small>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ChatList;