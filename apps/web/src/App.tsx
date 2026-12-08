import { useEffect, useState } from 'react';

type ApiStatus = 'checking' | 'online' | 'offline';

export default function App() {
  const [apiStatus, setApiStatus] = useState<ApiStatus>('checking');

  useEffect(() => {
    const checkApi = async () => {
      try {
        const response = await fetch('/api/health');
        if (!response.ok) throw new Error(`API responded with ${response.status}`);
        setApiStatus('online');
      } catch {
        setApiStatus('offline');
      }
    };

    void checkApi();
  }, []);

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/" aria-label="KnowledgeBase AI home">
          <span className="brand-mark">K</span>
          <span>KnowledgeBase<span className="brand-ai"> AI</span></span>
        </a>

        <div className="workspace-label">WORKSPACE</div>
        <button className="workspace-picker" type="button">
          <span className="workspace-avatar">P</span>
          <span className="workspace-name">Personal workspace</span>
          <span className="chevron">⌄</span>
        </button>

        <div className="sidebar-section">
          <div className="section-heading">LIBRARY <span>0</span></div>
          <button className="nav-item active" type="button">
            <span className="nav-icon">▤</span> All documents
          </button>
          <button className="nav-item" type="button">
            <span className="nav-icon">☆</span> Starred
          </button>
        </div>

        <div className="sidebar-bottom">
          <div className="api-indicator">
            <span className={`status-dot ${apiStatus}`} />
            <span>{apiStatus === 'checking' ? 'Connecting to API' : apiStatus === 'online' ? 'API connected' : 'API unavailable'}</span>
          </div>
          <div className="profile">
            <span className="profile-avatar">U</span>
            <span><strong>Your workspace</strong><small>Free plan</small></span>
            <span className="more">···</span>
          </div>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <div className="breadcrumbs">Library <span>/</span> <strong>All documents</strong></div>
          <button className="help-button" type="button" aria-label="Help">?</button>
        </header>

        <div className="content">
          <div className="page-heading">
            <div>
              <p className="eyebrow">YOUR KNOWLEDGE, CONNECTED</p>
              <h1>All documents</h1>
              <p className="subtitle">Build a knowledge base you can actually talk to.</p>
            </div>
            <button className="primary-button" type="button" disabled>
              <span>＋</span> Add documents
            </button>
          </div>

          <div className="setup-notice">
            <span className="notice-icon">✦</span>
            <span><strong>Your workspace is ready.</strong> Document ingestion and grounded Q&amp;A are coming in the next setup steps.</span>
            <span className="notice-step">STEP 1 OF 4</span>
          </div>

          <div className="empty-state">
            <div className="empty-illustration">
              <div className="paper paper-back" />
              <div className="paper paper-front">
                <span className="paper-fold" />
                <span className="paper-line line-one" />
                <span className="paper-line line-two" />
                <span className="paper-line line-three" />
                <span className="paper-spark">✦</span>
              </div>
            </div>
            <h2>No documents yet</h2>
            <p>Add your first source to create a searchable, cited knowledge base.</p>
            <button className="secondary-button" type="button" disabled>
              Upload a document <span>↗</span>
            </button>
            <small>PDF and text support will be enabled with ingestion.</small>
          </div>

          <div className="feature-row">
            <div className="feature-card">
              <span className="feature-icon purple">⌕</span>
              <div><strong>Find the right context</strong><p>Relevant passages, not just keyword matches.</p></div>
            </div>
            <div className="feature-card">
              <span className="feature-icon green">❝</span>
              <div><strong>Answers with sources</strong><p>Every response tied back to your documents.</p></div>
            </div>
            <div className="feature-card">
              <span className="feature-icon amber">◷</span>
              <div><strong>Know what it costs</strong><p>See latency and usage for each answer.</p></div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
