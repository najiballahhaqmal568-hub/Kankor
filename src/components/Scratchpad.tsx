import { memo, useCallback, useEffect, useId, useRef, useState, type PointerEvent } from 'react';
import { useI18n } from '../lib/i18n';
import type { Ink, ScratchStroke } from '../lib/examScratch';
import ModalSheet from './ModalSheet';

const inks = ['ink', 'accent', 'alert'] as const;
const POINT_LIMIT = 48_000;
const STROKE_LIMIT = 2_000;

function draw(canvas: HTMLCanvasElement, stroke: ScratchStroke, start: number, colors: Record<Ink, string>) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { clientWidth: width, clientHeight: height } = canvas;
  if (!width || !height) return;
  ctx.globalCompositeOperation = stroke.ink === 'eraser' ? 'destination-out' : 'source-over';
  const color = stroke.ink === 'eraser' ? '#000' : colors[stroke.ink];
  const weight = stroke.ink === 'eraser' ? 18 : 2.4;
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = weight;
  ctx.lineCap = ctx.lineJoin = 'round';
  const points = stroke.points;
  ctx.beginPath();
  const x = points[start] * width;
  const y = points[start + 1] * height;
  if (points.length === 2) {
    ctx.arc(x, y, weight / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.moveTo(x, y);
    for (let i = start + 2; i < points.length; i += 2) ctx.lineTo(points[i] * width, points[i + 1] * height);
    ctx.stroke();
  }
}

export default memo(function Scratchpad({ questionId, pages, returnFocus, onClose }: {
  questionId: string;
  pages: Map<string, ScratchStroke[]>;
  returnFocus: HTMLElement | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const colors = useRef<Record<Ink, string>>({ ink: '', accent: '', alert: '' });
  const pointer = useRef<{ id: number; stroke: ScratchStroke; remaining: number }>();
  const [ink, setInk] = useState<Ink>('ink');
  const [eraser, setEraser] = useState(false);
  const [count, setCount] = useState(() => pages.get(questionId)?.length ?? 0);
  const [full, setFull] = useState(false);

  const redraw = useCallback((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    for (const stroke of pages.get(questionId) ?? []) draw(canvas, stroke, 0, colors.current);
  }, [pages, questionId]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const resize = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height) return;
      const scale = Math.min(2, window.devicePixelRatio || 1);
      const pixelWidth = Math.round(width * scale);
      const pixelHeight = Math.round(height * scale);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      const style = getComputedStyle(canvas);
      for (const color of inks) colors.current[color] = style.getPropertyValue(`--scratch-${color}`).trim();
      canvas.getContext('2d')?.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
      redraw(canvas);
    };
    resize();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(resize);
    observer?.observe(canvas);
    window.addEventListener('resize', resize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [redraw]);

  function coordinates(event: PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    return [
      Math.max(0, Math.min(1, x)),
      Math.max(0, Math.min(1, y)),
    ];
  }

  function begin(event: PointerEvent<HTMLCanvasElement>) {
    if (pointer.current || event.button !== 0 || !event.currentTarget.clientWidth) return;
    let usedPoints = 0;
    let usedStrokes = 0;
    for (const strokes of pages.values()) {
      usedStrokes += strokes.length;
      for (const stroke of strokes) usedPoints += stroke.points.length / 2;
    }
    const remaining = POINT_LIMIT - usedPoints;
    if (remaining <= 0 || usedStrokes >= STROKE_LIMIT) {
      setFull(true);
      return;
    }
    const stroke = { ink: eraser ? 'eraser' as const : ink, points: coordinates(event) };
    const strokes = pages.get(questionId) ?? [];
    strokes.push(stroke);
    pages.set(questionId, strokes);
    pointer.current = { id: event.pointerId, stroke, remaining: remaining - 1 };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    draw(event.currentTarget, stroke, 0, colors.current);
    setCount(strokes.length);
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const active = pointer.current;
    if (!active || active.id !== event.pointerId) return;
    if (!active.remaining) {
      setFull(true);
      return;
    }
    const points = active.stroke.points;
    const [x, y] = coordinates(event);
    const last = points.length - 2;
    if (Math.hypot((x - points[last]) * event.currentTarget.clientWidth,
      (y - points[last + 1]) * event.currentTarget.clientHeight) < 1.5) return;
    points.push(x, y);
    active.remaining--;
    draw(event.currentTarget, active.stroke, last, colors.current);
  }

  function end(event: PointerEvent<HTMLCanvasElement>) {
    if (pointer.current?.id === event.pointerId) pointer.current = undefined;
  }

  function edit(clear: boolean) {
    const strokes = pages.get(questionId);
    pointer.current = undefined;
    if (clear) pages.delete(questionId);
    else strokes?.pop();
    setCount(clear ? 0 : strokes?.length ?? 0);
    setFull(false);
    if (canvasRef.current) redraw(canvasRef.current);
  }

  return (
    <ModalSheet className="scratchpad-sheet" role="dialog" titleId={titleId} initialFocus={closeRef}
      returnFocus={returnFocus} onDismiss={onClose}>
      {(close) => (
        <div className="scratchpad-body">
          <div className="row spread">
            <h2 id={titleId}>{t('scratch.title')}</h2>
            <button type="button" className="btn small" ref={closeRef} onClick={() => close()}>{t('scratch.close')}</button>
          </div>
          <div className="row scratchpad-tools" role="group" aria-label={t('scratch.tools')}>
            <button type="button" className="btn small" aria-pressed={!eraser} onClick={() => setEraser(false)}>{t('scratch.pen')}</button>
            <button type="button" className="btn small" aria-pressed={eraser} onClick={() => setEraser(true)}>{t('scratch.eraser')}</button>
            {inks.map((color) => (
              <button type="button" key={color} className={`btn small scratch-color scratch-${color}`}
                aria-label={t(`scratch.${color}`)} aria-pressed={!eraser && ink === color}
                onClick={() => { setInk(color); setEraser(false); }}>
                <span aria-hidden="true" />
              </button>
            ))}
            <button type="button" className="btn small" disabled={!count} onClick={() => edit(false)}>{t('scratch.undo')}</button>
            <button type="button" className="btn small" disabled={!count} onClick={() => edit(true)}>{t('scratch.clear')}</button>
          </div>
          <canvas ref={canvasRef} className="scratchpad-canvas" aria-label={t('scratch.surface')}
            onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} />
          {full && <p className="small muted" role="status">{t('scratch.full')}</p>}
        </div>
      )}
    </ModalSheet>
  );
});
