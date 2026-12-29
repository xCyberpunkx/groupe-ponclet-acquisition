import { deepStrictEqual, equal, ok } from 'node:assert/strict';

import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';

import { AppModule } from '../app.module.js';
import { ScoringCriterion } from '../entities/scoring-criterion.entity.js';
import { ScoringRunsService } from '../scoring/scoring-runs.service.js';
import { Company } from '../entities/company.entity.js';

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
}

function findRevenueCriterion(
  snapshot: Record<string, unknown>,
): Record<string, unknown> {
  const criteria = snapshot['criteria'];

  if (!Array.isArray(criteria)) {
    throw new Error('Snapshot does not contain a criteria array.');
  }

  const revenue = criteria.find(
    (item: unknown) =>
      isRecord(item) && item['code'] === 'revenue',
  );

  if (!isRecord(revenue)) {
    throw new Error('Revenue criterion is missing from snapshot.');
  }

  return revenue;
}

async function main(): Promise<void> {
  const siren = process.argv[2] ?? '111111111';

  const app = await NestFactory.createApplicationContext(
    AppModule,
  );
  const dataSource = app.get(DataSource);
  let revenueCriterion: ScoringCriterion | null = null;
  let originalConfiguration: Record<string, unknown> | null = null;

  try {
    const company = await dataSource
    .getRepository(Company)
    .findOne({
      where: {
        siren,
      },
      relations: {
        entity: true,
      },
    });

    if (!company) {
      throw new Error(`Company ${siren} was not found.`);
    }

    const scoringService = app.get(ScoringRunsService);
    const criteriaRepository =
      dataSource.getRepository(ScoringCriterion);

    // 1. Retrieve existing historical calculations.
    const historyBefore = await scoringService.findHistory(
      company.id,
      company.entity.id,
    );

    ok(
      historyBefore.length > 0,
      'An original historical calculation must exist.',
    );

    // Locate our original 100% calculation.
    const baselineRun = historyBefore.find(
      (run) => run.score === '100.00',
    );

    ok(baselineRun, 'Original 100% calculation was not found.');

    // Preserve exact copies of the original snapshots.
    const originalCompanySnapshot = structuredClone(
      baselineRun.companySnapshot,
    );

    const originalCriteriaSnapshot = structuredClone(
      baselineRun.criteriaSnapshot,
    );

    const originalResultsSnapshot = structuredClone(
      baselineRun.resultsSnapshot,
    );

    const originalRunId = baselineRun.id;

    equal(
      findRevenueCriterion(baselineRun.criteriaSnapshot)
        .configuration &&
        isRecord(
          findRevenueCriterion(baselineRun.criteriaSnapshot)
            .configuration,
        )
        ? (
            findRevenueCriterion(baselineRun.criteriaSnapshot)
              .configuration as Record<string, unknown>
          )['max']
        : undefined,
      2000000,
      'Original historical revenue maximum must be €2,000,000.',
    );

    // 2. Retrieve the current revenue configuration.
    revenueCriterion = await criteriaRepository.findOneBy({
      code: 'revenue',
    });

    ok(revenueCriterion, 'Revenue criterion was not found.');

    if (!isRecord(revenueCriterion.configuration)) {
      throw new Error('Revenue configuration is invalid.');
    }

    originalConfiguration = structuredClone(
      revenueCriterion.configuration,
    );

    // 3. Temporarily change the maximum revenue threshold.
    revenueCriterion.configuration = {
      ...originalConfiguration,
      max: 1000000,
    };

    await criteriaRepository.save(revenueCriterion);

    console.log('\nTemporary configuration applied:');
    console.log('Revenue maximum: €1,000,000');

    // 4. Calculate again using the new configuration.
    const newRun = await scoringService.calculateAndSave(
      company.id,
      company.entity.id,
    );

    equal(
      newRun.score,
      '70.00',
      'Expected score with new revenue threshold is 70%.',
    );

    equal(newRun.completeness, '100.00');
    equal(newRun.matchingWeight, 70);
    equal(newRun.knownWeight, 100);

    equal(
      findRevenueCriterion(newRun.criteriaSnapshot).configuration &&
        isRecord(
          findRevenueCriterion(newRun.criteriaSnapshot)
            .configuration,
        )
        ? (
            findRevenueCriterion(newRun.criteriaSnapshot)
              .configuration as Record<string, unknown>
          )['max']
        : undefined,
      1000000,
    );

    // Revenue should now fail while the other four criteria match.
    const newRevenueResult = findRevenueCriterion(
      newRun.resultsSnapshot,
    );

    equal(
      newRevenueResult['status'],
      'NOT_MATCHING',
    );

    // 5. Retrieve history again.
    const historyAfter = await scoringService.findHistory(
      company.id,
      company.entity.id,
);

    equal(
      historyAfter.length,
      historyBefore.length + 1,
      'A new historical record must have been created.',
    );

    const originalRunAfter = historyAfter.find(
      (run) => run.id === originalRunId,
    );

    ok(
      originalRunAfter,
      'The original historical record must still exist.',
    );

    // 6. Verify that all original snapshots are unchanged.
    deepStrictEqual(
      originalRunAfter.companySnapshot,
      originalCompanySnapshot,
    );

    deepStrictEqual(
      originalRunAfter.criteriaSnapshot,
      originalCriteriaSnapshot,
    );

    deepStrictEqual(
      originalRunAfter.resultsSnapshot,
      originalResultsSnapshot,
    );

    equal(originalRunAfter.score, '100.00');
    equal(originalRunAfter.completeness, '100.00');

    console.log('\nHISTORICAL IMMUTABILITY CHECK PASSED');
    console.log({
      originalRunId,
      originalScore: originalRunAfter.score,
      originalRevenueMaximum: 2000000,
      newRunId: newRun.id,
      newScore: newRun.score,
      newRevenueMaximum: 1000000,
      historyCountBefore: historyBefore.length,
      historyCountAfter: historyAfter.length,
    });
  } finally {
    // 7. Restore the original configuration, even if a test fails.
    try {
      if (revenueCriterion && originalConfiguration) {
        revenueCriterion.configuration =
          originalConfiguration;

        await dataSource
          .getRepository(ScoringCriterion)
          .save(revenueCriterion);

        const restoredCriterion = await dataSource
          .getRepository(ScoringCriterion)
          .findOneBy({ code: 'revenue' });

        ok(restoredCriterion);

        if (!isRecord(restoredCriterion.configuration)) {
          throw new Error('Restored revenue configuration is invalid.');
        }

        equal(
          restoredCriterion.configuration['max'],
          2000000,
          'Original revenue threshold must be restored.',
        );

        console.log(
          '\nOriginal revenue configuration restored: €2,000,000.',
        );
      }
    } finally {
      await app.close();
    }
  }
}

main().catch((error: unknown) => {
  console.error('\nHistorical verification failed:');

  console.error(
    error instanceof Error ? error.stack : error,
  );

  process.exitCode = 1;
});
