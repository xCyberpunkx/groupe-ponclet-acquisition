
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';

import { DataSource } from 'typeorm';

import { ScoringCriterion } from '../entities/scoring-criterion.entity.js';

import {
  TOTAL_SCORING_WEIGHT,
  type ScoringConfigurationInput,
} from './scoring.types.js';

import { validateScoringConfiguration } from './scoring-engine.js';

import type { UpdateScoringConfigurationDto } from './dto/update-scoring-configuration.dto.js';

export interface ScoringConfigurationResponse {
  totalWeight: number;
  criteria: Array<{
    id: string;
    code: string;
    label: string;
    weight: number;
    configuration: Record<string, unknown>;
    isActive: boolean;
    updatedAt: Date;
  }>;
}

@Injectable()
export class ScoringConfigurationService {
  constructor(
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Retrieve and validate the current database configuration.
   */
  async findConfiguration(): Promise<ScoringConfigurationResponse> {
    const criteria = await this.dataSource
      .getRepository(ScoringCriterion)
      .find({
        order: {
          code: 'ASC',
        },
      });

    this.assertStoredConfiguration(criteria);

    return this.toResponse(criteria);
  }

  /**
   * Validate and atomically update all five scoring criteria.
   */
  async updateConfiguration(
    dto: UpdateScoringConfigurationDto,
  ): Promise<ScoringConfigurationResponse> {
    // Validate the complete request before modifying the database.
    let validatedConfiguration;

    try {
      const input: ScoringConfigurationInput = {
        criteria: dto.criteria.map((criterion) => ({
          code: criterion.code,
          label: criterion.label,
          weight: criterion.weight,
          configuration: criterion.configuration,
          isActive: true,
        })),
      };

      validatedConfiguration =
        validateScoringConfiguration(input);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Invalid scoring configuration.';

      throw new BadRequestException(message);
    }

    // Lock existing criterion rows during the update.
    return this.dataSource.transaction(async (manager) => {
      const repository =
        manager.getRepository(ScoringCriterion);

      const existingCriteria = await repository
        .createQueryBuilder('criterion')
        .setLock('pessimistic_write')
        .orderBy('criterion.code', 'ASC')
        .getMany();

      if (existingCriteria.length !== 5) {
        throw new InternalServerErrorException(
          'The database must contain exactly five scoring criteria.',
        );
      }

      const existingByCode = new Map(
        existingCriteria.map((criterion) => [
            criterion.code,
            criterion,
        ] as const),
        );

      const updatedCriteria = validatedConfiguration.criteria.map(
        (definition) => {
          const existing = existingByCode.get(definition.code);

          if (!existing) {
            throw new InternalServerErrorException(
              `Missing scoring criterion: ${definition.code}.`,
            );
          }

          existing.label = definition.label;
          existing.weight = definition.weight;

          existing.configuration = {
            ...definition.configuration,
          };

          existing.isActive = true;

          return existing;
        },
      );

      const savedCriteria = await repository.save(updatedCriteria);

      return this.toResponse(savedCriteria);
    });
  }

  /**
   * Ensure existing database configuration is valid.
   */
  private assertStoredConfiguration(
    criteria: ScoringCriterion[],
  ): void {
    try {
      const input: ScoringConfigurationInput = {
        criteria: criteria.map((criterion) => ({
          code: criterion.code,
          label: criterion.label,
          weight: criterion.weight,
          configuration: criterion.configuration,
          isActive: criterion.isActive,
        })),
      };

      validateScoringConfiguration(input);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unknown configuration error';

      throw new InternalServerErrorException(
        `Stored scoring configuration is invalid: ${message}`,
      );
    }
  }

  /**
   * Return a stable API response without exposing entity internals.
   */
  private toResponse(
    criteria: ScoringCriterion[],
  ): ScoringConfigurationResponse {
    return {
      totalWeight: TOTAL_SCORING_WEIGHT,

      criteria: criteria.map((criterion) => ({
        id: criterion.id,
        code: criterion.code,
        label: criterion.label,
        weight: criterion.weight,
        configuration: criterion.configuration,
        isActive: criterion.isActive,
        updatedAt: criterion.updatedAt,
      })),
    };
  }
}
