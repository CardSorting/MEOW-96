// [LAYER: UI]
import { useId } from "react";
import { evaluatePasswordStrength } from "@/lib/onboarding";

interface PasswordStrengthMeterProps {
  password: string;
  id?: string;
}

const BAR_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "bg-muted",
  1: "bg-red-500",
  2: "bg-amber-500",
  3: "bg-emerald-500",
  4: "bg-emerald-600",
};

const LABEL_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "text-muted-foreground",
  1: "text-red-600 dark:text-red-400",
  2: "text-amber-600 dark:text-amber-400",
  3: "text-emerald-700 dark:text-emerald-400",
  4: "text-emerald-700 dark:text-emerald-400",
};

export function PasswordStrengthMeter({ password, id }: PasswordStrengthMeterProps) {
  const autoId = useId();
  const meterId = id ?? autoId;
  const result = evaluatePasswordStrength(password);

  return (
    <div id={meterId} className="space-y-1.5" aria-live="polite">
      <div className="grid grid-cols-4 gap-1" aria-hidden="true">
        {[1, 2, 3, 4].map((slot) => (
          <span
            key={slot}
            className={`h-1 rounded-full transition-colors duration-200 ${
              result.score >= slot ? BAR_COLORS[result.score] : "bg-muted"
            }`}
          />
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-muted-foreground">{result.feedback}</span>
        {password.length > 0 && (
          <span className={`shrink-0 font-semibold ${LABEL_COLORS[result.score]}`}>
            {result.label}
          </span>
        )}
      </div>
    </div>
  );
}
