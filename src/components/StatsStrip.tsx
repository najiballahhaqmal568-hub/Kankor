import type { CSSProperties, ReactNode } from 'react';
import { SkeletonBar } from './Skeleton';

export default function StatsStrip({ labels, values, firstValueStyle, firstValueRing = false }: {
  labels: readonly string[];
  values?: readonly ReactNode[];
  firstValueStyle?: CSSProperties;
  firstValueRing?: boolean;
}) {
  return (
    <dl className="plain-stats inset-group" aria-hidden={values === undefined || undefined}>
      {labels.map((label, index) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd style={index === 0 ? firstValueStyle : undefined} data-ring={index === 0 && firstValueRing ? true : undefined}>
            {values ? values[index] : <SkeletonBar width="3rem" shimmer={index === 0} />}
          </dd>
        </div>
      ))}
    </dl>
  );
}
