import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';

import { AppModule } from '../app.module.js';
import { Company } from '../entities/company.entity.js';
import { ScoringRunsService } from '../scoring/scoring-runs.service.js';

async function main(): Promise<void> {
  const siren = process.argv[2];

  if (!siren || !/^\d{9}$/.test(siren)) {
    throw new Error(
      'Usage: node calculate-company.js <9-digit SIREN>',
    );
  }

  const app = await NestFactory.createApplicationContext(
    AppModule,
  );

  try {
    const dataSource = app.get(DataSource);

    const company = await dataSource
      .getRepository(Company)
      .findOne({
        where: { siren },
        relations: {
          entity: true,
        },
      });

    if (!company) {
      throw new Error(`Company with SIREN ${siren} was not found.`);
    }

    const scoringRunsService = app.get(ScoringRunsService);

    const scoreRun = await scoringRunsService.calculateAndSave(
      company.id,
      company.entity.id,
    );

    console.log(
      '\nHistorical calculation saved successfully:\n',
    );

    console.log(
      JSON.stringify(
        {
          id: scoreRun.id,
          company: company.name,
          siren: company.siren,
          score: scoreRun.score,
          completeness: scoreRun.completeness,
          matchingWeight: scoreRun.matchingWeight,
          knownWeight: scoreRun.knownWeight,
          calculatedAt: scoreRun.calculatedAt,
        },
        null,
        2,
      ),
    );
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error('\nHistorical calculation failed:');

  console.error(
    error instanceof Error ? error.message : error,
  );

  process.exitCode = 1;
});
