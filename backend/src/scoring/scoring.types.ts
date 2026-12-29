/**
 * The four possible outcomes of evaluating a scoring criterion.
 */
export enum CriterionStatus {
  MATCHING = 'MATCHING',
  NOT_MATCHING = 'NOT_MATCHING',
  UNKNOWN = 'UNKNOWN',
  UNAVAILABLE = 'UNAVAILABLE',
}

/**
 * The five criteria supported by the assignment.
 */
export type CriterionCode =
  | 'revenue'
  | 'employees'
  | 'naf_code'
  | 'region'
  | 'net_result';

/**
 * Company fields used by the scoring engine.
 */
export type ScoringCompanyField =
  | 'revenue'
  | 'employeeCount'
  | 'nafCode'
  | 'region'
  | 'netResult';

/**
 * A criterion value can be a string, number, or null.
 * Financial values remain strings to preserve decimal precision.
 */
export type CriterionValue = string | number | null;

/**
 * Origin of a company field.
 */
export type ProvenanceSource = 'csv' | 'registry';

/**
 * Describes where a company value came from and when it was obtained.
 */
export interface ValueProvenance {
  source: ProvenanceSource;
  retrievedAt: string;
}

/**
 * Company information required by the scoring engine.
 *
 * unavailableFields contains fields whose external registry
 * lookup was attempted but failed.
 */
export interface CompanyScoringInput {
  revenue: string | null;
  employeeCount: number | null;
  nafCode: string | null;
  region: string | null;
  netResult: string | null;

  provenance?: Partial<
    Record<ScoringCompanyField, ValueProvenance>
  >;

  unavailableFields?: readonly ScoringCompanyField[];
}

/**
 * Configuration for revenue and employee range criteria.
 */
export interface RangeConfiguration {
  min: number;
  max: number;
  inclusive: boolean;
}

/**
 * Configuration for NAF prefix matching.
 */
export interface PrefixConfiguration {
  prefixes: readonly string[];
}

/**
 * Configuration for exact text matching.
 */
export interface EqualityConfiguration {
  equals: string;
}

/**
 * Configuration for numerical comparison.
 */
export interface ComparisonConfiguration {
  operator: 'greater_than';
  value: number;
}

/**
 * Maps every criterion code to its permitted configuration.
 *
 * This prevents accidentally giving a revenue criterion
 * a NAF-prefix configuration.
 */
export interface CriterionConfigurationByCode {
  revenue: RangeConfiguration;
  employees: RangeConfiguration;
  naf_code: PrefixConfiguration;
  region: EqualityConfiguration;
  net_result: ComparisonConfiguration;
}

/**
 * A validated criterion definition.
 *
 * The mapped type creates a discriminated union:
 * each criterion code has its corresponding configuration.
 */
export type ScoringCriterionDefinition = {
  [Code in CriterionCode]: {
    code: Code;
    label: string;
    weight: number;
    configuration: CriterionConfigurationByCode[Code];
  };
}[CriterionCode];

/**
 * Raw criterion input, typically received from PostgreSQL.
 *
 * Its configuration is unknown because JSONB data must
 * be validated before the scoring engine uses it.
 */
export interface ScoringCriterionInput {
  code: string;
  label: string;
  weight: number;
  configuration: unknown;
  isActive?: boolean;
}

/**
 * Unvalidated configuration received by the application.
 */
export interface ScoringConfigurationInput {
  criteria: readonly ScoringCriterionInput[];
}

/**
 * Validated configuration accepted by the scoring engine.
 */
export interface ScoringConfiguration {
  criteria: readonly ScoringCriterionDefinition[];
}

/**
 * Result of evaluating one individual criterion.
 */
export interface CriterionEvaluation {
  code: CriterionCode;
  label: string;
  weight: number;
  status: CriterionStatus;
  value: CriterionValue;
  provenance: ValueProvenance | null;
}

/**
 * Complete result of evaluating a company.
 */
export interface ScoringResult {
  score: number | null;
  completeness: number;
  matchingWeight: number;
  knownWeight: number;
  totalWeight: number;
  criteria: CriterionEvaluation[];
}

/**
 * The assignment defines the total scoring weight as 100.
 */
export const TOTAL_SCORING_WEIGHT = 100;
