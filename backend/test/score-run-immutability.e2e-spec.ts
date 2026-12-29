import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { DataSource } from 'typeorm';

import { AppModule } from '../src/app.module.js';
import { BusinessEntity } from '../src/entities/business-entity.entity.js';
import { Company } from '../src/entities/company.entity.js';
import { ScoreRun } from '../src/entities/score-run.entity.js';

describe('Historical score-run immutability (e2e)', () => {
  let app: INestApplication | undefined;
  let dataSource: DataSource | undefined;

  beforeAll(async () => {
    const moduleFixture: TestingModule =
      await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    dataSource = app.get(DataSource);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('rejects UPDATE and DELETE while rolling the test fixture back', async () => {
    const rollbackSignal = new Error('ROLLBACK_IMMUTABILITY_FIXTURE');
    const fixtureSiren = `998${Date.now().toString().slice(-6)}`;

    await expect(
      dataSource!.transaction(async (manager) => {
        const horus = await manager
          .getRepository(BusinessEntity)
          .findOneByOrFail({ name: 'Horus' });

        const company = await manager.getRepository(Company).save(
          manager.getRepository(Company).create({
            siren: fixtureSiren,
            name: 'Temporary immutability fixture',
            entity: horus,
            revenue: null,
            employeeCount: null,
            nafCode: null,
            region: null,
            netResult: null,
            originalData: { testFixture: true },
            provenance: {},
          }),
        );

        const scoreRun = await manager
          .getRepository(ScoreRun)
          .save(
            manager.getRepository(ScoreRun).create({
              company,
              score: null,
              completeness: '0.00',
              matchingWeight: 0,
              knownWeight: 0,
              companySnapshot: { siren: fixtureSiren },
              criteriaSnapshot: { totalWeight: 100, criteria: [] },
              resultsSnapshot: {
                score: null,
                completeness: 0,
                criteria: [],
              },
              calculatedAt: new Date(),
            }),
          );

        const expectTriggerToReject = async (
          sql: string,
        ): Promise<void> => {
          await manager.query('SAVEPOINT score_run_mutation_test');

          let mutationError: unknown;
          try {
            await manager.query(sql, [scoreRun.id]);
          } catch (error) {
            mutationError = error;
          }

          expect(mutationError).toBeDefined();
          expect(String(mutationError)).toContain(
            'Historical score runs are immutable.',
          );

          // Recover only the test transaction's failed statement; the
          // surrounding transaction is still rolled back at the end.
          await manager.query(
            'ROLLBACK TO SAVEPOINT score_run_mutation_test',
          );
          await manager.query(
            'RELEASE SAVEPOINT score_run_mutation_test',
          );
        };

        await expectTriggerToReject(
          'UPDATE "score_runs" SET "completeness" = 1.00 WHERE "id" = $1',
        );

        await expectTriggerToReject(
          'DELETE FROM "score_runs" WHERE "id" = $1',
        );

        const unchanged = await manager
          .getRepository(ScoreRun)
          .findOneByOrFail({ id: scoreRun.id });

        expect(unchanged.score).toBeNull();
        expect(unchanged.completeness).toBe('0.00');
        expect(unchanged.criteriaSnapshot).toEqual({
          totalWeight: 100,
          criteria: [],
        });

        // Force rollback of the temporary company and score run.
        throw rollbackSignal;
      }),
    ).rejects.toBe(rollbackSignal);

    const leftover = await dataSource!
      .getRepository(Company)
      .findOneBy({ siren: fixtureSiren });

    expect(leftover).toBeNull();
  });
});
