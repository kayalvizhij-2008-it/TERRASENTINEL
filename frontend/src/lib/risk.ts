/** Shared severity / risk colouring + labels for the environmental pages. */

export type Severity = "low" | "moderate" | "high" | "critical";
export type RiskTrend = "improving" | "worsening" | "stable";
export type ReportStatus = "open" | "in_review" | "resolved";

export const SEVERITY_COLOR: Record<string, string> = {
  low: "#B9D66B",
  moderate: "#56BDAA",
  high: "#C5A875",
  critical: "#E78369",
  info: "#56BDAA",
  warning: "#C5A875",
};

export function severityColor(value: string | null | undefined): string {
  return SEVERITY_COLOR[value ?? ""] ?? "#b6b8d1";
}

export const POLLUTION_CATEGORIES: { key: string; label: string }[] = [
  { key: "industrial_effluent", label: "Industrial effluent" },
  { key: "sewage_waste", label: "Sewage / waste water" },
  { key: "agricultural_runoff", label: "Agricultural runoff" },
  { key: "solid_waste_dumping", label: "Solid waste dumping" },
  { key: "oil_fuel_spill", label: "Oil / fuel spill" },
  { key: "heavy_metal", label: "Heavy metal" },
  { key: "airborne_deposit", label: "Airborne deposit" },
  { key: "other", label: "Other" },
];

export const REPORT_CATEGORIES = POLLUTION_CATEGORIES;

export const WATER_PARAMETERS: { key: string; label: string; unit: string }[] = [
  { key: "ph", label: "pH", unit: "pH" },
  { key: "turbidity_ntu", label: "Turbidity", unit: "NTU" },
  { key: "dissolved_oxygen_mg_l", label: "Dissolved oxygen", unit: "mg/L" },
  { key: "conductivity_us_cm", label: "Conductivity", unit: "µS/cm" },
  { key: "tds_mg_l", label: "TDS", unit: "mg/L" },
  { key: "bod_mg_l", label: "BOD", unit: "mg/L" },
  { key: "nitrate_mg_l", label: "Nitrate", unit: "mg/L" },
  { key: "phosphate_mg_l", label: "Phosphate", unit: "mg/L" },
  { key: "coliform_mpn", label: "Coliform", unit: "MPN/100mL" },
];

/** Status of a value against its warn/critical reference thresholds. */
export function thresholdStatus(
  value: number | null | undefined,
  warn: number | null | undefined,
  critical: number | null | undefined,
  direction: "outside_range" | "above" | "below" = "above",
): "ok" | "warn" | "critical" {
  if (value === null || value === undefined || Number.isNaN(value)) return "ok";
  if (direction === "outside_range") {
    // warn / critical define the acceptable span; leaving it by more than 20% of the
    // span is critical, otherwise merely warn.
    if (warn === null || warn === undefined || critical === null || critical === undefined) return "ok";
    const min = Math.min(warn, critical);
    const max = Math.max(warn, critical);
    if (value >= min && value <= max) return "ok";
    const span = max - min || 1;
    const over = value < min ? min - value : value - max;
    return over > span * 0.2 ? "critical" : "warn";
  }
  const breaches = (limit: number | null | undefined) => {
    if (limit === null || limit === undefined || Number.isNaN(limit)) return false;
    return direction === "below" ? value < limit : value > limit;
  };
  if (breaches(critical)) return "critical";
  if (breaches(warn)) return "warn";
  return "ok";
}

export function trendArrow(trend: string | null | undefined): string {
  if (trend === "rising" || trend === "worsening") return "↑";
  if (trend === "falling" || trend === "improving") return "↓";
  return "→";
}

export const STATUS_LABEL: Record<string, string> = {
  open: "open",
  in_review: "in review",
  resolved: "resolved",
  emerging: "emerging",
  active: "active",
  monitoring: "monitoring",
};
