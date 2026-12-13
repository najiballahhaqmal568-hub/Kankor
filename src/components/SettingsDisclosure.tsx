import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

const symbols = {
  reading: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  goal: 'M20 12a8 8 0 1 1-8-8m3 8a3 3 0 1 1-3-3m0 3 9-9m-4 0v4h4',
  sound: 'M3 9h4l5-4v14l-5-4H3zm13 0q3 3 0 6m3-9q6 6 0 12',
  packs: 'm3 7 9-5 9 5-9 5zM3 7v10l9 5 9-5V7m-9 5v10M7.5 4.5l9 5',
  backup: 'M4 15v4q0 2 2 2h12q2 0 2-2v-4M12 3v12m-5-5 5 5 5-5',
  stats: 'M4 4v16h16M8 16v-4m5 4V6m5 10V9',
  family: 'M4 3h16v18H4zM8 8h8m-8 4h8m-8 4h4',
  stars: 'm12 2 3 6.6 7 .9-5.2 5 .9 7-5.7-3.3-5.7 3.3.9-7L2 9.5l7-.9z',
  reset: 'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15m-8 4v7m4-7v7',
  voice: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0m-7 7v4m-3 0h6',
  report: 'M3 4h18v13H9l-6 4zM12 7v3m0 3v.2',
  share: 'M12 15V2m-5 5 5-5 5 5M7 10H4v11h16V10h-3',
};

export function SettingsIcon({ icon }: { icon: keyof typeof symbols }) {
  return <svg className="settings-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d={symbols[icon]} />
  </svg>;
}

export default function SettingsDisclosure({ label, className, children, icon, value, anchor }: {
  label: string;
  className?: string;
  children: ReactNode;
  icon: keyof typeof symbols;
  value?: string;
  anchor?: string;
}) {
  const id = useId();
  const { hash, key } = useLocation();
  const panel = useRef<HTMLDetailsElement>(null);

  // Links from the study goal ring and missing-pack prompts should open their controls.
  useLayoutEffect(() => {
    if (!anchor || hash !== '#' + anchor || !panel.current) return;
    panel.current.open = true;
    panel.current.querySelector('summary')?.focus({ preventScroll: true });
    panel.current.scrollIntoView?.({ block: 'start' });
  }, [anchor, hash, key]);

  return <details id={anchor} ref={panel} className="settings-disclosure" data-setting={icon}
    onToggle={({ currentTarget }) => {
      // Keep newly opened controls above the floating navigation on small screens.
      if (currentTarget.open) currentTarget.scrollIntoView?.({ block: 'nearest' });
    }}>
    <summary id={id}>
      <SettingsIcon icon={icon} />
      <span className="settings-label">{label}{value && <small>{value}</small>}</span>
      <span className="row-chevron" aria-hidden="true" />
    </summary>
    <section className={`settings-disclosure-body stack${className ? ' ' + className : ''}`} aria-labelledby={id}>
      {children}
    </section>
  </details>;
}
