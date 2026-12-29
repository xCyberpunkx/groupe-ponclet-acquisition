import { describe, expect, it } from 'vitest';

import { determineUnavailableFields } from './registry-status.js';

import type { Company } from '../entities/company.entity.js';
import type { RegistryAttempt } from '../entities/registry-attempt.entity.js';
import type { ScoringCompanyField } from './scoring.types.js';

type AttemptInput = Pick<
  RegistryAttempt,
  'status' | 'requestedFields' | 'attemptedAt'
>;

const emptyCompany: Pick<Company, ScoringCompanyField> = {
  revenue: null,
  employeeCount: null,
  nafCode: null,
  region: null,
  netResult: null,
};

function createAttempt(
  status: 'SUCCESS' | 'FAILED',
  requestedFields: string[],
  attemptedAt: string,
): AttemptInput {
  return {
    status,
    requestedFields,
    attemptedAt: new Date(attemptedAt),
  };
}

describe('Registry scoring status', () => {
  it('keeps fields UNKNOWN when no lookup exists', () => {
    expect(
      determineUnavailableFields(emptyCompany, []),
    ).toEqual([]);
  });

  it('marks a missing field UNAVAILABLE after a failed lookup', () => {
    const attempts = [
      createAttempt(
        'FAILED',
        ['employeeCount'],
        '2026-12-29T10:00:00Z',
      ),
    ];

    expect(
      determineUnavailableFields(emptyCompany, attempts),
    ).toEqual(['employeeCount']);
  });

  it('returns UNKNOWN after a newer successful lookup', () => {
    const attempts = [
      createAttempt(
        'FAILED',
        ['netResult'],
        '2026-12-29T10:00:00Z',
      ),
      createAttempt(
        'SUCCESS',
        ['netResult'],
        '2026-12-29T11:00:00Z',
      ),
    ];

    expect(
      determineUnavailableFields(emptyCompany, attempts),
    ).toEqual([]);
  });

  it('determines the latest result independently for each field', () => {
    const attempts = [
      createAttempt(
        'SUCCESS',
        ['employeeCount', 'netResult'],
        '2026-12-29T10:00:00Z',
      ),
      createAttempt(
        'FAILED',
        ['employeeCount'],
        '2026-12-29T11:00:00Z',
      ),
    ];

    expect(
      determineUnavailableFields(emptyCompany, attempts),
    ).toEqual(['employeeCount']);
  });

  it('never marks an existing company value unavailable', () => {
    const company = {
      ...emptyCompany,
      employeeCount: 12,
    };

    const attempts = [
      createAttempt(
        'FAILED',
        ['employeeCount'],
        '2026-12-29T11:00:00Z',
      ),
    ];

    expect(
      determineUnavailableFields(company, attempts),
    ).toEqual([]);
  });

  it('ignores fields unsupported by the registry', () => {
    const attempts = [
      createAttempt(
        'FAILED',
        ['revenue', 'nafCode', 'region'],
        '2026-12-29T11:00:00Z',
      ),
    ];

    expect(
      determineUnavailableFields(emptyCompany, attempts),
    ).toEqual([]);
  });
});