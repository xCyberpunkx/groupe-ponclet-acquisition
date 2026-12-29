import {
  CriterionStatus,
  TOTAL_SCORING_WEIGHT,
  type CompanyScoringInput,
  type CriterionCode,
  type CriterionEvaluation,
  type CriterionValue,
  type ScoringCompanyField,
  type ScoringConfiguration,
  type ScoringConfigurationInput,
  type ScoringCriterionDefinition,
  type ScoringResult,
} from './scoring.types.js';

/**
 * Every supported criterion must have a corresponding company field.
 */
const CRITERION_FIELDS: Record<
  CriterionCode,
  ScoringCompanyField
> = {
  revenue: 'revenue',
  employees: 'employeeCount',
  naf_code: 'nafCode',
  region: 'region',
  net_result: 'netResult',
};

const EXPECTED_CRITERIA: readonly CriterionCode[] = [
  'revenue',
  'employees',
  'naf_code',
  'region',
  'net_result',
];

/**
 * Check whether a value is a plain object-like JSON structure.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
}

/**
 * Convert a decimal amount into integer cents.
 *
 * Example:
 * '1200000.50' becomes 120000050n.
 *
 * BigInt prevents floating-point precision errors.
 */
function decimalToMinorUnits(
  value: string,
  context: string,
): bigint {
  const normalized = value.trim();

  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(
    normalized,
  );

  if (!match) {
    throw new Error(
      `${context} must be a valid decimal with at most two decimal places.`,
    );
  }

  const sign = match[1] === '-' ? -1n : 1n;
  const wholePart = BigInt(match[2]);
  const fractionalPart = BigInt(
    (match[3] ?? '').padEnd(2, '0'),
  );

  return sign * (wholePart * 100n + fractionalPart);
}

/**
 * Validate a monetary threshold received from JSONB.
 */
function validateMoneyThreshold(
  value: unknown,
  context: string,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    Math.abs(value) > Number.MAX_SAFE_INTEGER
  ) {
    throw new Error(`${context} must be a valid finite number.`);
  }

  decimalToMinorUnits(String(value), context);

  return value;
}

/**
 * Validate revenue or employee range configuration.
 */
function parseRangeConfiguration(
  value: unknown,
  code: 'revenue' | 'employees',
): {
  min: number;
  max: number;
  inclusive: boolean;
} {
  if (!isRecord(value)) {
    throw new Error(
      `Invalid configuration for ${code}: expected an object.`,
    );
  }

  const { min, max, inclusive } = value;

  if (
    typeof min !== 'number' ||
    !Number.isFinite(min) ||
    typeof max !== 'number' ||
    !Number.isFinite(max)
  ) {
    throw new Error(
      `Invalid configuration for ${code}: min and max must be finite numbers.`,
    );
  }

  if (min > max) {
    throw new Error(
      `Invalid configuration for ${code}: min cannot exceed max.`,
    );
  }

  if (typeof inclusive !== 'boolean') {
    throw new Error(
      `Invalid configuration for ${code}: inclusive must be boolean.`,
    );
  }

  if (code === 'employees') {
    if (
      !Number.isSafeInteger(min) ||
      !Number.isSafeInteger(max)
    ) {
      throw new Error(
        'Employee thresholds must be safe integers.',
      );
    }
  } else {
    validateMoneyThreshold(min, 'Revenue minimum');
    validateMoneyThreshold(max, 'Revenue maximum');
  }

  return {
    min,
    max,
    inclusive,
  };
}

/**
 * Validate NAF prefix configuration.
 */
function parsePrefixConfiguration(
  value: unknown,
): { prefixes: readonly string[] } {
  if (
    !isRecord(value) ||
    !Array.isArray(value['prefixes']) ||
    value['prefixes'].length === 0
  ) {
    throw new Error(
      'Invalid NAF configuration: prefixes must be a non-empty array.',
    );
  }

  const prefixes = value['prefixes'].map((prefix: unknown) => {
    if (
      typeof prefix !== 'string' ||
      prefix.trim() === ''
    ) {
      throw new Error(
        'Invalid NAF configuration: every prefix must be a non-empty string.',
      );
    }

    return prefix.trim();
  });

  if (new Set(prefixes).size !== prefixes.length) {
    throw new Error(
      'Invalid NAF configuration: duplicate prefixes are not allowed.',
    );
  }

  return { prefixes };
}

/**
 * Validate exact text matching configuration.
 */
function parseEqualityConfiguration(
  value: unknown,
): { equals: string } {
  if (
    !isRecord(value) ||
    typeof value['equals'] !== 'string' ||
    value['equals'].trim() === ''
  ) {
    throw new Error(
      'Invalid region configuration: equals must be a non-empty string.',
    );
  }

  return {
    equals: value['equals'].trim(),
  };
}

