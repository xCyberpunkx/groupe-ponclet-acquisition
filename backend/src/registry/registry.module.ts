import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Company } from '../entities/company.entity.js';
import { DemoUser } from '../entities/demo-user.entity.js';
import { RegistryAttempt } from '../entities/registry-attempt.entity.js';

import { EnrichmentService } from './enrichment.service.js';
import { RegistrySimulatorService } from './registry-simulator.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Company,
      DemoUser,
      RegistryAttempt,
    ]),
  ],

  providers: [
    RegistrySimulatorService,
    EnrichmentService,
  ],

  exports: [
    EnrichmentService,
  ],
})
export class RegistryModule {}