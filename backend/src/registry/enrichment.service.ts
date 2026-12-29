import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import { DataSource } from 'typeorm';

import { Company } from '../entities/company.entity.js';
import { DemoUser } from '../entities/demo-user.entity.js';
import { RegistryAttempt } from '../entities/registry-attempt.entity.js';

import { RegistrySimulatorService } from './registry-simulator.service.js';

import type { RegistryField } from './registry.types.js';

export interface EnrichmentResult {
  status: 'NOT_NEEDED' | 'SUCCESS' | 'FAILED';

  message: string;

  requestedFields: RegistryField[];

  enrichedFields: RegistryField[];

  company: {
    id: string;
    siren: string;
    name: string;
    employeeCount: number | null;
    netResult: string | null;
    provenance: Record<string, unknown>;
  };

  registryAttempt: {
    id: string;
    status: 'SUCCESS' | 'FAILED';
    requestedFields: string[];
    responseData: Record<string, unknown> | null;
    errorMessage: string | null;
    attemptedAt: Date;
    completedAt: Date | null;
  } | null;
}

@Injectable()
export class EnrichmentService {
  constructor(
    private readonly dataSource: DataSource,

    private readonly registrySimulator:
      RegistrySimulatorService,
  ) {}

  /**
   * Enrich missing company information.
   *
   * Both companyId and entityId are supplied by the authenticated
   * HTTP request, not by untrusted frontend entity information.
   */
  async enrichCompany(
    companyId: string,
    entityId: string,
    requestedByUserId: string,
  ): Promise<EnrichmentResult> {
    // 1. Retrieve the company within the authenticated entity.
    const companyRepository =
      this.dataSource.getRepository(Company);

    const existingCompany = await companyRepository.findOne({
      where: {
        id: companyId,
        entity: {
          id: entityId,
        },
      },
    });

    if (!existingCompany) {
      throw new NotFoundException('Company not found.');
    }

    // 2. Identify fields that are genuinely missing.
    const requestedFields: RegistryField[] = [];

    if (existingCompany.employeeCount === null) {
      requestedFields.push('employeeCount');
    }

    if (existingCompany.netResult === null) {
      requestedFields.push('netResult');
    }

    // 3. Avoid unnecessary external requests.
    if (requestedFields.length === 0) {
      return {
        status: 'NOT_NEEDED',

        message: 'No supported company fields are missing.',

        requestedFields: [],
        enrichedFields: [],

        company: {
          id: existingCompany.id,
          siren: existingCompany.siren,
          name: existingCompany.name,
          employeeCount: existingCompany.employeeCount,
          netResult: existingCompany.netResult,
          provenance: existingCompany.provenance,
        },

        registryAttempt: null,
      };
    }

    // 4. Call the fictional external registry.
    const attemptedAt = new Date();

    const lookupResult = this.registrySimulator.lookup({
      siren: existingCompany.siren,
      fields: requestedFields,
    });

    // 5. Process the result inside a database transaction.
    return this.dataSource.transaction(
      async (manager) => {
        const companiesRepository =
          manager.getRepository(Company);

        const usersRepository =
          manager.getRepository(DemoUser);

        const attemptsRepository =
          manager.getRepository(RegistryAttempt);

        // 6. Lock and reload the company.
        //
        // This prevents concurrent enrichment requests from
        // overwriting values that another request just populated.
        const company = await companiesRepository.findOne({
          where: {
            id: companyId,
            entity: {
              id: entityId,
            },
          },

          lock: {
            mode: 'pessimistic_write',
          },
        });

        if (!company) {
          throw new NotFoundException('Company not found.');
        }

        // 7. Retrieve the authenticated user for the audit record.
        const requestingUser = await usersRepository.findOneBy({
          id: requestedByUserId,
        });

        if (!requestingUser) {
          throw new NotFoundException('Demo user not found.');
        }

        const completedAt = new Date();

        const enrichedFields: RegistryField[] = [];

        // 8. Update only genuinely empty fields after the lock.
        if (lookupResult.status === 'SUCCESS') {
          const retrievedAt = completedAt.toISOString();

          const registryProvenance = {
            source: 'registry',
            retrievedAt,
            synthetic: true,
            provider: lookupResult.provider,
          };

          const employeeCount =
            lookupResult.data.employeeCount;

          if (
            requestedFields.includes('employeeCount') &&
            company.employeeCount === null &&
            employeeCount !== undefined
          ) {
            if (
              typeof employeeCount !== 'number' ||
              !Number.isSafeInteger(employeeCount) ||
              employeeCount < 0
            ) {
              throw new InternalServerErrorException(
                'Registry returned an invalid employee count.',
              );
            }

            company.employeeCount = employeeCount;

            company.provenance = {
              ...company.provenance,
              employeeCount: registryProvenance,
            };

            enrichedFields.push('employeeCount');
          }

          const netResult =
            lookupResult.data.netResult;

          if (
            requestedFields.includes('netResult') &&
            company.netResult === null &&
            netResult !== undefined
          ) {
            if (
              typeof netResult !== 'string' ||
              !/^-?\d{1,13}(?:\.\d{1,2})?$/.test(netResult)
            ) {
              throw new InternalServerErrorException(
                'Registry returned an invalid net result.',
              );
            }

            company.netResult = netResult;

            company.provenance = {
              ...company.provenance,
              netResult: registryProvenance,
            };

            enrichedFields.push('netResult');
          }
        }

        // 9. Build the immutable record of the registry attempt.
        const attempt = attemptsRepository.create({
          company,

          requestedByUser: requestingUser,

          status: lookupResult.status,

          requestedFields: [...requestedFields],

          responseData:
            lookupResult.status === 'SUCCESS'
                ? {
                    provider: lookupResult.provider,
                    synthetic: lookupResult.synthetic,
                    data: lookupResult.data,
                    note: lookupResult.note,
                }
                : {
                    provider: lookupResult.provider,
                    synthetic: lookupResult.synthetic,
                    errorMessage: lookupResult.errorMessage,
                },

          errorMessage:
            lookupResult.status === 'FAILED'
              ? lookupResult.errorMessage
              : null,

          attemptedAt,
          completedAt,
        });

        const savedAttempt =
          await attemptsRepository.save(attempt);

        // 10. Persist company changes when necessary.
        if (enrichedFields.length > 0) {
          await companiesRepository.save(company);
        }

        // 11. Return a clear enrichment result.
        return {
          status: lookupResult.status,

          message:
            lookupResult.status === 'SUCCESS'
              ? 'Registry lookup completed successfully.'
              : lookupResult.errorMessage,

          requestedFields,
          enrichedFields,

          company: {
            id: company.id,
            siren: company.siren,
            name: company.name,
            employeeCount: company.employeeCount,
            netResult: company.netResult,
            provenance: company.provenance,
          },

          registryAttempt: {
            id: savedAttempt.id,
            status: savedAttempt.status,
            requestedFields: savedAttempt.requestedFields,
            responseData: savedAttempt.responseData,
            errorMessage: savedAttempt.errorMessage,
            attemptedAt: savedAttempt.attemptedAt,
            completedAt: savedAttempt.completedAt,
          },
        };
      },
    );
  }
}