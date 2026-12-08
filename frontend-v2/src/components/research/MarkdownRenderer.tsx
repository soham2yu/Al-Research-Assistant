'use client';

import React, { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { Check, Copy } from 'lucide-react';
import { SourceItem } from '@/types/research';

interface Props {
  content: string;
  citations?: SourceItem[];
  onCitationClick?: (sourceId: number) => void;
}

function CodeBlock({ className, children }: { className?: string; children: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  const lang = className?.replace('language-', '') || 'code';
  const codeText = String(children).replace(/\n$/, '');

  const copy = () => {
    navigator.clipboard.writeText(codeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-4 rounded-xl overflow-hidden border border-slate-300/60 dark:border-white/10 bg-slate-950 text-slate-100 shadow-sm">
      <div className="flex items-center justify-between px-4 py-2 bg-slate-900/90 border-b border-white/10 text-[11px] font-mono uppercase tracking-wider text-slate-400">
        <span>{lang}</span>
        <button
          onClick={copy}
          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded hover:bg-white/10 text-slate-300 transition-colors"
          type="button"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-xs leading-relaxed font-mono">
        <code className={className}>{codeText}</code>
      </pre>
    </div>
  );
}

export default function MarkdownRenderer({ content, citations = [], onCitationClick }: Props) {
  // Convert inline [1], [2], [1, p.3] into interactive Markdown links #cite-1 so react-markdown renders clickable citation badges safely
  const transformed = useMemo(() => {
    if (!content) return '';
    return content.replace(/\[(\d+)(?:,\s*p\.?\s*(\d+))?\]/g, (_m, num, page) => {
      const label = page ? `${num} · p.${page}` : `${num}`;
      return `[${label}](#cite-${num})`;
    });
  }, [content]);

  const citationMap = useMemo(() => {
    const map = new Map<number, SourceItem>();
    for (const s of citations) map.set(s.id, s);
    return map;
  }, [citations]);

  return (
    <div className="max-w-none text-sm leading-7 text-slate-800 dark:text-slate-200 break-words space-y-2.5">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          p({ children }) {
            return <p className="my-2 leading-7 text-slate-800 dark:text-slate-200">{children}</p>;
          },
          strong({ children }) {
            return <strong className="font-semibold text-slate-950 dark:text-white">{children}</strong>;
          },
          hr() {
            return <hr className="my-4 border-slate-200 dark:border-white/10" />;
          },
          h4({ children }) {
            return <h4 className="text-sm font-semibold mt-3 mb-1 text-slate-900 dark:text-white">{children}</h4>;
          },
          a({ href, children }) {
            if (href?.startsWith('#cite-')) {
              const id = Number(href.replace('#cite-', ''));
              const src = citationMap.get(id);
              return (
                <button
                  type="button"
                  title={src ? `${src.title} (${src.domain})` : `Source ${id}`}
                  onClick={() => onCitationClick?.(id)}
                  className="inline-flex items-center justify-center px-1.5 py-0.5 mx-0.5 text-[11px] font-semibold rounded-md bg-blue-500/15 text-blue-600 dark:text-blue-300 border border-blue-500/30 hover:bg-blue-500/30 transition-colors align-baseline cursor-pointer"
                >
                  {children}
                </button>
              );
            }
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 dark:text-blue-400 underline underline-offset-2 hover:text-blue-500"
              >
                {children}
              </a>
            );
          },
          code({ className, children }) {
            const isInline = !className && !String(children).includes('\n');
            if (isInline) {
              return (
                <code className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-white/10 text-blue-700 dark:text-blue-300 font-mono text-xs">
                  {children}
                </code>
              );
            }
            return <CodeBlock className={className}>{children}</CodeBlock>;
          },
          table({ children }) {
            return (
              <div className="my-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
                <table className="w-full text-left border-collapse text-xs">{children}</table>
              </div>
            );
          },
          th({ children }) {
            return (
              <th className="px-3 py-2.5 bg-slate-100 dark:bg-white/5 font-semibold text-slate-900 dark:text-white border-b border-slate-200 dark:border-white/10">
                {children}
              </th>
            );
          },
          td({ children }) {
            return (
              <td className="px-3 py-2 border-b border-slate-100 dark:border-white/5 text-slate-700 dark:text-slate-300">
                {children}
              </td>
            );
          },
          h1({ children }) {
            return <h1 className="text-xl font-bold mt-5 mb-2 text-slate-900 dark:text-white">{children}</h1>;
          },
          h2({ children }) {
            return <h2 className="text-lg font-semibold mt-4 mb-2 text-slate-900 dark:text-white">{children}</h2>;
          },
          h3({ children }) {
            return <h3 className="text-base font-semibold mt-3 mb-1.5 text-slate-900 dark:text-white">{children}</h3>;
          },
          ul({ children }) {
            return <ul className="list-disc pl-5 my-2 space-y-1">{children}</ul>;
          },
          ol({ children }) {
            return <ol className="list-decimal pl-5 my-2 space-y-1">{children}</ol>;
          },
          blockquote({ children }) {
            return (
              <blockquote className="border-l-4 border-blue-500/60 pl-4 py-1 my-3 italic text-slate-600 dark:text-slate-300 bg-blue-500/5 rounded-r-lg">
                {children}
              </blockquote>
            );
          },
        }}
      >
        {transformed}
      </ReactMarkdown>
    </div>
  );
}
