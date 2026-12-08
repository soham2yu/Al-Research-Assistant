'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import {
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  GitCompare,
  Lock,
  Network,
  Orbit,
  Sparkles,
  Users,
} from 'lucide-react';

const OrbScene = dynamic(() => import('@/components/ParticleOrb/OrbScene'), { ssr: false });

interface LandingShowcaseProps {
  onOpenAuth: (initialMode: 'signin' | 'signup') => void;
}

export default function LandingShowcase({ onOpenAuth }: LandingShowcaseProps) {
  return (
    <div className="min-h-screen bg-[#030308] text-white selection:bg-violet-500/30 overflow-x-hidden">
      {/* Subtle Ambient Top Radial Glow */}
      <div
        className="pointer-events-none fixed inset-0 z-0 opacity-60"
        style={{
          backgroundImage:
            'radial-gradient(ellipse 65% 45% at 72% 18%, rgba(124, 58, 237, 0.16), transparent 65%), radial-gradient(ellipse 50% 40% at 22% 12%, rgba(56, 189, 248, 0.08), transparent 60%)',
        }}
      />

      {/* TOP NAVIGATION BAR */}
      <header className="relative z-20 max-w-7xl mx-auto px-0 sm:px-0 h-20 flex items-center justify-between gap-3">
        <div className="flex items-center gap-10">
          <a href="#top" className="flex items-center gap-3 group">
            <span className="text-base font-bold tracking-tight text-white">Al-Research-Assistant</span>
          </a>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onOpenAuth('signin')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white/80 hover:text-white transition-colors"
          >
            <Lock className="w-3.5 h-3.5 text-white/50" />
            <span>Login</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenAuth('signup')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-black text-sm font-semibold hover:bg-slate-100 transition-all shadow-lg shadow-white/10 whitespace-nowrap shrink-0"
          >
            <span>Get started</span>
          </button>
        </div>
      </header>

      {/* HERO SECTION */}
      <main id="top" className="relative z-20 max-w-8xl mx-auto px-6 sm:px-9 pt-8 sm:pt-12 pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-6 items-center">
          {/* LEFT EDITORIAL HEADLINE */}
          <div className="lg:col-span-6 space-y-7">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-white/10 bg-white/[0.04] text-xs font-medium text-violet-300">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span>Autonomous Research OS · Sign in required for workspace access</span>
            </div>

            <h1 className="text-4xl sm:text-6xl xl:text-[62px] font-medium tracking-[-0.03em] leading-[1.06] text-white">
              Intelligent research solutions for modern teams
            </h1>

            <p className="text-base sm:text-lg text-white/55 max-w-xl leading-relaxed">
              Multi-step web &amp; arXiv synthesis, page-level document RAG, epistemic contradiction detection, and real-time collaborative Meet Rooms — grounded strictly in verifiable sources.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => onOpenAuth('signup')}
                className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-xl bg-white text-black text-sm font-semibold hover:bg-slate-100 transition-all shadow-xl shadow-white/10"
              >
                <span>Get started</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onOpenAuth('signin')}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl border border-white/15 bg-white/[0.03] hover:bg-white/[0.08] text-white text-sm font-medium transition-all"
              >
                <span>Open Meet Room</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-3 text-xs text-white/45">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400" />
                Strict Auth-Gated Research
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-violet-400" />
                Gemini · Ollama · OpenAI Router
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                PDF · DOCX · BibTeX Exports
              </span>
            </div>
          </div>

          {/* RIGHT UNOBSTRUCTED 3D LUMINOUS ORBITAL SCENE */}
          <div className="lg:col-span-6 relative h-[360px] sm:h-[440px] lg:h-[520px] flex items-center justify-center">
            <div className="pointer-events-none absolute inset-10 rounded-full bg-gradient-to-tr from-violet-600/20 via-indigo-500/15 to-cyan-400/20 blur-3xl" />
            <div className="relative w-full h-full">
              <OrbScene audioAmplitude={0.18} aiState={0} />
            </div>
          </div>
        </div>

        {/* FRAMED DASHBOARD SHOWCASE PREVIEW (INSPIRED BY GPT X WORKSPACE FRAME) */}
        <section id="observatory" className="mt-6 sm:mt-10 relative z-20">
          <div className="rounded-3xl border border-white/15 bg-[#090b14]/95 shadow-[0_40px_140px_-30px_rgba(124,58,237,0.35)] overflow-hidden">
            {/* Showcase Top Window Bar */}
            <div className="px-6 py-4 border-b border-white/10 bg-white/[0.02] flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500 to-cyan-500 flex items-center justify-center">
                  <Orbit className="w-3.5 h-3.5 text-white" />
                </div>
                <span className="text-sm font-semibold tracking-tight text-white">Al-Research-Assistant Observatory</span>
              </div>

              <div className="hidden sm:flex items-center gap-6 text-xs text-white/60">
                <div className="flex items-center gap-2">
                  <span>Epistemic Verification:</span>
                  <span className="text-emerald-400 font-semibold">Active</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span>Grounding Score:</span>
                  <div className="w-24 h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full w-[92%] rounded-full bg-gradient-to-r from-violet-500 to-cyan-400" />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenAuth('signin')}
                className="text-xs font-semibold px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors inline-flex items-center gap-1.5"
              >
                <Lock className="w-3 h-3" />
                <span>Sign in to launch</span>
              </button>
            </div>

            {/* Showcase Interior Preview Columns */}
            <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/10">
              {/* Left Rail Mock */}
              <div className="lg:col-span-3 p-5 space-y-4 bg-[#070911]">
                <div className="text-[11px] font-mono uppercase tracking-wider text-white/40">
                  Workspace Modules
                </div>
                <div className="space-y-1.5 text-xs">
                  {[
                    { icon: Sparkles, label: 'Deep Research Synthesis', active: true },
                    { icon: Users, label: 'Team Meet Room (WebRTC)', active: false },
                    { icon: FileSpreadsheet, label: 'Document Vault RAG', active: false },
                    { icon: GitCompare, label: 'Contradiction & Fact Audit', active: false },
                    { icon: Network, label: 'Knowledge Graph Map', active: false },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => onOpenAuth('signin')}
                        className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors ${
                          item.active
                            ? 'bg-gradient-to-r from-violet-600/25 to-cyan-500/15 border border-violet-500/30 text-white font-medium'
                            : 'text-white/55 hover:text-white hover:bg-white/[0.04]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Center Synthesis Stage Preview */}
              <div className="lg:col-span-6 p-6 sm:p-8 space-y-5 bg-[#090b14]">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-mono text-cyan-400">SAMPLE SYNTHESIS BRIEF</span>
                  <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300">
                    0 Unverified Claims
                  </span>
                </div>

                <div className="p-5 rounded-2xl border border-white/10 bg-[#05070e] space-y-3">
                  <div className="text-sm font-semibold text-white">
                    Test-Time Compute Scaling vs. Pretraining Parameter Growth
                  </div>
                  <p className="text-xs sm:text-sm text-white/65 leading-relaxed">
                    Verification-guided tree search allocates dynamic inference compute to multi-step reasoning tasks, delivering consistent pass@1 gains across mathematical and coding benchmarks without expanding base weights{' '}
                    <span className="inline-flex px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 font-mono text-[10px]">
                      [1]
                    </span>{' '}
                    while hybrid BM25 + dense vector reranking constrains unsupported claims{' '}
                    <span className="inline-flex px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-mono text-[10px]">
                      [2]
                    </span>
                    .
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap gap-2 text-[11px] text-white/50">
                    <span className="px-2.5 py-1 rounded-lg border border-white/10 bg-white/[0.02]">
                      arXiv.org [1]
                    </span>
                    <span className="px-2.5 py-1 rounded-lg border border-white/10 bg-white/[0.02]">
                      OpenAlex [2]
                    </span>
                    <span className="px-2.5 py-1 rounded-lg border border-white/10 bg-white/[0.02]">
                      Uploaded PDF p.4 [3]
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenAuth('signup')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-black text-xs font-semibold hover:bg-slate-100 transition-colors"
                  >
                    <span>Unlock Observatory</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Right Audit Summary Mock */}
              <div className="lg:col-span-3 p-5 space-y-4 bg-[#070911]">
                <div className="text-[11px] font-mono uppercase tracking-wider text-white/40">
                  Epistemic Audit
                </div>
                <div className="space-y-3">
                  <div className="p-3.5 rounded-xl border border-white/10 bg-white/[0.02] space-y-1">
                    <div className="text-[11px] text-white/45">Source Credibility</div>
                    <div className="text-lg font-semibold text-white">94% Verified</div>
                  </div>
                  <div className="p-3.5 rounded-xl border border-white/10 bg-white/[0.02] space-y-1">
                    <div className="text-[11px] text-white/45">Contradiction Engine</div>
                    <div className="text-sm font-medium text-emerald-300">Cross-source consensus check</div>
                  </div>
                  <div className="p-3.5 rounded-xl border border-white/10 bg-white/[0.02] space-y-1">
                    <div className="text-[11px] text-white/45">Team Meet Room</div>
                    <div className="text-sm font-medium text-violet-300">Live @assistant co-pilot</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
