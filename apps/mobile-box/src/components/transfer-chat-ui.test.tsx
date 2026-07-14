import { fireEvent, render, screen } from "@testing-library/react";
import { TransferComposer } from "./transfer-composer";
import { TransferList } from "./transfer-list";

describe("mobile transfer chat UI", () => {
  it("renders incoming and outgoing message bubbles", () => {
    render(
      <TransferList
        items={[
          {
            id: "pc-text",
            name: "文字消息",
            kind: "text",
            direction: "incoming",
            status: "completed",
            size: 12,
            mimeType: "text/plain",
            createdAt: "2026-07-14T10:00:00.000Z",
            text: "电脑发来的文字",
          },
          {
            id: "phone-file",
            name: "资料.pdf",
            kind: "file",
            direction: "outgoing",
            status: "completed",
            size: 2048,
            mimeType: "application/pdf",
            createdAt: "2026-07-14T10:01:00.000Z",
          },
        ]}
        onSelect={() => undefined}
        getMediaUrl={() => Promise.resolve("blob:test")}
      />,
    );

    expect(screen.getByRole("log")).toBeInTheDocument();
    expect(screen.getByText("电脑发来的文字")).toBeInTheDocument();
    expect(screen.getByText("资料.pdf")).toBeInTheDocument();
    expect(screen.getByText("PCbox").closest("article")).toHaveClass("incoming");
    expect(screen.getByText("手机box").closest("article")).toHaveClass("outgoing");
  });

  it("sends text with Enter from the bottom composer", async () => {
    const sendText = vi.fn(async () => true);
    render(
      <TransferComposer
        disabled={false}
        onSendFiles={async () => undefined}
        onSendText={sendText}
      />,
    );

    const input = screen.getByPlaceholderText("发消息到 PCbox…");
    fireEvent.change(input, { target: { value: "你好" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(sendText).toHaveBeenCalledWith("你好");
    expect(screen.getByLabelText("发送文件、图片或视频")).toBeInTheDocument();
  });
});
