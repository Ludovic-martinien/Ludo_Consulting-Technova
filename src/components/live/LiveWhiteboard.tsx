import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Eraser,
  Highlighter,
  Lock,
  Minus,
  Pen,
  Square,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';
import type { WhiteboardStroke } from '../../lib/liveClass/types';

interface Props {
  strokes: WhiteboardStroke[];
  canDraw: boolean;
  isModerator: boolean;
  authorId: number;
  authorName: string;
  onAddStroke: (stroke: WhiteboardStroke) => void;
  onUndo: () => void;
  onClear: () => void;
  onToggleLearnerDraw?: () => void;
  allowLearnerWhiteboard?: boolean;
}

const COLORS = ['#0B1537', '#2563EB', '#DC2626', '#059669', '#D97706', '#7C3AED', '#FFFFFF'];

export function LiveWhiteboard({
  strokes,
  canDraw,
  isModerator,
  authorId,
  authorName,
  onAddStroke,
  onUndo,
  onClear,
  onToggleLearnerDraw,
  allowLearnerWhiteboard,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [tool, setTool] = useState<WhiteboardStroke['tool']>('pen');
  const [color, setColor] = useState('#2563EB');
  const [width, setWidth] = useState(3);
  const [draft, setDraft] = useState<WhiteboardStroke | null>(null);
  const [textInput, setTextInput] = useState('');
  const [textAnchor, setTextAnchor] = useState<{ x: number; y: number } | null>(null);
  const drawingRef = useRef(false);

  const renderAll = (list: WhiteboardStroke[], currentDraft: WhiteboardStroke | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Clean white background with subtle pedagogical dot grid
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#E2E8F0';
    const step = 28;
    for (let gx = step; gx < w; gx += step) {
      for (let gy = step; gy < h; gy += step) {
        ctx.fillRect(gx, gy, 1.5, 1.5);
      }
    }

    const drawStroke = (s: WhiteboardStroke) => {
      if (!s.points || s.points.length === 0) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (s.tool === 'eraser') {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = Math.max(12, s.width * 4);
      } else if (s.tool === 'highlighter') {
        ctx.globalAlpha = 0.28;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = Math.max(14, s.width * 4.5);
      } else {
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.width;
      }

      if (s.tool === 'text' && s.text) {
        ctx.fillStyle = s.color;
        ctx.font = `600 ${Math.max(14, s.width * 5)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(s.text, s.points[0].x * w, s.points[0].y * h);
        ctx.restore();
        return;
      }

      if (s.tool === 'line' && s.points.length >= 2) {
        const a = s.points[0];
        const b = s.points[s.points.length - 1];
        ctx.beginPath();
        ctx.moveTo(a.x * w, a.y * h);
        ctx.lineTo(b.x * w, b.y * h);
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (s.tool === 'rect' && s.points.length >= 2) {
        const a = s.points[0];
        const b = s.points[s.points.length - 1];
        ctx.strokeRect(a.x * w, a.y * h, (b.x - a.x) * w, (b.y - a.y) * h);
        ctx.restore();
        return;
      }

      ctx.beginPath();
      ctx.moveTo(s.points[0].x * w, s.points[0].y * h);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x * w, s.points[i].y * h);
      }
      ctx.stroke();
      ctx.restore();
    };

    for (const s of list) drawStroke(s);
    if (currentDraft) drawStroke(currentDraft);
  };

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      const targetW = Math.max(320, Math.floor(rect.width));
      const targetH = Math.max(240, Math.floor(rect.height));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      renderAll(strokes, draft);
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(container);
    return () => ro.disconnect();
  }, [strokes, draft]);

  useEffect(() => {
    renderAll(strokes, draft);
  }, [strokes, draft]);

  const getNormPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canDraw) return;
    const pt = getNormPoint(e);
    if (tool === 'text') {
      setTextAnchor(pt);
      setTextInput('');
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    setDraft({
      id: `st-${authorId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tool,
      color,
      width,
      points: [pt],
      authorId,
      authorName,
      createdAt: Date.now(),
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canDraw) return;
    const pt = getNormPoint(e);
    setDraft((prev) => {
      if (!prev) return null;
      if (prev.tool === 'line' || prev.tool === 'rect') {
        return { ...prev, points: [prev.points[0], pt] };
      }
      if (prev.points.length >= 480) return prev;
      return { ...prev, points: [...prev.points, pt] };
    });
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (draft && draft.points.length >= 1) {
      const normalized =
        draft.points.length === 1
          ? {
              ...draft,
              points: [
                draft.points[0],
                { x: Math.min(1, draft.points[0].x + 0.002), y: draft.points[0].y },
              ],
            }
          : draft;
      onAddStroke(normalized);
    }
    setDraft(null);
  };

  const commitText = () => {
    if (!textAnchor || !textInput.trim()) {
      setTextAnchor(null);
      return;
    }
    onAddStroke({
      id: `txt-${authorId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tool: 'text',
      color,
      width,
      points: [textAnchor],
      text: textInput.trim().slice(0, 200),
      authorId,
      authorName,
      createdAt: Date.now(),
    });
    setTextAnchor(null);
    setTextInput('');
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `tableau-ludo-live-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="flex flex-col h-full w-full bg-white rounded-xl overflow-hidden border border-white/15">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#F5F7FB] border-b border-slate-200 text-[#0B1537]">
        <div className="flex flex-wrap items-center gap-1">
          {canDraw ? (
            <>
              {(
                [
                  { id: 'pen', icon: Pen, label: 'Stylo' },
                  { id: 'highlighter', icon: Highlighter, label: 'Surligneur' },
                  { id: 'line', icon: Minus, label: 'Ligne' },
                  { id: 'rect', icon: Square, label: 'Rectangle' },
                  { id: 'text', icon: Type, label: 'Texte' },
                  { id: 'eraser', icon: Eraser, label: 'Gomme' },
                ] as const
              ).map(({ id, icon: Icon, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTool(id)}
                  title={label}
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-lg transition-colors cursor-pointer ${
                    tool === id
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              ))}

              <span className="w-px h-5 bg-slate-300 mx-1" aria-hidden="true" />

              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Couleur ${c}`}
                  className={`w-5 h-5 rounded-full border cursor-pointer transition-transform ${
                    color === c ? 'scale-110 ring-2 ring-[#2563EB] ring-offset-1' : 'border-slate-300'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}

              <span className="w-px h-5 bg-slate-300 mx-1" aria-hidden="true" />

              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 px-1">
                <span>Ép.</span>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={width}
                  onChange={(e) => setWidth(Number(e.target.value))}
                  className="w-16 accent-[#2563EB]"
                />
                <span className="font-mono tabular-nums w-4">{width}</span>
              </label>
            </>
          ) : (
            <div className="inline-flex items-center gap-2 text-xs text-slate-600 px-2 py-1">
              <Lock className="w-3.5 h-3.5 text-slate-500" />
              <span>Tableau blanc collaboratif en lecture seule (contrôlé par l’enseignant)</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {isModerator && onToggleLearnerDraw && (
            <button
              type="button"
              onClick={onToggleLearnerDraw}
              className={`h-8 px-2.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                allowLearnerWhiteboard
                  ? 'bg-blue-50 border-blue-200 text-[#2563EB]'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {allowLearnerWhiteboard ? 'Apprenants : écriture active' : 'Autoriser apprenants'}
            </button>
          )}
          {canDraw && (
            <button
              type="button"
              onClick={onUndo}
              title="Annuler le dernier tracé"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-600 hover:bg-slate-200/70 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
          )}
          {isModerator && (
            <button
              type="button"
              onClick={onClear}
              title="Effacer le tableau"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handleExportPng}
            title="Télécharger le tableau (PNG)"
            className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">PNG</span>
          </button>
        </div>
      </div>

      {/* Canvas stage */}
      <div ref={containerRef} className="relative flex-1 min-h-0 w-full touch-none">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`w-full h-full block ${canDraw ? 'cursor-crosshair' : 'cursor-default'}`}
        />

        {textAnchor && canDraw && (
          <div className="absolute inset-x-4 bottom-4 sm:left-4 sm:right-auto bg-[#0B1537] text-white p-2.5 rounded-xl shadow-xl flex items-center gap-2 border border-white/15">
            <input
              type="text"
              autoFocus
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitText();
                if (e.key === 'Escape') setTextAnchor(null);
              }}
              placeholder="Saisir le texte à placer…"
              className="h-8 px-2.5 text-xs bg-white text-[#0B1537] rounded-lg focus:outline-none w-56"
            />
            <button
              type="button"
              onClick={commitText}
              className="h-8 px-3 text-xs font-semibold bg-[#2563EB] rounded-lg cursor-pointer"
            >
              Placer
            </button>
            <button
              type="button"
              onClick={() => setTextAnchor(null)}
              className="h-8 px-2 text-xs text-slate-300 hover:text-white cursor-pointer"
            >
              Annuler
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
