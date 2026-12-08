'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  HelpCircle,
  MessageSquareQuote,
  Network,
  Scale,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import KnowledgeGraphView from '@/components/research/KnowledgeGraphView';
import { ChartArtifact, EpistemicReport, KnowledgeGraphData, SourceItem } from '@/types/research';

interface Props {
  sources: SourceItem[];
  epistemic?: Partial<EpistemicReport>;
  knowledgeGraph?: Partial<KnowledgeGraphData>;
  chartData?: Partial<ChartArtifact>;
  highlightedSourceId?: number | null;
}

export default function EpistemicPanel({
  sources,
  epistemic,
  knowledgeGraph,
  chartData,
  highlightedSourceId,
}: Props) {
  const [tab, setTab] = useState<'sources' | 'verify' | 'conflicts' | 'graph' | 'timeline'>('sources');

  useEffect(() => {
    if (!highlightedSourceId) return;
    setTab('sources');
    const timer = setTimeout(() => {
      document
        .getElementById(`source-card-${highlightedSourceId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
    return () => clearTimeout(timer);
  }, [highlightedSourceId]);

  const facts = epistemic?.facts || [];
  const hypotheses = epistemic?.hypotheses || [];
  const opinions = epistemic?.opinions || [];
  const contradictions = epistemic?.contradictions || [];
  const timeline = epistemic?.timeline || [];
  const confidencePct = Math.round((epistemic?.overall_confidence ?? 0.8) * 100);
  const hallRisk = (epistemic?.hallucination_risk || 'low').toLowerCase();

  return (
    <div className="flex flex-col h-full">
      {/* Confidence & Verification Strip */}
      <div className="p-3 border-b border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02]">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
            <ShieldCheck className="w-4 h-4 text-blue-500" />
            <span>Sutradhar Verifier</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide ${
                confidencePct >= 75
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
              }`}
            >
              {confidencePct}% Confidence
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide ${
                hallRisk === 'low'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                  : hallRisk === 'medium'
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : 'bg-red-500/15 text-red-600 dark:text-red-300'
              }`}
            >
              {hallRisk} hallucination risk
            </span>
          </div>
        </div>
        {epistemic?.verification_summary && (
          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
            {epistemic.verification_summary}
          </p>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-2.5 border-b border-slate-200 dark:border-white/10 text-[11px]">
        {[
          { id: 'sources', label: `Sources (${sources.length})`, icon: FileText },
          { id: 'verify', label: `Facts/Opinions (${facts.length + opinions.length})`, icon: CheckCircle2 },
          { id: 'conflicts', label: `Conflicts (${contradictions.length})`, icon: Scale },
          { id: 'graph', label: 'Map & Charts', icon: Network },
          { id: 'timeline', label: `Timeline (${timeline.length})`, icon: Clock },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg whitespace-nowrap font-medium transition-colors ${
                active
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 custom-scroll">
        {tab === 'sources' && (
          <>
            {sources.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-8">
                Sources and citation previews will appear here during research.
              </p>
            ) : (
              sources.map((src) => {
                const isFocused = highlightedSourceId === src.id;
                const credPct = Math.round((src.credibility_score || 0.7) * 100);
                const qualPct = Math.round((src.citation_quality_score || 0.7) * 100);
                return (
                  <div
                    key={src.id}
                    id={`source-card-${src.id}`}
                    className={`rounded-xl p-3 border transition-all ${
                      isFocused
                        ? 'border-blue-500 bg-blue-500/10 shadow-md'
                        : 'border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-blue-600 text-white text-[10px] font-bold shrink-0">
                          {src.id}
                        </span>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                          {src.domain}
                        </span>
                        <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                          {src.source_type}
                        </span>
                      </div>
                      {!src.url.startsWith('#') && (
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-slate-400 hover:text-blue-500 shrink-0"
                          title="Open original source"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>

                    <h4 className="text-xs font-semibold text-slate-900 dark:text-white mt-1.5 leading-snug">
                      {src.title}
                    </h4>

                    <div className="flex flex-wrap items-center gap-2 mt-2 text-[10px] text-slate-500 dark:text-slate-400">
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        Credibility: {credPct}%
                      </span>
                      <span>Quality: {qualPct}%</span>
                      {src.published_date && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" /> {src.published_date}
                        </span>
                      )}
                      {src.page_num && <span className="text-purple-500 font-semibold">Page {src.page_num}</span>}
                    </div>

                    {src.supporting_passages?.length > 0 ? (
                      <div className="mt-2 space-y-1">
                        {src.supporting_passages.map((passage, pIdx) => (
                          <p
                            key={pIdx}
                            className="text-[11px] text-slate-700 dark:text-slate-300 bg-amber-500/10 border-l-2 border-amber-500/60 pl-2 py-1 rounded-r"
                          >
                            &ldquo;{passage}&rdquo;
                          </p>
                        ))}
                      </div>
                    ) : (
                      src.snippet && (
                        <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400 line-clamp-3">
                          {src.snippet}
                        </p>
                      )
                    )}

                    {src.rank_explanation && (
                      <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-white/5 text-[10px] font-mono text-slate-400">
                        Explainability: {src.rank_explanation}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </>
        )}

        {tab === 'verify' && (
          <div className="space-y-3">
            {epistemic?.uncertainty_notes && epistemic.uncertainty_notes.length > 0 && (
              <div className="rounded-xl p-3 bg-amber-500/10 border border-amber-500/30 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
                  <HelpCircle className="w-3.5 h-3.5" /> Uncertainty Notes
                </div>
                {epistemic.uncertainty_notes.map((n, i) => (
                  <p key={i} className="text-[11px] text-amber-800 dark:text-amber-200">• {n}</p>
                ))}
              </div>
            )}

            <div>
              <h5 className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-1.5 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> Verified Facts ({facts.length})
              </h5>
              <div className="space-y-2">
                {facts.map((f, i) => (
                  <div key={i} className="p-2.5 rounded-xl bg-emerald-500/5 border border-emerald-500/20 text-xs">
                    <p className="text-slate-800 dark:text-slate-100">{f.statement}</p>
                    <div className="mt-1 text-[10px] text-emerald-600 dark:text-emerald-400">
                      Sources: {f.supporting_source_ids?.map((id) => `[${id}]`).join(' ') || 'N/A'} · {f.confidence}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h5 className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 mb-1.5 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> Hypotheses &amp; Speculation ({hypotheses.length})
              </h5>
              <div className="space-y-2">
                {hypotheses.map((h, i) => (
                  <div key={i} className="p-2.5 rounded-xl bg-blue-500/5 border border-blue-500/20 text-xs">
                    <p className="text-slate-800 dark:text-slate-100">{h.statement}</p>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h5 className="text-[11px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400 mb-1.5 flex items-center gap-1.5">
                <MessageSquareQuote className="w-3.5 h-3.5" /> Opinions &amp; Perspectives ({opinions.length})
              </h5>
              <div className="space-y-2">
                {opinions.map((o, i) => (
                  <div key={i} className="p-2.5 rounded-xl bg-purple-500/5 border border-purple-500/20 text-xs">
                    <p className="text-slate-800 dark:text-slate-100">{o.statement}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'conflicts' && (
          <div className="space-y-3">
            {contradictions.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-500 dark:text-slate-400">
                No major cross-source contradictions detected across retrieved evidence.
              </div>
            ) : (
              contradictions.map((c, idx) => (
                <div key={idx} className="rounded-xl p-3 border border-red-500/30 bg-red-500/5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-red-600 dark:text-red-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" /> {c.topic}
                    </span>
                    <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-red-500/15 text-red-600 dark:text-red-300">
                      {c.severity}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-700 dark:text-slate-300">{c.description}</p>
                  <div className="grid grid-cols-1 gap-2 pt-1">
                    <div className="p-2 rounded-lg bg-white dark:bg-black/30 border border-slate-200 dark:border-white/10 text-[11px]">
                      <div className="font-semibold text-blue-600 dark:text-blue-300 mb-0.5">
                        Claim A {c.side_a_sources?.map((s) => `[${s}]`).join(' ')}
                      </div>
                      <p className="text-slate-700 dark:text-slate-300">{c.side_a}</p>
                    </div>
                    <div className="p-2 rounded-lg bg-white dark:bg-black/30 border border-slate-200 dark:border-white/10 text-[11px]">
                      <div className="font-semibold text-amber-600 dark:text-amber-300 mb-0.5">
                        Counterclaim B {c.side_b_sources?.map((s) => `[${s}]`).join(' ')}
                      </div>
                      <p className="text-slate-700 dark:text-slate-300">{c.side_b}</p>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'graph' && <KnowledgeGraphView graph={knowledgeGraph} chart={chartData} />}

        {tab === 'timeline' && (
          <div className="space-y-3 pl-2">
            {timeline.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-8">
                No chronological timeline events extracted for this query.
              </p>
            ) : (
              timeline.map((ev, idx) => (
                <div key={idx} className="relative pl-4 border-l-2 border-blue-500/40 pb-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-blue-500 absolute -left-[6px] top-1" />
                  <div className="text-[10px] font-mono font-semibold text-blue-600 dark:text-blue-400">
                    {ev.date_or_step}
                  </div>
                  <p className="text-xs text-slate-800 dark:text-slate-200 mt-0.5">{ev.event}</p>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
