import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import request from 'supertest';
import type { App } from 'supertest/types.js';

import { DataSource } from 'typeorm';

import { AppModule } from '../src/app.module.js';
import { Company } from '../src/entities/company.entity.js';

describe('Company entity authorization (e2e)', () => {
  let app: INestApplication<App>;

  let horusCompanyId: string;
  let strongCompanyId: string;

  beforeAll(async () => {
    // 1. Start the real NestJS application.
    const moduleFixture: TestingModule =
      await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

    app = moduleFixture.createNestApplication();

    await app.init();

    // 2. Retrieve the existing PostgreSQL company records.
    const dataSource = app.get(DataSource);

    const companyRepository =
      dataSource.getRepository(Company);

    const horusCompany = await companyRepository.findOne({
      where: {
        siren: '111111111',
      },
      relations: {
        entity: true,
      },
    });

    const strongCompany = await companyRepository.findOne({
      where: {
        siren: '222222222',
      },
      relations: {
        entity: true,
      },
    });

    // 3. Verify the test records belong to the expected entities.
    if (!horusCompany || !strongCompany) {
      throw new Error(
        'Required demo companies were not found in PostgreSQL.',
      );
    }

    if (
      horusCompany.entity.name !== 'Horus' ||
      strongCompany.entity.name !== 'Strong'
    ) {
      throw new Error(
        'Demo company entity associations are incorrect.',
      );
    }

    horusCompanyId = horusCompany.id;
    strongCompanyId = strongCompany.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /companies', () => {
    it('should return exactly Horus companies', async () => {
      const response = await request(app.getHttpServer())
        .get('/companies')
        .set('x-demo-user', 'horus')
        .expect(200);

      const sirens = (
        response.body as Array<{ siren: string }>
      )
        .map((company) => company.siren)
        .sort();

      expect(sirens).toEqual([
        '111111111',
        '333333333',
        '444444444',
      ]);
    });

    it('should return exactly Strong companies', async () => {
      const response = await request(app.getHttpServer())
        .get('/companies')
        .set('x-demo-user', 'strong')
        .expect(200);

      const sirens = (
        response.body as Array<{ siren: string }>
      )
        .map((company) => company.siren)
        .sort();

      expect(sirens).toEqual([
        '222222222',
        '555555555',
      ]);
    });

    it('should reject missing authentication', async () => {
      await request(app.getHttpServer())
        .get('/companies')
        .expect(401);
    });

    it('should reject unknown demo users', async () => {
      await request(app.getHttpServer())
        .get('/companies')
        .set('x-demo-user', 'unknown-user')
        .expect(401);
    });
  });

  describe('GET /companies/:companyId', () => {
    it('should allow users to retrieve their own companies', async () => {
      const response = await request(app.getHttpServer())
        .get(`/companies/${horusCompanyId}`)
        .set('x-demo-user', 'horus')
        .expect(200);

      expect(response.body.siren).toBe('111111111');
    });

    it('should reject Horus accessing Strong companies', async () => {
      await request(app.getHttpServer())
        .get(`/companies/${strongCompanyId}`)
        .set('x-demo-user', 'horus')
        .expect(404);
    });

    it('should reject Strong accessing Horus companies', async () => {
      await request(app.getHttpServer())
        .get(`/companies/${horusCompanyId}`)
        .set('x-demo-user', 'strong')
        .expect(404);
    });

    it('should reject malformed company UUIDs', async () => {
      await request(app.getHttpServer())
        .get('/companies/not-a-valid-uuid')
        .set('x-demo-user', 'horus')
        .expect(400);
    });
  });

  describe('Company scoring history authorization', () => {
    it('should allow access to owned company history', async () => {
      const response = await request(app.getHttpServer())
        .get(`/companies/${horusCompanyId}/score-runs`)
        .set('x-demo-user', 'horus')
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);

      // Alpha already has two historical calculations.
      expect(response.body.length).toBeGreaterThanOrEqual(2);
    });

    it('should reject access to another entity calculation history', async () => {
      await request(app.getHttpServer())
        .get(`/companies/${strongCompanyId}/score-runs`)
        .set('x-demo-user', 'horus')
        .expect(404);
    });

    it('should reject unauthorized recalculation', async () => {
      await request(app.getHttpServer())
        .post(`/companies/${strongCompanyId}/score-runs`)
        .set('x-demo-user', 'horus')
        .expect(404);
    });
  });
});