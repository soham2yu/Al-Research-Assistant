'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Sparkles } from 'lucide-react';
import { ResearchAPI } from '@/lib/api';
import { ResearchMessage, ResearchThreadSummary } from '@/types/research';
import MarkdownRenderer from '@/components/research/MarkdownRenderer';
import EpistemicPanel from '@/components/research/EpistemicPanel';

export default function SharedThreadPage() {
  const params = useParams();
  const slug = String(params?.slug || '');
  const [thread, setThread] = useState<ResearchThreadSummary | null>(null);
  const [messages, setMessages] = useState<ResearchMessage[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!slug) return;
    ResearchAPI.getSharedThread(slug)
      .then((res) => {
        setThread(res.thread);
        setMessages(res.messages);
      })
      .catch(() => setError('Shared research snapshot not found or expired.'));
  }, [slug]);

  const latestAssistant = [...messages].reverse().find((m) => m.role === 'assistant');

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#050814] text-slate-900 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-white/10 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline">
            <ArrowLeft className="w-4 h-4" /> Back to Al-Research-Assistant
          </Link>
          <span className="text-slate-400">|</span>
          <span className="text-sm font-bold flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-blue-500" /> {thread?.title || 'Shared Research'}
          </span>
        </div>
        <span className="text-[11px] px-2.5 py-1 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-300 font-semibold">
          Read-Only Shared Snapshot
        </span>
      </header>

      {error ? (
        <div className="max-w-xl mx-auto mt-20 p-6 rounded-2xl border border-red-500/30 bg-red-500/10 text-center text-sm text-red-500">
          {error}
        </div>
      ) : (
        <main className="max-w-7xl mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-5">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`p-5 rounded-2xl border ${
                  m.role === 'user'
                    ? 'bg-blue-600/10 border-blue-500/30'
                    : 'bg-white dark:bg-white/[0.03] border-slate-200 dark:border-white/10'
                }`}
              >
                <div className="text-[11px] uppercase tracking-wider font-bold text-slate-500 mb-2">
                  {m.role === 'user' ? 'Query' : 'Research Synthesis'}
                </div>
                <MarkdownRenderer content={m.content} citations={m.citations} />
              </div>
            ))}
          </div>
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.02] h-[78vh] overflow-hidden">
            {latestAssistant && (
              <EpistemicPanel
                sources={latestAssistant.citations || []}
                epistemic={latestAssistant.epistemic}
                knowledgeGraph={latestAssistant.knowledge_graph}
                chartData={latestAssistant.chart_data}
              />
            )}
          </div>
        </main>
      )}
    </div>
  );
}
