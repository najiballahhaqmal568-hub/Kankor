import type { ReactNode } from 'react';
import { useI18n } from '../lib/i18n';

export default function Skeleton({ className, children }: { className?: string; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className={className} role="status" aria-busy="true">
      <span className="sr-only">{t('common.loading')}</span>
      {children}
    </div>
  );
}

export function SkeletonBar({ width = '100%', className = '', shimmer = false }: {
  width?: string;
  className?: string;
  shimmer?: boolean;
}) {
  return <span aria-hidden="true" style={{ inlineSize: width }}
    className={`skeleton-bar${shimmer ? ' skeleton-shimmer' : ''}${className ? ` ${className}` : ''}`} />;
}
