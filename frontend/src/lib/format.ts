export const INDEX_LABEL: Record<string, string> = {
  ndvi: "NDVI",
  ndwi: "NDWI",
  mndwi: "MNDWI",
};

export const INDEX_TONE: Record<string, string> = {
  ndvi: "var(--color-pulse)",
  ndwi: "var(--color-signal)",
  mndwi: "var(--color-mist)",
};

export function fmt(value: number | null | undefined, digits = 3): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return value.toFixed(digits);
}

export function signed(value: number | null | undefined, digits = 3): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(digits)}`;
}

export function pct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${value.toFixed(digits)}%`;
}

export function km2(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  if (value >= 10000) return `${(value / 1000).toFixed(1)}k km²`;
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })} km²`;
}

export function shortDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value.length <= 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}

export function monthLabel(value: string): string {
  const date = new Date(`${value}-01T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { month: "short", year: "2-digit" });
}

export function bytes(size: number): string {
  if (!size) return "—";
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function shiftDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export function defaultPeriods(): { before: { start: string; end: string }; after: { start: string; end: string } } {
  return {
    before: { start: shiftDays(-420), end: shiftDays(-380) },
    after: { start: shiftDays(-70), end: shiftDays(-10) },
  };
}

export function deltaTone(delta: number, invert = false): string {
  const positive = invert ? delta < 0 : delta > 0;
  if (Math.abs(delta) < 0.005) return "var(--color-mist)";
  return positive ? "var(--color-pulse)" : "var(--color-alert)";
}
