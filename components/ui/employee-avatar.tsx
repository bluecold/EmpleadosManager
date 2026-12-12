import * as React from "react";

import { cn } from "@/lib/utils";

const PALETTE = [
  "border-emerald-200 bg-emerald-50 text-emerald-800",
  "border-sky-200 bg-sky-50 text-sky-800",
  "border-indigo-200 bg-indigo-50 text-indigo-800",
  "border-amber-200 bg-amber-50 text-amber-800",
  "border-rose-200 bg-rose-50 text-rose-800",
  "border-teal-200 bg-teal-50 text-teal-800",
] as const;

const SIZES = {
  sm: "size-7 text-[11px]",
  md: "size-8 text-xs",
  lg: "size-11 text-sm",
} as const;

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function getInitials(firstName?: string, lastName?: string, name?: string): string {
  if (lastName || firstName) {
    const a = (lastName?.trim()[0] ?? "").toUpperCase();
    const b = (firstName?.trim()[0] ?? "").toUpperCase();
    return `${a}${b}` || "EM";
  }
  if (name) {
    const parts = name
      .replace(",", " ")
      .split(/\s+/)
      .filter(Boolean);
    const a = (parts[0]?.[0] ?? "").toUpperCase();
    const b = (parts[1]?.[0] ?? "").toUpperCase();
    return `${a}${b}` || "EM";
  }
  return "EM";
}

export function EmployeeAvatar({
  firstName,
  lastName,
  name,
  size = "md",
  className,
}: {
  firstName?: string;
  lastName?: string;
  name?: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const seed = `${lastName ?? ""}|${firstName ?? ""}|${name ?? ""}`;
  const tone = PALETTE[hashString(seed) % PALETTE.length];
  const initials = getInitials(firstName, lastName, name);

  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center rounded-full border font-semibold tracking-tight",
        SIZES[size],
        tone,
        className,
      )}
    >
      {initials}
    </span>
  );
}
