export default function ScaleProgress({ className, value, max, label }: {
  className: string;
  value: number;
  max: number;
  label: string;
}) {
  const total = Math.max(1, max);
  const progress = Math.min(total, Math.max(0, value));
  return (
    <div className={`scale-progress ${className}`} role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={total} aria-valuenow={progress}>
      <div className="scale-progress-fill" style={{ transform: `scaleX(${progress / total})` }} />
    </div>
  );
}
