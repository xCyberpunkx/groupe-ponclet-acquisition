import type { Company } from '../entities/company.entity.js';
import type { RegistryAttempt } from '../entities/registry-attempt.entity.js';

import type { ScoringCompanyField } from './scoring.types.js';

type RegistryAttemptSnapshot = Pick<
  RegistryAttempt,
  'status' | 'requestedFields' | 'attemptedAt'
>;

export function determineUnavailableFields(
  company: Pick<Company, ScoringCompanyField>,
  attempts: readonly RegistryAttemptSnapshot[],
): ScoringCompanyField[] {
  const latestAttemptByField =
    new Map<ScoringCompanyField, RegistryAttemptSnapshot>();

  const orderedAttempts = [...attempts].sort(
    (a, b) =>
      b.attemptedAt.getTime() - a.attemptedAt.getTime(),
  );

  for (const attempt of orderedAttempts) {
    for (const field of attempt.requestedFields) {
      if (
        field !== 'employeeCount' &&
        field !== 'netResult'
      ) {
        continue;
      }

      if (!latestAttemptByField.has(field)) {
        latestAttemptByField.set(field, attempt);
      }
    }
  }

  const fields: ScoringCompanyField[] = [
    'revenue',
    'employeeCount',
    'nafCode',
    'region',
    'netResult',
  ];

  return fields.filter((field) => {
    if (company[field] !== null) {
      return false;
    }

    return (
      latestAttemptByField.get(field)?.status === 'FAILED'
    );
  });
}