// [LAYER: UI]
import { useCallback, useEffect, useState } from "react";

export function useRetryCountdown(initialSeconds = 0) {
  const [remainingSecs, setRemainingSecs] = useState<number>(() =>
    initialSeconds > 0 ? Math.ceil(initialSeconds) : 0,
  );

  useEffect(() => {
    if (remainingSecs <= 0) return;
    const id = window.setInterval(() => {
      setRemainingSecs((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [remainingSecs > 0]);

  const startCooldown = useCallback((seconds?: number) => {
    if (!seconds || seconds <= 0) {
      setRemainingSecs(0);
      return;
    }
    setRemainingSecs(Math.min(86_400, Math.ceil(seconds)));
  }, []);

  const resetCooldown = useCallback(() => {
    setRemainingSecs(0);
  }, []);

  return {
    remainingSecs,
    isCoolingDown: remainingSecs > 0,
    startCooldown,
    resetCooldown,
  };
}
