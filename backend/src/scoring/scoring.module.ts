
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from '../auth/auth.module.js';
import { DemoAuthGuard } from '../auth/demo-auth.guard.js';

import { Company } from '../entities/company.entity.js';
import { ScoringCriterion } from '../entities/scoring-criterion.entity.js';
import { ScoreRun } from '../entities/score-run.entity.js';

import { ScoringRunsService } from './scoring-runs.service.js';

import {
  ScoringConfigurationController,
} from './scoring-configuration.controller.js';

import {
  ScoringConfigurationService,
} from './scoring-configuration.service.js';

@Module({
  imports: [
    AuthModule,

    TypeOrmModule.forFeature([
      Company,
      ScoringCriterion,
      ScoreRun,
    ]),
  ],

  controllers: [
    ScoringConfigurationController,
  ],

  providers: [
    ScoringRunsService,
    ScoringConfigurationService,
    DemoAuthGuard,
  ],

  exports: [
    ScoringRunsService,
    ScoringConfigurationService,
  ],
})
export class ScoringModule {}
