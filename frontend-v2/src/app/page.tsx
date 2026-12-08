'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Filter,
  FolderKanban,
  Globe,
  History,
  Loader2,
  Mic,
  MicOff,
  Moon,
  Orbit,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Sliders,
  Sparkles,
  Square,
  Sun,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import AuthModal from '@/components/AuthModal';
import LandingShowcase from '@/components/LandingShowcase';
import MarkdownRenderer from '@/components/research/MarkdownRenderer';
import EpistemicPanel from '@/components/research/EpistemicPanel';
import DocumentHubModal from '@/components/research/DocumentHubModal';
import ResearchMeetRoom from '@/components/research/ResearchMeetRoom';
import {
  AdminDashboardModal,
  CollectionsWorkflowModal,
  ExportApprovalModal,
  SettingsModal,
} from '@/components/research/WorkspaceModals';
import { BACKEND_URL, ResearchAPI, streamResearchQuery } from '@/lib/api';
import {
  AgentStepTrace,
  AnswerStyle,
  ResearchMessage,
  ResearchMode,
  ResearchThreadSummary,
  SearchFilters,
  SourceItem,
  UploadedDocument,
  UserPreferences,
} from '@/types/research';

const OrbScene = dynamic(() => import('@/components/ParticleOrb/OrbScene'), { ssr: false });

interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const DEFAULT_PREFS: UserPreferences = {
  tone: 'analytical',
  response_length: 'balanced',
  language: 'auto',
  favorite_sources: ['arxiv.org', 'wikipedia.org'],
  default_mode: 'standard',
  provider: 'auto',
  memory_enabled: true,
  theme: 'dark',
};

const DEFAULT_FILTERS: SearchFilters = {
  date_range: 'any',
  source_type: 'all',
  domains: [],
  language: 'auto',
  min_credibility: 0,
};

const RESEARCH_MODES: { value: ResearchMode; label: string }[] = [
  { value: 'standard', label: 'Standard Search' },
  { value: 'deep_research', label: 'Deep Research' },
  { value: 'literature_review', label: 'Literature Review' },
  { value: 'market_research', label: 'Market Research' },
  { value: 'competitor_analysis', label: 'Competitor Analysis' },
  { value: 'swot', label: 'SWOT Analysis' },
  { value: 'pros_cons', label: 'Pros & Cons' },
  { value: 'timeline', label: 'Timeline' },
  { value: 'trend_analysis', label: 'Trend Analysis' },
  { value: 'website_compare', label: 'Compare Websites' },
];

const ANSWER_STYLES: { value: AnswerStyle; label: string }[] = [
  { value: 'balanced', label: 'Balanced' },
  { value: 'short', label: 'Short' },
  { value: 'detailed', label: 'Detailed' },
  { value: 'bullets', label: 'Bullet Points' },
  { value: 'step_by_step', label: 'Step-by-Step' },
  { value: 'summary', label: 'Summary' },
  { value: 'compare', label: 'Compare' },
  { value: 'table', label: 'Table' },
  { value: 'code', label: 'Code' },
  { value: 'math', label: 'Math / LaTeX' },
  { value: 'simplify', label: 'Simplify' },
  { value: 'eli5', label: 'ELI5' },
];

const STARTER_PROMPTS: { tag: string; title: string; query: string; mode: ResearchMode; style: AnswerStyle }[] = [
  {
    tag: 'DEEP RESEARCH',
    title: 'Solid-State vs LFP EV Adoption by 2028',
    query: 'Compare solid-state batteries vs lithium-iron-phosphate (LFP) EV adoption by 2028',
    mode: 'deep_research',
    style: 'compare',
  },
  {
    tag: 'ARXIV + OPENALEX',
    title: 'Test-Time Compute Scaling in Reasoning LLMs',
    query: 'Recent breakthroughs in test-time compute scaling and reasoning LLMs site:arxiv.org',
    mode: 'literature_review',
    style: 'detailed',
  },
  {
    tag: 'SWOT MATRIX',
    title: 'AI Coding Agents Competitive Moat Analysis',
    query: 'AI coding agents developer tools market landscape and competitive moat SWOT analysis',
    mode: 'swot',
    style: 'table',
  },
  {
    tag: 'MATH + CODE',
    title: 'Reciprocal Rank Fusion vs Cosine Similarity',
    query: 'Explain Reciprocal Rank Fusion (RRF) vs Cosine Similarity mathematically with Python code',
    mode: 'standard',
    style: 'math',
  },
];

const QUICK_OPERATORS = ['site:arxiv.org', 'filetype:pdf', 'after:2025', '"exact match"'];

