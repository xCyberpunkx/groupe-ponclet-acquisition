
import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import { DataSource } from 'typeorm';

import { Company } from '../entities/company.entity.js';
import { RegistryAttempt } from '../entities/registry-attempt.entity.js';
import { ScoringCriterion } from '../entities/scoring-criterion.entity.js';
import { ScoreRun } from '../entities/score-run.entity.js';

import { determineUnavailableFields } from './registry-status.js';

import {
  calculateCompanyScore,
  validateScoringConfiguration,
} from './scoring-engine.js';

import type {
  CompanyScoringInput,
  ScoringCompanyField,
  ScoringConfiguration,
  ValueProvenance,
} from './scoring.types.js';

const SCORING_FIELDS: readonly ScoringCompanyField[] = [
  'revenue',
  'employeeCount',
  'nafCode',
  'region',
  'netResult',
];

/**
 * Check whether a JSONB value is an object.
 */
function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
}

/**
 * Read and validate the provenance of one company field.
 */
function parseProvenance(
  value: unknown,
  field: ScoringCompanyField,
  siren: string,
): ValueProvenance {
  if (!isRecord(value)) {
    throw new InternalServerErrorException(
      `Missing provenance for ${field} on company ${siren}.`,
    );
  }

  const source = value['source'];
  const retrievedAt = value['retrievedAt'];

  if (source !== 'csv' && source !== 'registry') {
    throw new InternalServerErrorException(
      `Invalid provenance source for ${field} on company ${siren}.`,
    );
  }

  if (
    typeof retrievedAt !== 'string' ||
    Number.isNaN(Date.parse(retrievedAt))
  ) {
    throw new InternalServerErrorException(
      `Invalid provenance timestamp for ${field} on company ${siren}.`,
    );
  }

  return {
    source,
    retrievedAt,
  };
}

/**
 * Extract provenance only for fields used by scoring.
 *
 * Known values must have valid provenance.
 */
function buildScoringProvenance(
  company: Company,
): Partial<Record<ScoringCompanyField, ValueProvenance>> {
  const result: Partial<
    Record<ScoringCompanyField, ValueProvenance>
  > = {};

  for (const field of SCORING_FIELDS) {
    if (company[field] === null) {
      continue;
    }

    result[field] = parseProvenance(
      company.provenance[field],
      field,
      company.siren,
    );
  }

  return result;
}

