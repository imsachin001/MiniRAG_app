import { useEffect, useRef, useState, type FormEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

type View = 'documents' | 'chat';
type ApiStatus = 'checking' | 'online' | 'offline';

type DocumentSummary = {
  id: string;
  fileName: string;
  chunkCount: number;
  createdAt: string;
};

type ChatSource = {
  citation: number;
  fileName: string;
  chunkIndex: number;
  pageNumber?: number;
  snippet: string;
  score: number;
  relevantPassage?: string;
};

type ChatResult = {
  answer: string;
  sources: ChatSource[];
  timings: {
    pineconeSearchMs: number;
    rerankMs: number;
    generationMs: number;
    totalMs: number;
  };
  usage: {
    embeddingTokens: number;
    rerankEstimatedTokens: number;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
  };
};

type ChatEntry =
  | { id: string; question: string; status: 'pending' }
  | { id: string; question: string; status: 'failed'; error: string }
  | { id: string; question: string; status: 'complete'; result: ChatResult };

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') ?? '';

function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(apiUrl(url), init);
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(body.error || `Request failed (${response.status})`);
  }
  return response.json() as Promise<T>;
}

function formatCost(value: number): string {
  return `$${value.toFixed(value < 0.01 ? 5 : 3)}`;
}

export default function App() {
  const [view, setView] = useState<View>('documents');
  const [apiStatus, setApiStatus] = useState<ApiStatus>('checking');
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [chunkSize, setChunkSize] = useState(1000);
  const [overlap, setOverlap] = useState(150);
  const [topK, setTopK] = useState(12);
  const [topN, setTopN] = useState(5);
  const [isTextDialogOpen, setIsTextDialogOpen] = useState(false);
  const [textDraft, setTextDraft] = useState('');
  const [fileNameDraft, setFileNameDraft] = useState('');
  const [queryDraft, setQueryDraft] = useState('');
  const [chatEntries, setChatEntries] = useState<ChatEntry[]>([]);
  const [selectedSource, setSelectedSource] = useState<ChatSource | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const chatHistoryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    void fetch(apiUrl('/api/health'))
      .then((response) => {
        if (!response.ok) throw new Error('API is unavailable');
        if (active) setApiStatus('online');
      })
      .catch(() => {
        if (active) setApiStatus('offline');
      });

    void apiJson<{ documents: DocumentSummary[] }>('/api/documents')
      .then(({ documents: loadedDocuments }) => {
        if (active) setDocuments(loadedDocuments);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load documents');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedSource) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedSource(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [selectedSource]);

  useEffect(() => {
    if (view === 'chat' && chatHistoryRef.current) {
      chatHistoryRef.current.scrollTop = chatHistoryRef.current.scrollHeight;
    }
  }, [chatEntries, view]);

  async function processDocument(file: File | undefined, text?: string, fileName?: string) {
    setBusy(true);
    setError('');
    const formData = new FormData();
    formData.append('chunkSize', String(chunkSize));
    formData.append('overlap', String(overlap));
    if (file) {
      formData.append('file', file);
    } else {
      formData.append('text', text ?? '');
      formData.append('fileName', fileName || 'Pasted text');
    }

    try {
      const result = await apiJson<{ document: DocumentSummary }>('/api/documents', {
        method: 'POST',
        body: formData,
      });
      setDocuments((current) => [result.document, ...current]);
      setIsTextDialogOpen(false);
      setTextDraft('');
      setFileNameDraft('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Document processing failed');
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function onTextSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!textDraft.trim()) return;
    await processDocument(undefined, textDraft, fileNameDraft);
  }

  async function onFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    await processDocument(event.target.files?.[0]);
  }

  async function removeDocument(document: DocumentSummary) {
    if (!window.confirm(`Delete "${document.fileName}" and its indexed chunks?`)) return;
    setError('');
    try {
      const response = await fetch(apiUrl(`/api/documents/${document.id}`), { method: 'DELETE' });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error || `Delete failed (${response.status})`);
      }
      setDocuments((current) => current.filter(({ id }) => id !== document.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete the document');
    }
  }

  async function onAsk(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = queryDraft.trim();
    if (!question || busy) return;
    const history = chatEntries
      .filter((entry): entry is Extract<ChatEntry, { status: 'complete' }> => entry.status === 'complete')
      .slice(-3)
      .flatMap(({ question: previousQuestion, result }) => [
        { role: 'user' as const, content: previousQuestion.slice(0, 6000) },
        { role: 'assistant' as const, content: result.answer.slice(0, 6000) },
      ]);
    const id = crypto.randomUUID();
    setChatEntries((current) => [...current, { id, question, status: 'pending' }]);
    setBusy(true);
    setError('');
    try {
      const result = await apiJson<ChatResult>('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: question, topK, topN, history }),
      });
      setChatEntries((current) => current.map((entry) =>
        entry.id === id ? { id, question, status: 'complete', result } : entry,
      ));
      setQueryDraft('');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Could not answer the question';
      setChatEntries((current) => current.map((entry) =>
        entry.id === id ? { id, question, status: 'failed', error: message } : entry,
      ));
    } finally {
      setBusy(false);
    }
  }

  function startNewChat() {
    if (busy) return;
    setChatEntries([]);
    setSelectedSource(null);
    setQueryDraft('');
    setError('');
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/" aria-label="KnowledgeBase AI home">
          <span className="brand-mark">K</span>
          <span>KnowledgeBase<span className="brand-ai"> AI</span></span>
        </a>

        <div className="workspace-label">WORKSPACE</div>
        <div className="workspace-picker">
          <span className="workspace-avatar">P</span>
          <span className="workspace-name">Personal workspace</span>
          <span className="chevron">⌄</span>
        </div>

        <div className="sidebar-section">
          <div className="section-heading">KNOWLEDGE BASE <span>{documents.length}</span></div>
          <button className={`nav-item ${view === 'documents' ? 'active' : ''}`} onClick={() => setView('documents')} type="button">
            <span className="nav-icon">▤</span> Documents
          </button>
          <button className={`nav-item ${view === 'chat' ? 'active' : ''}`} onClick={() => setView('chat')} type="button">
            <span className="nav-icon">✧</span> Ask questions
          </button>
        </div>

        <div className="sidebar-bottom">
          <div className="api-indicator">
            <span className={`status-dot ${apiStatus}`} />
            <span>{apiStatus === 'checking' ? 'Connecting to API' : apiStatus === 'online' ? 'API connected' : 'API unavailable'}</span>
          </div>
          <div className="profile">
            <span className="profile-avatar">U</span>
            <span><strong>Your workspace</strong><small>Local assessment</small></span>
            <span className="more">···</span>
          </div>
        </div>
      </aside>

      <section className={`main-panel ${view === 'chat' ? 'chat-main-panel' : ''}`}>
        <header className="topbar">
          <div className="breadcrumbs">Knowledge base <span>/</span> <strong>{view === 'documents' ? 'Documents' : 'Ask questions'}</strong></div>
          <nav className="view-tabs" aria-label="Workspace views">
            <button className={view === 'documents' ? 'selected' : ''} onClick={() => setView('documents')} type="button">Documents</button>
            <button className={view === 'chat' ? 'selected' : ''} onClick={() => setView('chat')} type="button">Ask</button>
          </nav>
          <button className="help-button" type="button" aria-label="Help">?</button>
        </header>

        <div className={`content ${view === 'chat' ? 'chat-content' : ''}`}>
          {error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
              <button onClick={() => setError('')} type="button" aria-label="Dismiss error">×</button>
            </div>
          )}

          {view === 'documents' ? (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">YOUR KNOWLEDGE, CONNECTED</p>
                  <h1>Documents</h1>
                  <p className="subtitle">Add trusted sources to create a searchable, cited knowledge base.</p>
                </div>
                <div className="heading-actions">
                  <button className="secondary-button" onClick={() => setIsTextDialogOpen(true)} type="button">＋ Paste text</button>
                  <button className="primary-button" disabled={busy} onClick={() => fileInput.current?.click()} type="button">
                    <span>↑</span> Upload files
                  </button>
                  <input
                    ref={fileInput}
                    accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                    className="hidden-input"
                    onChange={(event) => void onFileChange(event)}
                    type="file"
                  />
                </div>
              </div>

              <section className="settings-card" aria-label="Chunk settings">
                <div>
                  <strong>Chunking settings</strong>
                  <p>Text is split into overlapping character-based chunks before embedding.</p>
                </div>
                <label>Chunk size
                  <input min={100} max={5000} onChange={(event) => setChunkSize(Number(event.target.value))} type="number" value={chunkSize} />
                  <span>characters</span>
                </label>
                <label>Overlap
                  <input min={0} max={4999} onChange={(event) => setOverlap(Number(event.target.value))} type="number" value={overlap} />
                  <span>characters</span>
                </label>
              </section>

              <section className="documents-panel">
                <div className="panel-heading">
                  <div><h2>Your sources</h2><p>{documents.length} {documents.length === 1 ? 'document' : 'documents'} in this knowledge base</p></div>
                  {busy && <span className="processing-label"><span className="spinner" /> Processing document</span>}
                </div>
                {documents.length > 0 ? (
                  <div className="document-list">
                    {documents.map((document) => (
                      <article className="document-row" key={document.id}>
                        <span className="document-icon">▤</span>
                        <div className="document-info">
                          <strong>{document.fileName}</strong>
                          <span>{document.chunkCount} chunks · Added {new Date(document.createdAt).toLocaleDateString()}</span>
                        </div>
                        <span className="indexed-badge"><span /> Indexed</span>
                        <button className="delete-button" onClick={() => void removeDocument(document)} type="button" aria-label={`Delete ${document.fileName}`}>×</button>
                      </article>
                    ))}
                  </div>
                ) : (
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
                    <p>Upload a PDF or paste text to create your first searchable source.</p>
                    <button className="secondary-button" onClick={() => setIsTextDialogOpen(true)} type="button">Paste text to get started <span>↗</span></button>
                    <small>PDF, TXT, and Markdown files up to 10 MB are supported.</small>
                  </div>
                )}
              </section>

              {documents.length > 0 && (
                <div className="library-footer">
                  <span className="feature-icon purple">✧</span>
                  <span>Sources are embedded and stored in your configured Pinecone namespace.</span>
                  <button onClick={() => setView('chat')} type="button">Ask a question <span>→</span></button>
                </div>
              )}
            </>
          ) : (
            <div className="chat-page">
              <div className="page-heading chat-heading">
                <div>
                  <p className="eyebrow">GROUNDED IN YOUR SOURCES</p>
                  <h1>Ask your knowledge base</h1>
                  <p className="subtitle">Get answers grounded in your documents, with source citations.</p>
                </div>
                <div className="heading-actions">
                  <button className="secondary-button" disabled={busy || chatEntries.length === 0} onClick={startNewChat} type="button">＋ New chat</button>
                </div>
              </div>

              {documents.length === 0 && (
                <div className="chat-empty-note">
                  <span>ⓘ</span> Add a document first to ask questions against your knowledge base.
                  <button onClick={() => setView('documents')} type="button">Go to documents →</button>
                </div>
              )}

              {chatEntries.length === 0 ? (
                <div aria-label="Conversation" className="chat-history" ref={chatHistoryRef} role="log" tabIndex={0}>
                  <div className="chat-placeholder">
                    <span className="chat-placeholder-icon">✧</span>
                    <strong>Your cited answers will appear here</strong>
                    <p>Ask a question after adding one or more sources.</p>
                  </div>
                </div>
              ) : (
                <div aria-label="Conversation" className="chat-history" ref={chatHistoryRef} role="log" tabIndex={0}>
                  <div className="answer-list">
                  {chatEntries.map((entry) => {
                    const result = entry.status === 'complete' ? entry.result : undefined;
                    return (
                      <article className="answer-card" key={entry.id}>
                        <div className="question-bubble"><strong>{entry.question}</strong></div>
                        {entry.status === 'pending' && (
                          <div className="answer-pending" role="status"><span className="spinner" />Generating a grounded answer...</div>
                        )}
                        {entry.status === 'failed' && (
                          <div className="answer-failed" role="alert">
                            This response failed. Your previous messages are preserved; you can try again.
                            <span>{entry.error}</span>
                          </div>
                        )}
                        {result && (
                          <div className="answer-body">
                            <div className="answer-title"><span className="answer-spark">✦</span><strong>KnowledgeBase AI</strong></div>
                            <div className="answer-markdown">
                              <ReactMarkdown
                                remarkPlugins={[remarkGfm]}
                                components={{
                                  a: ({ href, children }) => {
                                    const citation = href?.match(/^#source-(\d+)$/);
                                    const source = citation
                                      ? result.sources.find(({ citation: number }) => number === Number(citation[1]))
                                      : undefined;
                                    if (source) {
                                      return (
                                        <button
                                          aria-label={`Inspect source ${source.citation}: ${source.fileName}`}
                                          className="inline-citation"
                                          onClick={() => setSelectedSource(source)}
                                          type="button"
                                        >
                                          {children}
                                        </button>
                                      );
                                    }
                                    return <a href={href} rel="noreferrer" target="_blank">{children}</a>;
                                  },
                                  table: ({ children }) => (
                                    <div className="answer-table-scroll">
                                      <table>{children}</table>
                                    </div>
                                  ),
                                }}
                              >
                                {result.answer.replace(/\[(\d+)\]/g, '[$1](#source-$1)')}
                              </ReactMarkdown>
                            </div>
                            {result.sources.length > 0 && (
                              <div className="sources">
                                <h3>Supporting sources <span>{result.sources.length}</span></h3>
                                <div className="source-list">
                                  {result.sources.map((source) => (
                                    <article className="source-card" key={`${entry.id}-${source.citation}`}>
                                      <div className="source-heading">
                                        <span className="citation-badge">[{source.citation}]</span>
                                        <strong>{source.fileName}</strong>
                                        {source.pageNumber !== undefined && <span>Page {source.pageNumber}</span>}
                                        <span>Chunk {source.chunkIndex + 1}</span>
                                        <span className="relevance-score">{Math.round(source.score * 100)}% match</span>
                                      </div>
                                      <p>{source.snippet}</p>
                                      <button className="inspect-source-button" onClick={() => setSelectedSource(source)} type="button">
                                        Inspect source <span>→</span>
                                      </button>
                                    </article>
                                  ))}
                                </div>
                              </div>
                            )}
                            <div className="answer-metrics">
                              <span>⏱ {result.timings.totalMs} ms
                                <span className="metric-detail">Pinecone embed + search {result.timings.pineconeSearchMs} · Rerank {result.timings.rerankMs} · Generate {result.timings.generationMs} ms</span>
                              </span>
                              <span>◉ {result.usage.embeddingTokens + result.usage.inputTokens + result.usage.outputTokens + result.usage.rerankEstimatedTokens} tokens
                                <span className="metric-detail">Embedding {result.usage.embeddingTokens} · Rerank ~{result.usage.rerankEstimatedTokens} · LLM {result.usage.inputTokens} in / {result.usage.outputTokens} out</span>
                              </span>
                              <strong>{formatCost(result.usage.estimatedCostUsd)} approx.</strong>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                  </div>
                </div>
              )}

              <form className="question-card" onSubmit={(event) => void onAsk(event)}>
                <label className="question-label" htmlFor="question">What would you like to know?</label>
                <textarea
                  id="question"
                  maxLength={2000}
                  onChange={(event) => setQueryDraft(event.target.value)}
                  placeholder="Ask a question about your documents..."
                  value={queryDraft}
                />
                <div className="question-controls">
                  <label>Retrieve top-K
                    <input min={1} max={30} onChange={(event) => setTopK(Number(event.target.value))} type="number" value={topK} />
                  </label>
                  <label>Rerank top-N
                    <input min={1} max={10} onChange={(event) => setTopN(Number(event.target.value))} type="number" value={topN} />
                  </label>
                  <span className="query-hint">Results are reranked before they reach the language model.</span>
                  <button className="primary-button" disabled={busy || !queryDraft.trim() || documents.length === 0} type="submit">
                    {busy ? <><span className="spinner light" /> Thinking</> : <>Ask question <span>↑</span></>}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </section>

      {isTextDialogOpen && (
        <div className="dialog-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busy) setIsTextDialogOpen(false);
        }}>
          <form className="text-dialog" onSubmit={(event) => void onTextSubmit(event)} role="dialog" aria-modal="true" aria-labelledby="text-dialog-title">
            <div className="dialog-heading">
              <div><p className="eyebrow">ADD A SOURCE</p><h2 id="text-dialog-title">Paste text</h2></div>
              <button className="dialog-close" disabled={busy} onClick={() => setIsTextDialogOpen(false)} type="button" aria-label="Close dialog">×</button>
            </div>
            <label className="field-label" htmlFor="source-name">Source name</label>
            <input id="source-name" maxLength={200} onChange={(event) => setFileNameDraft(event.target.value)} placeholder="e.g. Product handbook" value={fileNameDraft} />
            <label className="field-label" htmlFor="source-text">Document text</label>
            <textarea id="source-text" maxLength={2_500_000} onChange={(event) => setTextDraft(event.target.value)} placeholder="Paste or type the text you want to add..." required value={textDraft} />
            <p className="dialog-note">Text is chunked, embedded, and saved to your Pinecone index.</p>
            <div className="dialog-actions">
              <button className="secondary-button" disabled={busy} onClick={() => setIsTextDialogOpen(false)} type="button">Cancel</button>
              <button className="primary-button" disabled={busy || !textDraft.trim()} type="submit">
                {busy ? <><span className="spinner light" /> Adding source</> : 'Add to knowledge base'}
              </button>
            </div>
          </form>
        </div>
      )}

      {selectedSource && (
        <div className="source-inspection-overlay">
          <button
            aria-label="Close source inspection"
            className="source-panel-backdrop"
            onClick={() => setSelectedSource(null)}
            type="button"
          />
          <aside
            aria-labelledby="source-panel-title"
            aria-modal="true"
            className="source-inspection-panel"
            role="dialog"
          >
            <header className="source-panel-header">
              <div>
                <p className="eyebrow">CITATION [{selectedSource.citation}]</p>
                <h2 id="source-panel-title">Source inspection</h2>
              </div>
              <button
                aria-label="Close source inspection"
                className="dialog-close"
                onClick={() => setSelectedSource(null)}
                type="button"
              >
                ×
              </button>
            </header>

            <dl className="source-metadata">
              <div>
                <dt>Original document</dt>
                <dd>{selectedSource.fileName}</dd>
              </div>
              <div>
                <dt>Page number</dt>
                <dd>{selectedSource.pageNumber !== undefined
                  ? `Page ${selectedSource.pageNumber}`
                  : selectedSource.fileName.toLowerCase().endsWith('.pdf')
                    ? 'Not recorded for this indexed PDF'
                    : 'Not applicable to text sources'}</dd>
              </div>
              <div>
                <dt>Chunk index</dt>
                <dd>{selectedSource.chunkIndex + 1}</dd>
              </div>
            </dl>

            <section className="source-panel-section">
              <h3>Highlighted relevant passage</h3>
              {selectedSource.relevantPassage ? (
                <blockquote className="relevant-passage">
                  <mark>{selectedSource.relevantPassage}</mark>
                </blockquote>
              ) : (
                <p className="passage-unavailable">The reranker did not return a specific passage for this source.</p>
              )}
            </section>

            <section className="source-panel-section retrieved-chunk">
              <h3>Retrieved chunk <span>#{selectedSource.chunkIndex + 1}</span></h3>
              <p>{selectedSource.snippet}</p>
            </section>

            <div className="source-panel-footer">
              <span className="relevance-score">{Math.round(selectedSource.score * 100)}% relevance</span>
              <span>Retrieved and reranked for this answer</span>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
