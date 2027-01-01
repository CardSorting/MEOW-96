// [LAYER: UI]
import { BioDirectSaleSettingsCard } from "../BioDirectSaleSettingsCard";
import { useConsoleBioWorkspace } from "./ConsoleBioShell";

export function ConsoleBioCheckoutPage() {
  const { activeStore, storeCfg, featuredProducts, bio, setBio } =
    useConsoleBioWorkspace();

  return (
    <BioDirectSaleSettingsCard
      bio={bio}
      publishedSlug={activeStore.published?.slug}
      featuredProducts={featuredProducts}
      currency={storeCfg.currency || "USD"}
      onChange={(patch) => setBio((prev) => ({ ...prev, ...patch }))}
    />
  );
}
