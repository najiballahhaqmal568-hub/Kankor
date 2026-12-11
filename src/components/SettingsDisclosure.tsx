import { useId, type ReactNode } from 'react';

export default function SettingsDisclosure({ label, className, children }: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return <details className="settings-disclosure">
    <summary id={id}>{label}<span className="row-chevron" aria-hidden="true" /></summary>
    <section className={`settings-disclosure-body stack${className ? ` ${className}` : ''}`} aria-labelledby={id}>
      {children}
    </section>
  </details>;
}
