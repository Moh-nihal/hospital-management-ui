import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Count non-empty string fields (trimmed) — report filter badges / applied criteria. */
export function countNonEmptyStringRecord(obj: Record<string, string>): number {
  return Object.values(obj).filter((v) => String(v ?? "").trim() !== "").length;
}
