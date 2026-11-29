// Group dashboard data. Every value comes from the database; `null` means there is no data yet
// (show "No data yet"), never a made-up number.

export type GroupSubCriteria = {
  e1: number | null; e2: number | null; e3: number | null; e4: number | null; e5: number | null; e6: number | null;
  s1: number | null; s2: number | null; s3: number | null; s4: number | null;
  g1: number | null; g2: number | null; g3: number | null;
  c1: number | null; c2: number | null; c3: number | null;
};

export type GroupSummaryData = {
  parentGroup: string;
  noProperties: number;
  noActiveSupplierRelationships: number;
  totalSpend: number | null;
  totalCo2eKg: number | null;
  totalCo2eAvoidedKg: number | null;
  avgVarnaScore: number | null;
  avgE: number | null;
  avgS: number | null;
  avgG: number | null;
  avgC: number | null;
  carKmAvoided: number | null;
  treesEquivalent: number | null;
  totalArtisansSupported: number | null;
  /** Average CO₂ reduction across hotels that report one (%). */
  avgCo2ReductionPct: number | null;
  /** Hotels scoring above the group average; null when there is no average. */
  hotelsAboveGroupAvg: number | null;
  hotelsNeedingSupport: number | null;
  spendAtRisk: number | null;
  spendAtRiskPct: number | null;
  subCriteria: GroupSubCriteria;
};

export type HotelLeaderboardItem = {
  clientId: string;
  clientName: string;
  propertyType: string;
  city: string;
  country: string;
  varnaScore: number | null;
  eScore: number | null;
  sScore: number | null;
  gScore: number | null;
  cScore: number | null;
  totalSpend: number | null;
  totalOrders: number | null;
  totalUnits: number | null;
  co2eKg: number | null;
  co2eAvoidedKg: number | null;
  co2ReductionPct: number | null;
  carKmAvoided: number | null;
  treesEquivalent: number | null;
  activeSuppliers: number | null;
  varnaLeaders: number | null;
};

export type SupplierBandSpend = {
  band: string;
  spend: number;
  percentage: number;
  color: string;
};

export type SupplierTierCount = {
  tier: string;
  count: number;
  percentage?: number;
  color: string;
};

export type FullGroupDashboardData = {
  summary: GroupSummaryData;
  hotels: HotelLeaderboardItem[];
  spendByBand: SupplierBandSpend[];
  tierDistribution: SupplierTierCount[];
  uniqueSuppliersCount: number;
};
