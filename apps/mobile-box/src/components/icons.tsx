import type { SVGProps } from "react";

type Props = SVGProps<SVGSVGElement>;

const base = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8 };

export function DevicesIcon(props: Props) {
  return (
    <svg {...base} {...props} aria-hidden="true">
      <rect x="3" y="4" width="13" height="10" rx="2" />
      <path d="M7 19h5m-2-5v5" />
      <rect x="17" y="8" width="4" height="10" rx="1.5" />
    </svg>
  );
}

export function LinkIcon(props: Props) {
  return (
    <svg {...base} {...props} aria-hidden="true">
      <path d="m9 15 6-6" />
      <path d="M7.5 12.5 5.8 14.2a3 3 0 1 0 4.2 4.2l1.7-1.7M16.5 11.5l1.7-1.7A3 3 0 1 0 14 5.6l-1.7 1.7" />
    </svg>
  );
}

export function SendIcon(props: Props) {
  return (
    <svg {...base} {...props} aria-hidden="true">
      <path d="m21 3-7.5 18-3.2-7.3L3 10.5 21 3Z" />
      <path d="m10.3 13.7 4.2-4.2" />
    </svg>
  );
}

export function FileIcon(props: Props) {
  return (
    <svg {...base} {...props} aria-hidden="true">
      <path d="M6 2h8l4 4v16H6z" />
      <path d="M14 2v5h5M9 12h6m-6 4h6" />
    </svg>
  );
}

export function DownloadIcon(props: Props) {
  return (
    <svg {...base} {...props} aria-hidden="true">
      <path d="M12 3v12m-4-4 4 4 4-4" />
      <path d="M5 20h14" />
    </svg>
  );
}
