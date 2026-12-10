import { createElement, useId, useMemo, useRef, useState, type ReactElement } from 'react';
import type { QuestionDiagramData } from '../data/schema';
import { useI18n } from '../lib/i18n';
import { sanitizeSvg, type SafeSvgElement } from '../lib/sanitizeSvg.mjs';
import ModalSheet from './ModalSheet';

function renderSvg({ tag, attrs, children }: SafeSvgElement, key?: number): ReactElement {
  const props: Record<string, string | number | undefined> = { key };
  for (const [name, value] of Object.entries(attrs)) {
    const prop = name === 'class' ? 'className' : name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
    props[prop] = value;
  }
  return createElement(tag, props, children.map((child, index) =>
    typeof child === 'string' ? child : renderSvg(child, index),
  ));
}

export default function QuestionDiagram({ diagram, lang }: { diagram: QuestionDiagramData; lang?: string }) {
  const { t } = useI18n();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [zoom, setZoom] = useState(false);
  const thumbnail = useMemo(() => sanitizeSvg(diagram.svg, id).element, [diagram.svg, id]);
  const enlarged = useMemo(() => zoom ? sanitizeSvg(diagram.svg, `${id}-zoom`).element : null, [zoom, diagram.svg, id]);
  if (diagram.kind !== 'svg' || typeof diagram.alt !== 'string' || !diagram.alt.trim()) return null;

  const caption = typeof diagram.caption === 'string' ? diagram.caption.trim() : '';
  return (
    <figure className="question-diagram">
      {thumbnail ? (
        <button type="button" className="diagram-trigger" ref={trigger}
          aria-label={t('diagram.zoom', { alt: diagram.alt })} aria-haspopup="dialog" onClick={() => setZoom(true)}>
          <span className="diagram-art" dir="ltr" aria-hidden="true">{renderSvg(thumbnail)}</span>
        </button>
      ) : <p className="small muted" lang={lang}>{diagram.alt}</p>}
      {caption && <figcaption className="small muted" dir="rtl" lang={lang}>{caption}</figcaption>}
      {enlarged && (
        <ModalSheet className="diagram-zoom" role="dialog" titleId={id} dragDismiss={false}
          initialFocus={closeButton} returnFocus={trigger.current} onDismiss={() => setZoom(false)}>
          {(close) => (
            <div className="diagram-zoom-content">
              <div className="row spread">
                <h2 id={id}>{t('diagram.title')}</h2>
                <button className="btn small" type="button" ref={closeButton} onClick={() => close()}>{t('diagram.close')}</button>
              </div>
              <div className="diagram-art" dir="ltr" role="img" aria-label={diagram.alt} lang={lang}>
                {renderSvg(enlarged)}
              </div>
              {caption && <p className="small muted" dir="rtl" lang={lang}>{caption}</p>}
            </div>
          )}
        </ModalSheet>
      )}
    </figure>
  );
}
