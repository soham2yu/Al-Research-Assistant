'use client';

import React, { useState } from 'react';
import {
  CheckSquare,
  FileSearch,
  FileSpreadsheet,
  FileText,
  GitCompare,
  Image as ImageIcon,
  Loader2,
  Square,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { ResearchAPI } from '@/lib/api';
import { SourceItem, UploadedDocument } from '@/types/research';
import MarkdownRenderer from '@/components/research/MarkdownRenderer';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  documents: UploadedDocument[];
  selectedDocIds: string[];
  onToggleSelectDoc: (id: string) => void;
  onDocumentsChanged: () => void;
  activeThreadId: string | null;
}

export default function DocumentHubModal({
  isOpen,
  onClose,
  documents,
  selectedDocIds,
  onToggleSelectDoc,
  onDocumentsChanged,
  activeThreadId,
}: Props) {
  const [tab, setTab] = useState<'docs' | 'search' | 'compare' | 'youtube' | 'visual'>('docs');
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  // In-doc search
  const [docSearchQ, setDocSearchQ] = useState('');
  const [docSearchHits, setDocSearchHits] = useState<SourceItem[]>([]);
  const [searchingDocs, setSearchingDocs] = useState(false);

  // Compare
  const [compareFocus, setCompareFocus] = useState('Compare core claims, metrics, contradictions, and gaps.');
  const [compareResult, setCompareResult] = useState<{
    summary: string;
    agreements: string[];
    differences: string[];
    contradictions: string[];
    gaps: string[];
  } | null>(null);
  const [comparing, setComparing] = useState(false);

  // YouTube
  const [ytUrl, setYtUrl] = useState('');
  const [ytLoading, setYtLoading] = useState(false);
  const [ytSummary, setYtSummary] = useState('');

  // Visual search
  const [visQuestion, setVisQuestion] = useState('Extract all text and identify what is shown in this image.');
  const [visLoading, setVisLoading] = useState(false);
  const [visResult, setVisResult] = useState<{ analysis: string; search_query: string; related_sources: SourceItem[] } | null>(null);

  if (!isOpen) return null;

  const handleUpload = async (files: FileList | null) => {
    if (!files || !files.length) return;
    setUploading(true);
    setStatusMsg('');
    try {
      for (const f of Array.from(files)) {
        const created = await ResearchAPI.uploadDocument(f, activeThreadId);
        if (!selectedDocIds.includes(created.id)) onToggleSelectDoc(created.id);
      }
      setStatusMsg('Uploaded & indexed with page-level embeddings!');
      onDocumentsChanged();
    } catch (e) {
      setStatusMsg(`Upload error: ${e instanceof Error ? e.message : 'Failed'}`);
    } finally {
      setUploading(false);
    }
  };

  const handleDocSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docSearchQ.trim()) return;
    setSearchingDocs(true);
    try {
      const res = await ResearchAPI.searchDocuments(docSearchQ, selectedDocIds);
      setDocSearchHits(res.results);
    } finally {
      setSearchingDocs(false);
    }
  };

  const handleCompare = async () => {
    if (selectedDocIds.length < 2) {
      setStatusMsg('Select at least 2 documents above to compare.');
      return;
    }
    setComparing(true);
    setStatusMsg('');
    try {
      const res = await ResearchAPI.compareDocuments(selectedDocIds, compareFocus);
      setCompareResult(res);
    } catch (e) {
      setStatusMsg(`Compare error: ${e instanceof Error ? e.message : 'Failed'}`);
    } finally {
      setComparing(false);
    }
  };

  const handleYouTube = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytUrl.trim()) return;
    setYtLoading(true);
    setYtSummary('');
    try {
      const res = await ResearchAPI.summarizeYouTube(ytUrl);
      setYtSummary(res.summary);
    } catch (err) {
      setYtSummary(`Could not process YouTube URL: ${err instanceof Error ? err.message : 'Error'}`);
    } finally {
      setYtLoading(false);
    }
  };

  const handleVisualUpload = async (file: File | null) => {
    if (!file) return;
    setVisLoading(true);
    try {
      const res = await ResearchAPI.visualSearch(file, visQuestion);
      setVisResult(res);
    } catch (err) {
      setStatusMsg(`Visual search error: ${err instanceof Error ? err.message : 'Error'}`);
    } finally {
      setVisLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-3xl bg-white dark:bg-[#0b101d] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-blue-500" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Document, Media &amp; Visual Intelligence Hub
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                PDF, DOCX, TXT, CSV/Excel, PPTX, Image OCR, Multi-Doc RAG &amp; YouTube Summarizer
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation */}
        <div className="flex flex-wrap gap-1 px-6 py-2.5 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] text-xs">
          {[
            { id: 'docs', label: `Library (${documents.length})`, icon: FileText },
            { id: 'search', label: 'Search Inside Docs', icon: FileSearch },
            { id: 'compare', label: 'Compare Docs', icon: GitCompare },
            { id: 'youtube', label: 'YouTube Summarizer', icon: Video },
            { id: 'visual', label: 'Visual / OCR Search', icon: ImageIcon },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  tab === item.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 custom-scroll">
          {statusMsg && (
            <div className="px-4 py-2.5 rounded-xl bg-blue-500/10 border border-blue-500/30 text-xs text-blue-700 dark:text-blue-300">
              {statusMsg}
            </div>
          )}

          {tab === 'docs' && (
            <div className="space-y-4">
              <label className="flex flex-col items-center justify-center p-6 border-2 border-dashed border-slate-300 dark:border-white/20 rounded-2xl cursor-pointer hover:border-blue-500 transition-colors bg-slate-50 dark:bg-white/[0.02]">
                {uploading ? (
                  <Loader2 className="w-7 h-7 text-blue-500 animate-spin mb-2" />
                ) : (
                  <Upload className="w-7 h-7 text-blue-500 mb-2" />
                )}
                <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                  {uploading ? 'Parsing, extracting & indexing pages...' : 'Drop files or click to upload'}
                </span>
                <span className="text-xs text-slate-500 mt-1">
                  Supports PDF, DOCX, TXT, MD, CSV, XLSX, PPTX, PNG, JPG, WEBP (max 20 MB)
                </span>
                <input
                  type="file"
                  multiple
                  accept=".pdf,.docx,.txt,.md,.csv,.xlsx,.xls,.pptx,.ppt,.png,.jpg,.jpeg,.webp"
                  className="hidden"
                  onChange={(e) => handleUpload(e.target.files)}
                />
              </label>

              <div className="space-y-2.5">
                {documents.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">No uploaded documents yet.</p>
                ) : (
                  documents.map((doc) => {
                    const checked = selectedDocIds.includes(doc.id);
                    return (
                      <div
                        key={doc.id}
                        className={`p-4 rounded-2xl border transition-all ${
                          checked
                            ? 'border-blue-500 bg-blue-500/5'
                            : 'border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.02]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => onToggleSelectDoc(doc.id)}
                            className="flex items-start gap-3 text-left flex-1 min-w-0"
                          >
                            {checked ? (
                              <CheckSquare className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                  {doc.filename}
                                </span>
                                <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                                  {doc.file_type} · {doc.page_count} pages
                                </span>
                                {checked && (
                                  <span className="text-[10px] px-2 py-0.5 rounded bg-blue-500/20 text-blue-600 dark:text-blue-300 font-semibold">
                                    Active in RAG
                                  </span>
                                )}
                              </div>
                              {doc.summary && (
                                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                                  {doc.summary}
                                </p>
                              )}
                              {doc.extracted_info?.key_points && doc.extracted_info.key_points.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 mt-2">
                                  {doc.extracted_info.key_points.slice(0, 3).map((kp, idx) => (
                                    <span
                                      key={idx}
                                      className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                    >
                                      {kp.length > 65 ? kp.slice(0, 65) + '…' : kp}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await ResearchAPI.deleteDocument(doc.id);
                              onDocumentsChanged();
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10"
                            title="Delete document"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {tab === 'search' && (
            <div className="space-y-4">
              <form onSubmit={handleDocSearch} className="flex gap-2">
                <input
                  value={docSearchQ}
                  onChange={(e) => setDocSearchQ(e.target.value)}
                  placeholder="Search inside your uploaded documents (returns page-level matches)..."
                  className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  disabled={searchingDocs}
                  className="px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500 disabled:opacity-50"
                >
                  {searchingDocs ? 'Searching...' : 'Search Docs'}
                </button>
              </form>
              <div className="space-y-2.5">
                {docSearchHits.map((hit, i) => (
                  <div key={i} className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02]">
                    <div className="flex justify-between text-xs font-semibold text-blue-600 dark:text-blue-400 mb-1">
                      <span>{hit.title}</span>
                      <span>Score: {Math.round(hit.relevance_score * 100)}%</span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{hit.extracted_content}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'compare' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={compareFocus}
                  onChange={(e) => setCompareFocus(e.target.value)}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={handleCompare}
                  disabled={comparing || selectedDocIds.length < 2}
                  className="px-4 py-2.5 rounded-xl bg-purple-600 text-white text-xs font-semibold hover:bg-purple-500 disabled:opacity-50"
                >
                  {comparing ? 'Comparing...' : `Compare Selected (${selectedDocIds.length})`}
                </button>
              </div>
              {compareResult && (
                <div className="space-y-3 p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02]">
                  <MarkdownRenderer content={compareResult.summary} />
                  {compareResult.contradictions?.length > 0 && (
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs">
                      <div className="font-bold text-red-600 dark:text-red-300 mb-1">Contradictions Found</div>
                      {compareResult.contradictions.map((c, i) => <p key={i}>• {c}</p>)}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'youtube' && (
            <div className="space-y-4">
              <form onSubmit={handleYouTube} className="flex gap-2">
                <input
                  value={ytUrl}
                  onChange={(e) => setYtUrl(e.target.value)}
                  placeholder="Paste YouTube video URL (https://www.youtube.com/watch?v=...)"
                  className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 text-sm text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={ytLoading}
                  className="px-4 py-2.5 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-500 disabled:opacity-50"
                >
                  {ytLoading ? 'Summarizing...' : 'Summarize Video'}
                </button>
              </form>
              {ytSummary && (
                <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02]">
                  <MarkdownRenderer content={ytSummary} />
                </div>
              )}
            </div>
          )}

          {tab === 'visual' && (
            <div className="space-y-4">
              <input
                value={visQuestion}
                onChange={(e) => setVisQuestion(e.target.value)}
                placeholder="What would you like to understand or search from the image?"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 text-xs text-slate-900 dark:text-white"
              />
              <label className="flex flex-col items-center justify-center p-6 border-2 border-dashed border-slate-300 dark:border-white/20 rounded-2xl cursor-pointer hover:border-blue-500">
                {visLoading ? <Loader2 className="w-6 h-6 animate-spin text-blue-500" /> : <ImageIcon className="w-6 h-6 text-blue-500 mb-1" />}
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  {visLoading ? 'Running Vision + OCR + Web Search...' : 'Upload chart, screenshot, whiteboard, or photo'}
                </span>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp"
                  className="hidden"
                  onChange={(e) => handleVisualUpload(e.target.files?.[0] || null)}
                />
              </label>
              {visResult && (
                <div className="space-y-3 p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02]">
                  <MarkdownRenderer content={visResult.analysis} />
                  {visResult.related_sources?.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-1.5">
                      <div className="text-xs font-semibold text-blue-500">
                        Related Web Search ({visResult.search_query})
                      </div>
                      {visResult.related_sources.map((s) => (
                        <a
                          key={s.id}
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block text-xs text-slate-700 dark:text-slate-300 hover:text-blue-500 underline"
                        >
                          [{s.id}] {s.title} ({s.domain})
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
