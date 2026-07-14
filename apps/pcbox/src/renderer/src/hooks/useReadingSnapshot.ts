import { useCallback, useEffect, useState } from "react";
import type { ReadingSnapshot } from "../../../shared/readingTypes";

export function useReadingSnapshot() {
  const [snapshot, setSnapshot] = useState<ReadingSnapshot>();
  const [error, setError] = useState<string>();
  const refresh = useCallback(async () => {
    try {
      setSnapshot(await window.pcbox.reading.snapshot());
      setError(undefined);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "朗读工具刷新失败");
    }
  }, []);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 4_000);
    return () => window.clearInterval(timer);
  }, [refresh]);
  return { snapshot, setSnapshot, error, refresh };
}
