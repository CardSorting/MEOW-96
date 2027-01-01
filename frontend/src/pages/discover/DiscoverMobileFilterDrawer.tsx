// [LAYER: UI]
import type { ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/i18n/context";

interface DiscoverMobileFilterDrawerProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}

export function DiscoverMobileFilterDrawer({
  open,
  onClose,
  title,
  children,
}: DiscoverMobileFilterDrawerProps) {
  const { t } = useI18n();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title ?? t("discover.filters")}
      description={t("discover.refineDiscover")}
      maxWidth="max-w-md"
    >
      <div className="max-h-[70vh] overflow-y-auto pr-1">{children}</div>
    </Modal>
  );
}
