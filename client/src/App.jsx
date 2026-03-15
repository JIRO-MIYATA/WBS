import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { 
  Search, 
  FileText, 
  Download, 
  ArrowLeft, 
  Clock, 
  User, 
  Tag, 
  MessageSquare,
  Paperclip,
  ExternalLink,
  Plus,
  Trash2,
  X
} from 'lucide-react';

// Always use the relative path so that it works perfectly through the Localtunnel
const API_URL = '/api';

export default function App() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedPostId, setSelectedPostId] = useState(null);
  const [postDetail, setPostDetail] = useState(null);
  
  // New state for sorting and filtering
  const [sortField, setSortField] = useState('id');
  const [sortOrder, setSortOrder] = useState('desc');
  const [selectedYear, setSelectedYear] = useState('');

  // State for Create/Edit Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false); // Flag for edit mode
  const [newPost, setNewPost] = useState({
    title: '', author: '', category_2: '', category_3: '', content: ''
  });
  const [newFiles, setNewFiles] = useState([]);
  const [filesToDelete, setFilesToDelete] = useState([]); // IDs of existing files to delete
  const [existingFiles, setExistingFiles] = useState([]); // Files currently attached
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Generate years from 2004 to current year for the filter
  const currentYear = new Date().getFullYear();
  const years = Array.from(new Array(currentYear - 2004 + 1), (val, index) => currentYear - index);

  // Fetch list of posts
  const fetchPosts = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_URL}/posts`, {
        params: { 
          q: searchQuery, 
          page, 
          limit: 20,
          sort: sortField,
          order: sortOrder,
          year: selectedYear
        }
      });
      if (res.data && Array.isArray(res.data.posts)) {
        setPosts(res.data.posts);
        setTotalPages(res.data.totalPages || 1);
      } else {
        console.error('Unexpected API response for posts:', res.data);
        setPosts([]);
      }
    } catch (err) {
      console.error('Failed to fetch posts:', err);
      // fallback in case of error
      setPosts([]);
    }
    setLoading(false);
  };

  useEffect(() => {
    // Only fetch if not looking at a detail view
    if (!selectedPostId) {
      fetchPosts();
    }
  }, [page, sortField, sortOrder, selectedYear, selectedPostId]);

  // Fetch single post details
  const fetchDetail = async (id) => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_URL}/posts/${id}`);
      setPostDetail(res.data);
      setSelectedPostId(id);
    } catch (err) {
      console.error('Failed to fetch detail:', err);
    }
    setLoading(false);
  };

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(1);
    fetchPosts();
  };

  const handleSort = (field) => {
    if (sortField === field) {
      // Toggle order
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      // New field, default to asc
      setSortField(field);
      setSortOrder('asc');
    }
    setPage(1);
  };

  const handleDelete = async (id) => {
    if (!window.confirm('本当にこのレコードと添付ファイルを削除しますか？\n（この操作は取り消せません）')) {
      return;
    }
    setLoading(true);
    try {
      await axios.delete(`${API_URL}/posts/${id}`);
      setSelectedPostId(null);
      fetchPosts();
    } catch (err) {
      console.error('Failed to delete post:', err);
      alert('削除に失敗しました。');
      setLoading(false);
    }
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('title', newPost.title);
      formData.append('author', newPost.author);
      formData.append('category_2', newPost.category_2);
      formData.append('category_3', newPost.category_3);
      formData.append('content', newPost.content);
      
      for (let i = 0; i < newFiles.length; i++) {
        formData.append('files', newFiles[i]);
      }

      if (isEditMode) {
        filesToDelete.forEach(fileId => {
            formData.append('filesToDelete', fileId);
        });
        await axios.put(`${API_URL}/posts/${selectedPostId}`, formData, {
            headers: { 'Content-Type': 'multipart/form-data' }
        });
        // Refresh detail view
        fetchDetail(selectedPostId);
      } else {
        await axios.post(`${API_URL}/posts`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
      }
      
      setShowCreateModal(false);
      setIsEditMode(false);
      setNewPost({ title: '', author: '', category_2: '', category_3: '', content: '' });
      setNewFiles([]);
      setFilesToDelete([]);
      setExistingFiles([]);
      
      if (!isEditMode) {
         // Refresh list and jump to first page only when creating
         setPage(1);
         setSortField('id');
         setSortOrder('desc');
         fetchPosts();
      }
    } catch (err) {
      console.error(isEditMode ? 'Failed to update post:' : 'Failed to create post:', err);
      alert(isEditMode ? '更新に失敗しました。' : '作成に失敗しました。');
    }
    setIsSubmitting(false);
  };

  const openCreateModal = () => {
      setIsEditMode(false);
      setNewPost({ title: '', author: '', category_2: '', category_3: '', content: '' });
      setNewFiles([]);
      setFilesToDelete([]);
      setExistingFiles([]);
      setShowCreateModal(true);
  };

  const openEditModal = () => {
      setIsEditMode(true);
      setNewPost({ 
          title: postDetail.title || '', 
          author: postDetail.author || '', 
          category_2: postDetail.category_2 || '', 
          category_3: postDetail.category_3 || '', 
          content: postDetail.content || ''
      });
      setNewFiles([]);
      setFilesToDelete([]);
      setExistingFiles(postDetail.attachments || []);
      setShowCreateModal(true);
  };

  const toggleFileToDelete = (fileId) => {
      if (filesToDelete.includes(fileId)) {
          setFilesToDelete(filesToDelete.filter(id => id !== fileId));
      } else {
          setFilesToDelete([...filesToDelete, fileId]);
      }
  };

  const SortIcon = ({ field }) => {
    if (sortField !== field) return <span style={{ opacity: 0.3 }}>↕</span>;
    return sortOrder === 'asc' ? <span>↑</span> : <span>↓</span>;
  };

  return (
    <div className="app-container">
      <header>
        <div className="header-title">
          <MessageSquare size={32} />
          <span>社内掲示板システム</span>
        </div>
      </header>

      <main className="glass-panel">
        {selectedPostId ? (
          // --- Detail View ---
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <button 
                className="btn btn-outline" 
                onClick={() => setSelectedPostId(null)}
              >
                <ArrowLeft size={18} /> 一覧へ戻る
              </button>
              
              <div style={{ display: 'flex', gap: '1rem' }}>
                <button 
                  className="btn btn-primary" 
                  onClick={openEditModal}
                  disabled={loading || !postDetail}
                >
                  編集する
                </button>
                <button 
                  className="btn" 
                  style={{ backgroundColor: 'var(--error)', color: 'white', border: '1px solid var(--error)' }}
                  onClick={() => handleDelete(selectedPostId)}
                  disabled={loading}
                >
                  <Trash2 size={18} /> 削除する
                </button>
              </div>
            </div>
            
            {loading || !postDetail ? (
              <div className="loader-container">
                <div className="spinner"></div>
                <p>読み込み中...</p>
              </div>
            ) : (
              <div>
                <div className="detail-header">
                  <h1 className="detail-title">{postDetail.title}</h1>
                  <div className="detail-meta">
                    <span className="detail-meta-item" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                      No.{postDetail.id}
                    </span>
                    <span className="detail-meta-item">
                      <User size={16} /> {postDetail.author || '不明なユーザー'}
                    </span>
                    <span className="detail-meta-item">
                      <Clock size={16} /> {postDetail.created_at}
                    </span>
                    <span className="detail-meta-item">
                      <Tag size={16} /> 
                      {postDetail.category_2 || '未分類'} 
                      {postDetail.category_3 ? ` > ${postDetail.category_3}` : ''}
                    </span>
                  </div>
                </div>

                <div className="detail-content">
                  {postDetail.content || '本文はありません。'}
                </div>

                {postDetail.url && (
                  <div style={{ marginBottom: '2.5rem' }}>
                    <strong>関連URL: </strong>
                    <a href={postDetail.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-primary)', wordBreak: 'break-all' }}>
                      {postDetail.url}
                    </a>
                  </div>
                )}

                {postDetail.attachments && postDetail.attachments.length > 0 && (
                  <div className="attachments-section">
                    <h3 className="attachments-title">
                      <FileText size={20} /> 添付ファイル
                    </h3>
                    <div className="attachment-list">
                      {postDetail.attachments.map(att => (
                        <a 
                          key={att.id} 
                          href={`${API_URL}/attachments/${att.id}/view`}
                          className="attachment-item"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <div className="attachment-info">
                            <FileText size={18} className="attachment-icon" />
                            <span>{att.filename}</span>
                          </div>
                          <ExternalLink size={18} className="download-icon" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          // --- List View ---
          <div>
            <div style={{ display: 'flex', gap: '1rem', marginBottom: '2rem', flexWrap: 'wrap' }}>
              <form className="search-bar" onSubmit={handleSearch} style={{ flex: 1, minWidth: '300px', marginBottom: 0 }}>
                <div className="search-input-wrapper">
                  <Search size={20} />
                  <input 
                    type="text" 
                    className="search-input"
                    placeholder="タイトル、内容、添付ファイルの中身を検索..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn btn-primary">
                  検索
                </button>
              </form>

              <select 
                className="search-input" 
                style={{ width: '150px', paddingLeft: '1rem' }}
                value={selectedYear}
                onChange={(e) => { setSelectedYear(e.target.value); setPage(1); }}
              >
                <option value="">すべての年</option>
                {years.map(y => <option key={y} value={y}>{y}年</option>)}
              </select>

              <button 
                className="btn btn-primary" 
                style={{ backgroundColor: 'var(--success)' }}
                onClick={openCreateModal}
              >
                <Plus size={18} /> 新規作成
              </button>
            </div>

            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: '10%', cursor: 'pointer', userSelect: 'none' }} onClick={() => handleSort('id')}>
                      レコード番号 <SortIcon field="id" />
                    </th>
                    <th style={{ width: '30%', cursor: 'pointer', userSelect: 'none' }} onClick={() => handleSort('title')}>
                      タイトル <SortIcon field="title" />
                    </th>
                    <th style={{ width: '8%', textAlign: 'center' }}>
                      添付
                    </th>
                    <th style={{ width: '18%', cursor: 'pointer', userSelect: 'none' }} onClick={() => handleSort('category_2')}>
                      カテゴリ <SortIcon field="category_2" />
                    </th>
                    <th style={{ width: '18%', cursor: 'pointer', userSelect: 'none' }} onClick={() => handleSort('author')}>
                      登録者 <SortIcon field="author" />
                    </th>
                    <th style={{ width: '16%', cursor: 'pointer', userSelect: 'none' }} onClick={() => handleSort('created_at')}>
                      登録日 <SortIcon field="created_at" />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan="4">
                        <div className="loader-container" style={{ padding: '2rem 0' }}>
                          <div className="spinner"></div>
                        </div>
                      </td>
                    </tr>
                  ) : posts.length === 0 ? (
                    <tr>
                      <td colSpan="4" style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
                        データが見つかりませんでした。
                      </td>
                    </tr>
                  ) : (
                    posts.map(post => (
                      <tr key={post.id} onClick={() => fetchDetail(post.id)}>
                        <td className="text-muted">{post.id}</td>
                        <td style={{ fontWeight: '500' }}>
                          {post.title}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {post.attachment_count > 0 && (
                            <Paperclip size={16} className="text-muted" title="添付ファイルあり" />
                          )}
                        </td>
                        <td>
                          {post.category_2 && <span className="tag">{post.category_2}</span>}
                        </td>
                        <td className="text-muted">{post.author}</td>
                        <td className="text-muted">{post.created_at}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {!loading && totalPages > 1 && (
              <div className="pagination">
                <button 
                  className="btn btn-outline"
                  disabled={page === 1} 
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                >
                  前のページ
                </button>
                <span className="text-muted">ページ {page} / {totalPages}</span>
                <button 
                  className="btn btn-outline"
                  disabled={page === totalPages} 
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                >
                  次のページ
                </button>
              </div>
            )}
          </div>
        )}
      </main>

      {/* --- Create Modal --- */}
      {showCreateModal && (
        <div className="modal-backdrop" onClick={() => setShowCreateModal(false)} style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1000,
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>
          <div className="modal-content glass-panel" onClick={e => e.stopPropagation()} style={{
            width: '90%', maxWidth: '600px', maxHeight: '90vh', overflowY: 'auto',
            padding: '2rem', position: 'relative'
          }}>
            <button 
              onClick={() => setShowCreateModal(false)}
              style={{ position: 'absolute', top: '1rem', right: '1rem', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}
            >
              <X size={24} />
            </button>
            
            <h2 style={{ marginTop: 0, marginBottom: '1.5rem', color: 'var(--text-primary)' }}>
              {isEditMode ? '投稿の編集' : '新規投稿の作成'}
            </h2>
            
            <form onSubmit={handleCreateSubmit}>
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>タイトル <span style={{color: 'red'}}>*</span></label>
                <input 
                  type="text" required
                  className="search-input" style={{ width: '100%' }}
                  value={newPost.title} onChange={e => setNewPost({...newPost, title: e.target.value})}
                />
              </div>
              
              <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem' }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>登録者 <span style={{color: 'red'}}>*</span></label>
                  <input 
                    type="text" required
                    className="search-input" style={{ width: '100%' }}
                    value={newPost.author} onChange={e => setNewPost({...newPost, author: e.target.value})}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>分類（大） <span style={{color: 'red'}}>*</span></label>
                  <input 
                    type="text" required placeholder="例：議事録"
                    className="search-input" style={{ width: '100%' }}
                    value={newPost.category_2} onChange={e => setNewPost({...newPost, category_2: e.target.value})}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>分類（小）</label>
                  <input 
                    type="text" 
                    className="search-input" style={{ width: '100%' }}
                    value={newPost.category_3} onChange={e => setNewPost({...newPost, category_3: e.target.value})}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>本文</label>
                <textarea 
                  className="search-input" 
                  style={{ width: '100%', minHeight: '150px', resize: 'vertical' }}
                  value={newPost.content} onChange={e => setNewPost({...newPost, content: e.target.value})}
                />
              </div>

              <div style={{ marginBottom: '2rem', padding: '1rem', backgroundColor: 'var(--bg-secondary)', borderRadius: '0.5rem' }}>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>添付ファイル</label>
                
                {/* 既存の添付ファイル一覧・削除操作用（編集モード時のみ） */}
                {isEditMode && existingFiles.length > 0 && (
                    <div style={{ marginBottom: '1rem' }}>
                        <p style={{fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '0.5rem'}}>現在添付されているファイル（ゴミ箱アイコンで削除）:</p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                            {existingFiles.map(file => {
                                const isDeleted = filesToDelete.includes(file.id);
                                return (
                                    <div key={file.id} style={{ 
                                        display: 'flex', alignItems: 'center', justifyContent: 'space-between', 
                                        padding: '0.5rem', border: '1px solid var(--border-color)', borderRadius: '0.25rem',
                                        backgroundColor: isDeleted ? '#fee2e2' : 'white',
                                        opacity: isDeleted ? 0.6 : 1
                                    }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', overflow: 'hidden' }}>
                                            <FileText size={16} />
                                            <span style={{ textDecoration: isDeleted ? 'line-through' : 'none', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                                                {file.filename}
                                            </span>
                                        </div>
                                        <button 
                                            type="button"
                                            onClick={() => toggleFileToDelete(file.id)}
                                            style={{ 
                                                background: 'none', border: 'none', cursor: 'pointer', 
                                                color: isDeleted ? 'var(--text-secondary)' : 'var(--error)' 
                                            }}
                                            title={isDeleted ? "削除を取り消す" : "削除する"}
                                        >
                                            <Trash2 size={16} />
                                        </button>
                                    </div>
                                )
                            })}
                        </div>
                    </div>
                )}

                <p style={{fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '0.5rem'}}>
                    {isEditMode ? 'さらにファイルを追加する:' : 'ファイルを選択する:'}
                </p>
                <input 
                  type="file" multiple
                  onChange={e => setNewFiles(e.target.files)}
                  style={{ display: 'block', width: '100%' }}
                />
                {newFiles.length > 0 && (
                  <p style={{ marginTop: '0.5rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                    {newFiles.length}個の新しいファイルが選択されています
                  </p>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem' }}>
                <button type="button" className="btn btn-outline" onClick={() => setShowCreateModal(false)}>
                  キャンセル
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? '保存中...' : '保存する'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
