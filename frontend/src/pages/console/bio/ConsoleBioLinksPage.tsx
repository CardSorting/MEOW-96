// [LAYER: UI]
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  SOCIAL_PLATFORMS,
  getPlatformLabel,
  sanitizeExternalUrl,
} from "@/lib/socials";
import type { SocialPlatform } from "@/types/galx";
import { BioCustomLinksCard } from "../BioCustomLinksCard";
import { useConsoleBioWorkspace } from "./ConsoleBioShell";

export function ConsoleBioLinksPage() {
  const { bio, setBio, socials, setSocials } = useConsoleBioWorkspace();
  const { toast } = useToast();
  const [newPlatform, setNewPlatform] = useState<SocialPlatform>("instagram");
  const [newSocialUrl, setNewSocialUrl] = useState("");

  function handleAddSocial() {
    const clean = sanitizeExternalUrl(newSocialUrl);
    if (!clean) {
      toast({
        kind: "error",
        title: "Invalid URL",
        description: "Enter a valid https:// URL or mailto: email address.",
      });
      return;
    }
    setSocials((prev) => [
      ...prev.filter((s) => s.platform !== newPlatform),
      { platform: newPlatform, url: clean, showInFooter: true },
    ]);
    setNewSocialUrl("");
  }

  function handleToggleSocialFooter(platform: SocialPlatform) {
    setSocials((prev) =>
      prev.map((s) =>
        s.platform === platform ? { ...s, showInFooter: !s.showInFooter } : s,
      ),
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Social Profiles & Shop Footer"
          description="Add social channels and choose which appear in your storefront footer."
        />
        <CardBody className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Select
              aria-label="Social platform"
              value={newPlatform}
              onChange={(e) => setNewPlatform(e.target.value as SocialPlatform)}
              className="sm:w-40"
            >
              {SOCIAL_PLATFORMS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </Select>
            <Input
              aria-label="Social profile URL"
              placeholder={
                SOCIAL_PLATFORMS.find((p) => p.id === newPlatform)?.placeholder
              }
              value={newSocialUrl}
              onChange={(e) => setNewSocialUrl(e.target.value)}
            />
            <Button type="button" variant="outline" onClick={handleAddSocial}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add
            </Button>
          </div>

          {socials.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              No social profiles added yet.
            </div>
          ) : (
            <div className="divide-y divide-border rounded-lg border border-border">
              {socials.map((s) => (
                <div
                  key={s.platform}
                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-foreground">
                      {getPlatformLabel(s.platform)}
                    </div>
                    <div className="truncate font-mono text-[11px] text-muted-foreground">
                      {s.url}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={s.showInFooter}
                        onChange={() => handleToggleSocialFooter(s.platform)}
                        className="rounded border-input"
                      />
                      <span>Shop Footer</span>
                    </label>
                    <button
                      type="button"
                      aria-label={`Remove ${getPlatformLabel(s.platform)}`}
                      onClick={() =>
                        setSocials((prev) =>
                          prev.filter((x) => x.platform !== s.platform),
                        )
                      }
                      className="cursor-pointer rounded p-1.5 text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <BioCustomLinksCard
        links={bio.customLinks}
        onChange={(customLinks) => setBio((prev) => ({ ...prev, customLinks }))}
      />
    </div>
  );
}