@Injectable()
export class ScoringRunsService {
  constructor(
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Calculate a company's score and create a new immutable history record.
   */
  async calculateAndSave(
    companyId: string,
    entityId: string,
  ): Promise<ScoreRun> {
    return this.dataSource.transaction(
      'REPEATABLE READ',
      async (manager) => {
        // 1. Retrieve the company within the authenticated entity.
        const companyRepository =
          manager.getRepository(Company);

        const company = await companyRepository.findOne({
          where: {
            id: companyId,
            entity: {
              id: entityId,
            },
          },
          relations: {
            entity: true,
          },
        });

        if (!company) {
          throw new NotFoundException(
            `Company ${companyId} was not found.`,
          );
        }

        // 2. Retrieve the registry attempts for this company.
        // The newest attempts are retrieved first.
        const registryAttemptsRepository =
          manager.getRepository(RegistryAttempt);

        const registryAttempts =
          await registryAttemptsRepository.find({
            where: {
              company: {
                id: company.id,
              },
            },
            order: {
              attemptedAt: 'DESC',
            },
          });

        // 3. Determine which missing fields are unavailable.
        const unavailableFields =
          determineUnavailableFields(
            company,
            registryAttempts,
          );

        // 4. Retrieve every scoring criterion.
        const criteriaRepository =
          manager.getRepository(ScoringCriterion);

        const storedCriteria =
          await criteriaRepository.find({
            order: {
              code: 'ASC',
            },
          });

        // 5. Validate the database configuration.
        let configuration: ScoringConfiguration;

        try {
          configuration = validateScoringConfiguration({
            criteria: storedCriteria.map((criterion) => ({
              code: criterion.code,
              label: criterion.label,
              weight: criterion.weight,
              configuration: criterion.configuration,
              isActive: criterion.isActive,
            })),
          });
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : 'Unknown configuration error';

          throw new InternalServerErrorException(
            `Invalid scoring configuration: ${message}`,
          );
        }

        // 6. Build the input expected by our independent scoring engine.
        const companyInput: CompanyScoringInput = {
          revenue: company.revenue,
          employeeCount: company.employeeCount,
          nafCode: company.nafCode,
          region: company.region,
          netResult: company.netResult,

          provenance: buildScoringProvenance(company),

          unavailableFields,
        };

        // 7. Calculate the result using the Phase 3 engine.
        const result = calculateCompanyScore(
          companyInput,
          configuration,
        );

        // 8. Capture the calculation timestamp.
        const calculatedAt = new Date();

        // 9. Snapshot the company's current information.
        const companySnapshot: Record<string, unknown> = {
          id: company.id,
          siren: company.siren,
          name: company.name,

          entity: {
            id: company.entity.id,
            name: company.entity.name,
          },

          values: {
            revenue: company.revenue,
            employeeCount: company.employeeCount,
            nafCode: company.nafCode,
            region: company.region,
            netResult: company.netResult,
          },

          originalData: company.originalData,
          provenance: company.provenance,

          createdAt: company.createdAt.toISOString(),
          updatedAt: company.updatedAt.toISOString(),
        };

        // 10. Snapshot the exact configuration used.
        const criteriaSnapshot: Record<string, unknown> = {
          totalWeight: result.totalWeight,

          criteria: configuration.criteria.map(
            (criterion) => ({
              code: criterion.code,
              label: criterion.label,
              weight: criterion.weight,
              configuration: {
                ...criterion.configuration,
              },
            }),
          ),
        };

        // 11. Snapshot the complete evaluation result.
        const resultsSnapshot: Record<string, unknown> = {
          score: result.score,
          completeness: result.completeness,
          matchingWeight: result.matchingWeight,
          knownWeight: result.knownWeight,
          totalWeight: result.totalWeight,

          criteria: result.criteria.map((criterion) => ({
            code: criterion.code,
            label: criterion.label,
            weight: criterion.weight,
            status: criterion.status,
            value: criterion.value,
            provenance: criterion.provenance,
          })),
        };

        // 12. Create and insert one new historical record.
        const scoreRunsRepository =
          manager.getRepository(ScoreRun);

        const scoreRun = scoreRunsRepository.create({
          company,

          score:
            result.score === null
              ? null
              : result.score.toFixed(2),

          completeness: result.completeness.toFixed(2),

          matchingWeight: result.matchingWeight,
          knownWeight: result.knownWeight,

          companySnapshot,
          criteriaSnapshot,
          resultsSnapshot,

          calculatedAt,
        });

        return scoreRunsRepository.save(scoreRun);
      },
    );
  }

  /**
   * Retrieve a company's calculation history.
   * The newest calculation appears first.
   */
  async findHistory(
    companyId: string,
    entityId: string,
  ): Promise<ScoreRun[]> {
    const companyRepository =
      this.dataSource.getRepository(Company);

    const companyExists =
      await companyRepository.findOne({
        where: {
          id: companyId,
          entity: {
            id: entityId,
          },
        },
        select: {
          id: true,
        },
      });

    if (!companyExists) {
      throw new NotFoundException(
        `Company ${companyId} was not found.`,
      );
    }

    return this.dataSource
      .getRepository(ScoreRun)
      .find({
        where: {
          company: {
            id: companyId,
            entity: {
              id: entityId,
            },
          },
        },
        order: {
          calculatedAt: 'DESC',
        },
      });
  }
}
