'use client';

import React, { useMemo, useState } from 'react';
import { ChartArtifact, KnowledgeGraphData, GraphNode } from '@/types/research';
import { Network, BarChart3 } from 'lucide-react';

interface Props {
  graph?: Partial<KnowledgeGraphData>;
  chart?: Partial<ChartArtifact>;
}

const NODE_COLORS: Record<string, string> = {
  query: '#3b82f6',
  concept: '#8b5cf6',
  fact: '#10b981',
  source: '#06b6d4',
  contradiction: '#ef4444',
  entity: '#f59e0b',
};

export default function KnowledgeGraphView({ graph, chart }: Props) {
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const nodes = useMemo(() => (graph?.nodes || []).slice(0, 14), [graph]);
  const edges = useMemo(() => graph?.edges || [], [graph]);

  // Deterministic radial layout centered on first node (query)
  const positioned = useMemo(() => {
    const cx = 230;
    const cy = 150;
    const map = new Map<string, { x: number; y: number; node: GraphNode }>();
    nodes.forEach((node, idx) => {
      if (idx === 0) {
        map.set(node.id, { x: cx, y: cy, node });
      } else {
        const angle = ((idx - 1) / Math.max(1, nodes.length - 1)) * Math.PI * 2 - Math.PI / 2;
        const radius = idx % 2 === 0 ? 112 : 84;
        map.set(node.id, {
          x: cx + Math.cos(angle) * radius * 1.35,
          y: cy + Math.sin(angle) * radius,
          node,
        });
      }
    });
    return map;
  }, [nodes]);

  const chartPoints = chart?.points || [];
  const maxVal = Math.max(1, ...chartPoints.map((p) => Math.abs(Number(p.value) || 0)));

  return (
    <div className="space-y-4">
      {/* Interactive Knowledge Graph */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] p-3">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Network className="w-4 h-4 text-purple-500" />
            <span>Interactive Research Map</span>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[10px]">
            {Object.entries(NODE_COLORS).map(([type, color]) => (
              <span key={type} className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
                {type}
              </span>
            ))}
          </div>
        </div>

        {nodes.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
            Ask a research question to generate an interactive knowledge graph.
          </p>
        ) : (
          <svg viewBox="0 0 460 300" className="w-full h-64 rounded-xl bg-white dark:bg-black/30 border border-slate-200/70 dark:border-white/5">
            {edges.map((edge, idx) => {
              const a = positioned.get(edge.source);
              const b = positioned.get(edge.target);
              if (!a || !b) return null;
              const isConflict = edge.relation.toLowerCase().includes('contradict');
              const mx = (a.x + b.x) / 2;
              const my = (a.y + b.y) / 2;
              return (
                <g key={`${edge.source}-${edge.target}-${idx}`}>
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={isConflict ? '#ef4444' : '#64748b'}
                    strokeOpacity={isConflict ? 0.8 : 0.35}
                    strokeWidth={isConflict ? 1.8 : 1.1}
                    strokeDasharray={isConflict ? '4 2' : undefined}
                  />
                  <text
                    x={mx}
                    y={my - 3}
                    textAnchor="middle"
                    className="fill-slate-400 dark:fill-slate-500 text-[8px] select-none"
                  >
                    {edge.relation}
                  </text>
                </g>
              );
            })}

            {Array.from(positioned.values()).map(({ x, y, node }) => {
              const color = NODE_COLORS[node.node_type] || '#64748b';
              const isSelected = selectedNode?.id === node.id;
              return (
                <g
                  key={node.id}
                  onClick={() => setSelectedNode(node)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={x}
                    cy={y}
                    r={isSelected ? 18 : node.node_type === 'query' ? 16 : 12}
                    fill={color}
                    fillOpacity={0.22}
                    stroke={color}
                    strokeWidth={isSelected ? 2.5 : 1.5}
                  />
                  <circle cx={x} cy={y} r={4} fill={color} />
                  <text
                    x={x}
                    y={y + 22}
                    textAnchor="middle"
                    className="fill-slate-700 dark:fill-slate-200 text-[9px] font-medium select-none"
                  >
                    {node.label.length > 22 ? node.label.slice(0, 20) + '…' : node.label}
                  </text>
                </g>
              );
            })}
          </svg>
        )}

        {selectedNode && (
          <div className="mt-2 p-2.5 rounded-lg bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs">
            <span className="uppercase tracking-wider text-[10px] font-bold text-blue-500 mr-2">
              {selectedNode.node_type}
            </span>
            <span className="text-slate-800 dark:text-slate-100 font-medium">{selectedNode.label}</span>
          </div>
        )}
      </div>

      {/* Auto-Extracted Comparison / Trend Chart */}
      {chartPoints.length > 0 && chart?.chart_type !== 'none' && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] p-3">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <BarChart3 className="w-4 h-4 text-emerald-500" />
              <span>{chart?.title || 'Extracted Data Chart'}</span>
            </div>
            {chart?.unit && <span className="text-[10px] text-slate-500">{chart.unit}</span>}
          </div>
          <div className="space-y-2">
            {chartPoints.slice(0, 8).map((pt, i) => {
              const pct = Math.max(4, Math.min(100, (Math.abs(Number(pt.value) || 0) / maxVal) * 100));
              return (
                <div key={i} className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-700 dark:text-slate-300">
                    <span className="truncate pr-2">{pt.label}</span>
                    <span className="font-mono font-semibold">
                      {pt.value} {chart?.unit || ''}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-blue-500 to-emerald-400 transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
