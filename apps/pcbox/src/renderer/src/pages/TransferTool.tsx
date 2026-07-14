import type { TransferItem } from "@pcbox/protocol";
import { PreviewPane, type PreviewSource, StatusPill } from "@pcbox/ui";
import { useEffect, useMemo, useState } from "react";
import type { TransferBootstrap } from "../../../shared/desktopApi";
import { PageHeader } from "../components/PageHeader";
import { PairingPanel } from "../components/PairingPanel";
import { TransferComposer } from "../components/TransferComposer";
import { TransferList } from "../components/TransferList";
import { useTransferItems } from "../hooks/useTransferItems";

function toPreviewSource(item: TransferItem): PreviewSource {
  return {
    id: item.id,
    name: item.name,
    mimeType: item.contentType,
    size: item.size,
    loadBlob: async () => {
      const bytes = await window.pcbox.transfer.load(item.id);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      return new Blob([copy.buffer], { type: item.contentType });
    },
    getMediaUrl: () => window.pcbox.transfer.previewUrl(item.id),
  };
}

export function TransferTool() {
  const { items, error, refresh } = useTransferItems();
  const [bootstrap, setBootstrap] = useState<TransferBootstrap>();
  const [selected, setSelected] = useState<TransferItem>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  const preview = useMemo(() => (selected ? toPreviewSource(selected) : undefined), [selected]);

  useEffect(() => {
    void window.pcbox.transfer.bootstrap().then(setBootstrap);
    const timer = window.setInterval(() => {
      void window.pcbox.transfer.refreshPairing().then((pairing) => {
        setBootstrap((current) => (current ? { ...current, pairing } : current));
      });
    }, 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const run = async (task: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setNotice(undefined);
    try {
      await task();
      await refresh();
      setNotice(success);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "操作失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page transfer-page">
      <PageHeader
        eyebrow="LAN HANDOFF / PROTOCOL V1"
        title="手机互传助手"
        detail="PCbox 是局域网协调端。手机主动连接，双向内容都进入同一个可预览收件箱，不经过云端。"
        actions={
          <StatusPill
            label={error ? "服务异常" : "局域网服务已开启"}
            tone={error ? "danger" : "good"}
          />
        }
      />
      {notice ? (
        <div className="notice-bar" role="status">
          {notice}
        </div>
      ) : null}
      <div className="transfer-workbench">
        <aside>
          <PairingPanel bootstrap={bootstrap} />
        </aside>
        <section className="transfer-center">
          <header className="chat-conversation-header">
            <div>
              <strong>PCbox ↔ 手机box</strong>
              <small>同一路由器 · {items.length} 条消息</small>
            </div>
            <button type="button" onClick={() => void refresh()}>
              刷新
            </button>
          </header>
          <TransferList items={items} selectedId={selected?.id} onSelect={setSelected} />
          <TransferComposer
            busy={busy}
            onText={(text) => run(() => window.pcbox.transfer.addText(text), "文字已发送。")}
            onFiles={() => run(() => window.pcbox.transfer.chooseFiles(), "文件已发送。")}
          />
        </section>
        <aside className="preview-column">
          <PreviewPane source={preview} />
          {selected ? (
            <div className="preview-actions">
              <button
                className="button button--secondary"
                type="button"
                onClick={() =>
                  void run(() => window.pcbox.transfer.save(selected.id), "文件已保存。")
                }
              >
                保存到…
              </button>
              <button
                className="button button--danger"
                type="button"
                onClick={() =>
                  void run(async () => {
                    await window.pcbox.transfer.remove(selected.id);
                    setSelected(undefined);
                  }, "记录已删除。")
                }
              >
                删除
              </button>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