/**
 * Validate numerical comparison configuration.
 */
function parseComparisonConfiguration(
  value: unknown,
): { operator: 'greater_than'; value: number } {
  if (
    !isRecord(value) ||
    value['operator'] !== 'greater_than'
  ) {
    throw new Error(
      'Invalid net result configuration: operator must be greater_than.',
    );
  }

  const threshold = validateMoneyThreshold(
    value['value'],
    'Net result threshold',
  );

  return {
    operator: 'greater_than',
    value: threshold,
  };
}

/**
 * Validate one criterion and construct its strongly typed definition.
 */
function parseCriterionDefinition(
  value: unknown,
): ScoringCriterionDefinition {
  if (!isRecord(value)) {
    throw new Error(
      'Invalid scoring criterion: expected an object.',
    );
  }

  const code = value['code'];
  const label = value['label'];
  const weight = value['weight'];

  if (typeof code !== 'string') {
    throw new Error(
      'Invalid scoring criterion: code must be a string.',
    );
  }

  if (
    typeof label !== 'string' ||
    label.trim() === ''
  ) {
    throw new Error(
      `Invalid scoring criterion ${code}: label is required.`,
    );
  }

  if (
    typeof weight !== 'number' ||
    !Number.isSafeInteger(weight) ||
    weight <= 0
  ) {
    throw new Error(
      `Invalid scoring criterion ${code}: weight must be a positive integer.`,
    );
  }

  switch (code) {
    case 'revenue':
      return {
        code,
        label: label.trim(),
        weight,
        configuration: parseRangeConfiguration(
          value['configuration'],
          'revenue',
        ),
      };

    case 'employees':
      return {
        code,
        label: label.trim(),
        weight,
        configuration: parseRangeConfiguration(
          value['configuration'],
          'employees',
        ),
      };

    case 'naf_code':
      return {
        code,
        label: label.trim(),
        weight,
        configuration: parsePrefixConfiguration(
          value['configuration'],
        ),
      };

    case 'region':
      return {
        code,
        label: label.trim(),
        weight,
        configuration: parseEqualityConfiguration(
          value['configuration'],
        ),
      };

    case 'net_result':
      return {
        code,
        label: label.trim(),
        weight,
        configuration: parseComparisonConfiguration(
          value['configuration'],
        ),
      };

    default:
      throw new Error(
        `Unsupported scoring criterion: ${code}.`,
      );
  }
}

/**
 * Validate the complete scoring configuration.
 *
 * All five mandatory criteria must be active and
 * their weights must add up to exactly 100.
 */
export function validateScoringConfiguration(
  input: ScoringConfigurationInput,
): ScoringConfiguration {
  if (
    !isRecord(input) ||
    !Array.isArray(input['criteria'])
  ) {
    throw new Error(
      'Invalid scoring configuration: criteria must be an array.',
    );
  }

  const criteria: ScoringCriterionDefinition[] = [];

  for (const rawCriterion of input['criteria']) {
    if (
      isRecord(rawCriterion) &&
      rawCriterion['isActive'] === false
    ) {
      throw new Error(
        'All five mandatory scoring criteria must be active.',
      );
    }

    if (
      isRecord(rawCriterion) &&
      'isActive' in rawCriterion &&
      typeof rawCriterion['isActive'] !== 'boolean'
    ) {
      throw new Error(
        'Criterion isActive must be a boolean.',
      );
    }

    criteria.push(
      parseCriterionDefinition(rawCriterion),
    );
  }

  if (criteria.length !== EXPECTED_CRITERIA.length) {
    throw new Error(
      'Exactly five scoring criteria are required.',
    );
  }

  const codes = new Set<CriterionCode>();

  for (const criterion of criteria) {
    if (codes.has(criterion.code)) {
      throw new Error(
        `Duplicate scoring criterion: ${criterion.code}.`,
      );
    }

    codes.add(criterion.code);
  }

  for (const expectedCode of EXPECTED_CRITERIA) {
    if (!codes.has(expectedCode)) {
      throw new Error(
        `Missing scoring criterion: ${expectedCode}.`,
      );
    }
  }

  const totalWeight = criteria.reduce(
    (total, criterion) => total + criterion.weight,
    0,
  );

  if (totalWeight !== TOTAL_SCORING_WEIGHT) {
    throw new Error(
      `Scoring weights must total ${TOTAL_SCORING_WEIGHT}. Received: ${totalWeight}.`,
    );
  }

  return { criteria };
}

/**
 * Retrieve a company value using its criterion code.
 */
function getCompanyValue(
  company: CompanyScoringInput,
  code: CriterionCode,
): CriterionValue {
  switch (code) {
    case 'revenue':
      return company.revenue;

    case 'employees':
      return company.employeeCount;

    case 'naf_code':
      return company.nafCode;

    case 'region':
      return company.region;

    case 'net_result':
      return company.netResult;
  }
}

