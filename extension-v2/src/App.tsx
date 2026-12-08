import { useState, useEffect } from 'react';
import { Play, Square, ExternalLink, Activity, Database, CheckCircle, Sparkles, Search, Video } from 'lucide-react';
import { useWebSpeech } from './useWebSpeech';

function App() {
  const [mode, setMode] = useState<'research' | 'meet'>('research');
  const [tabTitle, setTabTitle] = useState('');
  const [tabUrl, setTabUrl] = useState('');
  const [clipPrompt, setClipPrompt] = useState('');
  const [clipResult, setClipResult] = useState('');
  const [isSummarizing, setIsSummarizing] = useState(false);

  // Legacy Meet capture state
  const [incidentId, setIncidentId] = useState<string | null>(null);
  const [roomState, setRoomState] = useState<'IDLE' | 'LISTENING'>('IDLE');
  const [stats, setStats] = useState({ facts: 0, actions: 0, intercepts: 0 });
  const [isMeetTab, setIsMeetTab] = useState(false);
  const [meetTabId, setMeetTabId] = useState<number | null>(null);

  useEffect(() => {
    if (typeof chrome !== 'undefined' && chrome.tabs) {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const activeTab = tabs[0];
        if (!activeTab) return;
        setTabTitle(activeTab.title || '');
        setTabUrl(activeTab.url || '');

        if (activeTab.url && activeTab.url.includes('meet.google.com')) {
          setIsMeetTab(true);
          setMode('meet');
          setMeetTabId(activeTab.id || null);
        }
      });
    }
  }, []);

  useWebSpeech({
    isActive: mode === 'meet' && roomState === 'LISTENING' && !isMeetTab,
    onSentenceComplete: async (text) => {
      if (!incidentId || isMeetTab) return;
      try {
        if (typeof chrome !== 'undefined' && chrome.runtime) {
          chrome.runtime.sendMessage({
            action: 'SEND_TRANSCRIPT',
            payload: {
              incident_id: incidentId,
              transcript: [{ speaker: 'extension_user', timestamp: new Date().toLocaleTimeString(), text }],
            },
          });
        }
      } catch (e) {
        console.error(e);
      }
    },
  });

  const openInResearch = () => {
    const query = clipPrompt.trim()
      ? `${clipPrompt.trim()} ${tabUrl}`.trim()
      : `Analyze and summarize this source with verification: ${tabUrl || tabTitle}`;
    const target = `http://localhost:3000/?q=${encodeURIComponent(query)}`;
    window.open(target, '_blank', 'noreferrer');
  };

  const summarizeActiveYouTube = async () => {
    if (!tabUrl) return;
    setIsSummarizing(true);
    setClipResult('');
    try {
      const res = await fetch('http://localhost:8000/api/research/youtube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: tabUrl }),
      });
      const data = await res.json();
      setClipResult(data.summary || data.detail || 'Done');
    } catch {
      setClipResult('Could not reach backend at http://localhost:8000');
    } finally {
      setIsSummarizing(false);
    }
  };

  const startSession = async () => {
    let activeId = incidentId;
    if (!activeId) {
      try {
        const generatedId = `E-${Math.floor(Math.random() * 10000)}`;
        await fetch('http://localhost:8000/api/incidents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            incident_id: generatedId,
            title: `Meet Session ${generatedId}`,
            admin_id: 'extension_user',
            is_particle_text_enabled: false,
          }),
        });
        setIncidentId(generatedId);
        activeId = generatedId;
      } catch {
        return;
      }
    }

    if (isMeetTab && meetTabId && typeof chrome !== 'undefined' && chrome.tabs) {
      chrome.tabs.sendMessage(meetTabId, { action: 'START_MEET_CAPTURE', incidentId: activeId });
    }
    setRoomState('LISTENING');
  };

  const stopSession = () => {
    if (isMeetTab && meetTabId && typeof chrome !== 'undefined' && chrome.tabs) {
      chrome.tabs.sendMessage(meetTabId, { action: 'STOP_MEET_CAPTURE' });
    }
    setRoomState('IDLE');
  };

  useEffect(() => {
    if (!incidentId || roomState === 'IDLE') return;
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`http://localhost:8000/api/incidents/${incidentId}`);
        const data = await res.json();
        const facts = data.topics?.reduce((acc: number, t: { facts?: unknown[] }) => acc + (t.facts?.length || 0), 0) || 0;
        const actions = data.topics?.reduce((acc: number, t: { actions?: unknown[] }) => acc + (t.actions?.length || 0), 0) || 0;
        setStats({ facts, actions, intercepts: data.transcript?.length || 0 });
      } catch {}
    }, 2000);
    return () => clearInterval(interval);
  }, [incidentId, roomState]);

  const isYouTube = tabUrl.includes('youtube.com/watch') || tabUrl.includes('youtu.be/');

  return (
    <div className="w-full h-full flex flex-col p-5 font-sans text-white bg-[#050814]">
      <header className="flex items-center justify-between mb-4">
        <div className="text-[10px] font-bold tracking-[0.25em] flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-blue-400" />
          AL-RESEARCH-ASSISTANT
        </div>
        <div className="flex gap-1 text-[10px]">
          <button
            onClick={() => setMode('research')}
            className={`px-2 py-1 rounded ${mode === 'research' ? 'bg-blue-600 text-white' : 'bg-white/10 text-white/60'}`}
          >
            Clipper
          </button>
          <button
            onClick={() => setMode('meet')}
            className={`px-2 py-1 rounded ${mode === 'meet' ? 'bg-blue-600 text-white' : 'bg-white/10 text-white/60'}`}
          >
            Live Meet
          </button>
        </div>
      </header>

      {mode === 'research' ? (
        <div className="flex-1 flex flex-col gap-3">
          <div className="p-3 rounded-xl bg-white/5 border border-white/10">
            <div className="text-[10px] uppercase tracking-wider text-white/40 mb-1">Active Tab</div>
            <div className="text-xs font-medium truncate">{tabTitle || 'Current Browser Tab'}</div>
            <div className="text-[10px] text-blue-400 truncate mt-0.5">{tabUrl || 'Ready to research'}</div>
          </div>

          <textarea
            rows={3}
            value={clipPrompt}
            onChange={(e) => setClipPrompt(e.target.value)}
            placeholder="Optional question about this page or YouTube video..."
            className="w-full bg-white/5 border border-white/10 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-blue-500"
          />

          <button
            onClick={openInResearch}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 rounded-xl text-xs font-semibold flex items-center justify-center gap-2"
          >
            <Search className="w-3.5 h-3.5" /> Research Page in Al-Research-Assistant
          </button>

          {isYouTube && (
            <button
              onClick={summarizeActiveYouTube}
              disabled={isSummarizing}
              className="w-full py-2.5 bg-red-600/80 hover:bg-red-600 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Video className="w-3.5 h-3.5" /> {isSummarizing ? 'Summarizing...' : 'Summarize YouTube Now'}
            </button>
          )}

          {clipResult && (
            <div className="flex-1 overflow-y-auto p-3 rounded-xl bg-white/5 border border-white/10 text-[11px] leading-relaxed whitespace-pre-wrap">
              {clipResult}
            </div>
          )}
        </div>
      ) : roomState === 'IDLE' ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-5">
          <div className="w-20 h-20 bg-blue-500/10 rounded-full flex items-center justify-center border border-white/10">
            <Activity className="w-7 h-7 text-blue-400" />
          </div>
          {isMeetTab && <div className="text-[10px] text-blue-400 uppercase tracking-widest font-bold">Google Meet Detected</div>}
          <input
            type="text"
            placeholder="Session ID (Optional)"
            value={incidentId || ''}
            onChange={(e) => setIncidentId(e.target.value)}
            className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-2.5 text-white text-xs text-center"
          />
          <button
            onClick={startSession}
            className="w-full py-3 bg-white/10 hover:bg-white/20 border border-white/10 rounded-xl text-xs uppercase tracking-widest font-semibold flex items-center justify-center gap-2"
          >
            <Play className="w-3 h-3" /> Connect Live Capture
          </button>
        </div>
      ) : (
        <div className="flex-1 flex flex-col">
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div className="bg-white/5 border border-white/10 rounded-xl p-3">
              <div className="text-white/40 text-[9px] uppercase flex items-center gap-1">
                <CheckCircle className="w-3 h-3 text-green-500" /> Facts
              </div>
              <div className="text-2xl font-light mt-1">{stats.facts.toString().padStart(2, '0')}</div>
            </div>
            <div className="bg-white/5 border border-white/10 rounded-xl p-3">
              <div className="text-white/40 text-[9px] uppercase flex items-center gap-1">
                <Database className="w-3 h-3" /> Actions
              </div>
              <div className="text-2xl font-light mt-1">{stats.actions.toString().padStart(2, '0')}</div>
            </div>
          </div>
          <div className="text-center text-[10px] text-blue-400 mb-6">Intercepts: {stats.intercepts}</div>
          <div className="mt-auto space-y-2">
            <a
              href={`http://localhost:3000`}
              target="_blank"
              rel="noreferrer"
              className="w-full py-2.5 bg-blue-500/15 border border-blue-500/30 text-blue-300 rounded-xl text-[10px] uppercase font-semibold flex items-center justify-center gap-2"
            >
              <ExternalLink className="w-3 h-3" /> Open Al-Research-Assistant
            </a>
            <button
              onClick={stopSession}
              className="w-full py-2.5 bg-black/40 border border-white/10 text-white/60 hover:text-red-400 rounded-xl text-[10px] uppercase font-semibold flex items-center justify-center gap-2"
            >
              <Square className="w-3 h-3" /> Stop Session
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
export default App;
