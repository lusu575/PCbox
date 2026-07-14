export interface PreviewSource {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  loadBlob: () => Promise<Blob>;
  getMediaUrl?: () => Promise<string>;
}

export type PreviewKind =
  | "image"
  | "video"
  | "audio"
  | "pdf"
  | "document"
  | "sheet"
  | "text"
  | "unknown";
