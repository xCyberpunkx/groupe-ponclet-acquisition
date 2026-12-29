import {
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import { AppModule } from '../src/app.module.js';

type ConfigurationSnapshot = {
  totalWeight: number;
  criteria: Array<{
    code: string;
    label: string;
    weight: number;
    configuration: Record<string, unknown>;
  }>;
};

describe('Scoring configuration API (e2e)', () => {
  let app: INestApplication<App> | undefined;
  let currentConfiguration: ConfigurationSnapshot = {
    totalWeight: 0,
    criteria: [],
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule =
      await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

    app = moduleFixture.createNestApplication();

    // Match the production global DTO validation configuration.
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: {
          enableImplicitConversion: false,
        },
      }),
    );

    const swaggerConfig = new DocumentBuilder()
      .setTitle('Groupe Poncelet — Acquisition Scoring API')
      .setDescription(
        'API for managing acquisition targets, scoring criteria, ' +
        'historical calculations and synthetic registry enrichment.',
      )
      .setVersion('1.0.0')
      .addApiKey(
        {
          type: 'apiKey',
          in: 'header',
          name: 'x-demo-user',
        },
        'demo-user',
      )
      .build();

    SwaggerModule.setup(
      'api/docs',
      app,
      SwaggerModule.createDocument(app, swaggerConfig),
    );

    await app.init();

    const response = await request(app.getHttpServer())
      .get('/scoring/configuration')
      .set('x-demo-user', 'horus')
      .expect(200);

    currentConfiguration = response.body;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('requires a valid demo identity', async () => {
    await request(app!.getHttpServer())
      .get('/scoring/configuration')
      .expect(401);

    await request(app!.getHttpServer())
      .get('/scoring/configuration')
      .set('x-demo-user', 'strong')
      .expect(200);
  });

  it('returns all five criteria with a total weight of 100', async () => {
    expect(currentConfiguration.totalWeight).toBe(100);
    expect(currentConfiguration.criteria).toHaveLength(5);

    expect(
      currentConfiguration.criteria
        .map((criterion) => criterion.code)
        .sort(),
    ).toEqual([
      'employees',
      'naf_code',
      'net_result',
      'region',
      'revenue',
    ]);
  });

  it('accepts a valid PUT without changing the active business rules', async () => {
    const criteria = currentConfiguration.criteria.map(
      ({ code, label, weight, configuration }) => ({
        code,
        label,
        weight,
        configuration,
      }),
    );

    const response = await request(app!.getHttpServer())
      .put('/scoring/configuration')
      .set('x-demo-user', 'horus')
      .send({ criteria })
      .expect(200);

    expect(response.body.totalWeight).toBe(100);
    expect(
      response.body.criteria.map(
        (criterion: { code: string; weight: number }) => ({
          code: criterion.code,
          weight: criterion.weight,
        }),
      ),
    ).toEqual(
      criteria.map(({ code, weight }) => ({ code, weight })),
    );
  });

  it('rejects a configuration whose weights do not total 100', async () => {
    const invalidCriteria = currentConfiguration.criteria.map(
      ({ code, label, weight, configuration }) => ({
        code,
        label,
        weight: code === 'revenue' ? weight - 1 : weight,
        configuration,
      }),
    );

    await request(app!.getHttpServer())
      .put('/scoring/configuration')
      .set('x-demo-user', 'horus')
      .send({ criteria: invalidCriteria })
      .expect(400);

    const after = await request(app!.getHttpServer())
      .get('/scoring/configuration')
      .set('x-demo-user', 'horus')
      .expect(200);

    expect(after.body.totalWeight).toBe(100);
    expect(
      after.body.criteria.map(
        (criterion: { code: string; weight: number }) => ({
          code: criterion.code,
          weight: criterion.weight,
        }),
      ),
    ).toEqual(
      currentConfiguration.criteria.map(({ code, weight }) => ({
        code,
        weight,
      })),
    );
  });

  it('rejects duplicate criterion codes', async () => {
    const criteria = currentConfiguration.criteria.map(
      ({ code, label, weight, configuration }) => ({
        code,
        label,
        weight,
        configuration,
      }),
    );
    criteria[1] = { ...criteria[1], code: criteria[0].code };

    await request(app!.getHttpServer())
      .put('/scoring/configuration')
      .set('x-demo-user', 'horus')
      .send({ criteria })
      .expect(400);
  });

  it('rejects malformed criterion thresholds', async () => {
    const criteria = currentConfiguration.criteria.map(
      ({ code, label, weight, configuration }) => ({
        code,
        label,
        weight,
        configuration:
          code === 'revenue'
            ? { min: 2_000_000, max: 500_000, inclusive: true }
            : configuration,
      }),
    );

    await request(app!.getHttpServer())
      .put('/scoring/configuration')
      .set('x-demo-user', 'horus')
      .send({ criteria })
      .expect(400);
  });

  it('rejects unknown DTO properties', async () => {
    const criteria = currentConfiguration.criteria.map(
      ({ code, label, weight, configuration }) => ({
        code,
        label,
        weight,
        configuration,
      }),
    );

    await request(app!.getHttpServer())
      .put('/scoring/configuration')
      .set('x-demo-user', 'horus')
      .send({ criteria, unexpected: true })
      .expect(400);
  });

  it('serves the OpenAPI document with protected operation schemas', async () => {
    const response = await request(app!.getHttpServer())
      .get('/api/docs-json')
      .expect(200);

    const document = response.body;
    const protectedOperations = [
      ['get', '/companies'],
      ['get', '/companies/{companyId}'],
      ['post', '/companies/{companyId}/score-runs'],
      ['get', '/companies/{companyId}/score-runs'],
      ['post', '/companies/{companyId}/enrich'],
      ['post', '/companies/import'],
      ['get', '/scoring/configuration'],
      ['put', '/scoring/configuration'],
    ] as const;

    for (const [method, path] of protectedOperations) {
      expect(document.paths[path][method].security).toContainEqual({
        'demo-user': [],
      });
    }

    expect(document.paths['/'].get.security).toBeUndefined();

    const schemas = document.components.schemas;
    for (const schemaName of [
      'CompanyApiResponseDto',
      'ScoreRunApiResponseDto',
      'EnrichmentApiResponseDto',
      'CsvImportApiResponseDto',
      'ScoringConfigurationApiResponseDto',
      'UpdateScoringConfigurationDto',
    ]) {
      expect(schemas[schemaName]).toBeDefined();
    }
  });

});
