import { memo, useCallback, useEffect, useId, useRef, useState, type PointerEvent } from 'react';
import { useI18n } from '../lib/i18n';
import {
  fitScratchFrame, movedScratchPoint, normalizeScratchPoint, projectScratchPoint, scratchPointsAvailable,
  undoScratchStroke, type ScratchFrame, type ScratchPages, type ScratchStroke,
} from '../logic/scratchpad';
import ModalSheet from './ModalSheet';

const tools = ['pen', 'accent', 'eraser'] as const;
const toolLabels = { pen: 'scratch.pen', accent: 'scratch.accent', eraser: 'scratch.eraser' } as const;

function draw(canvas: HTMLCanvasElement, stroke: ScratchStroke, frame: ScratchFrame, from: number,
  colors: { pen: string; accent: string }) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
  ctx.strokeStyle = ctx.fillStyle = stroke.tool === 'accent' ? colors.accent : colors.pen;
  ctx.lineWidth = stroke.width * frame.width;
  ctx.lineCap = ctx.lineJoin = 'round';
  const first = projectScratchPoint(stroke.points[from], frame);
  ctx.beginPath();
  if (stroke.points.length === 1) {
    ctx.arc(first.x, first.y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.moveTo(first.x, first.y);
    for (let index = from + 1; index < stroke.points.length; index++) {
      const point = projectScratchPoint(stroke.points[index], frame);
      ctx.lineTo(point.x, point.y);
    }
    ctx.stroke();
  }
}

