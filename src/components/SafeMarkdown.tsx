import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface SafeMarkdownProps {
  content: string;
  className?: string;
  compact?: boolean;
}

function isSafeHref(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:';
  } catch {
    return false;
  }
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches: [label](href) | `code` | **bold** | *italic*
  const tokenRegex = /\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*\n]+)\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const key = `${keyPrefix}-${idx++}`;
    if (match[1] !== undefined && match[2] !== undefined) {
      const label = match[1];
      const href = match[2].trim();
      if (isSafeHref(href)) {
        const external = href.startsWith('http://') || href.startsWith('https://');
        nodes.push(
          <a
            key={key}
            href={href}
            target={external ? '_blank' : undefined}
            rel={external ? 'noopener noreferrer nofollow' : undefined}
            className="text-[#2563EB] hover:text-[#1D4ED8] underline underline-offset-2 font-medium break-words"
          >
            {label}
          </a>
        );
      } else {
        nodes.push(<span key={key}>{label}</span>);
      }
    } else if (match[3] !== undefined) {
      nodes.push(
        <code
          key={key}
          className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200/80 text-[#0B1537] font-mono text-[0.86em] break-words"
        >
          {match[3]}
        </code>
      );
    } else if (match[4] !== undefined) {
      nodes.push(
        <strong key={key} className="font-semibold text-[#0B1537]">
          {match[4]}
        </strong>
      );
    } else if (match[5] !== undefined) {
      nodes.push(
        <em key={key} className="italic">
          {match[5]}
        </em>
      );
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="my-2.5 rounded-xl overflow-hidden border border-slate-200 bg-[#0B1537] text-slate-100 shadow-xs">
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#102A56] border-b border-white/10 text-[11px] font-mono text-blue-200">
        <span>{language || 'code'}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copié' : 'Copier'}</span>
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-xs leading-relaxed font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
}

/**
 * Pure React Markdown renderer with strict XSS safety (no dangerouslySetInnerHTML).
 */
export function SafeMarkdown({ content, className = '', compact = false }: SafeMarkdownProps) {
  const lines = (content || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim().slice(0, 24);
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(<CodeBlock key={`b-${blockKey++}`} language={lang} code={codeLines.join('\n')} />);
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`b-${blockKey++}`} className="my-3 border-slate-200" />);
      i++;
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const k = `b-${blockKey++}`;
      if (level === 1) {
        blocks.push(
          <h2
            key={k}
            className={`${compact ? 'text-sm mt-2.5' : 'text-base mt-4'} font-bold text-[#0B1537] tracking-tight`}
          >
            {renderInline(text, k)}
          </h2>
        );
      } else if (level === 2) {
        blocks.push(
          <h3
            key={k}
            className={`${compact ? 'text-[13px] mt-2.5' : 'text-sm mt-3.5'} font-bold text-[#0B1537] border-b border-blue-100 pb-1`}
          >
            {renderInline(text, k)}
          </h3>
        );
      } else {
        blocks.push(
          <h4
            key={k}
            className={`${compact ? 'text-xs mt-2' : 'text-[13px] mt-2.5'} font-semibold text-[#102A56]`}
          >
            {renderInline(text, k)}
          </h4>
        );
      }
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const k = `b-${blockKey++}`;
      blocks.push(
        <blockquote
          key={k}
          className="my-2 pl-3 py-1.5 border-l-2 border-[#2563EB] bg-[#EFF6FF]/60 rounded-r-lg text-slate-700 text-xs leading-relaxed"
        >
          {quoteLines.map((ql, qi) => (
            <p key={`${k}-q-${qi}`}>{renderInline(ql, `${k}-q-${qi}`)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Markdown table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(lines[i + 1])
    ) {
      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      const k = `b-${blockKey++}`;
      blocks.push(
        <div key={k} className="my-2.5 overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[#EFF6FF] text-[#0B1537]">
              <tr>
                {headers.map((h, hi) => (
                  <th key={`${k}-h-${hi}`} className="px-3 py-2 font-semibold border-b border-slate-200">
                    {renderInline(h, `${k}-h-${hi}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, ri) => (
                <tr key={`${k}-r-${ri}`}>
                  {headers.map((_, ci) => (
                    <td key={`${k}-r-${ri}-c-${ci}`} className="px-3 py-1.5 text-slate-700 align-top">
                      {renderInline(r[ci] || '', `${k}-r-${ri}-c-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      const k = `b-${blockKey++}`;
      blocks.push(
        <ul key={k} className="my-1.5 pl-4 space-y-1 list-disc marker:text-[#2563EB]">
          {items.map((it, ii) => (
            <li key={`${k}-li-${ii}`} className="leading-relaxed">
              {renderInline(it, `${k}-li-${ii}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      const k = `b-${blockKey++}`;
      blocks.push(
        <ol key={k} className="my-1.5 pl-4 space-y-1 list-decimal marker:text-[#2563EB] marker:font-semibold">
          {items.map((it, ii) => (
            <li key={`${k}-ol-${ii}`} className="leading-relaxed">
              {renderInline(it, `${k}-ol-${ii}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph
    const paraLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('>') &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    const k = `b-${blockKey++}`;
    blocks.push(
      <p key={k} className="leading-relaxed break-words">
        {renderInline(paraLines.join(' '), k)}
      </p>
    );
  }

  return (
    <div className={`${compact ? 'space-y-1.5 text-xs' : 'space-y-2 text-[13px]'} text-slate-700 ${className}`}>
      {blocks}
    </div>
  );
}
