import {
  CriterionStatus,
  type CompanyScoringInput,
  type CriterionCode,
  type ScoringCriterionInput,
} from './scoring.types.js';

import {
  calculateCompanyScore,
  validateScoringConfiguration,
} from './scoring-engine.js';

/**
 * The original five scoring criteria from the assignment.
 */
const baseCriteria: ScoringCriterionInput[] = [
  {
    code: 'revenue',
    label: 'Revenue',
    weight: 30,
    configuration: {
      min: 500000,
      max: 2000000,
      inclusive: true,
    },
  },
  {
    code: 'employees',
    label: 'Employees',
    weight: 20,
    configuration: {
      min: 5,
      max: 30,
      inclusive: true,
    },
  },
  {
    code: 'naf_code',
    label: 'NAF Code',
    weight: 25,
    configuration: {
      prefixes: ['62', '63'],
    },
  },
  {
    code: 'region',
    label: 'Region',
    weight: 15,
    configuration: {
      equals: 'Grand Est',
    },
  },
  {
    code: 'net_result',
    label: 'Net Result',
    weight: 10,
    configuration: {
      operator: 'greater_than',
      value: 0,
    },
  },
];

/**
 * Validate the default scoring configuration once.
 *
 * All following tests use this validated configuration.
 */
const configuration = validateScoringConfiguration({
  criteria: baseCriteria,
});

/**
 * Create a company input with all fields initially missing.
 *
 * Individual tests override only the fields they need.
 */
function createCompany(
  overrides: Partial<CompanyScoringInput> = {},
): CompanyScoringInput {
  return {
    revenue: null,
    employeeCount: null,
    nafCode: null,
    region: null,
    netResult: null,
    ...overrides,
  };
}

/**
 * Return the status of one criterion.
 */
function getCriterionStatus(
  code: CriterionCode,
  company: CompanyScoringInput,
): CriterionStatus {
  const result = calculateCompanyScore(
    company,
    configuration,
  );

  const criterion = result.criteria.find(
    (item) => item.code === code,
  );

  if (!criterion) {
    throw new Error(`Criterion ${code} was not evaluated.`);
  }

  return criterion.status;
}

