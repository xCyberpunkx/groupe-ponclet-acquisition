
export type DemoUser = 'horus' | 'strong';

export type CriterionStatus =
  | 'MATCHING'
  | 'NOT_MATCHING'
  | 'UNKNOWN'
  | 'UNAVAILABLE';

export interface CompanyEntity {
  id: string;
  name: string;
}

export interface Provenance {
  source: 'csv' | 'registry';
  retrievedAt: string;
  synthetic?: boolean;
  provider?: string;
}

export interface Company {
  id: string;
  siren: string;
  name: string;
  entity: CompanyEntity;

  revenue: string | null;
  employeeCount: number | null;
  nafCode: string | null;
  region: string | null;
  netResult: string | null;

  originalData: Record<string, unknown>;
  provenance: Record<string, Provenance>;

  createdAt: string;
  updatedAt: string;
}

export interface CriterionEvaluation {
  code: string;
  label: string;
  weight: number;
  status: CriterionStatus;
  value: string | number | null;
  provenance: Provenance | null;
}

export interface ScoreRun {
  id: string;
  score: string | null;
  completeness: string;
  matchingWeight: number;
  knownWeight: number;

  companySnapshot: Record<string, unknown>;
  criteriaSnapshot: {
    totalWeight: number;
    criteria: Array<{
      code: string;
      label: string;
      weight: number;
      configuration: Record<string, unknown>;
    }>;
  };

  resultsSnapshot: {
    score: number | null;
    completeness: number;
    matchingWeight: number;
    knownWeight: number;
    totalWeight: number;
    criteria: CriterionEvaluation[];
  };

  calculatedAt: string;
}

export interface EnrichmentResult {
  status: 'NOT_NEEDED' | 'SUCCESS' | 'FAILED';
  message: string;
  requestedFields: string[];
  enrichedFields: string[];

  company: {
    id: string;
    siren: string;
    name: string;
    employeeCount: number | null;
    netResult: string | null;
    provenance: Record<string, Provenance>;
  };

  registryAttempt: {
    id: string;
    status: 'SUCCESS' | 'FAILED';
    requestedFields: string[];
    responseData: Record<string, unknown> | null;
    errorMessage: string | null;
    attemptedAt: string;
    completedAt: string | null;
  } | null;
}

export interface CsvImportResult {
  importedCount: number;
  companies: Array<{
    siren: string;
    name: string;
    entity: string;
  }>;
}

export interface ScoringCriterion {
  id: string;
  code: string;
  label: string;
  weight: number;
  configuration: Record<string, unknown>;
  isActive: boolean;
  updatedAt: string;
}

export interface ScoringConfiguration {
  totalWeight: number;
  criteria: ScoringCriterion[];
}

export interface CompanyRow {
  company: Company;
  latestRun: ScoreRun | null;
  history: ScoreRun[];
}
