import type { DiscoveryAdvertisement } from "@pcbox/protocol";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ActionNotice, PairCredential, TransferRecord } from "../models";
import { clearCredential, loadCredential, saveCredential } from "../services/credential-store";
import { HttpTransferClient } from "../services/http-transfer-client";
import { downloadTransfer } from "../services/native-download";
import { discoverPcboxes } from "../services/pcbox-discovery";

const POLL_INTERVAL_MS = 4_000;

export function useTransferAssistant() {
  const [credential, setCredential] = useState<PairCredential | null>(null);
  const [items, setItems] = useState<TransferRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const [busy, setBusy] = useState("");
  const [connection, setConnection] = useState<"connecting" | "online" | "offline">("connecting");
  const [initialized, setInitialized] = useState(false);
  const [discovered, setDiscovered] = useState<DiscoveryAdvertisement[]>([]);
  const autoSearchStarted = useRef(false);
  const lastRecoveryAt = useRef(0);
  const client = useMemo(
    () => (credential ? new HttpTransferClient(credential) : null),
    [credential],
  );

  useEffect(() => {
    let active = true;
    void loadCredential().then((stored) => {
      if (!active) return;
      setCredential(stored);
      setConnection(stored ? "connecting" : "offline");
      setInitialized(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const recover = useCallback(async (current: PairCredential) => {
    if (Date.now() - lastRecoveryAt.current < 12_000) return;
    lastRecoveryAt.current = Date.now();
    const found = await discoverPcboxes(2_500);
    const match = found.find((item) => item.serverId === current.serverId) ?? found[0];
    if (!match) return;
    const next = await HttpTransferClient.connectDiscovered(match).catch(() => null);
    if (!next) return;
    await saveCredential(next);
    setCredential(next);
    setConnection("connecting");
    setNotice({ tone: "success", text: `已自动重新连接 ${next.pcName}` });
  }, []);

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      if (!client) return;
      try {
        const nextItems = await client.listTransfers(signal);
        setItems([...nextItems].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
        setSelectedId((current) =>
          current && nextItems.some((item) => item.id === current)
            ? current
            : nextItems[0]?.id || null,
        );
        setConnection("online");
      } catch (error) {
        if ((error as Error).name !== "AbortError") {
          setConnection("offline");
          if (credential) void recover(credential);
        }
      }
    },
    [client, credential, recover],
  );

  useEffect(() => {
    if (!client) return;
    const controller = new AbortController();
    void refresh(controller.signal);
    const timer = window.setInterval(() => void refresh(controller.signal), POLL_INTERVAL_MS);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [client, refresh]);

  const connectDiscovered = useCallback(async (device: DiscoveryAdvertisement) => {
    setBusy(`正在连接 ${device.deviceName}…`);
    setNotice(null);
    try {
      const next = await HttpTransferClient.connectDiscovered(device);
      await saveCredential(next);
      setCredential(next);
      setConnection("connecting");
      setNotice({ tone: "success", text: `已连接 ${next.pcName}` });
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setBusy("");
    }
  }, []);

  const search = useCallback(
    async (autoConnect = false) => {
      setBusy("正在搜索同一局域网内的 PCbox…");
      setNotice(null);
      try {
        const found = await discoverPcboxes();
        setDiscovered(found);
        if (autoConnect && found[0]) await connectDiscovered(found[0]);
        else if (found.length === 0)
          setNotice({
            tone: "error",
            text: "没有发现 PCbox。请确认两端连接同一个路由器、电脑端已打开，并允许 PCbox 的专用网络防火墙提示。",
          });
      } finally {
        setBusy("");
      }
    },
    [connectDiscovered],
  );

  useEffect(() => {
    if (!initialized || credential || autoSearchStarted.current) return;
    autoSearchStarted.current = true;
    void search(true);
  }, [credential, initialized, search]);

  const pair = useCallback(async (address: string, code: string) => {
    setBusy("正在连接 PCbox…");
    try {
      const next = await HttpTransferClient.pair(address, code);
      await saveCredential(next);
      setCredential(next);
      setConnection("connecting");
    } finally {
      setBusy("");
    }
  }, []);

  const unpair = useCallback(async () => {
    await clearCredential();
    setCredential(null);
    setItems([]);
    setSelectedId(null);
    setConnection("offline");
    autoSearchStarted.current = true;
    setNotice({ tone: "info", text: "已忘记这台 PCbox。点击重新搜索可以再次连接。" });
  }, []);

  const sendText = useCallback(
    async (text: string) => {
      if (!client) return false;
      setBusy("正在发送文字…");
      try {
        await client.sendText(text);
        await refresh();
        return true;
      } catch (error) {
        setNotice({ tone: "error", text: errorMessage(error) });
        return false;
      } finally {
        setBusy("");
      }
    },
    [client, refresh],
  );

  const sendFiles = useCallback(
    async (files: File[]) => {
      if (!client || files.length === 0) return;
      setBusy(`正在发送 ${files.length} 个文件…`);
      try {
        await client.uploadFiles(files);
        await refresh();
        setNotice({ tone: "success", text: "文件已发送。" });
      } catch (error) {
        setNotice({ tone: "error", text: errorMessage(error) });
      } finally {
        setBusy("");
      }
    },
    [client, refresh],
  );

  const download = useCallback(
    async (item: TransferRecord) => {
      if (!client) return;
      setBusy(`正在下载 ${item.name}…`);
      try {
        await downloadTransfer(client, item);
        setNotice({ tone: "success", text: `已保存 ${item.name}` });
      } catch (error) {
        setNotice({ tone: "error", text: errorMessage(error) });
      } finally {
        setBusy("");
      }
    },
    [client],
  );

  return {
    busy,
    connection,
    credential,
    discovered,
    initialized,
    items,
    notice,
    pair,
    search,
    connectDiscovered,
    refresh,
    selected: items.find((item) => item.id === selectedId) || null,
    select: setSelectedId,
    sendFiles,
    sendText,
    unpair,
    download,
    loadPreviewBlob: (item: TransferRecord) =>
      client ? client.loadPreviewBlob(item) : Promise.reject(new Error("请先连接 PCbox。")),
    getPreviewUrl: (item: TransferRecord) =>
      client ? client.getPreviewUrl(item) : Promise.reject(new Error("请先连接 PCbox。")),
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : "操作失败，请确认两台设备处于同一 Wi-Fi。";
}
