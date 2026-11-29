// Shapes of the data the hotel and group dashboards show. All values come from the database.

export interface ClientMaster {
  clientId: string;
  clientName: string;
  industry?: string;
  city?: string;
  state?: string;
  onboardingDate?: string;
  status?: string;
  logoPath?: string;
}

/** Hotel totals from `client_summary`. `null` means there is no data yet: show "No data yet", never a made-up value. */
export interface ClientSummary {
  clientId: string;
  clientName: string;
  totalSpend: number | null;
  totalOrders: number | null;
  avgVarnaScore: number | null;
  avgEScore: number | null;
  avgSScore: number | null;
  avgGScore: number | null;
  avgCScore: number | null;
  totalCO2eAvoidedKg: number | null;
  totalArtisansSupported: number | null;
  womenWorkforcePercent: number | null;
  totalSuppliers: number;
  pillarBreakdown?: Record<string, PillarBreakdown>;
  logoPath?: string;
}

export interface SupplierDetail {
  clientId: string;
  enterpriseId: string;
  enterpriseName: string;
  tier: "Platinum" | "Gold" | "Silver" | "Bronze" | "Micro A" | "Micro B" | "Small" | "Medium" | string;
  varnaScore: number;
  eScore: number;
  sScore: number;
  gScore: number;
  cScore: number;
  totalSpend: number;
  totalOrders: number;
  city: string;
  state: string;
  artisansEmployed: number;
  womenPercent: number;
  logoPath?: string;
  isCraftLed?: boolean;
  sdgIds?: number[];
  badges?: string[];
  roadmapAction1?: string;
  action1UpliftPts?: number;
  action1Effort?: string;
  totalCo2eKg?: number;
  co2eAvoidedKg?: number;
  carKmAvoided?: number;
  treesEquivalent?: number;
  hasClientOrders?: boolean;
  isActive?: boolean;
  activeStatus?: string;
}

export interface CategorySpend {
  clientId: string;
  categoryName: string;
  category_name?: string;
  totalSpend: number;
  total_spend?: number;
  totalOrders: number;
  avgVarnaScore: number;
  eScore?: number;
  sScore?: number;
  gScore?: number;
  E?: number;
  S?: number;
  G?: number;
}

export interface ProductSpendItem {
  clientId: string;
  skuId: string;
  productName: string;
  categoryName: string;
  supplierName: string;
  totalSpend: number;
  totalUnits: number;
  varnaScore: number;
  eScore: number;
  sScore: number;
  gScore: number;
  cScore?: number;
}

export interface DashboardData {
  client: ClientMaster;
  summary: ClientSummary;
  suppliers: SupplierDetail[];
  categorySpend: CategorySpend[];
  products?: ProductSpendItem[];
  orderRegister?: any[];
  tierDistribution: { tier: string; count: number; color: string }[];
  supplierImpactData: { name: string; womenPct: number; wageRatio: number; tier?: string; enterpriseId?: string }[];
  liveConfidenceData?: Record<string, any>;
  authoritativePartners?: any[];
}

// Pillar Definitions (Tooltip Text)

export const PILLAR_DEFINITIONS: Record<string, string> = {
  Environmental:
    "Evaluates the climate, material, water, pollution, and packaging impact of the supplier's product and production.",
  Social:
    "Evaluates the quality and depth of employment, gender inclusion, working conditions, and community livelihood impact.",
  Governance:
    "Evaluates legal standing, regulatory compliance, ethical operation, and sourcing integrity.",
  Cultural:
    "Evaluates India's craft and heritage production systems, skill rarity, and climate-vulnerable community context.",
};

// Pillar Criteria Breakdown

export interface PillarCriterion {
  name: string;
  score: number | null;
  weight: string;
}

export interface PillarBreakdown {
  pillarScore: number | null;
  criteria: PillarCriterion[];
}


// Supplier Confidence Checklists

export type ConfidenceStatus = "verified" | "partial" | "lapsed" | "missing";

export interface ConfidenceChecklistItem {
  item: string;
  status: ConfidenceStatus;
  score: number;
}

export interface SupplierConfidenceData {
  score: number;
  eScore?: number;
  sScore?: number;
  gScore?: number;
  cScore?: number;
  totalConfirmed: string;
  status: string;
  checklist: ConfidenceChecklistItem[];
}


export function getClientLogoFallback(clientName?: string): string | undefined {
  if (!clientName) return undefined;
  const lower = clientName.toLowerCase();
  if (lower.includes("six senses")) return "/logos/clients/six-senses.jpg";
  if (lower.includes("dorchester")) return "/logos/clients/dorchester-collection.png";
  if (lower.includes("astor") || lower.includes("a dubai")) return "/logos/clients/Astor_Dubai.jpeg";
  return undefined;
}

export function getSupplierLogoFallback(supplierName?: string): string | undefined {
  if (!supplierName) return undefined;
  const lower = supplierName.toLowerCase();
  if (lower.includes("bare")) return "/logos/suppliers/bare-necessities.png";
  if (lower.includes("ukhi")) return "/logos/suppliers/ukhi.jpg";
  if (lower.includes("kheoni")) return "/logos/suppliers/kheoni.jpg";
  return undefined;
}

export interface ClientOrderItem {
  orderNumber: string;
  orderDate: string;
  supplierName: string;
  supplierLogo?: string;
  orderValue: number;
  fulfilmentStatus: "Complete" | "In Progress" | "Delayed" | string;
  evidenceStatus: "Awaiting certificate" | "Verified" | "Self-reported" | string;
  evidenceWeight: number; // 1.00, 0.75, 0.50
  evidenceStatusLabel: string;
  pendingItemNote?: string;
  relatedOrderNumbers?: string[];
  checklist: {
    title: string;
    description: string;
    status: "complete" | "pending" | "upcoming";
  }[];
}
