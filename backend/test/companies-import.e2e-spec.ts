import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import request from 'supertest';
import type { App } from 'supertest/types.js';

import { DataSource } from 'typeorm';

import { AppModule } from '../src/app.module.js';
import { Company } from '../src/entities/company.entity.js';

describe('CSV upload API (e2e)', () => {
  let app: INestApplication<App> | undefined;
  let dataSource: DataSource | undefined;
  const fixtureSiren = `997${Date.now().toString().slice(-6)}`;

  function makeCsv(
    siren: string,
    entity = 'Horus',
  ): string {
    return [
      'siren,nom,entite,chiffre_affaires,effectif,naf,region,resultat_net',
      `${siren},Temporary CSV API fixture,${entity},750000,7,6201Z,Grand Est,25000`,
    ].join('\n');
  }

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
    try {
      // This fixture is never scored, so it has no score-run history.
      if (dataSource) {
        await dataSource
          .getRepository(Company)
          .delete({ siren: fixtureSiren });
      }
    } finally {
      if (app) {
        await app.close();
      }
    }
  });

  it('requires authentication', async () => {
    await request(app!.getHttpServer())
      .post('/companies/import')
      .expect(401);
  });

  it('rejects a missing file', async () => {
    await request(app!.getHttpServer())
      .post('/companies/import')
      .set('x-demo-user', 'horus')
      .expect(400);
  });

  it('rejects a non-CSV extension', async () => {
    await request(app!.getHttpServer())
      .post('/companies/import')
      .set('x-demo-user', 'horus')
      .attach('file', Buffer.from(makeCsv(fixtureSiren)), 'fixture.txt')
      .expect(400);
  });

  it('rejects records belonging to another entity before insertion', async () => {
    await request(app!.getHttpServer())
      .post('/companies/import')
      .set('x-demo-user', 'horus')
      .attach(
        'file',
        Buffer.from(makeCsv(fixtureSiren, 'Strong')),
        'cross-entity.csv',
      )
      .expect(403);

    const company = await dataSource!
      .getRepository(Company)
      .findOneBy({ siren: fixtureSiren });

    expect(company).toBeNull();
  });

  it('rejects malformed CSV headers', async () => {
    await request(app!.getHttpServer())
      .post('/companies/import')
      .set('x-demo-user', 'horus')
      .attach(
        'file',
        Buffer.from('siren,name,entity\n123456789,Invalid,Horus'),
        'malformed.csv',
      )
      .expect(400);
  });

  it('rejects a SIREN that already exists', async () => {
    await request(app!.getHttpServer())
      .post('/companies/import')
      .set('x-demo-user', 'horus')
      .attach('file', Buffer.from(makeCsv('111111111')), 'duplicate.csv')
      .expect(409);
  });

  it('rejects uploads larger than one megabyte', async () => {
    const oversizedCsv = Buffer.alloc(1024 * 1024 + 1, 'a');

    await request(app!.getHttpServer())
      .post('/companies/import')
      .set('x-demo-user', 'horus')
      .attach('file', oversizedCsv, 'oversized.csv')
      .expect(413);
  });

  it('imports a valid temporary company and preserves CSV provenance', async () => {
    const response = await request(app!.getHttpServer())
      .post('/companies/import')
      .set('x-demo-user', 'horus')
      .attach(
        'file',
        Buffer.from(makeCsv(fixtureSiren)),
        'temporary.csv',
      )
      .expect(201);

    expect(response.body.importedCount).toBe(1);
    expect(response.body.companies).toEqual([
      {
        siren: fixtureSiren,
        name: 'Temporary CSV API fixture',
        entity: 'Horus',
      },
    ]);

    const company = await dataSource!
      .getRepository(Company)
      .findOneByOrFail({ siren: fixtureSiren });

    expect(company.originalData['siren']).toBe(fixtureSiren);
    expect(company.provenance['revenue']).toMatchObject({
      source: 'csv',
    });
    expect(company.provenance['netResult']).toMatchObject({
      source: 'csv',
    });
  });
});
