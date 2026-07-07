import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

const buttonStyles = {
  primary:
    "bg-ink text-paper hover:bg-black/80 disabled:bg-muted disabled:cursor-not-allowed",
  secondary:
    "bg-paper text-ink border border-ink hover:bg-ink hover:text-paper disabled:border-muted disabled:text-muted disabled:cursor-not-allowed",
  ghost: "text-ink hover:bg-soft disabled:text-muted",
  danger:
    "bg-paper text-down border border-down hover:bg-down hover:text-paper",
};

type Variant = keyof typeof buttonStyles;

const base =
  "inline-flex items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

export function Button({
  variant = "primary",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: Variant }) {
  return (
    <button
      className={cx(base, buttonStyles[variant], className)}
      {...props}
    />
  );
}

export function ButtonLink({
  variant = "primary",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return (
    <Link className={cx(base, buttonStyles[variant], className)} {...props} />
  );
}

export function Card({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cx("rounded-2xl border border-hairline bg-paper", className)}>
      {children}
    </div>
  );
}

/** Small uppercase label above a block — encodes section/category, not decoration. */
export function Eyebrow({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <p
      className={cx(
        "text-[11px] font-medium uppercase tracking-[0.14em] text-muted",
        className
      )}
    >
      {children}
    </p>
  );
}

export function PageTitle({
  title,
  lede,
}: {
  title: string;
  lede?: string;
}) {
  return (
    <header className="mb-10">
      <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">
        {title}
      </h1>
      {lede && <p className="mt-3 max-w-xl text-base text-muted">{lede}</p>}
    </header>
  );
}

export function Field({
  label,
  htmlFor,
  children,
  hint,
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <div>
      <label
        htmlFor={htmlFor}
        className="mb-1.5 block text-sm font-medium text-ink"
      >
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export const inputClass =
  "w-full rounded-lg border border-hairline bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/70 focus:border-ink focus:outline-none";

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p className="text-sm text-down">{children}</p>;
}

export function EmptyState({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-hairline px-8 py-16 text-center">
      <p className="font-display text-lg font-medium">{title}</p>
      {children && <p className="mx-auto mt-2 max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  );
}
