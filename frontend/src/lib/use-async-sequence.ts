// [LAYER: UI]
import { useCallback, useRef } from "react";

interface AsyncSequenceHandle {
  next: () => number;
  isCurrent: (token: number) => boolean;
  invalidate: () => number;
}

/** Monotonic request-sequence guard to drop stale async responses across workspace/store switches. */
export function useAsyncSequence(): AsyncSequenceHandle {
  const seqRef = useRef(0);

  const next = useCallback(() => {
    seqRef.current += 1;
    return seqRef.current;
  }, []);

  const isCurrent = useCallback((token: number) => seqRef.current === token, []);

  const invalidate = useCallback(() => {
    seqRef.current += 1;
    return seqRef.current;
  }, []);

  return { next, isCurrent, invalidate };
}
