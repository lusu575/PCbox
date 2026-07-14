interface StatusPillProps {
  label: string;
  tone?: "neutral" | "good" | "warning" | "danger";
}

export function StatusPill({ label, tone = "neutral" }: StatusPillProps) {
  return (
    <span className={`status-pill status-pill--${tone}`} role="status">
      <span className="status-pill__dot" aria-hidden="true" />
      {label}
    </span>
  );
}
