import { cva, type VariantProps } from "class-variance-authority";
import { Delete, X } from "lucide-react";
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { TileColor } from "@/lib/pos/types";

export const TILE_CLASS: Record<TileColor, string> = {
  red: "bg-tile-red",
  orange: "bg-tile-orange",
  yellow: "bg-tile-yellow",
  green: "bg-tile-green",
  teal: "bg-tile-teal",
  blue: "bg-tile-blue",
  pink: "bg-tile-pink",
  slate: "bg-tile-slate",
};

/** Light buttons carry their colour as a thick bottom edge. */
export const TILE_EDGE: Record<TileColor, string> = {
  red: "border-b-tile-red",
  orange: "border-b-tile-orange",
  yellow: "border-b-tile-yellow",
  green: "border-b-tile-green",
  teal: "border-b-tile-teal",
  blue: "border-b-tile-blue",
  pink: "border-b-tile-pink",
  slate: "border-b-tile-slate",
};

const buttonStyles = cva(
  "inline-flex select-none items-center justify-center gap-2 rounded-xl font-semibold transition active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground hover:bg-primary/90",
        outline: "border border-border bg-card text-foreground hover:bg-accent",
        ghost: "text-foreground hover:bg-accent",
        danger: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        panel:
          "border border-panel-border bg-panel-raised text-panel-foreground hover:bg-panel-border",
        highlight: "bg-highlight text-highlight-foreground hover:bg-highlight/90",
        charge: "bg-charge text-charge-foreground shadow-tile hover:brightness-110",
        cash: "bg-pay-cash text-pay-foreground shadow-tile hover:brightness-110",
        card: "bg-pay-card text-pay-foreground shadow-tile hover:brightness-110",
        credit: "bg-pay-credit text-pay-foreground shadow-tile hover:brightness-110",
      },
      size: {
        sm: "h-10 px-3 text-sm",
        md: "h-12 px-4 text-base",
        lg: "h-14 px-5 text-lg",
        pay: "h-16 flex-col gap-0.5 px-2 text-sm lg:h-20 lg:text-base",
        icon: "size-10",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export function Btn({
  className,
  variant,
  size,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonStyles>) {
  return (
    <button type={type} className={cn(buttonStyles({ variant, size }), className)} {...props} />
  );
}

export const inputClass =
  "h-12 w-full rounded-xl border border-input bg-card px-4 text-base text-foreground outline-none placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/40";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

export function Modal({
  title,
  onClose,
  children,
  wide = false,
  maxWidthClass,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  /** Overrides the width, e.g. "sm:max-w-[920px]". Without it: wide = max-w-3xl, else max-w-md. */
  maxWidthClass?: string;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/55 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-card text-card-foreground shadow-2xl sm:rounded-2xl",
          maxWidthClass ?? (wide ? "sm:max-w-3xl" : "sm:max-w-md"),
        )}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h2 className="text-lg font-bold">{title}</h2>
          <Btn variant="ghost" size="icon" onClick={onClose} aria-label="Κλείσιμο">
            <X className="size-5" />
          </Btn>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

/** On-screen keys so the tablet keyboard never has to open. */
export function NumPad({
  onKey,
  onBackspace,
  decimal = true,
}: {
  onKey: (key: string) => void;
  onBackspace: () => void;
  decimal?: boolean;
}) {
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", decimal ? "," : "", "0"];
  return (
    <div className="grid grid-cols-3 gap-2">
      {keys.map((k, i) =>
        k ? (
          <Btn key={k} variant="outline" size="lg" className="text-2xl" onClick={() => onKey(k)}>
            {k}
          </Btn>
        ) : (
          <span key={`gap-${i}`} />
        ),
      )}
      <Btn variant="outline" size="lg" onClick={onBackspace} aria-label="Διαγραφή ψηφίου">
        <Delete className="size-6" />
      </Btn>
    </div>
  );
}

/** Saves a text file made in the app, such as an export, to the device. */
export function downloadCsv(filename: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
