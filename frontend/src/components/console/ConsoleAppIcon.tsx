// [LAYER: UI]
import { useState } from "react";
import {
  BookOpen,
  CloudUpload,
  Cpu,
  Film,
  Link2,
  Navigation,
  Scissors,
  Send,
  Sparkles,
  Truck,
} from "lucide-react";
import type { ConsoleAppId } from "@/lib/console-apps";
import { cn } from "@/lib/format";

const GENERATED_APP_ICON_SRC: Partial<Record<ConsoleAppId, string>> = {
  digital: "/app-icons/digital.webp",
  ebooks: "/app-icons/ebooks.webp",
  media: "/app-icons/media.webp",
  messages: "/app-icons/messages.webp",
  bio: "/app-icons/bio.webp",
  links: "/app-icons/links.webp",
  suppliers: "/app-icons/suppliers.webp",
  delivery_routes: "/app-icons/delivery_routes.webp",
  zenith: "/app-icons/zenith.webp",
};

const FALLBACK_LUCIDE_BY_ID: Record<ConsoleAppId, typeof Sparkles> = {
  zenith: Sparkles,
  delivery_routes: Navigation,
  suppliers: Truck,
  messages: Send,
  bio: Link2,
  links: Scissors,
  digital: CloudUpload,
  microapps: Cpu,
  ebooks: BookOpen,
  media: Film,
};

interface ConsoleAppIconProps {
  appId: ConsoleAppId;
  active?: boolean;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ConsoleAppIconProps["size"]>, string> = {
  xs: "h-5 w-5 rounded-md",
  sm: "h-7 w-7 rounded-lg",
  md: "h-9 w-9 rounded-xl",
  lg: "h-10 w-10 rounded-xl",
};

const ICON_INNER_CLASSES: Record<NonNullable<ConsoleAppIconProps["size"]>, string> = {
  xs: "h-3 w-3",
  sm: "h-3.5 w-3.5",
  md: "h-4 w-4",
  lg: "h-5 w-5",
};

export function ConsoleAppIcon({
  appId,
  active = false,
  size = "md",
  className,
}: ConsoleAppIconProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = GENERATED_APP_ICON_SRC[appId];
  const FallbackIcon = FALLBACK_LUCIDE_BY_ID[appId] ?? Sparkles;

  if (src && !imgFailed) {
    return (
      <span
        className={cn(
          "relative inline-flex shrink-0 overflow-hidden transition-all",
          SIZE_CLASSES[size],
          active
            ? "ring-2 ring-primary/70 shadow-sm shadow-primary/25"
            : "ring-1 ring-border/70 opacity-90 group-hover:opacity-100",
          className,
        )}
      >
        <img
          src={src}
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center transition-colors",
        SIZE_CLASSES[size],
        active
          ? "bg-primary text-primary-foreground shadow-xs"
          : "bg-muted text-muted-foreground",
        className,
      )}
    >
      <FallbackIcon className={ICON_INNER_CLASSES[size]} aria-hidden="true" />
    </span>
  );
}
