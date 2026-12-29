import { NestFactory } from '@nestjs/core';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { AppModule } from '../app.module.js';
import { CsvImportService } from '../companies/csv-import.service.js';

const currentDirectory = dirname(fileURLToPath(import.meta.url));

const csvPath = resolve(
  currentDirectory,
  '..',
  '..',
  'data',
  'companies.csv',
);

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    const csvImportService = app.get(CsvImportService);

    const result = await csvImportService.importFromFile(csvPath);

    console.log('\nCSV import completed successfully:');
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);

    console.error('\nCSV import failed:', message);

    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

await bootstrap();