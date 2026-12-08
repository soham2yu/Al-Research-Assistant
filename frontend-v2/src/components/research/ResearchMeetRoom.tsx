'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  ListChecks,
  Loader2,
  Mic,
  MicOff,
  Network,
  PhoneCall,
  PhoneOff,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Send,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BACKEND_URL, ResearchAPI } from '@/lib/api';
import {
  ResearchMode,
  ResearchRoomState,
  RoomMessage,
  RoomOnlinePeer,
  RoomSummary,
} from '@/types/research';
import MarkdownRenderer from '@/components/research/MarkdownRenderer';
import KnowledgeGraphView from '@/components/research/KnowledgeGraphView';

const OrbScene = dynamic(() => import('@/components/ParticleOrb/OrbScene'), { ssr: false });

interface BrowserSpeechRec extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<{ isFinal?: boolean } & ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface Props {
  initialRoomId?: string | null;
  defaultDisplayName: string;
  selectedDocIds: string[];
  onCloseRoomView: () => void;
}

export default function ResearchMeetRoom({
  initialRoomId,
  defaultDisplayName,
  selectedDocIds,
  onCloseRoomView,
}: Props) {
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [activeRoom, setActiveRoom] = useState<ResearchRoomState | null>(null);
  const [onlinePeers, setOnlinePeers] = useState<RoomOnlinePeer[]>([]);
  const [displayName, setDisplayName] = useState(defaultDisplayName || 'Researcher');

  // Lobby form state
  const [newTitle, setNewTitle] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [joinCode, setJoinCode] = useState(initialRoomId || '');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  // Room chat & research state
  const [chatInput, setChatInput] = useState('');
  const [roomMode, setRoomMode] = useState<ResearchMode>('standard');
  const [aiStatus, setAiStatus] = useState<{ status: string; detail: string }>({ status: 'idle', detail: '' });
  const [rightTab, setRightTab] = useState<'sources' | 'epistemic' | 'conflicts' | 'actions' | 'graph'>('sources');
  const [autoSpeakAI, setAutoSpeakAI] = useState(false);

  // Voice Transcript STT & Peer WebRTC Audio
  const [sttActive, setSttActive] = useState(false);
  const [rtcJoined, setRtcJoined] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [connectedVoicePeers, setConnectedVoicePeers] = useState<string[]>([]);
  const sttRef = useRef<BrowserSpeechRec | null>(null);
  const sttActiveRef = useRef(false);
  const wsRef = useRef<WebSocket | null>(null);
  const peerIdRef = useRef(`peer_${Math.random().toString(36).slice(2, 10)}`);
  const peerConnsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const makingOfferRef = useRef<Map<string, boolean>>(new Map());
  const ignoreOfferRef = useRef<Map<string, boolean>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioContainerRef = useRef<HTMLDivElement>(null);
  const feedEndRef = useRef<HTMLDivElement>(null);
  const lastSpokenIdRef = useRef<string | null>(null);

  const loadRoomsList = useCallback(async () => {
    try {
      const res = await ResearchAPI.listRooms();
      setRooms(res.rooms || []);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    loadRoomsList();
  }, [loadRoomsList]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeRoom?.messages.length]);

  // Auto-speak new AI messages when toggled on
  useEffect(() => {
    if (!autoSpeakAI || !activeRoom?.messages.length) return;
    const last = activeRoom.messages[activeRoom.messages.length - 1];
    if (last.kind === 'ai_research' && last.id !== lastSpokenIdRef.current) {
      lastSpokenIdRef.current = last.id;
      const clean = last.text.replace(/\[\d+(?:,\s*p\.\d+)?\]/g, '').replace(/[#*`]/g, '').slice(0, 700);
      const audio = new Audio(`${BACKEND_URL}/api/tts/?text=${encodeURIComponent(clean)}`);
      audio.play().catch(() => {});
    }
  }, [activeRoom?.messages, autoSpeakAI]);

  const closePeerConnection = useCallback((targetPeerId: string) => {
    const pc = peerConnsRef.current.get(targetPeerId);
    if (pc) {
      pc.close();
      peerConnsRef.current.delete(targetPeerId);
    }
    pendingIceRef.current.delete(targetPeerId);
    makingOfferRef.current.delete(targetPeerId);
    ignoreOfferRef.current.delete(targetPeerId);
    const audio = document.getElementById(`rtc-audio-${targetPeerId}`);
    if (audio) audio.remove();
    setConnectedVoicePeers((prev) => prev.filter((id) => id !== targetPeerId));
  }, []);

  const cleanupWebRTC = useCallback(() => {
    peerConnsRef.current.forEach((pc) => pc.close());
    peerConnsRef.current.clear();
    pendingIceRef.current.clear();
    makingOfferRef.current.clear();
    ignoreOfferRef.current.clear();
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    if (remoteAudioContainerRef.current) remoteAudioContainerRef.current.innerHTML = '';
    setRtcJoined(false);
    setMicMuted(false);
    setAudioBlocked(false);
    setConnectedVoicePeers([]);
  }, []);

  const attachRemoteAudio = useCallback((targetPeerId: string, stream: MediaStream) => {
    if (!remoteAudioContainerRef.current) return;
    let audio = document.getElementById(`rtc-audio-${targetPeerId}`) as HTMLAudioElement | null;
    if (!audio) {
      audio = document.createElement('audio');
      audio.id = `rtc-audio-${targetPeerId}`;
      audio.autoplay = true;
      audio.setAttribute('playsinline', 'true');
      remoteAudioContainerRef.current.appendChild(audio);
    }
    if (audio.srcObject !== stream) {
      audio.srcObject = stream;
    }
    audio
      .play()
      .then(() => setAudioBlocked(false))
      .catch(() => setAudioBlocked(true));
  }, []);

  const unlockBlockedAudio = useCallback(() => {
    const els = remoteAudioContainerRef.current?.querySelectorAll('audio');
    if (!els) return;
    els.forEach((el) => {
      el.play()
        .then(() => setAudioBlocked(false))
        .catch(() => {});
    });
  }, []);

  const attachLocalTracksToPeer = useCallback(async (pc: RTCPeerConnection) => {
    const stream = localStreamRef.current;
    if (!stream) return;
    for (const track of stream.getAudioTracks()) {
      const existingSender = pc.getSenders().find((s) => s.track?.id === track.id);
      if (existingSender) continue;
      const audioTransceiver = pc.getTransceivers().find((t) => t.receiver.track?.kind === 'audio');
      if (audioTransceiver && !audioTransceiver.sender.track) {
        await audioTransceiver.sender.replaceTrack(track);
        audioTransceiver.direction = 'sendrecv';
      } else {
        pc.addTrack(track, stream);
      }
    }
  }, []);

  const createPeerConnection = useCallback(
    (targetPeerId: string) => {
      const existing = peerConnsRef.current.get(targetPeerId);
      if (existing && existing.connectionState !== 'closed' && existing.connectionState !== 'failed') {
        void attachLocalTracksToPeer(existing);
        return existing;
      }
      if (existing) {
        closePeerConnection(targetPeerId);
      }

      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:stun2.l.google.com:19302' },
        ],
      });

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getAudioTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      } else {
        // Auto-listen even before enabling microphone, like Google Meet
        pc.addTransceiver('audio', { direction: 'recvonly' });
      }

      pc.onnegotiationneeded = async () => {
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
        try {
          makingOfferRef.current.set(targetPeerId, true);
          await pc.setLocalDescription();
          if (pc.localDescription) {
            wsRef.current.send(
              JSON.stringify({
                type: 'rtc_offer',
                target_peer_id: targetPeerId,
                data: pc.localDescription,
              })
            );
          }
        } catch {
          // Ignore transient negotiation race
        } finally {
          makingOfferRef.current.set(targetPeerId, false);
        }
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'rtc_ice',
              target_peer_id: targetPeerId,
              data: ev.candidate,
            })
          );
        }
      };

      pc.ontrack = (ev) => {
        const stream = ev.streams && ev.streams[0] ? ev.streams[0] : new MediaStream([ev.track]);
        attachRemoteAudio(targetPeerId, stream);
      };

      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === 'connected') {
          setConnectedVoicePeers((prev) => (prev.includes(targetPeerId) ? prev : [...prev, targetPeerId]));
        } else if (st === 'disconnected' || st === 'closed' || st === 'failed') {
          setConnectedVoicePeers((prev) => prev.filter((id) => id !== targetPeerId));
        }
      };

      peerConnsRef.current.set(targetPeerId, pc);
      return pc;
    },
    [attachLocalTracksToPeer, attachRemoteAudio, closePeerConnection]
  );

  const connectRoomWebSocket = useCallback(
    async (roomId: string) => {
      wsRef.current?.close();
      const { getFirebaseIdToken } = await import('@/lib/api');
      const token = await getFirebaseIdToken();
      if (!token) return;
      const wsBase = BACKEND_URL.replace(/^http/i, 'ws');
      const ws = new WebSocket(
        `${wsBase}/api/rooms/ws/${encodeURIComponent(roomId)}?peer_id=${encodeURIComponent(
          peerIdRef.current
        )}&name=${encodeURIComponent(displayName)}&token=${encodeURIComponent(token)}`
      );

      const syncVoiceMeshWithPeers = async (peersList: RoomOnlinePeer[]) => {
        const activeIds = new Set(peersList.map((p) => p.peer_id));
        Array.from(peerConnsRef.current.keys()).forEach((pid) => {
          if (!activeIds.has(pid)) closePeerConnection(pid);
        });
        for (const p of peersList) {
          if (p.peer_id === peerIdRef.current) continue;
          // Establish mesh if we have mic active OR remote peer has voice active
          if ((p.voice || localStreamRef.current) && !peerConnsRef.current.has(p.peer_id)) {
            createPeerConnection(p.peer_id);
          }
        }
      };

      ws.onmessage = async (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'room_state') {
            setActiveRoom(msg.room);
            if (msg.online_peers) {
              setOnlinePeers(msg.online_peers);
              await syncVoiceMeshWithPeers(msg.online_peers);
            }
          } else if (msg.type === 'presence') {
            const list: RoomOnlinePeer[] = msg.online_peers || [];
            setOnlinePeers(list);
            await syncVoiceMeshWithPeers(list);
          } else if (msg.type === 'ai_status') {
            setAiStatus({ status: msg.status || 'idle', detail: msg.detail || '' });
          } else if (msg.type === 'rtc_announce') {
            if (msg.audio_enabled) {
              createPeerConnection(msg.from_peer_id);
            } else if (!localStreamRef.current) {
              closePeerConnection(msg.from_peer_id);
            }
          } else if (msg.type === 'rtc_offer') {
            const fromPeerId: string = msg.from_peer_id;
            const pc = createPeerConnection(fromPeerId);
            const isPolite = peerIdRef.current < fromPeerId;
            const offerCollision =
              Boolean(makingOfferRef.current.get(fromPeerId)) || pc.signalingState !== 'stable';
            const ignore = !isPolite && offerCollision;
            ignoreOfferRef.current.set(fromPeerId, ignore);
            if (ignore) return;

            await pc.setRemoteDescription(new RTCSessionDescription(msg.data));
            await attachLocalTracksToPeer(pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            ws.send(JSON.stringify({ type: 'rtc_answer', target_peer_id: fromPeerId, data: pc.localDescription }));

            const queued = pendingIceRef.current.get(fromPeerId) || [];
            pendingIceRef.current.delete(fromPeerId);
            for (const c of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
            }
          } else if (msg.type === 'rtc_answer') {
            const fromPeerId: string = msg.from_peer_id;
            const pc = peerConnsRef.current.get(fromPeerId);
            if (!pc) return;
            await pc.setRemoteDescription(new RTCSessionDescription(msg.data));
            const queued = pendingIceRef.current.get(fromPeerId) || [];
            pendingIceRef.current.delete(fromPeerId);
            for (const c of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
            }
          } else if (msg.type === 'rtc_ice') {
            const fromPeerId: string = msg.from_peer_id;
            const pc = peerConnsRef.current.get(fromPeerId);
            if (!msg.data) return;
            if (!pc || !pc.remoteDescription) {
              const list = pendingIceRef.current.get(fromPeerId) || [];
              list.push(msg.data);
              pendingIceRef.current.set(fromPeerId, list);
            } else {
              await pc.addIceCandidate(new RTCIceCandidate(msg.data)).catch(() => {});
            }
          }
        } catch {
          // Ignore malformed ws payload
        }
      };

      wsRef.current = ws;
    },
    [attachLocalTracksToPeer, closePeerConnection, createPeerConnection, displayName]
  );

  const joinRoomById = useCallback(
    async (roomId: string) => {
      const cleaned = roomId.trim();
      if (!cleaned) return;
      setBusy(true);
      setErrorMsg('');
      try {
        const res = await ResearchAPI.getRoom(cleaned);
        setActiveRoom(res.room);
        setOnlinePeers(res.online_peers || []);
        connectRoomWebSocket(res.room.id);
      } catch {
        setErrorMsg(`Room '${cleaned}' not found.`);
      } finally {
        setBusy(false);
      }
    },
    [connectRoomWebSocket]
  );

  useEffect(() => {
    if (initialRoomId) {
      joinRoomById(initialRoomId);
    }
    return () => {
      wsRef.current?.close();
      sttActiveRef.current = false;
      sttRef.current?.stop();
      cleanupWebRTC();
    };
  }, [initialRoomId, joinRoomById, cleanupWebRTC]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await ResearchAPI.createRoom(newTitle.trim(), newTopic.trim());
      setActiveRoom(res.room);
      connectRoomWebSocket(res.room.id);
      setNewTitle('');
      setNewTopic('');
      loadRoomsList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create room');
    } finally {
      setBusy(false);
    }
  };

  const sendRoomMessage = async (textToSend?: string, triggerAi = false, kind = 'chat') => {
    if (!activeRoom) return;
    const text = (textToSend ?? chatInput).trim();
    if (!text) return;
    if (!textToSend) setChatInput('');
    try {
      const res = await ResearchAPI.postRoomMessage(activeRoom.id, {
        sender: displayName || 'Researcher',
        sender_id: peerIdRef.current,
        text,
        kind,
        trigger_ai: triggerAi,
        research_mode: roomMode,
        document_ids: selectedDocIds,
      });
      setActiveRoom(res.room);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send message');
    }
  };

  const toggleVoiceCall = async () => {
    unlockBlockedAudio();
    if (rtcJoined) {
      cleanupWebRTC();
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'rtc_announce', audio_enabled: false }));
      }
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      localStreamRef.current = stream;
      setRtcJoined(true);
      setMicMuted(false);
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'rtc_announce', audio_enabled: true }));
        for (const peer of onlinePeers) {
          if (peer.peer_id === peerIdRef.current) continue;
          const pc = createPeerConnection(peer.peer_id);
          await attachLocalTracksToPeer(pc);
          if (pc.signalingState === 'stable') {
            try {
              makingOfferRef.current.set(peer.peer_id, true);
              await pc.setLocalDescription();
              if (pc.localDescription) {
                wsRef.current.send(
                  JSON.stringify({ type: 'rtc_offer', target_peer_id: peer.peer_id, data: pc.localDescription })
                );
              }
            } finally {
              makingOfferRef.current.set(peer.peer_id, false);
            }
          }
        }
      }
    } catch {
      setErrorMsg('Microphone access denied for voice call. You can still hear peers when they speak.');
    }
  };

  const toggleMicMute = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !micMuted;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setMicMuted(nextMuted);
  };

  const toggleLiveMicTranscript = () => {
    if (sttActive) {
      sttActiveRef.current = false;
      sttRef.current?.stop();
      setSttActive(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRec;
      webkitSpeechRecognition?: new () => BrowserSpeechRec;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setErrorMsg('Live speech-to-text requires Chrome or Edge.');
      return;
    }
    const rec = new Rec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';
    rec.onresult = (event) => {
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal && res[0]?.transcript?.trim()) {
          sendRoomMessage(res[0].transcript.trim(), false, 'transcript');
        }
      }
    };
    rec.onend = () => {
      if (sttActiveRef.current) {
        try {
          rec.start();
        } catch {}
      } else {
        setSttActive(false);
      }
    };
    rec.onerror = () => {
      sttActiveRef.current = false;
      setSttActive(false);
    };
    sttRef.current = rec;
    sttActiveRef.current = true;
    setSttActive(true);
    rec.start();
  };

  const inviteLink = useMemo(() => {
    if (!activeRoom || typeof window === 'undefined') return '';
    return `${window.location.origin}/?room=${activeRoom.id}`;
  }, [activeRoom]);

  // LOBBY VIEW
  if (!activeRoom) {
    return (
      <div className="flex-1 overflow-y-auto p-4 sm:p-8">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onCloseRoomView}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              <ArrowLeft className="w-4 h-4" /> Back to Solo AI Search
            </button>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500">Your Name:</span>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0d1426] text-xs font-semibold"
              />
            </div>
          </div>

          <div className="text-center space-y-2 py-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-300 text-xs font-semibold">
              <Users className="w-3.5 h-3.5" /> Collaborative Meet &amp; Research Room
            </div>
            <h1 className="text-2xl sm:text-4xl font-bold text-slate-900 dark:text-white">
              Meet, Talk &amp; Research Together
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
              Host a live voice &amp; chat study room where everyone shares real-time web research, verifies claims, flags team contradictions, and builds a shared Knowledge Map.
            </p>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-500">{errorMsg}</div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Create Room */}
            <form
              onSubmit={handleCreateRoom}
              className="p-5 rounded-3xl border border-slate-200 dark:border-white/10 bg-white/90 dark:bg-white/[0.03] space-y-3"
            >
              <h2 className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-white">
                <Plus className="w-4 h-4 text-blue-500" /> Create Research Meet Room
              </h2>
              <input
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Room Title (e.g., AI Agents Architecture Sync)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 text-xs outline-none focus:border-blue-500"
              />
              <textarea
                rows={2}
                value={newTopic}
                onChange={(e) => setNewTopic(e.target.value)}
                placeholder="Research goal / agenda (optional)..."
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 text-xs outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                disabled={busy || !newTitle.trim()}
                className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busy ? 'Creating...' : 'Launch Research Meet'}
              </button>
            </form>

            {/* Join Room by Code */}
            <div className="p-5 rounded-3xl border border-slate-200 dark:border-white/10 bg-white/90 dark:bg-white/[0.03] flex flex-col justify-between space-y-3">
              <div className="space-y-3">
                <h2 className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-white">
                  <Search className="w-4 h-4 text-emerald-500" /> Join Existing Room
                </h2>
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="Enter Room Code (e.g. RM-4A9F1B)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 text-xs font-mono uppercase outline-none focus:border-emerald-500"
                />
              </div>
              <button
                type="button"
                disabled={busy || !joinCode.trim()}
                onClick={() => joinRoomById(joinCode)}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50"
              >
                Join Room Now
              </button>
            </div>
          </div>

          {/* Active Rooms List */}
          <div className="p-5 rounded-3xl border border-slate-200 dark:border-white/10 bg-white/90 dark:bg-white/[0.03] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Recent &amp; Live Rooms</h3>
              <button type="button" onClick={loadRoomsList} className="text-xs text-blue-500 hover:underline flex items-center gap-1">
                <RefreshCw className="w-3 h-3" /> Refresh
              </button>
            </div>
            {rooms.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">No active rooms yet. Create one above and invite teammates!</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {rooms.map((rm) => (
                  <button
                    key={rm.id}
                    type="button"
                    onClick={() => joinRoomById(rm.id)}
                    className="p-3.5 rounded-2xl border border-slate-200 dark:border-white/10 hover:border-blue-500 text-left transition-all bg-slate-50 dark:bg-black/30"
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white">
                      <span className="truncate">{rm.title}</span>
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-blue-500/15 text-blue-500">
                        {rm.id}
                      </span>
                    </div>
                    {rm.topic && <p className="text-[11px] text-slate-500 truncate mt-1">{rm.topic}</p>}
                    <div className="flex items-center gap-3 mt-2 text-[10px] text-slate-500">
                      <span className="text-emerald-500 font-semibold">{rm.online_count} online</span>
                      <span>{rm.messages_count} messages</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ACTIVE COLLABORATIVE ROOM VIEW
  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      <div ref={remoteAudioContainerRef} className="sr-only" />

      {/* Room Top Bar */}
      <div className="shrink-0 px-4 py-2.5 border-b border-slate-200 dark:border-white/10 bg-white/85 dark:bg-[#080d1c]/85 backdrop-blur-md flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              wsRef.current?.close();
              sttActiveRef.current = false;
              sttRef.current?.stop();
              cleanupWebRTC();
              setActiveRoom(null);
            }}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10"
            title="Leave Room"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold truncate text-slate-900 dark:text-white">{activeRoom.title}</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-300">
                {activeRoom.id}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-slate-500">
              <span className="inline-flex items-center gap-1 text-emerald-500 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {Math.max(1, onlinePeers.length)} Online:
              </span>
              <span className="truncate">
                {onlinePeers.length
                  ? onlinePeers
                      .map((p) =>
                        p.voice ? `${p.name} (Voice)` : p.name
                      )
                      .join(', ')
                  : displayName}
              </span>
              {connectedVoicePeers.length > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 font-semibold">
                  {connectedVoicePeers.length} audio live
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(inviteLink);
              setCopiedLink(true);
              setTimeout(() => setCopiedLink(false), 1800);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 hover:border-blue-500 text-[11px] font-semibold"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedLink ? 'Invite Copied' : 'Invite Link'}
          </button>

          {audioBlocked && (
            <button
              type="button"
              onClick={unlockBlockedAudio}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 text-black text-[11px] font-bold animate-pulse"
            >
              <Volume2 className="w-3.5 h-3.5" />
              Enable Room Audio
            </button>
          )}

          {rtcJoined && (
            <button
              type="button"
              onClick={toggleMicMute}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                micMuted
                  ? 'bg-amber-500/15 border-amber-500 text-amber-500'
                  : 'bg-emerald-500/15 border-emerald-500 text-emerald-500'
              }`}
            >
              {micMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {micMuted ? 'Unmute Mic' : 'Mic Live'}
            </button>
          )}

          <button
            type="button"
            onClick={toggleVoiceCall}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
              rtcJoined
                ? 'bg-emerald-500/15 border-emerald-500 text-emerald-600 dark:text-emerald-300'
                : 'border-slate-200 dark:border-white/10 hover:border-emerald-500'
            }`}
          >
            {rtcJoined ? <PhoneOff className="w-3.5 h-3.5" /> : <PhoneCall className="w-3.5 h-3.5" />}
            {rtcJoined ? 'Leave Voice' : 'Join Voice Call'}
          </button>

          <button
            type="button"
            onClick={toggleLiveMicTranscript}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
              sttActive
                ? 'bg-red-500/15 border-red-500 text-red-500 animate-pulse'
                : 'border-slate-200 dark:border-white/10 hover:border-blue-500'
            }`}
          >
            {sttActive ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            {sttActive ? 'Stop Transcribe' : 'Live Speech'}
          </button>

          <button
            type="button"
            onClick={() => setAutoSpeakAI((v) => !v)}
            title="Auto-speak AI Assistant responses"
            className={`p-1.5 rounded-lg border ${
              autoSpeakAI
                ? 'border-blue-500 bg-blue-500/15 text-blue-500'
                : 'border-slate-200 dark:border-white/10 text-slate-500'
            }`}
          >
            {autoSpeakAI ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Room Split Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Live Group Chat + AI Research Feed */}
        <div className="flex-1 flex flex-col min-w-0">
          {errorMsg && (
            <div className="mx-4 mt-2 p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-500">
              {errorMsg}
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 custom-scroll">
            {activeRoom.messages.length === 0 ? (
              <div className="text-center py-14 space-y-2 text-slate-500">
                <Bot className="w-8 h-8 mx-auto text-blue-500 opacity-75" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Room is live! Start talking, chatting, or tag <code className="text-blue-500">@assistant</code> to research together.
                </p>
                <p className="text-xs">
                  Share the invite link so everyone can join this Meet Room simultaneously.
                </p>
              </div>
            ) : (
              activeRoom.messages.map((m: RoomMessage) => {
                const isAI = m.kind === 'ai_research';
                return (
                  <div
                    key={m.id}
                    className={`p-4 rounded-2xl border ${
                      isAI
                        ? 'border-blue-500/30 bg-blue-500/[0.06] dark:bg-blue-950/25'
                        : 'border-slate-200 dark:border-white/10 bg-white/90 dark:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className={`font-bold ${
                            isAI ? 'text-blue-600 dark:text-blue-400 flex items-center gap-1' : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {isAI && <Sparkles className="w-3.5 h-3.5" />}
                          {m.sender}
                        </span>
                        {m.kind === 'transcript' && (
                          <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 font-semibold">
                            Voice
                          </span>
                        )}
                        <span className="text-[10px] font-mono text-slate-400">{m.timestamp}</span>
                      </div>

                      {!isAI && (
                        <button
                          type="button"
                          onClick={() => sendRoomMessage(`@assistant verify and research: ${m.text}`, true)}
                          className="text-[10px] px-2 py-0.5 rounded-md bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-300 font-semibold"
                        >
                          Research This
                        </button>
                      )}
                    </div>

                    {isAI ? (
                      <MarkdownRenderer
                        content={m.text}
                        citations={m.citations || []}
                        onCitationClick={() => setRightTab('sources')}
                      />
                    ) : (
                      <p className="text-sm text-slate-800 dark:text-slate-200">{m.text}</p>
                    )}
                  </div>
                );
              })
            )}

            {aiStatus.status === 'researching' && (
              <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center gap-2 text-xs text-blue-600 dark:text-blue-300">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{aiStatus.detail || 'Al-Research-Assistant researching for the room...'}</span>
              </div>
            )}
            <div ref={feedEndRef} />
          </div>

          {/* Room Composer */}
          <div className="shrink-0 p-3 sm:p-4 border-t border-slate-200 dark:border-white/10 bg-white/85 dark:bg-[#080d1c]/85 backdrop-blur-md space-y-2">
            <div className="flex gap-2">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendRoomMessage(undefined, false);
                  }
                }}
                placeholder="Discuss with the room or type '@assistant ...' to trigger shared research..."
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0d1426] text-sm outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => sendRoomMessage(undefined, false)}
                disabled={!chatInput.trim()}
                className="px-3.5 py-2 rounded-xl bg-slate-800 dark:bg-white/10 text-white text-xs font-semibold hover:opacity-90 disabled:opacity-40"
              >
                <Send className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => sendRoomMessage(undefined, true)}
                disabled={!chatInput.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-40"
              >
                <Sparkles className="w-3.5 h-3.5" /> Ask Room AI
              </button>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <div className="flex items-center gap-2">
                <span>AI Depth:</span>
                <select
                  value={roomMode}
                  onChange={(e) => setRoomMode(e.target.value as ResearchMode)}
                  className="px-2 py-0.5 rounded border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d1426] text-slate-800 dark:text-slate-100"
                >
                  <option value="standard">Standard</option>
                  <option value="deep_research">Deep Research</option>
                  <option value="literature_review">Academic</option>
                  <option value="swot">SWOT</option>
                </select>
              </div>
              <span>{selectedDocIds.length > 0 ? `${selectedDocIds.length} doc(s) shared with room` : 'Web + Academic Search active'}</span>
            </div>
          </div>
        </div>

        {/* Right Shared Epistemic & Knowledge Board */}
        <aside className="hidden lg:flex w-[390px] shrink-0 border-l border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1c] flex-col">
          <div className="p-2.5 border-b border-slate-200 dark:border-white/10">
            <div className="h-36 rounded-2xl bg-[#030612] border border-blue-500/20 relative overflow-hidden">
              <OrbScene
                audioAmplitude={sttActive || rtcJoined ? 0.55 : 0.14}
                aiState={aiStatus.status === 'researching' ? 2 : sttActive || rtcJoined ? 1 : 0}
              />
              <span className="absolute top-2 left-2 text-[9px] font-mono px-2 py-0.5 rounded bg-black/70 text-sky-300 border border-sky-500/30">
                {aiStatus.status === 'researching' ? 'ROOM AI RESEARCHING' : sttActive ? 'LIVE TRANSCRIPT' : 'MEET CORE'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 p-2.5 border-b border-slate-200 dark:border-white/10 text-[11px]">
            {[
              { id: 'sources', label: `Sources (${activeRoom.sources?.length || 0})`, icon: FileText },
              { id: 'epistemic', label: 'Facts', icon: CheckCircle2 },
              { id: 'conflicts', label: `Conflicts (${activeRoom.epistemic?.contradictions?.length || 0})`, icon: Scale },
              { id: 'actions', label: `Actions (${activeRoom.epistemic?.actions?.length || 0})`, icon: ListChecks },
              { id: 'graph', label: 'Map', icon: Network },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setRightTab(item.id as typeof rightTab)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg whitespace-nowrap font-medium ${
                    rightTab === item.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 custom-scroll text-xs">
            {rightTab === 'sources' &&
              (activeRoom.sources?.length ? (
                activeRoom.sources.map((s) => (
                  <div key={s.id} className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03]">
                    <div className="flex justify-between items-center text-[10px] text-blue-500 font-semibold">
                      <span>[{s.id}] {s.domain}</span>
                      {!s.url.startsWith('#') && (
                        <a href={s.url} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-white mt-1">{s.title}</div>
                    <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{s.snippet}</p>
                  </div>
                ))
              ) : (
                <p className="text-slate-400 text-center py-8">Shared web &amp; doc citations will sync here.</p>
              ))}

            {rightTab === 'epistemic' && (
              <div className="space-y-2">
                <div className="font-bold text-emerald-500 uppercase text-[10px]">Verified Facts</div>
                {(activeRoom.epistemic?.facts || []).map((f, i) => (
                  <div key={i} className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20">{f.statement}</div>
                ))}
                <div className="font-bold text-blue-500 uppercase text-[10px] pt-2">Hypotheses</div>
                {(activeRoom.epistemic?.hypotheses || []).map((h, i) => (
                  <div key={i} className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20">{h.statement}</div>
                ))}
              </div>
            )}

            {rightTab === 'conflicts' &&
              ((activeRoom.epistemic?.contradictions || []).length ? (
                activeRoom.epistemic.contradictions.map((c, i) => (
                  <div key={i} className="p-3 rounded-xl border border-red-500/30 bg-red-500/5 space-y-1.5">
                    <div className="font-bold text-red-500 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> {c.topic}
                    </div>
                    <p>{c.description}</p>
                    <div className="text-[11px] text-slate-500">A: {c.side_a}</div>
                    <div className="text-[11px] text-slate-500">B: {c.side_b}</div>
                  </div>
                ))
              ) : (
                <p className="text-slate-400 text-center py-8">No contradictions flagged in room discussion yet.</p>
              ))}

            {rightTab === 'actions' && (
              <div className="space-y-2">
                <div className="font-bold text-blue-500 uppercase text-[10px]">Team Decisions</div>
                {(activeRoom.epistemic?.decisions || []).map((d, i) => (
                  <div key={i} className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20">
                    {d.statement} {d.owner ? `(${d.owner})` : ''}
                  </div>
                ))}
                <div className="font-bold text-amber-500 uppercase text-[10px] pt-2">Action Items</div>
                {(activeRoom.epistemic?.actions || []).map((a, i) => (
                  <div key={i} className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20">
                    {a.description} {a.owner ? `— ${a.owner}` : ''}
                  </div>
                ))}
              </div>
            )}

            {rightTab === 'graph' && <KnowledgeGraphView graph={activeRoom.knowledge_graph} />}
          </div>
        </aside>
      </div>
    </div>
  );
}
