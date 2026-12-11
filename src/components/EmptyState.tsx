import { useId } from 'react';
import { Link } from 'react-router-dom';

type Action = { label: string } & ({ to: string } | { onClick: () => void });

function EmptyAction({ action, primary }: { action: Action; primary?: boolean }) {
  const className = primary ? 'btn btn-primary' : 'btn';
  return 'to' in action
    ? <Link className={className} to={action.to}>{action.label}</Link>
    : <button className={className} type="button" onClick={action.onClick}>{action.label}</button>;
}

export default function EmptyState({ title, guidance, primary, secondary, className }: {
  title: string;
  guidance: string;
  primary: Action;
  secondary?: Action;
  className?: string;
}) {
  const headingId = useId();
  return (
    <section className={`actionable-empty inset-group group-content stack${className ? ` ${className}` : ''}`}
      aria-labelledby={headingId}>
      <svg className="empty-state-icon" width="24" height="24" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 4h11a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2Zm0 13a2 2 0 0 1 2-2h11M9 8h5m-5 3h4" />
      </svg>
      <h2 id={headingId}>{title}</h2>
      <p className="small muted">{guidance}</p>
      <div className="row empty-state-actions">
        <EmptyAction action={primary} primary />
        {secondary && <EmptyAction action={secondary} />}
      </div>
    </section>
  );
}
