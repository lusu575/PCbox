import type { TransferItem } from "@pcbox/protocol";
import { useCallback, useEffect, useState } from "react";

export function useTransferItems() {
  const [items, setItems] = useState<TransferItem[]>([]);
  const [error, setError] = useState<string>();
  const refresh = useCallback(async () => {
    try {
      const next = await window.pcbox.transfer.list();
      setItems([...next].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
      setError(undefined);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "互传记录刷新失败");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2_500);
    return () => window.clearInterval(timer);
  }, [refresh]);

  return { items, error, refresh };
}
