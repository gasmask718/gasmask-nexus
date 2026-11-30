import { phoneLast10 } from "./dnc.ts";

export type BrandaroLanguage = "spanish" | "spanish_probable" | "english" | "unknown";

export interface PhoneNormalization {
  e164: string | null;
  last10: string | null;
  reason: string | null;
}

export interface QualifiedLeadLike {
  business_name?: string | null;
  phone_number?: string | null;
  state?: string | null;
  city?: string | null;
  lead_status?: string | null;
  priority_tier?: string | null;
  call_notes?: string | null;
  va_notes?: string | null;
  last_reply_text?: string | null;
  claude_analysis_summary?: unknown;
}

export interface DiscoveryJobLike {
  state?: string | null;
  search_query?: string | null;
}

export interface RegionClassification {
  region: string;
  evidence: string;
}

export interface LanguageClassification {
  language: BrandaroLanguage;
  pipeline: "spanish" | "english" | "unknown";
  evidence: string;
}

const US_STATES = new Set([
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY", "DC",
  "ALABAMA", "ALASKA", "ARIZONA", "ARKANSAS", "CALIFORNIA", "COLORADO", "CONNECTICUT", "DELAWARE", "FLORIDA", "GEORGIA", "HAWAII", "IDAHO", "ILLINOIS", "INDIANA", "IOWA", "KANSAS", "KENTUCKY", "LOUISIANA", "MAINE", "MARYLAND", "MASSACHUSETTS", "MICHIGAN", "MINNESOTA", "MISSISSIPPI", "MISSOURI", "MONTANA", "NEBRASKA", "NEVADA", "NEW HAMPSHIRE", "NEW JERSEY", "NEW MEXICO", "NEW YORK", "NORTH CAROLINA", "NORTH DAKOTA", "OHIO", "OKLAHOMA", "OREGON", "PENNSYLVANIA", "RHODE ISLAND", "SOUTH CAROLINA", "SOUTH DAKOTA", "TENNESSEE", "TEXAS", "UTAH", "VERMONT", "VIRGINIA", "WASHINGTON", "WEST VIRGINIA", "WISCONSIN", "WYOMING", "DISTRICT OF COLUMBIA",
]);

const DR_STATES = new Set([
  "DISTRITO NACIONAL",
  "SANTO DOMINGO",
  "SANTO DOMINGO PROVINCE",
  "SAN PEDRO DE MACORÍS PROVINCE",
  "SAN PEDRO DE MACORIS PROVINCE",
]);

const PR_STATES = new Set([
  "SAN JUAN", "BAYAMÓN", "BAYAMON", "CAROLINA", "CABO ROJO", "GUAYNABO",
  "LAS PIEDRAS", "SAN GERMÁN", "SAN GERMAN", "LUQUILLO",
]);

const SPANISH_MARKETS = new Set(["DR", "PR", "MEXICO", "COLOMBIA"]);
const SPANISH_EVIDENCE = /(spanish[- ]speaking|speaks?\s+spanish|prefers?\s+spanish|habla\s+español|habla\s+espanol|solo\s+español|solo\s+espanol)/i;
const ENGLISH_EVIDENCE = /(english[- ]speaking|speaks?\s+english|prefers?\s+english)/i;

export function normalizeInternationalPhone(raw: string | null | undefined, region = "US"): PhoneNormalization {
  const original = String(raw ?? "").trim();
  if (!original) return { e164: null, last10: null, reason: "missing_phone" };
  const digits = original.replace(/\D/g, "");
  let e164: string | null = null;

  if (/^\+/.test(original) && digits.length >= 8 && digits.length <= 15) {
    e164 = `+${digits}`;
  } else if (digits.length === 11 && digits.startsWith("1")) {
    e164 = `+${digits}`;
  } else if (digits.length === 10 && ["US", "US-HISPANIC", "PR", "DR"].includes(region.toUpperCase())) {
    e164 = `+1${digits}`;
  }

  return {
    e164,
    last10: e164 ? phoneLast10(e164) : null,
    reason: e164 ? null : "invalid_or_uncertain_phone",
  };
}

export function classifyRegion(lead: QualifiedLeadLike, job?: DiscoveryJobLike | null): RegionClassification {
  const jobState = String(job?.state ?? "").trim();
  const normalizedJob = jobState.toUpperCase();
  if (normalizedJob === "DR") return { region: "DR", evidence: `discovery_job:${jobState}` };
  if (normalizedJob === "PR") return { region: "PR", evidence: `discovery_job:${jobState}` };
  if (normalizedJob === "MEXICO") return { region: "Mexico", evidence: `discovery_job:${jobState}` };
  if (normalizedJob === "COLOMBIA") return { region: "Colombia", evidence: `discovery_job:${jobState}` };

  const state = String(lead.state ?? "").trim();
  const upper = state.toUpperCase();
  if (DR_STATES.has(upper)) return { region: "DR", evidence: `state:${state}` };
  if (PR_STATES.has(upper)) return { region: "PR", evidence: `state:${state}` };
  if (upper === "QUINTANA ROO") return { region: "Mexico", evidence: `state:${state}` };
  if (US_STATES.has(upper)) return { region: "US", evidence: `state:${state}` };
  return { region: "unknown", evidence: state ? `unresolved_state:${state}` : "no_market_evidence" };
}

export function classifyLanguage(
  lead: QualifiedLeadLike,
  region: RegionClassification,
): LanguageClassification {
  const evidenceText = [
    lead.call_notes,
    lead.va_notes,
    lead.last_reply_text,
    typeof lead.claude_analysis_summary === "string"
      ? lead.claude_analysis_summary
      : JSON.stringify(lead.claude_analysis_summary ?? {}),
  ].filter(Boolean).join(" ");

  if (SPANISH_EVIDENCE.test(evidenceText)) {
    return { language: "spanish", pipeline: "spanish", evidence: "explicit_spanish_in_history" };
  }
  if (ENGLISH_EVIDENCE.test(evidenceText)) {
    return { language: "english", pipeline: "english", evidence: "explicit_english_in_history" };
  }
  if (SPANISH_MARKETS.has(region.region.toUpperCase())) {
    return { language: "spanish_probable", pipeline: "spanish", evidence: `probable_market:${region.region}` };
  }
  return { language: "unknown", pipeline: "unknown", evidence: "no_language_evidence" };
}

export function reconciledStatus(lead: QualifiedLeadLike, phone: PhoneNormalization): string {
  if (phone.reason === "missing_phone") return "quarantine_missing_phone";
  if (!phone.e164) return "quarantine_invalid_phone";
  return lead.lead_status || "new";
}

export function masterPriorityTier(sourceTier: string | null | undefined): string {
  const tier = String(sourceTier ?? "").toLowerCase();
  if (tier === "tier_1" || tier === "hot") return "hot";
  if (tier === "tier_2" || tier === "warm") return "warm";
  return "cold";
}

export function stableSourceValue(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (Array.isArray(value)) return `[${value.map(stableSourceValue).join(",")}]`;
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableSourceValue(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