describe('ScoringEngine', () => {
  describe('Original assignment baseline', () => {
    const companies = [
      {
        name: 'Alpha Logiciels',
        company: createCompany({
          revenue: '1200000',
          employeeCount: 12,
          nafCode: '6201Z',
          region: 'Grand Est',
          netResult: '85000',
        }),
        matchingWeight: 100,
        knownWeight: 100,
        score: 100,
        completeness: 100,
      },
      {
        name: 'Beta Conseil',
        company: createCompany({
          revenue: null,
          employeeCount: 8,
          nafCode: '7022Z',
          region: 'Grand Est',
          netResult: null,
        }),
        matchingWeight: 35,
        knownWeight: 60,
        score: 58.33,
        completeness: 60,
      },
      {
        name: 'Gamma Data',
        company: createCompany({
          revenue: '3500000',
          employeeCount: 45,
          nafCode: '6311Z',
          region: 'Île-de-France',
          netResult: '-20000',
        }),
        matchingWeight: 25,
        knownWeight: 100,
        score: 25,
        completeness: 100,
      },
      {
        name: 'Delta Info',
        company: createCompany({
          revenue: '800000',
          employeeCount: null,
          nafCode: '6202A',
          region: 'Grand Est',
          netResult: null,
        }),
        matchingWeight: 70,
        knownWeight: 70,
        score: 100,
        completeness: 70,
      },
      {
        name: 'Epsilon Web',
        company: createCompany({
          revenue: null,
          employeeCount: null,
          nafCode: '6312Z',
          region: 'Hauts-de-France',
          netResult: null,
        }),
        matchingWeight: 25,
        knownWeight: 40,
        score: 62.5,
        completeness: 40,
      },
    ];

    for (const testCase of companies) {
      it(`calculates the correct result for ${testCase.name}`, () => {
        const result = calculateCompanyScore(
          testCase.company,
          configuration,
        );

        expect(result).toMatchObject({
          matchingWeight: testCase.matchingWeight,
          knownWeight: testCase.knownWeight,
          score: testCase.score,
          completeness: testCase.completeness,
          totalWeight: 100,
        });
      });
    }

    it('preserves the five original company ordering scores', () => {
      const results = companies.map((company) => ({
        name: company.name,
        ...calculateCompanyScore(
          company.company,
          configuration,
        ),
      }));

      const sorted = [...results].sort(
        (a, b) =>
          (b.score ?? -1) - (a.score ?? -1) ||
          b.completeness - a.completeness,
      );

      expect(sorted.map((company) => company.name)).toEqual([
        'Alpha Logiciels',
        'Delta Info',
        'Epsilon Web',
        'Beta Conseil',
        'Gamma Data',
      ]);
    });

    it('rounds Beta Conseil score to two decimal places', () => {
      const beta = companies.find(
        (company) => company.name === 'Beta Conseil',
      );

      if (!beta) {
        throw new Error('Beta Conseil test data is missing.');
      }

      const result = calculateCompanyScore(
        beta.company,
        configuration,
      );

      expect(result.score).toBe(58.33);
    });
  });

  describe('Missing information', () => {
    it('returns null score and zero completeness when all values are unknown', () => {
      const result = calculateCompanyScore(
        createCompany(),
        configuration,
      );

      expect(result.score).toBeNull();
      expect(result.completeness).toBe(0);
      expect(result.matchingWeight).toBe(0);
      expect(result.knownWeight).toBe(0);

      expect(
        result.criteria.every(
          (criterion) =>
            criterion.status === CriterionStatus.UNKNOWN,
        ),
      ).toBe(true);
    });

    it('marks all missing values unavailable after failed lookups', () => {
      const result = calculateCompanyScore(
        createCompany({
          unavailableFields: [
            'revenue',
            'employeeCount',
            'nafCode',
            'region',
            'netResult',
          ],
        }),
        configuration,
      );

      expect(result.score).toBeNull();
      expect(result.completeness).toBe(0);

      expect(
        result.criteria.every(
          (criterion) =>
            criterion.status === CriterionStatus.UNAVAILABLE,
        ),
      ).toBe(true);
    });

    it('does not count UNKNOWN or UNAVAILABLE weights as known', () => {
      const result = calculateCompanyScore(
        createCompany({
          revenue: null,
          employeeCount: 10,
          nafCode: '7022Z',
          region: null,
          netResult: null,
          unavailableFields: ['revenue'],
        }),
        configuration,
      );

      expect(result.matchingWeight).toBe(20);
      expect(result.knownWeight).toBe(45);
      expect(result.score).toBe(44.44);
      expect(result.completeness).toBe(45);

      expect(
        result.criteria.find(
          (criterion) => criterion.code === 'revenue',
        )?.status,
      ).toBe(CriterionStatus.UNAVAILABLE);

      expect(
        result.criteria.find(
          (criterion) => criterion.code === 'region',
        )?.status,
      ).toBe(CriterionStatus.UNKNOWN);
    });

    it('returns a real zero score when all known criteria fail', () => {
      const result = calculateCompanyScore(
        createCompany({
          revenue: '300000',
          employeeCount: 40,
          nafCode: '7022Z',
          region: 'Île-de-France',
          netResult: '-10000',
        }),
        configuration,
      );

      expect(result.score).toBe(0);
      expect(result.completeness).toBe(100);
      expect(result.matchingWeight).toBe(0);
      expect(result.knownWeight).toBe(100);
    });

    it('preserves field provenance in criterion results', () => {
      const retrievedAt = '2026-12-29T11:23:08.304Z';

      const result = calculateCompanyScore(
        createCompany({
          revenue: '1200000',
          provenance: {
            revenue: {
              source: 'csv',
              retrievedAt,
            },
          },
        }),
        configuration,
      );

      expect(
        result.criteria.find(
          (criterion) => criterion.code === 'revenue',
        )?.provenance,
      ).toEqual({
        source: 'csv',
        retrievedAt,
      });
    });
  });

  describe('Revenue evaluation', () => {
    it.each([
      ['500000', CriterionStatus.MATCHING],
      ['2000000', CriterionStatus.MATCHING],
      ['499999.99', CriterionStatus.NOT_MATCHING],
      ['2000000.01', CriterionStatus.NOT_MATCHING],
    ])(
      'evaluates revenue %s correctly',
      (revenue, expectedStatus) => {
        const result = getCriterionStatus(
          'revenue',
          createCompany({ revenue }),
        );

        expect(result).toBe(expectedStatus);
      },
    );
  });

  describe('Employee evaluation', () => {
    it.each([
      [5, CriterionStatus.MATCHING],
      [30, CriterionStatus.MATCHING],
      [4, CriterionStatus.NOT_MATCHING],
      [31, CriterionStatus.NOT_MATCHING],
    ])(
      'evaluates employee count %s correctly',
      (employeeCount, expectedStatus) => {
        const result = getCriterionStatus(
          'employees',
          createCompany({ employeeCount }),
        );

        expect(result).toBe(expectedStatus);
      },
    );
  });

  describe('NAF code evaluation', () => {
    it.each([
      ['6201Z', CriterionStatus.MATCHING],
      ['6311Z', CriterionStatus.MATCHING],
      ['7022Z', CriterionStatus.NOT_MATCHING],
    ])(
      'evaluates NAF code %s correctly',
      (nafCode, expectedStatus) => {
        const result = getCriterionStatus(
          'naf_code',
          createCompany({ nafCode }),
        );

        expect(result).toBe(expectedStatus);
      },
    );
  });

  describe('Region evaluation', () => {
    it('matches Grand Est', () => {
      expect(
        getCriterionStatus(
          'region',
          createCompany({ region: 'Grand Est' }),
        ),
      ).toBe(CriterionStatus.MATCHING);
    });

    it('rejects another region', () => {
      expect(
        getCriterionStatus(
          'region',
          createCompany({ region: 'Île-de-France' }),
        ),
      ).toBe(CriterionStatus.NOT_MATCHING);
    });
  });

  describe('Net result evaluation', () => {
    it.each([
      ['85000', CriterionStatus.MATCHING],
      ['0.01', CriterionStatus.MATCHING],
      ['0', CriterionStatus.NOT_MATCHING],
      ['-20000', CriterionStatus.NOT_MATCHING],
    ])(
      'evaluates net result %s correctly',
      (netResult, expectedStatus) => {
        const result = getCriterionStatus(
          'net_result',
          createCompany({ netResult }),
        );

        expect(result).toBe(expectedStatus);
      },
    );
  });

  describe('Configurable scoring', () => {
    it('uses changed weights and thresholds without modifying the engine', () => {
      const adjustedCriteria = baseCriteria.map(
        (criterion) => {
          if (criterion.code === 'revenue') {
            return {
              ...criterion,
              weight: 40,
              configuration: {
                min: 600000,
                max: 1800000,
                inclusive: true,
              },
            };
          }

          if (criterion.code === 'employees') {
            return {
              ...criterion,
              weight: 10,
            };
          }

          return criterion;
        },
      );

      const adjustedConfiguration =
        validateScoringConfiguration({
          criteria: adjustedCriteria,
        });

      const result = calculateCompanyScore(
        createCompany({
          revenue: '550000',
          employeeCount: 10,
          nafCode: '6201Z',
          region: 'Grand Est',
          netResult: '1000',
        }),
        adjustedConfiguration,
      );

      expect(result.matchingWeight).toBe(60);
      expect(result.knownWeight).toBe(100);
      expect(result.score).toBe(60);
      expect(result.completeness).toBe(100);
    });

    it('rejects configurations whose weights do not total 100', () => {
      const invalidCriteria = baseCriteria.map(
        (criterion) =>
          criterion.code === 'revenue'
            ? { ...criterion, weight: 40 }
            : criterion,
      );

      expect(() =>
        validateScoringConfiguration({
          criteria: invalidCriteria,
        }),
      ).toThrow('Scoring weights must total 100');
    });

    it('rejects duplicate criteria', () => {
  const invalidCriteria = [
    ...baseCriteria.slice(0, 4),
    baseCriteria[0],
  ];

  expect(() =>
    validateScoringConfiguration({
      criteria: invalidCriteria,
    }),
  ).toThrow('Duplicate scoring criterion: revenue.');
});

    it('rejects missing criteria', () => {
      expect(() =>
        validateScoringConfiguration({
          criteria: baseCriteria.slice(1),
        }),
      ).toThrow('Exactly five scoring criteria are required.');
    });

    it('rejects inactive mandatory criteria', () => {
      const invalidCriteria = baseCriteria.map(
        (criterion) =>
          criterion.code === 'revenue'
            ? { ...criterion, isActive: false }
            : criterion,
      );

      expect(() =>
        validateScoringConfiguration({
          criteria: invalidCriteria,
        }),
      ).toThrow('All five mandatory scoring criteria must be active.');
    });

    it('rejects an invalid revenue range', () => {
      const invalidCriteria = baseCriteria.map(
        (criterion) =>
          criterion.code === 'revenue'
            ? {
                ...criterion,
                configuration: {
                  min: 2000000,
                  max: 500000,
                  inclusive: true,
                },
              }
            : criterion,
      );

      expect(() =>
        validateScoringConfiguration({
          criteria: invalidCriteria,
        }),
      ).toThrow('min cannot exceed max');
    });

    it('rejects a malformed NAF configuration', () => {
      const invalidCriteria = baseCriteria.map(
        (criterion) =>
          criterion.code === 'naf_code'
            ? {
                ...criterion,
                configuration: {
                  prefixes: '62,63',
                },
              }
            : criterion,
      );

      expect(() =>
        validateScoringConfiguration({
          criteria: invalidCriteria,
        }),
      ).toThrow('prefixes must be a non-empty array');
    });
  });
});