const Scratchpad = memo(function Scratchpad({ questionId, pages, returnFocus, onClose }: {
  questionId: string;
  pages: ScratchPages;
  returnFocus: HTMLElement | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const colors = useRef({ pen: '', accent: '' });
  const pointer = useRef<{ id: number; stroke: ScratchStroke; remaining: number }>();
  const [tool, setTool] = useState<ScratchStroke['tool']>('pen');
  const [count, setCount] = useState(() => pages.get(questionId)?.strokes.length ?? 0);
  const [full, setFull] = useState(false);
  const [translucent, setTranslucent] = useState(false);

  const redraw = useCallback((canvas: HTMLCanvasElement) => {
    const { clientWidth: width, clientHeight: height } = canvas;
    canvas.getContext('2d')?.clearRect(0, 0, width, height);
    const page = pages.get(questionId);
    if (!page || !width || !height) return;
    const frame = fitScratchFrame(width, height, page.aspectRatio);
    for (const stroke of page.strokes) draw(canvas, stroke, frame, 0, colors.current);
  }, [pages, questionId]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    function resize() {
      const { clientWidth: width, clientHeight: height } = canvas;
      if (!width || !height) return;
      const scale = Math.min(2, window.devicePixelRatio || 1);
      const pixelWidth = Math.round(width * scale);
      const pixelHeight = Math.round(height * scale);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      const style = getComputedStyle(canvas);
      colors.current.pen = style.getPropertyValue('--text').trim();
      colors.current.accent = style.getPropertyValue('--accent-ink').trim();
      canvas.getContext('2d')?.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
      redraw(canvas);
    }
    resize();
    const size = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(resize);
    const theme = new MutationObserver(resize);
    size?.observe(canvas);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-contrast'] });
    window.addEventListener('resize', resize);
    return () => {
      size?.disconnect();
      theme.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [redraw]);

  function coordinates(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left - canvas.clientLeft, y: event.clientY - rect.top - canvas.clientTop };
  }

  function begin(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    const { clientWidth: width, clientHeight: height } = canvas;
    if (pointer.current || event.button !== 0 || !width || !height) return;
    const remaining = scratchPointsAvailable(pages);
    if (!remaining) { setFull(true); return; }
    const page = pages.get(questionId) ?? { aspectRatio: width / height, strokes: [] };
    const frame = fitScratchFrame(width, height, page.aspectRatio);
    const { x, y } = coordinates(event);
    if (x < frame.x || x > frame.x + frame.width || y < frame.y || y > frame.y + frame.height) return;
    const stroke = { tool, width: (tool === 'eraser' ? 18 : 2.4) / frame.width,
      points: [normalizeScratchPoint(x, y, frame)] };
    page.strokes.push(stroke);
    pages.set(questionId, page);
    pointer.current = { id: event.pointerId, stroke, remaining: remaining - 1 };
    canvas.setPointerCapture?.(event.pointerId);
    draw(canvas, stroke, frame, 0, colors.current);
    setCount(page.strokes.length);
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const active = pointer.current;
    const page = pages.get(questionId);
    if (!active || active.id !== event.pointerId || !page) return;
    if (!active.remaining) { setFull(true); return; }
    const canvas = event.currentTarget;
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    const frame = fitScratchFrame(canvas.clientWidth, canvas.clientHeight, page.aspectRatio);
    const { x, y } = coordinates(event);
    const point = normalizeScratchPoint(x, y, frame);
    const { points } = active.stroke;
    const last = points.length - 1;
    if (!movedScratchPoint(points[last], point, frame)) return;
    points.push(point);
    active.remaining--;
    draw(canvas, active.stroke, frame, last, colors.current);
  }

  function end(event: PointerEvent<HTMLCanvasElement>) {
    if (pointer.current?.id === event.pointerId) pointer.current = undefined;
  }

  function edit(clear: boolean) {
    const page = pages.get(questionId);
    if (!page) return;
    pointer.current = undefined;
    const next = clear ? undefined : undoScratchStroke(page);
    if (next) pages.set(questionId, next);
    else pages.delete(questionId);
    setCount(next?.strokes.length ?? 0);
    setFull(false);
    if (canvasRef.current) redraw(canvasRef.current);
  }

  return (
    <ModalSheet className={translucent ? 'scratchpad-sheet scratchpad-translucent' : 'scratchpad-sheet'} role="dialog"
      titleId={titleId} initialFocus={closeRef} returnFocus={returnFocus} onDismiss={onClose}>
      {(close) => <div className="scratchpad-body">
        <div className="row spread">
          <h2 id={titleId}>{t('scratch.title')}</h2>
          <button type="button" className="btn small" ref={closeRef} onClick={() => close()}>{t('scratch.close')}</button>
        </div>
        <div className="row scratchpad-tools" role="group" aria-label={t('scratch.tools')}>
          {tools.map((value) => <button type="button" key={value} className="btn small" aria-pressed={tool === value}
            onClick={() => setTool(value)}>{t(toolLabels[value])}</button>)}
          <button type="button" className="btn small" disabled={!count} onClick={() => edit(false)}>{t('scratch.undo')}</button>
          <button type="button" className="btn small" disabled={!count} onClick={() => edit(true)}>{t('scratch.clear')}</button>
          <button type="button" className="btn small scratch-transparency" aria-pressed={translucent}
            onClick={() => setTranslucent((active) => !active)}>{t('scratch.translucent')}</button>
        </div>
        <canvas dir="ltr" ref={canvasRef} className="scratchpad-canvas" aria-label={t('scratch.surface')}
          onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} />
        {full && <p className="small muted" role="status">{t('scratch.full')}</p>}
      </div>}
    </ModalSheet>
  );
});

export default Scratchpad;

export function ScratchpadControl({ questionId, pages, compact = false }: { questionId: string; pages?: ScratchPages; compact?: boolean }) {
  const { t } = useI18n();
  const [localPages] = useState<ScratchPages>(() => new Map());
  const trigger = useRef<HTMLButtonElement>(null);
  const [openedQuestion, setOpenedQuestion] = useState<string>();
  const open = openedQuestion === questionId;
  return <>
    <button className="btn small scratchpad-trigger" type="button" ref={trigger} aria-haspopup="dialog" aria-expanded={open}
      aria-label={t('scratch.title')} onClick={() => setOpenedQuestion(questionId)}>
      {compact ? <span aria-hidden="true">✎</span> : t('scratch.title')}
    </button>
    {open && <Scratchpad key={questionId} questionId={questionId} pages={pages ?? localPages}
      returnFocus={trigger.current} onClose={() => setOpenedQuestion(undefined)} />}
  </>;
}
