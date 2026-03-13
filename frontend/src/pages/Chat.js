import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { useParams, useNavigate } from 'react-router-dom';

const Chat = ({ user }) => {
  const { receiverId, bookId } = useParams();
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState('');
  const [selectedImage, setSelectedImage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [bookInfo, setBookInfo] = useState(null);
  const [receiverInfo, setReceiverInfo] = useState(null);
  const messagesEndRef = useRef(null);
  const navigate = useNavigate();

  // 获取聊天记录
  useEffect(() => {
    if (!user || !receiverId || !bookId) {
      navigate('/');
      return;
    }

    const fetchMessages = async () => {
      try {
        const response = await axios.get(`/messages/${receiverId}/${bookId}`);
        setMessages(response.data);
        
        // 获取书籍和接收者信息
        if (response.data.length > 0) {
          setBookInfo(response.data[0].bookId);
          setReceiverInfo(response.data[0].receiverId._id === user._id ? 
            response.data[0].senderId : response.data[0].receiverId
          );
        }
      } catch (err) {
        setError('获取聊天记录失败');
      } finally {
        setLoading(false);
      }
    };

    fetchMessages();
  }, [user, receiverId, bookId, navigate]);

  // 滚动到最新消息
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // 发送消息
  const handleSendMessage = async (e) => {
    e.preventDefault();
    
    if (!inputMessage.trim() && !selectedImage) return;

    try {
      const formData = new FormData();
      formData.append('receiverId', receiverId);
      formData.append('bookId', bookId);
      formData.append('content', inputMessage);
      formData.append('type', selectedImage ? 'image' : 'text');
      
      if (selectedImage) {
        formData.append('image', selectedImage);
      }

      const response = await axios.post('/messages', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });

      setMessages([...messages, response.data.message]);
      setInputMessage('');
      setSelectedImage(null);
    } catch (err) {
      setError('发送消息失败');
    }
  };

  // 处理图片选择
  const handleImageChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedImage(e.target.files[0]);
    }
  };

  // 取消图片选择
  const cancelImageSelection = () => {
    setSelectedImage(null);
  };

  if (loading) {
    return <div className="container mt-5">加载中...</div>;
  }

  return (
    <div className="container mt-4">
      <div className="row">
        <div className="col-md-8 mx-auto">
          <div className="card">
            <div className="card-header" style={{ background: 'linear-gradient(135deg, #66b3ff 0%, #3385ff 100%)', color: '#fff' }}>
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <h5 className="mb-0">与 {receiverInfo?.username} 聊天</h5>
                  <p className="text-sm mb-0">{bookInfo?.title}</p>
                </div>
                <button 
                  className="btn btn-light btn-sm"
                  onClick={() => navigate('/')}
                >
                  返回
                </button>
              </div>
            </div>
            <div 
              className="card-body" 
              style={{ 
                height: '500px', 
                overflowY: 'auto',
                backgroundColor: '#f8f9fa'
              }}
            >
              {messages.length === 0 ? (
                <div className="text-center text-muted mt-5">
                  开始聊天吧
                </div>
              ) : (
                messages.map((message) => (
                  <div 
                    key={message._id} 
                    className={`mb-3 d-flex ${message.senderId._id === user._id ? 'justify-content-end' : 'justify-content-start'}`}
                  >
                    <div 
                      className={`max-w-[70%] p-3 rounded-lg ${message.senderId._id === user._id ? 'bg-primary text-white' : 'bg-white border'}`}
                    >
                      {message.type === 'text' ? (
                        <p className="mb-0">{message.content}</p>
                      ) : (
                        <img 
                          src={`http://localhost:3001${message.imageUrl}`} 
                          alt="消息图片" 
                          className="img-fluid rounded"
                          style={{ maxHeight: '300px' }}
                        />
                      )}
                      <div className="text-xs mt-1 text-right">
                        {new Date(message.createdAt).toLocaleTimeString()}
                        {message.senderId._id === user._id && (
                          <span className={`ml-2 ${message.status === 'read' ? 'text-success' : 'text-gray-400'}`}>
                            {message.status === 'read' ? '已读' : '已发送'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
              <div ref={messagesEndRef} />
            </div>
            <div className="card-footer">
              {selectedImage && (
                <div className="mb-3 p-2 border rounded">
                  <div className="d-flex justify-content-between align-items-center">
                    <span>已选择图片</span>
                    <button 
                      className="btn btn-sm btn-danger"
                      onClick={cancelImageSelection}
                    >
                      取消
                    </button>
                  </div>
                </div>
              )}
              <form onSubmit={handleSendMessage} className="d-flex">
                <input 
                  type="file" 
                  className="form-control me-2" 
                  onChange={handleImageChange}
                  accept="image/*"
                  style={{ maxWidth: '150px' }}
                />
                <input
                  type="text"
                  className="form-control flex-grow-1 me-2"
                  value={inputMessage}
                  onChange={(e) => setInputMessage(e.target.value)}
                  placeholder="输入消息..."
                />
                <button 
                  type="submit" 
                  className="btn" 
                  style={{ background: 'linear-gradient(135deg, #66b3ff 0%, #3385ff 100%)', color: '#fff', border: 'none' }}
                  disabled={!inputMessage.trim() && !selectedImage}
                >
                  发送
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Chat;