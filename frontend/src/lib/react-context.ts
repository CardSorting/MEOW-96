// [LAYER: UI]
import { useContext, type Context } from "react";

export function useRequiredContext<T>(ctx: Context<T | null>, hookErrorMessage: string): T {
  const value = useContext(ctx);
  if (!value) {
    throw new Error(hookErrorMessage);
  }
  return value;
}
