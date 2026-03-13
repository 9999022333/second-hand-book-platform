import React, { useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

const PublishBook = ({ user }) => {
  const [formData, setFormData] = useState({
    title: '',
    author: '',
    type: '',
    customType: '',
    price: '',
    description: ''
  });
  const [selectedType, setSelectedType] = useState('');
  
  // 预设书籍类型选项
  const bookTypes = [
    '哲学', '历史', '教科书', '文学', '艺术', '科技', '经济', '管理', '心理', '教育',
    '宗教', '传记', '科幻', '悬疑', '言情', '武侠', '军事', '法律', '医学', '体育',
    '其他'
  ];
  const [images, setImages] = useState([]);
  const [previewImages, setPreviewImages] = useState([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleChange = (e) => {
    const { name, value } = e.target;
    
    if (name === 'type') {
      setSelectedType(value);
      if (value === '其他') {
        setFormData({
          ...formData,
          type: '',
          customType: ''
        });
      } else {
        setFormData({
          ...formData,
          type: value,
          customType: ''
        });
      }
    } else {
      setFormData({
        ...formData,
        [name]: value
      });
    }
  };

  const handleImageChange = (e) => {
    const files = Array.from(e.target.files);
    setImages([...images, ...files]);

    // 生成预览
    files.forEach(file => {
      const reader = new FileReader();
      reader.onloadend = () => {
        setPreviewImages(prev => [...prev, reader.result]);
      };
      reader.readAsDataURL(file);
    });
  };

  const removeImage = (index) => {
    setImages(images.filter((_, i) => i !== index));
    setPreviewImages(previewImages.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      // 确定最终的书籍类型
      const finalType = selectedType === '其他' ? formData.customType : formData.type;
      
      // 验证类型
      if (!finalType) {
        setError('请选择或输入书籍类型');
        setLoading(false);
        return;
      }

      const form = new FormData();
      form.append('title', formData.title);
      form.append('author', formData.author);
      form.append('type', finalType);
      form.append('price', formData.price);
      form.append('description', formData.description);

      images.forEach(image => {
        form.append('images', image);
      });

      await axios.post('/books', form, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });

      setSuccess('书籍发布成功');
      // 重置表单
      setFormData({
        title: '',
        author: '',
        type: '',
        customType: '',
        price: '',
        description: ''
      });
      setSelectedType('');
      setImages([]);
      setPreviewImages([]);
    } catch (error) {
      setError(error.response?.data?.message || '发布失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="row justify-content-center">
      <div className="col-md-8">
        <div className="card">
          <div className="card-header">
            <h3 className="text-center">发布二手书</h3>
          </div>
          <div className="card-body">
            {error && (
              <div className="alert alert-danger" role="alert">
                {error}
              </div>
            )}
            {success && (
              <div className="alert alert-success" role="alert">
                {success}
              </div>
            )}
            <form onSubmit={handleSubmit}>
              <div className="mb-3">
                <label htmlFor="title" className="form-label">书名</label>
                <input
                  type="text"
                  className="form-control"
                  id="title"
                  name="title"
                  value={formData.title}
                  onChange={handleChange}
                  required
                />
              </div>
              <div className="mb-3">
                <label htmlFor="author" className="form-label">作者</label>
                <input
                  type="text"
                  className="form-control"
                  id="author"
                  name="author"
                  value={formData.author}
                  onChange={handleChange}
                  required
                />
              </div>
              <div className="mb-3">
                <label htmlFor="type" className="form-label">类型</label>
                <select
                  className="form-select"
                  id="type"
                  name="type"
                  value={selectedType}
                  onChange={handleChange}
                  required
                >
                  <option value="">请选择类型</option>
                  {bookTypes.map((type) => (
                    <option key={type} value={type}>{type}</option>
                  ))}
                </select>
                {selectedType === '其他' && (
                  <input
                    type="text"
                    className="form-control mt-2"
                    id="customType"
                    name="customType"
                    value={formData.customType}
                    onChange={handleChange}
                    placeholder="请输入自定义类型"
                    required
                  />
                )}
              </div>
              <div className="mb-3">
                <label htmlFor="price" className="form-label">价格</label>
                <input
                  type="number"
                  className="form-control"
                  id="price"
                  name="price"
                  value={formData.price}
                  onChange={handleChange}
                  required
                  min="0"
                  step="0.01"
                />
              </div>
              <div className="mb-3">
                <label htmlFor="description" className="form-label">描述</label>
                <textarea
                  className="form-control"
                  id="description"
                  name="description"
                  value={formData.description}
                  onChange={handleChange}
                  rows={4}
                ></textarea>
              </div>
              <div className="mb-3">
                <label htmlFor="images" className="form-label">上传图片</label>
                <input
                  type="file"
                  className="form-control"
                  id="images"
                  name="images"
                  onChange={handleImageChange}
                  multiple
                  accept="image/*"
                />
              </div>
              <div className="mb-3">
                <h5>图片预览</h5>
                <div className="row">
                  {previewImages.map((image, index) => (
                    <div key={index} className="col-md-3 mb-3">
                      <div className="position-relative">
                        <img
                          src={image}
                          className="img-fluid rounded"
                          alt={`预览 ${index + 1}`}
                        />
                        <button
                          type="button"
                          className="position-absolute top-0 right-0 bg-danger text-white rounded-full p-1"
                          onClick={() => removeImage(index)}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <button type="submit" className="btn w-100" style={{ background: 'linear-gradient(135deg, #66b3ff 0%, #3385ff 100%)', color: '#fff', border: 'none' }} disabled={loading}>
                {loading ? '发布中...' : '发布'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PublishBook;