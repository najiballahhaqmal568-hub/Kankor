import type { ReactNode } from 'react';
import Skeleton from './Skeleton';

export default function DetailPage({ className, header, children, pending = false }: {
  className?: string;
  header: ReactNode;
  children: ReactNode;
  pending?: boolean;
}) {
  return <div className={`reading-list detail-page${className ? ` ${className}` : ''}`}>
    <header className="page-sheet detail-head stack">{header}</header>
    {pending ? <Skeleton className="detail-content stack">{children}</Skeleton>
      : <div className="detail-content stack">{children}</div>}
  </div>;
}
