import type { ReactNode } from 'react';

const icons = {
  forward: <path d="M19 12H5m7-7-7 7 7 7" />,
  back: <path d="M5 12h14m-7-7 7 7-7 7" />,
  print: <path d="M6 8V3h12v5M6 17H3V8h18v9h-3M6 13h12v8H6zM17 10.5h1" />,
  share: <path d="M12 15V3m-4 4 4-4 4 4M8 11H5v10h14V11h-3" />,
  filter: <path d="M4 6h16M7 12h10m-7 6h4" />,
  theme: <><circle cx="12" cy="12" r="8" /><path d="M12 4v16m0-4 5-5m-5 1 4-4" /></>,
  book: <path d="M12 7c-2-2-5-2.5-8-2v13c3-.5 6 0 8 2 2-2 5-2.5 8-2V5c-3-.5-6 0-8 2Zm0 0v13M7 9h2m6 0h2M7 12h2" />,
  calendar: <path d="M5 6h14v14H5zM8 4v4m8-4v4M5 10h14m-10 5h2m2 0h2" />,
  answers: <path d="M6 4h12v16H6zM9 10l2 2 4-4m-6 8h6" />,
  target: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r="1" /></>,
} satisfies Record<string, ReactNode>;

export default function ChromeIcon({ name, className }: { name: keyof typeof icons; className?: string }) {
  return <svg className={className ? `chrome-icon ${className}` : 'chrome-icon'}
    data-directional={name === 'forward' || name === 'back' || undefined}
    viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {icons[name]}
  </svg>;
}

export function ForwardBadge() {
  return <span className="forward-badge" aria-hidden="true"><ChromeIcon name="forward" /></span>;
}
