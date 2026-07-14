import { classifyPreview } from "../preview/fileKinds";

interface FileBadgeProps {
  name: string;
  mimeType: string;
}

const labels = {
  image: "IMG",
  video: "VID",
  audio: "AUD",
  pdf: "PDF",
  document: "DOC",
  sheet: "XLS",
  text: "TXT",
  unknown: "FILE",
} as const;

export function FileBadge({ name, mimeType }: FileBadgeProps) {
  const kind = classifyPreview(name, mimeType);
  return <span className={`file-badge file-badge--${kind}`}>{labels[kind]}</span>;
}