/**
 * Evaluate a known monetary value against an inclusive
 * or exclusive configured range.
 */
function moneyMatchesRange(
  value: string,
  min: number,
  max: number,
  inclusive: boolean,
  context: string,
): boolean {
  const actual = decimalToMinorUnits(value, context);
  const lower = decimalToMinorUnits(
    String(min),
    `${context} minimum`,
  );
  const upper = decimalToMinorUnits(
    String(max),
    `${context} maximum`,
  );

  if (inclusive) {
    return actual >= lower && actual <= upper;
  }

  return actual > lower && actual < upper;
}

/**
 * Evaluate a known value against its criterion.
 */
function matchesCriterion(
  criterion: ScoringCriterionDefinition,
  value: CriterionValue,
): boolean {
  switch (criterion.code) {
    case 'revenue': {
      if (typeof value !== 'string') {
        throw new Error(
          'Revenue must be represented as a decimal string.',
        );
      }

      return moneyMatchesRange(
        value,
        criterion.configuration.min,
        criterion.configuration.max,
        criterion.configuration.inclusive,
        'Revenue',
      );
    }

    case 'employees': {
      if (
        typeof value !== 'number' ||
        !Number.isSafeInteger(value)
      ) {
        throw new Error(
          'Employee count must be a safe integer.',
        );
      }

      const { min, max, inclusive } =
        criterion.configuration;

      if (inclusive) {
        return value >= min && value <= max;
      }

      return value > min && value < max;
    }

    case 'naf_code': {
      if (typeof value !== 'string') {
        throw new Error(
          'NAF code must be a string.',
        );
      }

      return criterion.configuration.prefixes.some(
        (prefix) => value.trim().startsWith(prefix),
      );
    }

    case 'region': {
      if (typeof value !== 'string') {
        throw new Error(
          'Region must be a string.',
        );
      }

      return (
        value.trim() === criterion.configuration.equals
      );
    }

    case 'net_result': {
      if (typeof value !== 'string') {
        throw new Error(
          'Net result must be represented as a decimal string.',
        );
      }

      const actual = decimalToMinorUnits(
        value,
        'Net result',
      );

      const threshold = decimalToMinorUnits(
        String(criterion.configuration.value),
        'Net result threshold',
      );

      return actual > threshold;
    }
  }
}

/**
 * Evaluate one criterion, including missing-value handling.
 */
function evaluateCriterion(
  company: CompanyScoringInput,
  criterion: ScoringCriterionDefinition,
): CriterionEvaluation {
  const field = CRITERION_FIELDS[criterion.code];
  const value = getCompanyValue(company, criterion.code);

  let status: CriterionStatus;

  if (value === null) {
    const lookupFailed =
      company.unavailableFields?.includes(field) ?? false;

    status = lookupFailed
      ? CriterionStatus.UNAVAILABLE
      : CriterionStatus.UNKNOWN;
  } else {
    status = matchesCriterion(criterion, value)
      ? CriterionStatus.MATCHING
      : CriterionStatus.NOT_MATCHING;
  }

  return {
    code: criterion.code,
    label: criterion.label,
    weight: criterion.weight,
    status,
    value,
    provenance:
      value === null
        ? null
        : company.provenance?.[field] ?? null,
  };
}

/**
 * Calculate a percentage rounded to two decimal places.
 *
 * Integer arithmetic is used for the intermediate calculation.
 */
function calculatePercentage(
  numerator: number,
  denominator: number,
): number {
  return Math.round(
    (numerator * 10_000) / denominator,
  ) / 100;
}

/**
 * Calculate a company's score and completeness.
 *
 * The scoring configuration must first pass validation.
 */
export function calculateCompanyScore(
  company: CompanyScoringInput,
  configuration: ScoringConfiguration,
): ScoringResult {
  const criteria = configuration.criteria.map(
    (criterion) => evaluateCriterion(company, criterion),
  );

  const matchingWeight = criteria.reduce(
    (total, criterion) =>
      criterion.status === CriterionStatus.MATCHING
        ? total + criterion.weight
        : total,
    0,
  );

  const knownWeight = criteria.reduce(
    (total, criterion) =>
      criterion.status === CriterionStatus.MATCHING ||
      criterion.status === CriterionStatus.NOT_MATCHING
        ? total + criterion.weight
        : total,
    0,
  );

  const score =
    knownWeight === 0
      ? null
      : calculatePercentage(matchingWeight, knownWeight);

  const completeness = calculatePercentage(
    knownWeight,
    TOTAL_SCORING_WEIGHT,
  );

  return {
    score,
    completeness,
    matchingWeight,
    knownWeight,
    totalWeight: TOTAL_SCORING_WEIGHT,
    criteria,
  };
}
