import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BusinessEntity } from '../entities/business-entity.entity.js';
import { Company } from '../entities/company.entity.js';

import { AuthModule } from '../auth/auth.module.js';
import { DemoAuthGuard } from '../auth/demo-auth.guard.js';
import { ScoringModule } from '../scoring/scoring.module.js';

import { CompaniesController } from './companies.controller.js';
import { CsvImportService } from './csv-import.service.js';
import { CompaniesService } from './companies.service.js';
import { RegistryModule } from '../registry/registry.module.js';
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Company,
      BusinessEntity,
    ]),

    AuthModule,
    ScoringModule,
    RegistryModule,
  ],

  controllers: [
    CompaniesController,
  ],

  providers: [
    DemoAuthGuard,
    CompaniesService,
    CsvImportService,
  ],

  exports: [
    CompaniesService,
    CsvImportService,
  ],
})
export class CompaniesModule {}