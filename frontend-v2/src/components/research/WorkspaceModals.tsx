'use client';

import React, { useEffect, useState } from 'react';
import {
  Activity,
  BookmarkCheck,
  Brain,
  Download,
  FileDown,
  FolderPlus,
  KeyRound,
  Mail,
  Play,
  Presentation,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import { ResearchAPI } from '@/lib/api';
import {
  AdminOverview,
  AgentMemoryItem,
  ResearchCollection,
  SavedSearchItem,
  UserPreferences,
} from '@/types/research';
import MarkdownRenderer from '@/components/research/MarkdownRenderer';

export function SettingsModal({
  isOpen,
  onClose,
  prefs,
  onSavePrefs,
}: {
  isOpen: boolean;
  onClose: () => void;
  prefs: UserPreferences;
  onSavePrefs: (next: UserPreferences) => void;
}) {
  const [local, setLocal] = useState<UserPreferences>(prefs);
  const [favInput, setFavInput] = useState((prefs.favorite_sources || []).join(', '));
  const [memories, setMemories] = useState<AgentMemoryItem[]>([]);
  const [newMem, setNewMem] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    setLocal(prefs);
    setFavInput((prefs.favorite_sources || []).join(', '));
    if (isOpen) {
      ResearchAPI.listMemories().then((r) => setMemories(r.memories)).catch(() => {});
    }
  }, [isOpen, prefs]);

  if (!isOpen) return null;

  const save = async () => {
    setSaving(true);
    setMsg('');
    try {
      const favs = favInput.split(',').map((s) => s.trim()).filter(Boolean);
      const res = await ResearchAPI.updatePreferences({ ...local, favorite_sources: favs });
      onSavePrefs(res.preferences);
      setMsg('Preferences saved!');
    } catch {
      setMsg('Failed to save preferences');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[86vh] flex flex-col rounded-3xl bg-white dark:bg-[#0b101d] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-blue-500" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Personalization, Memory &amp; LLM Router</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10">
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 custom-scroll text-xs">
          {msg && <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">{msg}</div>}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">LLM Engine</span>
              <select
                value={local.provider}
                onChange={(e) => setLocal({ ...local, provider: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 text-slate-900 dark:text-white"
              >
                <option value="auto">Auto Router (Recommended)</option>
                <option value="gemini">Google AI Studio (Gemini)</option>
                <option value="ollama">Local Private (Ollama)</option>
                <option value="openai">OpenAI Compatible</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Response Tone</span>
              <select
                value={local.tone}
                onChange={(e) => setLocal({ ...local, tone: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 text-slate-900 dark:text-white"
              >
                <option value="analytical">Analytical &amp; Objective</option>
                <option value="academic">Academic / Formal</option>
                <option value="executive">Executive Crisp</option>
                <option value="friendly">Conversational &amp; Clear</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Preferred Length</span>
              <select
                value={local.response_length}
                onChange={(e) => setLocal({ ...local, response_length: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 text-slate-900 dark:text-white"
              >
                <option value="short">Short &amp; Direct</option>
                <option value="balanced">Balanced</option>
                <option value="comprehensive">Comprehensive Deep Dive</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Preferred Language</span>
              <input
                value={local.language}
                onChange={(e) => setLocal({ ...local, language: e.target.value })}
                placeholder="auto, en, hi, es, fr..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 text-slate-900 dark:text-white"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Favorite Trusted Domains (comma-separated)</span>
            <input
              value={favInput}
              onChange={(e) => setFavInput(e.target.value)}
              placeholder="arxiv.org, nature.com, docs.python.org"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 text-slate-900 dark:text-white"
            />
          </label>

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={local.memory_enabled}
              onChange={(e) => setLocal({ ...local, memory_enabled: e.target.checked })}
            />
            <span className="text-slate-700 dark:text-slate-200 font-medium">
              Enable persistent cross-session Research Memory
            </span>
          </label>

          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-500"
          >
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>

          {/* Persistent Memory Manager */}
          <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-2.5">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
              <Brain className="w-4 h-4 text-purple-500" /> Agent Memory Notes
            </div>
            <div className="flex gap-2">
              <input
                value={newMem}
                onChange={(e) => setNewMem(e.target.value)}
                placeholder="e.g., I am a Python/AI systems engineer focusing on benchmarks."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!newMem.trim()) return;
                  const created = await ResearchAPI.addMemory(newMem.trim());
                  setMemories([created, ...memories]);
                  setNewMem('');
                }}
                className="px-3 py-2 rounded-xl bg-purple-600 text-white font-semibold"
              >
                Add
              </button>
            </div>
            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              {memories.map((m) => (
                <div key={m.id} className="flex items-center justify-between p-2 rounded-lg bg-slate-100 dark:bg-white/5">
                  <span className="text-slate-700 dark:text-slate-200">{m.content}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await ResearchAPI.deleteMemory(m.id);
                      setMemories(memories.filter((x) => x.id !== m.id));
                    }}
                    className="text-slate-400 hover:text-red-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Privacy Controls */}
          <div className="pt-4 border-t border-slate-200 dark:border-white/10 flex items-center justify-between">
            <span className="text-slate-500">Data Privacy Control: Permanently wipe all saved threads, docs &amp; memory</span>
            <button
              type="button"
              onClick={async () => {
                if (confirm('Delete all your threads, documents, collections, and memories?')) {
                  await ResearchAPI.purgeMyData();
                  setMemories([]);
                  setMsg('All personal workspace data wiped.');
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-red-500/15 text-red-600 dark:text-red-300 font-semibold hover:bg-red-500/25"
            >
              Purge All My Data
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CollectionsWorkflowModal({
  isOpen,
  onClose,
  activeThreadId,
  activeThreadTitle,
  onSelectQuery,
}: {
  isOpen: boolean;
  onClose: () => void;
  activeThreadId: string | null;
  activeThreadTitle: string;
  onSelectQuery: (query: string) => void;
}) {
  const [collections, setCollections] = useState<ResearchCollection[]>([]);
  const [savedSearches, setSavedSearches] = useState<SavedSearchItem[]>([]);
  const [colName, setColName] = useState('');
  const [savQuery, setSavQuery] = useState('');
  const [runningId, setRunningId] = useState<string | null>(null);

  const reload = () => {
    ResearchAPI.listCollections().then((r) => setCollections(r.collections)).catch(() => {});
    ResearchAPI.listSavedSearches().then((r) => setSavedSearches(r.saved_searches)).catch(() => {});
  };

  useEffect(() => {
    if (isOpen) reload();
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-3xl max-h-[86vh] flex flex-col rounded-3xl bg-white dark:bg-[#0b101d] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2">
            <BookmarkCheck className="w-5 h-5 text-emerald-500" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Research Collections &amp; Automated Workflows</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10">
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-2 gap-6 custom-scroll text-xs">
          {/* Collections */}
          <div className="space-y-3">
            <h3 className="font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
              <FolderPlus className="w-4 h-4 text-blue-500" /> Research Collections
            </h3>
            <div className="flex gap-2">
              <input
                value={colName}
                onChange={(e) => setColName(e.target.value)}
                placeholder="New collection name..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!colName.trim()) return;
                  await ResearchAPI.createCollection(colName.trim(), 'Saved research items');
                  setColName('');
                  reload();
                }}
                className="px-3 py-2 rounded-xl bg-blue-600 text-white font-semibold"
              >
                Create
              </button>
            </div>
            <div className="space-y-2">
              {collections.map((c) => (
                <div key={c.id} className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="font-semibold text-slate-900 dark:text-white">{c.name}</span>
                    <div className="flex items-center gap-1.5">
                      {activeThreadId && (
                        <button
                          type="button"
                          onClick={async () => {
                            await ResearchAPI.addCollectionItem(c.id, 'thread', activeThreadTitle || 'Research Thread', activeThreadId);
                            reload();
                          }}
                          className="text-[10px] px-2 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-300"
                        >
                          + Save Current Thread
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await ResearchAPI.deleteCollection(c.id);
                          reload();
                        }}
                        className="text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500">{c.items.length} saved items</div>
                </div>
              ))}
            </div>
          </div>

          {/* Saved Searches / Automated Workflows */}
          <div className="space-y-3">
            <h3 className="font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
              <Play className="w-4 h-4 text-emerald-500" /> Saved Searches &amp; Workflows
            </h3>
            <div className="flex gap-2">
              <input
                value={savQuery}
                onChange={(e) => setSavQuery(e.target.value)}
                placeholder="Topic to monitor (e.g., Open-weight reasoning models)..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!savQuery.trim()) return;
                  await ResearchAPI.createSavedSearch(savQuery.trim());
                  setSavQuery('');
                  reload();
                }}
                className="px-3 py-2 rounded-xl bg-emerald-600 text-white font-semibold"
              >
                Save
              </button>
            </div>
            <div className="space-y-2">
              {savedSearches.map((s) => (
                <div key={s.id} className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] space-y-2">
                  <div className="flex justify-between items-start gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectQuery(s.query);
                        onClose();
                      }}
                      className="font-semibold text-left text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      {s.query}
                    </button>
                    <button
                      type="button"
                      disabled={runningId === s.id}
                      onClick={async () => {
                        setRunningId(s.id);
                        try {
                          await ResearchAPI.runSavedSearch(s.id);
                          reload();
                        } finally {
                          setRunningId(null);
                        }
                      }}
                      className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold shrink-0"
                    >
                      {runningId === s.id ? 'Running...' : 'Run Now'}
                    </button>
                  </div>
                  {s.last_summary && (
                    <div className="p-2 rounded-lg bg-white dark:bg-black/30 text-[11px] max-h-28 overflow-y-auto">
                      <MarkdownRenderer content={s.last_summary} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ExportApprovalModal({
  isOpen,
  onClose,
  threadId,
}: {
  isOpen: boolean;
  onClose: () => void;
  threadId: string | null;
}) {
  const [recipient, setRecipient] = useState('');
  const [approvalId, setApprovalId] = useState<string | null>(null);
  const [approvalStatus, setApprovalStatus] = useState('');
  const [slidesOutline, setSlidesOutline] = useState<{ deck_title: string; slides: { title: string; bullets: string[] }[] } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setApprovalId(null);
    setApprovalStatus('');
    setSlidesOutline(null);
  }, [threadId, isOpen]);

  if (!isOpen || !threadId) return null;

  const requestEmail = async () => {
    if (!recipient.trim()) return;
    setBusy(true);
    setApprovalStatus('');
    try {
      const req = await ResearchAPI.requestApproval({
        thread_id: threadId,
        action_type: 'email_report',
        description: `Send PDF research report to ${recipient.trim()}`,
        payload: { recipient: recipient.trim(), thread_id: threadId },
      });
      setApprovalId(req.approval_id);
      setApprovalStatus('Human Approval Required before sending external email:');
    } finally {
      setBusy(false);
    }
  };

  const confirmApproval = async (approved: boolean) => {
    if (!approvalId) return;
    setBusy(true);
    try {
      const res = await ResearchAPI.decideApproval(approvalId, approved);
      setApprovalStatus(res.result?.message || `Action ${res.status}.`);
      setApprovalId(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-[#0b101d] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2">
            <Download className="w-5 h-5 text-blue-500" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Export, Slides &amp; Email Report</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10">
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>

        <div className="p-6 space-y-5 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {(['pdf', 'docx', 'markdown', 'bibtex', 'apa', 'json'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => ResearchAPI.downloadThreadExport(threadId, fmt)}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 hover:border-blue-500 hover:bg-blue-500/10 font-semibold uppercase text-slate-800 dark:text-slate-100"
              >
                <FileDown className="w-4 h-4 text-blue-500" /> {fmt}
              </button>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  setBusy(true);
                  try {
                    const res = await ResearchAPI.generateSlides(threadId, false);
                    if (res) setSlidesOutline(res.outline);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-purple-600 text-white font-semibold"
              >
                <Presentation className="w-4 h-4" /> Preview Presentation Outline
              </button>
              <button
                type="button"
                onClick={() => ResearchAPI.generateSlides(threadId, true)}
                className="px-3 py-2.5 rounded-xl border border-purple-500/40 text-purple-600 dark:text-purple-300 font-semibold"
              >
                Download .PPTX
              </button>
            </div>
            {slidesOutline && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/5 max-h-40 overflow-y-auto space-y-2">
                <div className="font-bold text-slate-900 dark:text-white">{slidesOutline.deck_title}</div>
                {slidesOutline.slides.map((sl, i) => (
                  <div key={i}>
                    <div className="font-semibold text-blue-600 dark:text-blue-300">Slide {i + 1}: {sl.title}</div>
                    <ul className="list-disc pl-4 text-slate-600 dark:text-slate-300">
                      {sl.bullets.map((b, bi) => <li key={bi}>{b}</li>)}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Human-Approval Gated Email Report */}
          <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2.5">
            <div className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <Mail className="w-4 h-4 text-emerald-500" /> Email Report (Human-in-the-Loop Gate)
            </div>
            <div className="flex gap-2">
              <input
                type="email"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="recipient@company.com"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 text-slate-900 dark:text-white"
              />
              <button
                type="button"
                disabled={busy || !recipient.trim()}
                onClick={requestEmail}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-semibold disabled:opacity-50"
              >
                Prepare Email
              </button>
            </div>

            {approvalStatus && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                <p className="text-amber-800 dark:text-amber-200 font-medium">{approvalStatus}</p>
                {approvalId && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => confirmApproval(true)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                    >
                      Approve &amp; Send
                    </button>
                    <button
                      type="button"
                      onClick={() => confirmApproval(false)}
                      className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminDashboardModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [err, setErr] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  const [tavilyKey, setTavilyKey] = useState('');

  const load = () => {
    setErr('');
    ResearchAPI.getAdminOverview()
      .then(setData)
      .catch((e) => setErr(e instanceof Error ? e.message : 'Admin access required'));
  };

  useEffect(() => {
    if (isOpen) load();
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-3xl bg-white dark:bg-[#0b101d] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-500" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Admin Operations, Analytics &amp; Security</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10">
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scroll text-xs">
          {err && (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-300 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4" /> {err}
            </div>
          )}

          {data && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'Total Queries', value: data.metrics.total_requests },
                  { label: 'Tokens Consumed', value: data.metrics.total_tokens.toLocaleString() },
                  { label: 'Avg Latency', value: `${data.metrics.avg_latency_ms} ms` },
                  { label: 'Errors / Docs', value: `${data.metrics.error_count} err / ${data.metrics.documents_count} docs` },
                ].map((m) => (
                  <div key={m.label} className="p-3.5 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03]">
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">{m.label}</div>
                    <div className="text-lg font-bold text-slate-900 dark:text-white mt-1">{m.value}</div>
                  </div>
                ))}
              </div>

              {/* Secure API Key Status + Update */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 space-y-3">
                <div className="font-bold flex items-center gap-1.5 text-slate-800 dark:text-white">
                  <KeyRound className="w-4 h-4 text-amber-500" /> API Key Vault (Masked)
                </div>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(data.api_keys).map(([k, v]) => (
                    <span key={k} className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/5 font-mono text-[11px]">
                      {k}: <strong className={v.configured ? 'text-emerald-500' : 'text-slate-400'}>{v.preview}</strong>
                    </span>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <input
                    type="password"
                    value={geminiKey}
                    onChange={(e) => setGeminiKey(e.target.value)}
                    placeholder="Rotate Gemini Key..."
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40"
                  />
                  <input
                    type="password"
                    value={tavilyKey}
                    onChange={(e) => setTavilyKey(e.target.value)}
                    placeholder="Set Tavily Search Key..."
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await ResearchAPI.updateAdminKeys({
                        ...(geminiKey ? { gemini_api_key: geminiKey } : {}),
                        ...(tavilyKey ? { tavily_api_key: tavilyKey } : {}),
                      });
                      setGeminiKey('');
                      setTavilyKey('');
                      load();
                    }}
                    className="px-3 py-2 rounded-xl bg-blue-600 text-white font-semibold"
                  >
                    Update Keys Securely
                  </button>
                </div>
              </div>

              {/* RBAC Users */}
              <div className="space-y-2">
                <h3 className="font-bold text-slate-800 dark:text-white">User Management &amp; RBAC</h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
                  <table className="w-full text-left">
                    <thead className="bg-slate-100 dark:bg-white/5 text-[11px]">
                      <tr>
                        <th className="px-3 py-2">User</th>
                        <th className="px-3 py-2">Tokens Used</th>
                        <th className="px-3 py-2">Role</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.users.map((u) => (
                        <tr key={u.uid} className="border-t border-slate-100 dark:border-white/5">
                          <td className="px-3 py-2">{u.display_name || u.uid} ({u.email || 'local'})</td>
                          <td className="px-3 py-2 font-mono">{u.tokens_used.toLocaleString()}</td>
                          <td className="px-3 py-2">
                            <select
                              value={u.role}
                              onChange={async (e) => {
                                await ResearchAPI.updateUserRole(u.uid, e.target.value);
                                load();
                              }}
                              className="px-2 py-1 rounded bg-slate-100 dark:bg-white/10"
                            >
                              <option value="admin">admin</option>
                              <option value="researcher">researcher</option>
                              <option value="viewer">viewer</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Audit Logs */}
              <div className="space-y-2">
                <h3 className="font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-emerald-500" /> Recent Request &amp; Error Logs
                </h3>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {data.recent_logs.map((log) => (
                    <div key={log.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/5 flex justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium truncate text-slate-800 dark:text-slate-100">
                          {log.query_preview || log.endpoint}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {log.model_used} · {log.tokens} tok · {log.latency_ms}ms
                          {log.error_message && <span className="text-red-500 ml-2">{log.error_message}</span>}
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 h-fit rounded text-[10px] font-mono ${log.status_code < 400 ? 'bg-emerald-500/15 text-emerald-600' : 'bg-red-500/15 text-red-500'}`}>
                        {log.status_code}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
