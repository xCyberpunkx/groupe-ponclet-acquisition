import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import request from 'supertest';
import type { App } from 'supertest/types.js';

import { DataSource, In } from 'typeorm';

import { AppModule } from '../src/app.module.js';

import { Company } from '../src/entities/company.entity.js';
import { RegistryAttempt } from '../src/entities/registry-attempt.entity.js';

describe('External registry enrichment (e2e)', () => {
  let app: INestApplication<App> | undefined;
  let dataSource: DataSource | undefined;

  let deltaCompanyId: string;
  let epsilonCompanyId: string;
  let alphaCompanyId: string;
  let betaCompanyId: string;

  const createdAttemptIds: string[] = [];

  let previousSimulatorMode: string | undefined;

  beforeAll(async () => {
    // 1. Force predictable registry failures during these tests.
    previousSimulatorMode =
      process.env.REGISTRY_SIMULATOR_MODE;

    process.env.REGISTRY_SIMULATOR_MODE = 'failure';

    // 2. Initialize the real NestJS application.
    const moduleFixture: TestingModule =
      await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

    app = moduleFixture.createNestApplication();

    await app.init();

        const initializedDataSource = app.get(DataSource);

        dataSource = initializedDataSource;

        // 3. Retrieve the original five companies.
        const companyRepository =
        initializedDataSource.getRepository(Company);

    const [delta, epsilon, alpha, beta] =
      await Promise.all([
        companyRepository.findOneBy({
          siren: '444444444',
        }),

        companyRepository.findOneBy({
          siren: '555555555',
        }),

        companyRepository.findOneBy({
          siren: '111111111',
        }),

        companyRepository.findOneBy({
          siren: '222222222',
        }),
      ]);

    if (!delta || !epsilon || !alpha || !beta) {
      throw new Error(
        'One or more original demo companies were not found.',
      );
    }

    deltaCompanyId = delta.id;
    epsilonCompanyId = epsilon.id;
    alphaCompanyId = alpha.id;
    betaCompanyId = beta.id;
  });

  afterAll(async () => {
    try {
      // 4. Remove only registry attempts created by these tests.
      if (
        dataSource &&
        createdAttemptIds.length > 0
      ) {
        await dataSource
          .getRepository(RegistryAttempt)
          .delete({
            id: In(createdAttemptIds),
          });
      }
    } finally {
      // 5. Always close the application and restore configuration.
      if (app) {
        await app.close();
      }

      if (previousSimulatorMode === undefined) {
        delete process.env.REGISTRY_SIMULATOR_MODE;
      } else {
        process.env.REGISTRY_SIMULATOR_MODE =
          previousSimulatorMode;
      }
    }
  });

  it('should record a failed lookup for Delta Info without modifying company data', async () => {
    const before = await dataSource!
      .getRepository(Company)
      .findOneByOrFail({
        id: deltaCompanyId,
      });

    expect(before.employeeCount).toBeNull();
    expect(before.netResult).toBeNull();

    const response = await request(app!.getHttpServer())
      .post(`/companies/${deltaCompanyId}/enrich`)
      .set('x-demo-user', 'horus')
      .expect(201);

    expect(response.body.status).toBe('FAILED');

    expect(response.body.requestedFields).toEqual([
      'employeeCount',
      'netResult',
    ]);

    expect(response.body.enrichedFields).toEqual([]);

    expect(response.body.registryAttempt.status)
      .toBe('FAILED');

    expect(response.body.registryAttempt.responseData.synthetic)
      .toBe(true);

    const attemptId = response.body.registryAttempt.id as string;

    createdAttemptIds.push(attemptId);

    // Confirm the attempt really exists in PostgreSQL.
    const savedAttempt = await dataSource!
      .getRepository(RegistryAttempt)
      .findOne({
        where: {
          id: attemptId,
        },
        relations: {
          company: true,
          requestedByUser: true,
        },
      });

    expect(savedAttempt).not.toBeNull();
    expect(savedAttempt!.company.id).toBe(deltaCompanyId);
    expect(savedAttempt!.requestedByUser?.username).toBe('horus');
    expect(savedAttempt!.status).toBe('FAILED');

    // Confirm the original missing values remain missing.
    const after = await dataSource!
      .getRepository(Company)
      .findOneByOrFail({
        id: deltaCompanyId,
      });

    expect(after.employeeCount).toBeNull();
    expect(after.netResult).toBeNull();
  });

  it('should record a failed lookup for Epsilon Web under Strong', async () => {
    const response = await request(app!.getHttpServer())
      .post(`/companies/${epsilonCompanyId}/enrich`)
      .set('x-demo-user', 'strong')
      .expect(201);

    expect(response.body.status).toBe('FAILED');

    expect(response.body.requestedFields).toEqual([
      'employeeCount',
      'netResult',
    ]);

    expect(response.body.enrichedFields).toEqual([]);

    const attemptId = response.body.registryAttempt.id as string;

    createdAttemptIds.push(attemptId);

    const savedAttempt = await dataSource!
      .getRepository(RegistryAttempt)
      .findOne({
        where: {
          id: attemptId,
        },
        relations: {
          requestedByUser: true,
        },
      });

    expect(savedAttempt?.requestedByUser?.username).toBe('strong');
  });

  it('should not contact the registry when Alpha already has all supported fields', async () => {
    const before = await dataSource!
      .getRepository(Company)
      .findOneByOrFail({
        id: alphaCompanyId,
      });

    const response = await request(app!.getHttpServer())
      .post(`/companies/${alphaCompanyId}/enrich`)
      .set('x-demo-user', 'horus')
      .expect(201);

    expect(response.body.status).toBe('NOT_NEEDED');

    expect(response.body.requestedFields).toEqual([]);
    expect(response.body.enrichedFields).toEqual([]);
    expect(response.body.registryAttempt).toBeNull();

    const after = await dataSource!
      .getRepository(Company)
      .findOneByOrFail({
        id: alphaCompanyId,
      });

    // The original CSV data must remain unchanged.
    expect(after.employeeCount).toBe(before.employeeCount);
    expect(after.netResult).toBe(before.netResult);
    expect(after.provenance).toEqual(before.provenance);
  });

  it('should reject Horus enriching a Strong company', async () => {
    await request(app!.getHttpServer())
      .post(`/companies/${betaCompanyId}/enrich`)
      .set('x-demo-user', 'horus')
      .expect(404);
  });

  it('should reject enrichment without authentication', async () => {
    await request(app!.getHttpServer())
      .post(`/companies/${deltaCompanyId}/enrich`)
      .expect(401);
  });
});