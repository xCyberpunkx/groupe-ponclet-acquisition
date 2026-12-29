import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import request from 'supertest';
import type { App } from 'supertest/types.js';

import { DataSource } from 'typeorm';

import { AppModule } from '../src/app.module.js';

import { Company } from '../src/entities/company.entity.js';
import { RegistryAttempt } from '../src/entities/registry-attempt.entity.js';

import { RegistrySimulatorService } from '../src/registry/registry-simulator.service.js';

describe('Successful synthetic registry enrichment (e2e)', () => {
  let app: INestApplication<App> | undefined;
  let dataSource: DataSource | undefined;
  let fixtureCompanyId: string | undefined;

  beforeAll(async () => {
    // Use the real simulator in success mode.
    const successSimulator = new RegistrySimulatorService({
      get: () => 'success',
    } as unknown as ConfigService);

    const moduleFixture: TestingModule =
      await Test.createTestingModule({
        imports: [AppModule],
      })
        .overrideProvider(RegistrySimulatorService)
        .useValue(successSimulator)
        .compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    const initializedDataSource = app.get(DataSource);
    dataSource = initializedDataSource;

    const companyRepository =
      initializedDataSource.getRepository(Company);

    // Use Beta as the source of a temporary test fixture.
    const template = await companyRepository.findOne({
      where: {
        siren: '222222222',
      },
      relations: {
        entity: true,
      },
    });

    if (!template) {
      throw new Error('Beta Conseil test template was not found.');
    }

    // Create a temporary company with an existing CSV employee count
    // and a missing net result.
    const fixture = companyRepository.create({
      siren: `999${Date.now().toString().slice(-6)}`,
      name: 'Synthetic Registry Test Fixture',
      entity: template.entity,
      revenue: template.revenue,
      employeeCount: template.employeeCount,
      nafCode: template.nafCode,
      region: template.region,
      netResult: null,
      originalData: {
        testFixture: true,
        sourceSiren: template.siren,
      },
      provenance: structuredClone(template.provenance),
    });

    const savedFixture =
      await companyRepository.save(fixture);

    fixtureCompanyId = savedFixture.id;
  });

  afterAll(async () => {
    try {
      if (dataSource && fixtureCompanyId) {
        // Remove registry attempts belonging only to this fixture.
        await dataSource
          .createQueryBuilder()
          .delete()
          .from(RegistryAttempt)
          .where('"company_id" = :companyId', {
            companyId: fixtureCompanyId,
          })
          .execute();

        // Delete the temporary company.
        await dataSource
          .getRepository(Company)
          .delete({
            id: fixtureCompanyId,
          });
      }
    } finally {
      if (app) {
        await app.close();
      }
    }
  });

  it('should enrich only the missing field and preserve CSV values', async () => {
    const response = await request(app!.getHttpServer())
      .post(`/companies/${fixtureCompanyId}/enrich`)
      .set('x-demo-user', 'strong')
      .expect(201);

    expect(response.body.status).toBe('SUCCESS');

    expect(response.body.requestedFields).toEqual([
      'netResult',
    ]);

    expect(response.body.enrichedFields).toEqual([
      'netResult',
    ]);

    expect(response.body.registryAttempt.status)
      .toBe('SUCCESS');

    expect(
      response.body.registryAttempt.responseData.synthetic,
    ).toBe(true);

    const company = await dataSource!
      .getRepository(Company)
      .findOneByOrFail({
        id: fixtureCompanyId!,
      });

    expect(company.employeeCount).toBe(8);
    expect(company.netResult).toBe('125000.00');

    expect(company.provenance['employeeCount']).toMatchObject({
      source: 'csv',
    });

    expect(company.provenance['netResult']).toMatchObject({
      source: 'registry',
      synthetic: true,
      provider: 'fictional-registry-simulator',
    });

    const attempt = await dataSource!
      .getRepository(RegistryAttempt)
      .findOneByOrFail({
        id: response.body.registryAttempt.id,
      });

    expect(attempt.status).toBe('SUCCESS');
    expect(attempt.requestedFields).toEqual(['netResult']);

    expect(attempt.responseData).toMatchObject({
      synthetic: true,
      provider: 'fictional-registry-simulator',
    });
  });

  it('should not call the registry again when all supported fields are present', async () => {
    const repository = dataSource!.getRepository(RegistryAttempt);

    const attemptsBefore = await repository.count({
      where: {
        company: {
          id: fixtureCompanyId!,
        },
      },
    });

    const response = await request(app!.getHttpServer())
      .post(`/companies/${fixtureCompanyId}/enrich`)
      .set('x-demo-user', 'strong')
      .expect(201);

    expect(response.body.status).toBe('NOT_NEEDED');
    expect(response.body.registryAttempt).toBeNull();

    const attemptsAfter = await repository.count({
      where: {
        company: {
          id: fixtureCompanyId!,
        },
      },
    });

    expect(attemptsAfter).toBe(attemptsBefore);
  });
});