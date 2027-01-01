// [LAYER: UI]
import type { SlugAvailabilityResponse } from "../types/galx.ts";
import { apiFetch } from "./http.ts";

export function checkSlugAvailability(
  slug: string,
  excludeAppId?: string,
  signal?: AbortSignal,
): Promise<SlugAvailabilityResponse> {
  const params = new URLSearchParams({ slug });
  if (excludeAppId?.trim()) {
    params.set("exclude_app_id", excludeAppId.trim());
  }
  return apiFetch<SlugAvailabilityResponse>(`/v1/cms/slugs/check?${params.toString()}`, {
    method: "GET",
    timeoutMs: 20_000,
    ...(signal ? { signal } : {}),
  });
}
