// [LAYER: UI]
import {
  cloneElement,
  Fragment,
  isValidElement,
  useId,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { cn } from "@/lib/format";

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
}) {
  const autoId = useId();
  const fieldId = htmlFor ?? autoId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errId = error ? `${fieldId}-error` : undefined;
  const describedBy = [errId, hintId].filter(Boolean).join(" ") || undefined;

  const isIntrinsicContainer =
    isValidElement(children) &&
    typeof children.type === "string" &&
    !["input", "select", "textarea"].includes(children.type);

  const enhancedChild =
    isValidElement<Record<string, unknown>>(children) &&
    children.type !== Fragment &&
    !isIntrinsicContainer
      ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        id: (children.props as Record<string, unknown>).id ?? fieldId,
        "aria-invalid": error
          ? true
          : (children.props as Record<string, unknown>)["aria-invalid"],
        "aria-describedby":
          describedBy ??
          (children.props as Record<string, unknown>)["aria-describedby"],
        "aria-required":
          required ?? (children.props as Record<string, unknown>)["aria-required"],
      })
    : children;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={fieldId}
        className="block text-xs font-medium text-foreground"
      >
        {label}
        {required && (
          <span className="ms-0.5 text-destructive" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {enhancedChild}
      {hint && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

const CONTROL_CLASS =
  "w-full rounded-lg border border-input bg-background-lightest px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

export function Input({
  className,
  ...rest
}: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn("h-9", CONTROL_CLASS, className)} {...rest} />;
}

export function Select({
  className,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn("h-9", CONTROL_CLASS, className)} {...rest}>
      {children}
    </select>
  );
}

export function Textarea({
  className,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn("min-h-[84px]", CONTROL_CLASS, className)} {...rest} />;
}