export default function ResearchObservatoryPage() {
  const { user, loading: authLoading, logout } = useAuth();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');

  // Theme & Architectural Layout State
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [showOrbPod, setShowOrbPod] = useState(true);
  const [workspaceView, setWorkspaceView] = useState<'solo' | 'room'>('solo');
  const [initialRoomId, setInitialRoomId] = useState<string | null>(null);

  // Research Threads & Messages
  const [threads, setThreads] = useState<ResearchThreadSummary[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ResearchMessage[]>([]);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  // Composer & Controls
  const [queryInput, setQueryInput] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [researchMode, setResearchMode] = useState<ResearchMode>('standard');
  const [answerStyle, setAnswerStyle] = useState<AnswerStyle>('balanced');
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_FILTERS);
  const [domainFilterText, setDomainFilterText] = useState('');
  const [compareUrlsText, setCompareUrlsText] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [providerOverride, setProviderOverride] = useState<string>('auto');

  // Streaming Progress
  const [isSearching, setIsSearching] = useState(false);
  const [liveTrace, setLiveTrace] = useState<AgentStepTrace[]>([]);
  const [liveSources, setLiveSources] = useState<SourceItem[]>([]);
  const [liveAnswer, setLiveAnswer] = useState('');
  const [highlightedSourceId, setHighlightedSourceId] = useState<number | null>(null);
  const [inspectedMsgId, setInspectedMsgId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Voice & TTS
  const [isVoiceListening, setIsVoiceListening] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const speechRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Documents, Prefs, Modals
  const [documents, setDocuments] = useState<UploadedDocument[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFS);
  const [openModal, setOpenModal] = useState<null | 'docs' | 'collections' | 'settings' | 'admin' | 'export'>(null);
  const [toastMsg, setToastMsg] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const flashToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3000);
  };

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme]);

  const loadThreads = useCallback(async () => {
    try {
      const res = await ResearchAPI.listThreads(historySearch, bookmarkedOnly);
      setThreads(res.threads);
    } catch {
      // Backend warming up
    }
  }, [historySearch, bookmarkedOnly]);

  const loadDocuments = useCallback(async () => {
    try {
      const res = await ResearchAPI.listDocuments();
      setDocuments(res.documents);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setThreads([]);
      setDocuments([]);
      return;
    }
    loadThreads();
    loadDocuments();
    ResearchAPI.getMe()
      .then((me) => {
        setPrefs(me.preferences);
        if (me.preferences.theme) setTheme(me.preferences.theme);
        if (me.preferences.provider) setProviderOverride(me.preferences.provider);
      })
      .catch(() => {});
  }, [loadThreads, loadDocuments, user]);

  useEffect(() => {
    if (!user || queryInput.trim().length < 2 || isSearching) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      ResearchAPI.suggest(queryInput)
        .then((res) => setSuggestions(res.suggestions || []))
        .catch(() => {});
    }, 280);
    return () => clearTimeout(timer);
  }, [queryInput, isSearching, user]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.innerWidth < 1024) setInspectorOpen(false);
    const params = new URLSearchParams(window.location.search);
    const qParam = params.get('q');
    const roomParam = params.get('room');
    if (roomParam) {
      setInitialRoomId(roomParam);
      setWorkspaceView('room');
    } else if (qParam) {
      setQueryInput(qParam);
    }
  }, []);

  useEffect(() => {
    if (user && showAuthModal) {
      setShowAuthModal(false);
      flashToast(`Signed in as ${user.displayName || user.email}`);
    }
  }, [user, showAuthModal]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, liveAnswer]);

  const openThread = async (threadId: string) => {
    abortRef.current?.abort();
    setIsSearching(false);
    setWorkspaceView('solo');
    try {
      const res = await ResearchAPI.getThread(threadId);
      setActiveThreadId(res.thread.id);
      setMessages(res.messages);
      setInspectedMsgId(null);
      setHighlightedSourceId(null);
      setLiveAnswer('');
      setLiveTrace([]);
      setLiveSources([]);
      setHistoryOpen(false);
    } catch {
      flashToast('Could not load conversation');
    }
  };

  const startNewSearch = () => {
    abortRef.current?.abort();
    setWorkspaceView('solo');
    setActiveThreadId(null);
    setMessages([]);
    setInspectedMsgId(null);
    setHighlightedSourceId(null);
    setLiveAnswer('');
    setLiveTrace([]);
    setLiveSources([]);
    setIsSearching(false);
    setQueryInput('');
    setHistoryOpen(false);
  };

  const executeResearch = async (
    customQuery?: string,
    overrideMode?: ResearchMode,
    overrideStyle?: AnswerStyle
  ) => {
    const q = (customQuery ?? queryInput).trim();
    if (!q || isSearching) return;

    const modeToUse = overrideMode ?? researchMode;
    const styleToUse = overrideStyle ?? answerStyle;
    const domains = domainFilterText.split(',').map((s) => s.trim()).filter(Boolean);
    const compareUrls = compareUrlsText.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);

    setShowSuggestions(false);
    setIsSearching(true);
    setLiveTrace([]);
    setLiveSources([]);
    setLiveAnswer('');
    setInspectedMsgId(null);
    if (!customQuery) setQueryInput('');

    const optimisticUserMsg: ResearchMessage = {
      id: `tmp_u_${Date.now()}`,
      thread_id: activeThreadId || 'pending',
      role: 'user',
      content: q,
      citations: [],
      agent_trace: [],
      related_questions: [],
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);

    const controller = new AbortController();
    abortRef.current = controller;

    let currentThreadId = activeThreadId;
    let streamedText = '';
    let streamedSources: SourceItem[] = [];

    try {
      await streamResearchQuery(
        {
          query: q,
          thread_id: activeThreadId,
          research_mode: modeToUse,
          answer_style: styleToUse,
          filters: { ...filters, domains },
          document_ids: selectedDocIds,
          provider_override: providerOverride,
          urls_to_compare: compareUrls,
          language: prefs.language,
        },
        {
          onMeta: (m) => {
            currentThreadId = m.thread_id;
            setActiveThreadId(m.thread_id);
          },
          onTrace: (t) => setLiveTrace((prev) => [...prev, t]),
          onSources: (srcs) => {
            streamedSources = srcs;
            setLiveSources(srcs);
          },
          onToken: (tok) => {
            streamedText += tok;
            setLiveAnswer(streamedText);
          },
          onComplete: (comp) => {
            const assistantMsg: ResearchMessage = {
              id: comp.message_id,
              thread_id: comp.thread_id,
              role: 'assistant',
              content: streamedText,
              citations: streamedSources,
              epistemic: comp.epistemic,
              knowledge_graph: comp.knowledge_graph,
              chart_data: comp.chart_data,
              related_questions: comp.related_questions,
              agent_trace: comp.trace,
              model_used: comp.model_used,
              tokens_used: comp.tokens_used,
            };
            setMessages((prev) => [...prev, assistantMsg]);
            setLiveAnswer('');
            setLiveTrace([]);
            loadThreads();
          },
        },
        controller.signal
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        flashToast(`Research error: ${(err as Error).message}`);
      }
      if (currentThreadId) setActiveThreadId(currentThreadId);
    } finally {
      setIsSearching(false);
    }
  };

  const toggleVoiceSearch = () => {
    if (isVoiceListening) {
      speechRecRef.current?.stop();
      setIsVoiceListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      flashToast('Voice input requires Chrome or Edge Web Speech support.');
      return;
    }
    const rec = new SpeechRec();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = prefs.language && prefs.language !== 'auto' ? prefs.language : 'en-US';
    rec.onresult = (event) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      setQueryInput(transcript);
    };
    rec.onend = () => setIsVoiceListening(false);
    rec.onerror = () => setIsVoiceListening(false);
    speechRecRef.current = rec;
    setIsVoiceListening(true);
    rec.start();
  };

  const speakAnswer = async (msg: ResearchMessage) => {
    if (speakingMsgId === msg.id) {
      audioRef.current?.pause();
      window.speechSynthesis?.cancel();
      setSpeakingMsgId(null);
      return;
    }
    const cleanText = msg.content.replace(/\[\d+(?:,\s*p\.\d+)?\]/g, '').replace(/[#*`]/g, '').slice(0, 900);
    setSpeakingMsgId(msg.id);

    const speakFallbackBrowser = () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(cleanText);
        utter.onend = () => setSpeakingMsgId(null);
        utter.onerror = () => setSpeakingMsgId(null);
        window.speechSynthesis.speak(utter);
      } else {
        setSpeakingMsgId(null);
      }
    };

    try {
      const url = `${BACKEND_URL}/api/tts/?text=${encodeURIComponent(cleanText)}`;
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => setSpeakingMsgId(null);
      audio.onerror = speakFallbackBrowser;
      await audio.play();
    } catch {
      speakFallbackBrowser();
    }
  };

  const latestAssistant = useMemo(() => {
    if (inspectedMsgId) {
      const found = messages.find((m) => m.id === inspectedMsgId && m.role === 'assistant');
      if (found) return found;
    }
    return [...messages].reverse().find((m) => m.role === 'assistant');
  }, [messages, inspectedMsgId]);

  const inspectorSources = isSearching && liveSources.length ? liveSources : latestAssistant?.citations || [];
  const activeThreadTitle = threads.find((t) => t.id === activeThreadId)?.title || messages[0]?.content || 'Observatory';

  // AI orb state: 0 idle, 1 voice, 2 searching/thinking, 3 speaking
  const orbState = isVoiceListening ? 1 : isSearching ? 2 : speakingMsgId ? 3 : 0;
  const orbStatusLabel =
    orbState === 1 ? 'VOICE CAPTURE' : orbState === 2 ? 'AGENT RESEARCHING' : orbState === 3 ? 'VOCALIZING' : 'NEURAL STANDBY';

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#030308] text-white flex flex-col items-center justify-center gap-4">
        <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-600 via-indigo-600 to-cyan-500 flex items-center justify-center animate-pulse shadow-lg shadow-violet-600/30">
          <Orbit className="w-5 h-5 text-white" />
        </div>
        <span className="text-xs font-mono uppercase tracking-widest text-white/50">
          Initializing Al-Research-Assistant...
        </span>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LandingShowcase
          onOpenAuth={(mode) => {
            setAuthMode(mode);
            setShowAuthModal(true);
          }}
        />
        {showAuthModal && (
          <AuthModal defaultMode={authMode} onCancel={() => setShowAuthModal(false)} />
        )}
      </>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-100 text-slate-900 dark:bg-[#030308] dark:text-slate-100">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold shadow-xl">
          {toastMsg}
        </div>
      )}

      {/* ARCHITECTURAL FLOATING TOP COMMAND BAR */}
      <header className="shrink-0 px-4 sm:px-7 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#060710]/95 backdrop-blur-xl flex flex-wrap items-center justify-between gap-3 z-30">
        {/* Left: Brand & Status */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={startNewSearch}
            className="flex items-center gap-2.5 text-left group"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600 via-indigo-600 to-cyan-500 flex items-center justify-center text-white shadow-md shadow-violet-600/20">
              <Orbit className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight flex items-center gap-2">
                <span>Al-Research-Assistant</span>
                <span className="hidden sm:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-600 dark:text-violet-300">
                  RESEARCH OS
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-[180px] sm:max-w-[260px]">
                {workspaceView === 'room' ? 'COLLABORATIVE MEET ROOM' : activeThreadTitle}
              </div>
            </div>
          </button>
        </div>

        {/* Center: Distinct Workspace Stage Pills */}
        <nav className="flex items-center gap-1.5 p-1 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100/80 dark:bg-white/[0.03] text-xs">
          <button
            type="button"
            onClick={() => setWorkspaceView('solo')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-semibold transition-all ${
              workspaceView === 'solo'
                ? 'bg-white dark:bg-white text-black shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Observatory</span>
          </button>

          <button
            type="button"
            onClick={() => setWorkspaceView('room')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-semibold transition-all ${
              workspaceView === 'room'
                ? 'bg-gradient-to-r from-violet-600 to-cyan-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Meet Room</span>
          </button>

          <button
            type="button"
            onClick={() => setOpenModal('docs')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-medium text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10 transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-sky-500" />
            <span className="hidden sm:inline">Vault</span>
            <span className="text-[10px] font-mono px-1.5 rounded bg-sky-500/15 text-sky-600 dark:text-sky-300">
              {selectedDocIds.length}/{documents.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setOpenModal('collections')}
            className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-medium text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10 transition-colors"
          >
            <FolderKanban className="w-3.5 h-3.5 text-emerald-500" />
            <span>Workflows</span>
          </button>
        </nav>

        {/* Right: History Drawer + Engine + Utilities */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
              historyOpen
                ? 'border-blue-500 bg-blue-500/15 text-blue-600 dark:text-blue-300'
                : 'border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/10'
            }`}
            title="Research History Drawer"
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">History</span>
            <span className="text-[10px] font-mono opacity-75">({threads.length})</span>
          </button>

          {workspaceView === 'solo' && activeThreadId && (
            <button
              type="button"
              onClick={() => setOpenModal('export')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Export</span>
            </button>
          )}

          <select
            value={providerOverride}
            onChange={(e) => setProviderOverride(e.target.value)}
            className="hidden xl:block px-2 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d1426] text-slate-900 dark:text-slate-100 text-[11px] font-medium"
            title="LLM Engine"
          >
            <option value="auto">Engine: Auto</option>
            <option value="gemini">Gemini API</option>
            <option value="ollama">Ollama (Local)</option>
            <option value="openai">OpenAI</option>
          </select>

          <button
            type="button"
            onClick={() => setOpenModal('settings')}
            className="p-2 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/10"
            title="Preferences & Memory"
          >
            <Sliders className="w-4 h-4 text-purple-500" />
          </button>

          <button
            type="button"
            onClick={() => setOpenModal('admin')}
            className="hidden sm:inline-flex p-2 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/10"
            title="Admin & Security Console"
          >
            <ShieldCheck className="w-4 h-4 text-amber-500" />
          </button>

          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            className="p-2 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/10"
            title="Toggle Dark / Light Mode"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
          </button>

          {workspaceView === 'solo' && messages.length > 0 && (
            <button
              type="button"
              onClick={() => setInspectorOpen((v) => !v)}
              className="p-2 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/10"
              title="Toggle Evidence & Neural Core Panel"
            >
              {inspectorOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={logout}
            title={`Signed in as ${user.displayName || user.email} (click to sign out)`}
            className="w-8 h-8 rounded-xl bg-gradient-to-br from-violet-600 to-cyan-600 text-white text-xs font-bold flex items-center justify-center shrink-0"
          >
            {(user.displayName || user.email || 'U')[0].toUpperCase()}
          </button>
        </div>
      </header>

      {/* SLIDE-OVER HISTORY & ARCHIVE VAULT DRAWER */}
      {historyOpen && (
        <div className="fixed inset-0 z-40 flex">
          <div
            onClick={() => setHistoryOpen(false)}
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
          />
          <aside className="relative z-50 w-80 max-w-[85vw] h-full bg-white dark:bg-[#080d1c] border-r border-slate-200 dark:border-white/10 shadow-2xl flex flex-col">
            <div className="p-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Research History Vault
              </span>
              <button type="button" onClick={() => setHistoryOpen(false)} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 space-y-2 border-b border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={startNewSearch}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
              >
                <Plus className="w-4 h-4" /> New Research Thread
              </button>
              <div className="flex gap-1.5">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Filter threads..."
                    className="w-full pl-8 pr-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 text-xs outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setBookmarkedOnly((v) => !v)}
                  title="Bookmarked only"
                  className={`p-1.5 rounded-lg border ${
                    bookmarkedOnly
                      ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                      : 'border-slate-200 dark:border-white/10 text-slate-500'
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1 custom-scroll">
              {threads.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-8">No saved threads yet</p>
              ) : (
                threads.map((t) => {
                  const active = activeThreadId === t.id;
                  return (
                    <div
                      key={t.id}
                      className={`group rounded-xl p-2.5 text-xs flex items-center justify-between gap-1 ${
                        active
                          ? 'bg-blue-500/15 text-blue-700 dark:text-blue-200 border border-blue-500/30'
                          : 'hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {renamingId === t.id ? (
                        <input
                          autoFocus
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          onKeyDown={async (e) => {
                            if (e.key === 'Enter') {
                              try {
                                await ResearchAPI.updateThread(t.id, { title: renameText });
                                setRenamingId(null);
                                loadThreads();
                              } catch {
                                flashToast('Rename failed');
                              }
                            }
                          }}
                          onBlur={() => setRenamingId(null)}
                          className="flex-1 px-2 py-0.5 rounded bg-white dark:bg-black text-xs border border-blue-500"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => openThread(t.id)}
                          className="flex-1 text-left truncate font-medium flex items-center gap-1.5"
                        >
                          {t.pinned && <Pin className="w-3 h-3 text-amber-500 shrink-0" />}
                          <span className="truncate">{t.title}</span>
                        </button>
                      )}
                      <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          title="Pin"
                          onClick={async () => {
                            try {
                              await ResearchAPI.updateThread(t.id, { pinned: !t.pinned });
                              loadThreads();
                            } catch {
                              flashToast('Pin failed');
                            }
                          }}
                          className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/10"
                        >
                          <Pin className={`w-3 h-3 ${t.pinned ? 'text-amber-500' : ''}`} />
                        </button>
                        <button
                          type="button"
                          title="Rename"
                          onClick={() => {
                            setRenamingId(t.id);
                            setRenameText(t.title);
                          }}
                          className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/10"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title="Share link"
                          onClick={async () => {
                            try {
                              const updated = await ResearchAPI.updateThread(t.id, { create_share_link: true });
                              if (updated.shared_slug) {
                                navigator.clipboard.writeText(`${window.location.origin}/shared/${updated.shared_slug}`);
                                flashToast('Share link copied!');
                              }
                            } catch {
                              flashToast('Share failed');
                            }
                          }}
                          className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/10"
                        >
                          <Share2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title="Delete"
                          onClick={async () => {
                            try {
                              await ResearchAPI.deleteThread(t.id);
                              if (activeThreadId === t.id) startNewSearch();
                              loadThreads();
                            } catch {
                              flashToast('Delete failed');
                            }
                          }}
                          className="p-1 rounded hover:text-red-500"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}

      {/* MAIN WORKSPACE BODY */}
      {workspaceView === 'room' ? (
        <ResearchMeetRoom
          initialRoomId={initialRoomId}
          defaultDisplayName={user?.displayName || user?.email?.split('@')[0] || 'Researcher'}
          selectedDocIds={selectedDocIds}
          onCloseRoomView={() => setWorkspaceView('solo')}
        />
      ) : messages.length === 0 && !isSearching ? (
        /* AUTHENTICATED OBSERVATORY HOME (SPACIOUS SPLIT STAGE WITH OBISIDIAN ORB CHAMBER) */
        <main className="flex-1 overflow-y-auto px-6 sm:px-10 py-10 custom-scroll">
          <div className="max-w-7xl mx-auto min-h-full grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            {/* RIGHT ON DESKTOP, TOP ON MOBILE: FRAMED 3D NEURAL ORB CHAMBER */}
            <section className="lg:col-span-5 lg:order-2 h-72 sm:h-88 lg:h-[520px] rounded-3xl border border-slate-300/60 dark:border-white/[0.1] bg-[#030308] relative overflow-hidden shadow-2xl">
              {/* Cosmic Radial Accent */}
              <div
                className="absolute inset-0 opacity-35 pointer-events-none"
                style={{
                  backgroundImage:
                    'radial-gradient(circle at 50% 50%, rgba(124,58,237,0.22), transparent 65%), radial-gradient(circle at 60% 45%, rgba(56,189,248,0.14), transparent 55%)',
                }}
              />

              {/* Dedicated Full-Height 3D Canvas — Zero Text Blending Collision */}
              <div className="absolute inset-0">
                <OrbScene audioAmplitude={isVoiceListening ? 0.65 : 0.16} aiState={orbState} />
              </div>

              {/* Clean Edge HUD Badges (Never Overlapping Center Orb) */}
              <div className="absolute top-3.5 left-3.5 right-3.5 flex items-center justify-between pointer-events-none text-[10px] font-mono">
                <span className="px-2.5 py-1 rounded-full bg-black/75 border border-violet-500/30 text-violet-200 flex items-center gap-1.5">
                  <span className={`w-1.5 h-1.5 rounded-full ${orbState === 1 ? 'bg-red-400 animate-ping' : 'bg-cyan-400 animate-pulse'}`} />
                  {orbStatusLabel}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-black/75 border border-white/10 text-slate-300">
                  22K NEURAL FIELD
                </span>
              </div>

              <div className="absolute bottom-3.5 left-3.5 right-3.5 flex flex-wrap items-center justify-between gap-2 pointer-events-none text-[10px] font-mono text-slate-400">
                <span className="px-2.5 py-1 rounded-full bg-black/75 border border-white/10">BM25 + VECTOR HYBRID</span>
                <span className="px-2.5 py-1 rounded-full bg-black/75 border border-white/10">CONFLICT &amp; FACT AUDIT</span>
              </div>
            </section>

            {/* LEFT ON DESKTOP: RAZOR-SHARP EDITORIAL COMMAND CONSOLE */}
            <section className="lg:col-span-7 lg:order-1 space-y-6">
              <div className="space-y-3">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-violet-600/10 border border-violet-500/25 text-violet-600 dark:text-violet-300 text-[11px] font-mono font-semibold uppercase tracking-wider">
                  <Sparkles className="w-3.5 h-3.5" /> Welcome back, {user.displayName || user.email?.split('@')[0] || 'Researcher'}
                </div>
                <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-slate-900 dark:text-white leading-[1.08]">
                  Investigate Deeper.
                  <span className="block text-transparent bg-clip-text bg-gradient-to-r from-violet-400 via-indigo-400 to-cyan-400">
                    Expose Every Contradiction.
                  </span>
                </h1>
                <p className="text-sm sm:text-base text-slate-600 dark:text-white/55 max-w-2xl leading-relaxed">
                  Multi-step web &amp; arXiv research, page-cited document RAG, live YouTube &amp; OCR intelligence, and team Meet Rooms — verified line by line against primary sources.
                </p>
              </div>

              {/* Command Composer */}
              {renderSearchComposer(true)}

              {/* Clickable Search Operator Chips */}
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="font-mono text-slate-500 dark:text-white/40 mr-1">Operators:</span>
                {QUICK_OPERATORS.map((op) => (
                  <button
                    key={op}
                    type="button"
                    onClick={() => setQueryInput((prev) => (prev ? `${prev} ${op}` : `${op} `))}
                    className="px-2.5 py-1 rounded-lg font-mono bg-white dark:bg-[#090b14] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-violet-500"
                  >
                    {op}
                  </button>
                ))}
              </div>

              {/* 2x2 Architectural Mission Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                {STARTER_PROMPTS.map((sp) => (
                  <button
                    key={sp.title}
                    type="button"
                    onClick={() => executeResearch(sp.query, sp.mode, sp.style)}
                    className="text-left p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090b14] hover:border-violet-500/60 shadow-sm transition-all group"
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono font-bold text-violet-600 dark:text-violet-400 mb-1.5">
                      <span>{sp.tag}</span>
                      <span className="text-slate-400">{sp.style.toUpperCase()}</span>
                    </div>
                    <div className="text-xs sm:text-sm font-medium text-slate-900 dark:text-white group-hover:text-violet-600 dark:group-hover:text-cyan-300">
                      {sp.title}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          </div>
        </main>
      ) : (
        /* ACTIVE RESEARCH WORKSPACE (SPACIOUS READING STREAM + RIGHT NEURAL POD & EPISTEMIC INSPECTOR) */
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* CENTER READING STREAM — SPACIOUS MATTE OBSIDIAN SURFACE, ZERO ORB OVERLAY */}
          <div className="flex-1 flex flex-col min-w-0 h-full bg-slate-50 dark:bg-[#030308]">
            <div className="flex-1 overflow-y-auto px-5 sm:px-10 py-8 space-y-6 custom-scroll">
              <div className="max-w-4xl mx-auto space-y-6">
                {messages.map((msg, idx) => (
                  <div key={msg.id} className="space-y-3">
                    {msg.role === 'user' ? (
                      <div className="flex justify-end">
                        <div className="max-w-[85%] px-5 py-3.5 rounded-2xl rounded-br-sm bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-sm font-medium shadow-md shadow-violet-600/20">
                          {msg.content}
                        </div>
                      </div>
                    ) : (
                      <div className="p-6 sm:p-8 rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#090b14] shadow-sm space-y-5">
                        {msg.citations?.length > 0 && (
                          <div className="flex gap-2 overflow-x-auto pb-1 custom-scroll">
                            {msg.citations.slice(0, 5).map((src) => (
                              <button
                                key={src.id}
                                type="button"
                                onClick={() => {
                                  setInspectedMsgId(msg.id);
                                  setHighlightedSourceId(src.id);
                                  setInspectorOpen(true);
                                }}
                                className="shrink-0 w-44 p-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070b17] hover:border-blue-500 text-left transition-colors"
                              >
                                <div className="flex items-center justify-between text-[10px] text-slate-500 mb-0.5">
                                  <span className="font-bold text-blue-600 dark:text-sky-400">
                                    [{src.id}] {src.domain}
                                  </span>
                                  {!src.url.startsWith('#') && <ExternalLink className="w-2.5 h-2.5" />}
                                </div>
                                <div className="text-[11px] font-medium text-slate-800 dark:text-slate-200 truncate">
                                  {src.title}
                                </div>
                              </button>
                            ))}
                          </div>
                        )}

                        <MarkdownRenderer
                          content={msg.content}
                          citations={msg.citations}
                          onCitationClick={(id) => {
                            setInspectedMsgId(msg.id);
                            setHighlightedSourceId(id);
                            setInspectorOpen(true);
                          }}
                        />

                        <div className="pt-3 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-1">
                            {(['short', 'detailed', 'bullets', 'simplify', 'eli5', 'table'] as AnswerStyle[]).map((st) => (
                              <button
                                key={st}
                                type="button"
                                disabled={isSearching}
                                onClick={() => {
                                  const prevUser = [...messages.slice(0, idx)].reverse().find((m) => m.role === 'user');
                                  if (prevUser) executeResearch(prevUser.content, researchMode, st);
                                }}
                                className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-blue-500/15 hover:text-blue-600 dark:hover:text-sky-300 text-[10px] font-medium capitalize"
                              >
                                {st}
                              </button>
                            ))}
                          </div>

                          <div className="flex items-center gap-1 text-slate-500">
                            <button
                              type="button"
                              title="Regenerate"
                              onClick={() => {
                                const prevUser = [...messages.slice(0, idx)].reverse().find((m) => m.role === 'user');
                                if (prevUser) executeResearch(prevUser.content);
                              }}
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Copy"
                              onClick={() => {
                                navigator.clipboard.writeText(msg.content);
                                setCopiedId(msg.id);
                                setTimeout(() => setCopiedId(null), 1500);
                              }}
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10"
                            >
                              {copiedId === msg.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              title="Voice readout"
                              onClick={() => speakAnswer(msg)}
                              className={`p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 ${speakingMsgId === msg.id ? 'text-blue-500' : ''}`}
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Bookmark"
                              onClick={async () => {
                                try {
                                  const res = await ResearchAPI.toggleBookmark(msg.id);
                                  setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, bookmarked: res.bookmarked } : m)));
                                } catch {
                                  flashToast('Bookmark failed');
                                }
                              }}
                              className={`p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 ${msg.bookmarked ? 'text-amber-500' : ''}`}
                            >
                              {msg.bookmarked ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              title="Helpful"
                              onClick={async () => {
                                try {
                                  await ResearchAPI.sendFeedback(msg.id, 'up');
                                  setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, feedback: 'up' } : m)));
                                } catch {
                                  flashToast('Feedback failed');
                                }
                              }}
                              className={`p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 ${msg.feedback === 'up' ? 'text-emerald-500' : ''}`}
                            >
                              <ThumbsUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Needs improvement"
                              onClick={async () => {
                                try {
                                  await ResearchAPI.sendFeedback(msg.id, 'down');
                                  setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, feedback: 'down' } : m)));
                                } catch {
                                  flashToast('Feedback failed');
                                }
                              }}
                              className={`p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 ${msg.feedback === 'down' ? 'text-red-500' : ''}`}
                            >
                              <ThumbsDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {(msg.model_used || msg.tokens_used) && (
                          <div className="text-[10px] font-mono text-slate-400 flex justify-between">
                            <span>Model: {msg.model_used || 'auto'}</span>
                            <span>Tokens: {msg.tokens_used || 0}</span>
                          </div>
                        )}

                        {msg.related_questions?.length > 0 && (
                          <div className="pt-2 space-y-1.5">
                            <div className="text-[10px] uppercase tracking-wider font-bold text-slate-500">
                              Related Follow-up Questions
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {msg.related_questions.map((rq, rIdx) => (
                                <button
                                  key={rIdx}
                                  type="button"
                                  onClick={() => executeResearch(rq)}
                                  className="text-left text-xs px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 hover:border-blue-500 hover:bg-blue-500/10 text-slate-700 dark:text-slate-300"
                                >
                                  + {rq}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}

                {isSearching && (
                  <div className="p-5 rounded-3xl border border-blue-500/30 bg-white dark:bg-[#0b1122] space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-sky-400">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Autonomous Research Agent Running...</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => abortRef.current?.abort()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500/15 text-red-500 text-[11px] font-semibold"
                      >
                        <Square className="w-3 h-3" /> Stop
                      </button>
                    </div>

                    {liveTrace.length > 0 && (
                      <div className="space-y-1.5 border-l-2 border-blue-500/40 pl-3">
                        {liveTrace.map((t, idx) => (
                          <div key={idx} className="text-[11px] text-slate-600 dark:text-slate-300">
                            <span className="uppercase font-bold text-blue-500 mr-1.5">[{t.phase}]</span>
                            {t.detail}
                          </div>
                        ))}
                      </div>
                    )}

                    {liveAnswer && <MarkdownRenderer content={liveAnswer} citations={liveSources} />}
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>
            </div>

            <div className="shrink-0 px-5 sm:px-10 py-4 border-t border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#060710]/95">
              <div className="max-w-4xl mx-auto">{renderSearchComposer(false)}</div>
            </div>
          </div>

          {/* RIGHT COLLAPSIBLE DOCK: DEDICATED 3D NEURAL ORB POD + EPISTEMIC VERIFIER */}
          {inspectorOpen && (
            <aside className="fixed lg:relative right-0 top-14 lg:top-0 bottom-0 z-30 w-full sm:w-[410px] xl:w-[440px] shrink-0 border-l border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#070812] flex flex-col h-[calc(100vh-3.5rem)] lg:h-full shadow-2xl lg:shadow-none">
              <div className="lg:hidden flex justify-end p-2 border-b border-slate-200 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setInspectorOpen(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-slate-600 dark:text-slate-300"
                >
                  <X className="w-4 h-4" /> Close Panel
                </button>
              </div>

              {/* Dedicated Framed 3D Neural Orb Telemetry Pod (Never Clashes With Reading Text) */}
              <div className="shrink-0 p-3 border-b border-slate-200 dark:border-white/[0.08]">
                <div className="flex items-center justify-between mb-2 px-1">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Neural Telemetry Pod · {orbStatusLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowOrbPod((v) => !v)}
                    className="text-[10px] font-mono text-violet-600 dark:text-cyan-400 hover:underline"
                  >
                    {showOrbPod ? 'Minimize' : 'Expand Orb'}
                  </button>
                </div>
                {showOrbPod && (
                  <div className="h-44 rounded-2xl bg-[#030308] border border-white/[0.08] overflow-hidden relative">
                    <OrbScene audioAmplitude={isVoiceListening || speakingMsgId ? 0.65 : 0.16} aiState={orbState} />
                  </div>
                )}
              </div>

              <div className="flex-1 min-h-0 overflow-hidden">
                <EpistemicPanel
                  sources={inspectorSources}
                  epistemic={latestAssistant?.epistemic}
                  knowledgeGraph={latestAssistant?.knowledge_graph}
                  chartData={latestAssistant?.chart_data}
                  highlightedSourceId={highlightedSourceId}
                />
              </div>
            </aside>
          )}
        </div>
      )}

      {/* Modals */}
      {showAuthModal && <AuthModal onCancel={() => setShowAuthModal(false)} />}

      <DocumentHubModal
        isOpen={openModal === 'docs'}
        onClose={() => setOpenModal(null)}
        documents={documents}
        selectedDocIds={selectedDocIds}
        onToggleSelectDoc={(id) =>
          setSelectedDocIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
        }
        onDocumentsChanged={loadDocuments}
        activeThreadId={activeThreadId}
      />

      <CollectionsWorkflowModal
        isOpen={openModal === 'collections'}
        onClose={() => setOpenModal(null)}
        activeThreadId={activeThreadId}
        activeThreadTitle={activeThreadTitle}
        onSelectQuery={(q) => executeResearch(q, 'deep_research')}
      />

      <SettingsModal
        isOpen={openModal === 'settings'}
        onClose={() => setOpenModal(null)}
        prefs={prefs}
        onSavePrefs={(next) => {
          setPrefs(next);
          if (next.theme) setTheme(next.theme);
          if (next.provider) setProviderOverride(next.provider);
        }}
      />

      <ExportApprovalModal
        isOpen={openModal === 'export'}
        onClose={() => setOpenModal(null)}
        threadId={activeThreadId}
      />

      <AdminDashboardModal isOpen={openModal === 'admin'} onClose={() => setOpenModal(null)} />
    </div>
  );

  function renderSearchComposer(isHero: boolean) {
    return (
      <div className="relative rounded-2xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#090b14] shadow-xl p-4 space-y-3">
        {showSuggestions && suggestions.length > 0 && (
          <div
            className={`absolute left-0 right-0 z-40 rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0d1426] shadow-2xl overflow-hidden ${
              isHero ? 'top-full mt-2' : 'bottom-full mb-2'
            }`}
          >
            {suggestions.map((s, idx) => (
              <button
                key={idx}
                type="button"
                onMouseDown={() => {
                  setQueryInput(s);
                  setShowSuggestions(false);
                  executeResearch(s);
                }}
                className="w-full text-left px-4 py-2 text-xs hover:bg-blue-500/10 flex items-center gap-2 text-slate-700 dark:text-slate-200"
              >
                <Search className="w-3.5 h-3.5 text-slate-400" /> {s}
              </button>
            ))}
          </div>
        )}

        <textarea
          rows={isHero ? 3 : 2}
          value={queryInput}
          onFocus={() => setShowSuggestions(true)}
          onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
          onChange={(e) => setQueryInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              executeResearch();
            }
          }}
          placeholder="Ask anything, paste a YouTube/article URL, or combine operators (site:arxiv.org, after:2025)..."
          className="w-full resize-none bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
        />

        {researchMode === 'website_compare' && (
          <input
            value={compareUrlsText}
            onChange={(e) => setCompareUrlsText(e.target.value)}
            placeholder="Optional URLs to compare (comma-separated, e.g. https://site1.com, https://site2.com)"
            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 text-xs outline-none"
          />
        )}

        {showFilters && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200 dark:border-white/10 text-[11px]">
            <select
              value={filters.date_range}
              onChange={(e) => setFilters({ ...filters, date_range: e.target.value as SearchFilters['date_range'] })}
              className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0d1426] text-slate-900 dark:text-slate-100"
            >
              <option value="any">Any Time</option>
              <option value="day">Past 24h</option>
              <option value="week">Past Week</option>
              <option value="month">Past Month</option>
              <option value="year">Past Year</option>
            </select>

            <select
              value={filters.source_type}
              onChange={(e) => setFilters({ ...filters, source_type: e.target.value as SearchFilters['source_type'] })}
              className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0d1426] text-slate-900 dark:text-slate-100"
            >
              <option value="all">All Sources</option>
              <option value="web">Web Only</option>
              <option value="academic">Academic (arXiv/OpenAlex)</option>
              <option value="video">YouTube Videos</option>
              <option value="docs">My Docs Only</option>
            </select>

            <input
              value={domainFilterText}
              onChange={(e) => setDomainFilterText(e.target.value)}
              placeholder="Domains: arxiv.org, mit.edu"
              className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/40"
            />

            <select
              value={filters.min_credibility}
              onChange={(e) => setFilters({ ...filters, min_credibility: Number(e.target.value) })}
              className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0d1426] text-slate-900 dark:text-slate-100"
            >
              <option value={0}>Any Credibility</option>
              <option value={0.7}>Credibility 70%+</option>
              <option value={0.85}>High Credibility 85%+</option>
            </select>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-white/5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <select
              value={researchMode}
              onChange={(e) => setResearchMode(e.target.value as ResearchMode)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0d1426] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-white/10 text-[11px] font-semibold"
              title="Research Mode"
            >
              {RESEARCH_MODES.map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>

            <select
              value={answerStyle}
              onChange={(e) => setAnswerStyle(e.target.value as AnswerStyle)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0d1426] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-white/10 text-[11px] font-medium"
              title="Answer Format"
            >
              {ANSWER_STYLES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border ${
                showFilters
                  ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-300'
                  : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Filter className="w-3 h-3" /> Filters
            </button>

            <button
              type="button"
              onClick={() => setOpenModal('docs')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border ${
                selectedDocIds.length > 0
                  ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Globe className="w-3 h-3" /> {selectedDocIds.length > 0 ? `${selectedDocIds.length} Docs` : 'Attach Docs'}
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleVoiceSearch}
              title="Voice Search"
              className={`p-2 rounded-xl border transition-colors ${
                isVoiceListening
                  ? 'border-red-500 bg-red-500/15 text-red-500 animate-pulse'
                  : 'border-slate-200 dark:border-white/10 text-slate-500 hover:text-blue-500'
              }`}
            >
              {isVoiceListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <button
              type="button"
              disabled={isSearching || !queryInput.trim()}
              onClick={() => executeResearch()}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-black hover:opacity-90 text-xs font-semibold disabled:opacity-45 shadow-sm transition-all"
            >
              {isSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>Investigate</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
