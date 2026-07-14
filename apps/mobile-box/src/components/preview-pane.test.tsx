import { render, screen } from "@testing-library/react";
import type { TransferRecord } from "../models";
import { PreviewPane } from "./preview-pane";

const item: TransferRecord = {
  id: "transfer-1",
  name: "说明.txt",
  kind: "file",
  direction: "incoming",
  status: "completed",
  size: 12,
  mimeType: "text/plain",
  createdAt: "2026-07-12T00:00:00Z",
};

describe("PreviewPane", () => {
  it("renders an in-app text preview", async () => {
    render(
      <PreviewPane
        busy={false}
        item={item}
        getMediaUrl={vi.fn().mockResolvedValue("http://pcbox.local/preview")}
        loadBlob={vi.fn().mockResolvedValue({ text: async () => "来自 PCbox 的文字" } as Blob)}
        onDownload={vi.fn()}
      />,
    );
    expect(await screen.findByText("来自 PCbox 的文字")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "下载 说明.txt" })).toBeEnabled();
  });
});
