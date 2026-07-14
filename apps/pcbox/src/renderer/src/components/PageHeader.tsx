import type { ReactNode } from "react";

interface PageHeaderProps {
  eyebrow: string;
  title: string;
  detail: string;
  actions?: ReactNode;
}

export function PageHeader({ eyebrow, title, detail, actions }: PageHeaderProps) {
  return (
    <header className="page-header">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="page-lead">{detail}</p>
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}
