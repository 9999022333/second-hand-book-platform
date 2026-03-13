import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';

const Home = () => {
  const [books, setBooks] = useState([]);
  const [recommendations, setRecommendations] = useState({ popular: [], recommended: [] });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('default');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const styles = {
    container: {
      maxWidth: '1200px',
      margin: '0 auto',
      padding: '20px'
    },
    searchSection: {
      background: 'linear-gradient(135deg, #66b3ff 0%, #3385ff 100%)',
      padding: '40px 20px',
      borderRadius: '15px',
      marginBottom: '30px',
      boxShadow: '0 10px 30px rgba(102, 179, 255, 0.3)'
    },
    searchInput: {
      padding: '15px 20px',
      border: 'none',
      borderRadius: '25px',
      fontSize: '16px',
      width: '100%',
      boxShadow: '0 4px 15px rgba(0, 0, 0, 0.1)'
    },
    sectionTitle: {
      fontSize: '28px',
      fontWeight: 'bold',
      marginBottom: '20px',
      color: '#333',
      position: 'relative',
      paddingLeft: '20px'
    },
    sectionTitleBefore: {
      content: '""',
      position: 'absolute',
      left: '0',
      top: '50%',
      transform: 'translateY(-50%)',
      width: '4px',
      height: '30px',
      background: 'linear-gradient(135deg, #66b3ff 0%, #3385ff 100%)',
      borderRadius: '2px'
    },
    card: {
      background: '#fff',
      borderRadius: '15px',
      overflow: 'hidden',
      boxShadow: '0 5px 15px rgba(0, 0, 0, 0.08)',
      transition: 'all 0.3s ease',
      marginBottom: '25px',
      border: '1px solid #f0f0f0'
    },
    cardHover: {
      transform: 'translateY(-5px)',
      boxShadow: '0 15px 30px rgba(0, 0, 0, 0.15)'
    },
    cardImage: {
      width: '100%',
      height: '200px',
      objectFit: 'cover',
      transition: 'transform 0.3s ease'
    },
    cardImageHover: {
      transform: 'scale(1.05)'
    },
    cardBody: {
      padding: '20px'
    },
    cardTitle: {
      fontSize: '18px',
      fontWeight: 'bold',
      marginBottom: '10px',
      color: '#333',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    },
    cardAuthor: {
      color: '#666',
      fontSize: '14px',
      marginBottom: '8px'
    },
    cardPrice: {
      color: '#e74c3c',
      fontSize: '24px',
      fontWeight: 'bold',
      marginBottom: '15px'
    },
    cardType: {
      display: 'inline-block',
      padding: '4px 12px',
      background: 'linear-gradient(135deg, #66b3ff 0%, #3385ff 100%)',
      color: '#fff',
      borderRadius: '15px',
      fontSize: '12px',
      marginBottom: '10px'
    },
    cardButton: {
      background: 'linear-gradient(135deg, #66b3ff 0%, #3385ff 100%)',
      color: '#fff',
      border: 'none',
      padding: '10px 20px',
      borderRadius: '25px',
      fontSize: '14px',
      fontWeight: 'bold',
      cursor: 'pointer',
      transition: 'all 0.3s ease',
      width: '100%'
    },
    cardButtonHover: {
      transform: 'scale(1.05)',
      boxShadow: '0 5px 15px rgba(102, 179, 255, 0.4)'
    },
    pagination: {
      display: 'flex',
      justifyContent: 'center',
      marginTop: '30px',
      gap: '10px'
    },
    paginationButton: {
      padding: '10px 20px',
      border: '2px solid #66b3ff',
      background: '#fff',
      color: '#66b3ff',
      borderRadius: '8px',
      cursor: 'pointer',
      transition: 'all 0.3s ease',
      fontWeight: 'bold'
    },
    paginationButtonActive: {
      background: 'linear-gradient(135deg, #66b3ff 0%, #3385ff 100%)',
      color: '#fff'
    },
    paginationButtonHover: {
      background: 'linear-gradient(135deg, #66b3ff 0%, #3385ff 100%)',
      color: '#fff'
    },
    noImage: {
      width: '100%',
      height: '200px',
      background: 'linear-gradient(135deg, #f5f7fa 0%, #c3cfe2 100%)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      color: '#999',
      fontSize: '14px'
    }
  };

  const BookCard = ({ book, size = 'large' }) => {
    const [isHovered, setIsHovered] = useState(false);
    
    const imageHeight = size === 'small' ? '150px' : '200px';
    const titleFontSize = size === 'small' ? '14px' : '18px';
    const priceFontSize = size === 'small' ? '18px' : '24px';
    
    return (
      <div 
        style={{
          ...styles.card,
          ...(isHovered ? styles.cardHover : {})
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {book.images && book.images.length > 0 ? (
          <img
            src={`http://localhost:3001${book.images[0]}`}
            style={{
              ...styles.cardImage,
              height: imageHeight,
              ...(isHovered ? styles.cardImageHover : {})
            }}
            alt={book.title}
          />
        ) : (
          <div style={{ ...styles.noImage, height: imageHeight }}>
            无封面图片
          </div>
        )}
        <div style={styles.cardBody}>
          {book.type && (
            <span style={styles.cardType}>{book.type}</span>
          )}
          <div style={{ ...styles.cardTitle, fontSize: titleFontSize }}>
            {book.title}
          </div>
          <div style={styles.cardAuthor}>{book.author}</div>
          <div style={{ ...styles.cardPrice, fontSize: priceFontSize }}>
            ¥{book.price}
          </div>
          <Link 
            to={`/book/${book._id}`} 
            style={{
              ...styles.cardButton,
              ...(isHovered ? styles.cardButtonHover : {}),
              textDecoration: 'none',
              display: 'block',
              textAlign: 'center'
            }}
          >
            查看详情
          </Link>
        </div>
      </div>
    );
  };

  useEffect(() => {
    const fetchBooks = async () => {
      try {
        if (sort === 'recommended' || sort === 'popular') {
          // 智能推荐或热门推荐
          const response = await axios.get('/books/recommendations');
          setBooks(sort === 'recommended' ? response.data.recommended : response.data.popular);
          setTotal(sort === 'recommended' ? response.data.recommended.length : response.data.popular.length);
        } else if (sort === 'default') {
          // 默认排序（最新发布）
          const response = await axios.get('/books', {
            params: {
              search,
              sort: 'date_desc',
              page,
              limit: 10
            }
          });
          setBooks(response.data.books);
          setTotal(response.data.total);
        } else {
          // 其他排序方式
          const response = await axios.get('/books', {
            params: {
              search,
              sort,
              page,
              limit: 10
            }
          });
          setBooks(response.data.books);
          setTotal(response.data.total);
        }
      } catch (error) {
        console.error('Error fetching books:', error);
      }
    };

    fetchBooks();
  }, [search, sort, page]);

  useEffect(() => {
    const fetchRecommendations = async () => {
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
        
        const response = await axios.get('/books/recommendations', { headers });
        setRecommendations(response.data);
      } catch (error) {
        console.error('Error fetching recommendations:', error);
        setRecommendations({
          popular: [
            { _id: '1', title: 'JavaScript高级编程', author: '张三', price: 128, type: '技术', images: [] },
            { _id: '2', title: 'Python数据分析', author: '李四', price: 98, type: '技术', images: [] },
            { _id: '3', title: '红楼梦', author: '曹雪芹', price: 45, type: '文学', images: [] },
            { _id: '4', title: '三国演义', author: '罗贯中', price: 38, type: '文学', images: [] },
            { _id: '5', title: '资治通鉴', author: '司马光', price: 198, type: '历史', images: [] }
          ],
          recommended: [
            { _id: '7', title: 'Java核心技术', author: '王五', price: 118, type: '技术', images: [] },
            { _id: '8', title: '算法导论', author: '托马斯·科尔曼', price: 148, type: '技术', images: [] },
            { _id: '9', title: '水浒传', author: '施耐庵', price: 42, type: '文学', images: [] },
            { _id: '10', title: '西游记', author: '吴承恩', price: 36, type: '文学', images: [] },
            { _id: '11', title: '史记', author: '司马迁', price: 158, type: '历史', images: [] }
          ]
        });
      } finally {
        setLoading(false);
      }
    };

    fetchRecommendations();
  }, []);

  const handleSearch = (e) => {
    setSearch(e.target.value);
    setPage(1);
  };

  const handleSort = (e) => {
    setSort(e.target.value);
    setPage(1);
  };

  const handlePageChange = (newPage) => {
    setPage(newPage);
  };

  if (loading) {
    return (
      <div style={styles.container}>
        <div style={{ textAlign: 'center', padding: '50px' }}>
          <div style={{ fontSize: '18px', color: '#666' }}>加载中...</div>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <div style={styles.searchSection}>
        <div style={{ color: '#fff', marginBottom: '20px', fontSize: '24px', fontWeight: 'bold' }}>
          发现优质二手书
        </div>
        <div style={{ display: 'flex', gap: '15px', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '250px' }}>
            <input
              type="text"
              style={styles.searchInput}
              placeholder="搜索书籍、作者或类型..."
              value={search}
              onChange={handleSearch}
            />
          </div>
          <div style={{ minWidth: '150px' }}>
            <select
              style={{
                ...styles.searchInput,
                cursor: 'pointer'
              }}
              value={sort}
              onChange={handleSort}
            >
              <option value="default">默认推荐</option>
              <option value="date_desc">最新发布</option>
              <option value="date_asc">最早发布</option>
              <option value="price_asc">价格从低到高</option>
              <option value="price_desc">价格从高到低</option>
              <option value="recommended">智能推荐</option>
              <option value="popular">热门推荐</option>
            </select>
          </div>
        </div>
      </div>

      {sort === 'default' && recommendations.popular.length > 0 && (
        <div style={{ marginBottom: '40px' }}>
          <div style={styles.sectionTitle}>
            热门推荐
            <div style={styles.sectionTitleBefore}></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '20px' }}>
            {recommendations.popular.map((book) => (
              <BookCard key={book._id} book={book} size="small" />
            ))}
          </div>
        </div>
      )}

      {sort === 'default' && recommendations.recommended.length > 0 && (
        <div style={{ marginBottom: '40px' }}>
          <div style={styles.sectionTitle}>
            猜你喜欢
            <div style={styles.sectionTitleBefore}></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '20px' }}>
            {recommendations.recommended.map((book) => (
              <BookCard key={book._id} book={book} size="small" />
            ))}
          </div>
        </div>
      )}

      <div style={{ marginBottom: '40px' }}>
        <div style={styles.sectionTitle}>
          全部书籍
          <div style={styles.sectionTitleBefore}></div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '25px' }}>
          {books.map((book) => (
            <BookCard key={book._id} book={book} size="large" />
          ))}
        </div>
      </div>

      {total > 10 && (
        <div style={styles.pagination}>
          <button
            style={{
              ...styles.paginationButton,
              ...(page === 1 ? { opacity: 0.5, cursor: 'not-allowed' } : {})
            }}
            onClick={() => handlePageChange(page - 1)}
            disabled={page === 1}
          >
            上一页
          </button>
          {Array.from({ length: Math.ceil(total / 10) }, (_, i) => i + 1).map((num) => (
            <button
              key={num}
              style={{
                ...styles.paginationButton,
                ...(page === num ? styles.paginationButtonActive : {})
              }}
              onClick={() => handlePageChange(num)}
            >
              {num}
            </button>
          ))}
          <button
            style={{
              ...styles.paginationButton,
              ...(page === Math.ceil(total / 10) ? { opacity: 0.5, cursor: 'not-allowed' } : {})
            }}
            onClick={() => handlePageChange(page + 1)}
            disabled={page === Math.ceil(total / 10)}
          >
            下一页
          </button>
        </div>
      )}
    </div>
  );
};

export default Home;