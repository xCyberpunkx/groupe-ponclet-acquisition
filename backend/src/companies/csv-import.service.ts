import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import { readFile } from 'node:fs/promises';

import { parse } from 'csv-parse/sync';

import { DataSource, In } from 'typeorm';

import { BusinessEntity } from '../entities/business-entity.entity.js';
import { Company } from '../entities/company.entity.js';

const EXPECTED_HEADERS = [
  'siren',
  'nom',
  'entite',
  'chiffre_affaires',
  'effectif',
  'naf',
  'region',
  'resultat_net',
] as const;

type CsvCompanyRow = {
  siren: string;
  nom: string;
  entite: string;
  chiffre_affaires: string;
  effectif: string;
  naf: string;
  region: string;
  resultat_net: string;
};

type ProvenanceEntry = {
  source: 'csv';
  retrievedAt: string;
};

type PreparedCompany = {
  siren: string;
  name: string;
  entityName: string;
  revenue: string | null;
  employeeCount: number | null;
  nafCode: string | null;
  region: string | null;
  netResult: string | null;
  originalData: Record<string, string>;
  provenance: Record<string, ProvenanceEntry>;
};

export interface CsvImportResult {
  importedCount: number;
  companies: Array<{
    siren: string;
    name: string;
    entity: string;
  }>;
}

@Injectable()
export class CsvImportService {
  constructor(
    private readonly dataSource: DataSource,
  ) {}

  async importFromFile(
    filePath: string,
    expectedEntityName?: string,
  ): Promise<CsvImportResult> {
    // 1. Read the CSV file.
    let csvContent: string;

    try {
      csvContent = await readFile(filePath, 'utf8');
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown file error';

      throw new BadRequestException(
        `Could not read CSV file: ${message}`,
      );
    }

    // 2. Parse the CSV into rows.
    const csvRows = this.parseCsv(csvContent);

    // 3. Prepare and validate all company records.
    const importedAt = new Date().toISOString();

    const companies = csvRows.map((row, index) =>
      this.prepareCompany(row, index + 2, importedAt),
    );
    // HTTP imports must only contain companies belonging
      // to the authenticated user's entity.
      if (expectedEntityName !== undefined) {
        const hasUnauthorizedEntity = companies.some(
          (company) => company.entityName !== expectedEntityName,
        );

        if (hasUnauthorizedEntity) {
          throw new ForbiddenException(
            'CSV contains companies belonging to another entity.',
          );
        }
      }
    // 4. Reject duplicates inside the CSV itself.
    this.assertNoDuplicateSirens(companies);

    // 5. Insert everything in one database transaction.
    return this.dataSource.transaction(async (manager) => {
      const entityNames = [
        ...new Set(companies.map((company) => company.entityName)),
      ];

      const entityRepository = manager.getRepository(BusinessEntity);

      const entities = await entityRepository.find({
        where: {
          name: In(entityNames),
        },
      });

      const entitiesByName = new Map(
        entities.map((entity) => [entity.name, entity]),
      );

      const missingEntities = entityNames.filter(
        (name) => !entitiesByName.has(name),
      );

      if (missingEntities.length > 0) {
        throw new BadRequestException(
          `Unknown entities: ${missingEntities.join(', ')}`,
        );
      }

      // 6. Check whether any SIRENs already exist.
      const sirens = companies.map((company) => company.siren);

      const companyRepository = manager.getRepository(Company);

      const existingCompanies = await companyRepository.find({
        where: {
          siren: In(sirens),
        },
        select: {
          siren: true,
        },
      });

      if (existingCompanies.length > 0) {
        const existingSirens = existingCompanies
          .map((company) => company.siren)
          .join(', ');

        throw new ConflictException(
          `These SIRENs already exist: ${existingSirens}`,
        );
      }

      // 7. Build the entities to insert.
      const companyEntities = companies.map((company) =>
        companyRepository.create({
          siren: company.siren,
          name: company.name,
          entity: entitiesByName.get(company.entityName)!,
          revenue: company.revenue,
          employeeCount: company.employeeCount,
          nafCode: company.nafCode,
          region: company.region,
          netResult: company.netResult,
          originalData: company.originalData,
          provenance: company.provenance,
        }),
      );

      // 8. Save all five records.
      const savedCompanies = await companyRepository.save(companyEntities);

      return {
        importedCount: savedCompanies.length,
        companies: savedCompanies.map((company) => ({
          siren: company.siren,
          name: company.name,
          entity: company.entity.name,
        })),
      };
    });
  }

  private parseCsv(content: string): CsvCompanyRow[] {
    let records: string[][];

    try {
      records = parse(content, {
        bom: true,
        skip_empty_lines: true,
        relax_column_count: true,
      }) as string[][];
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown CSV error';

      throw new BadRequestException(
        `Invalid CSV format: ${message}`,
      );
    }

    if (records.length < 2) {
      throw new BadRequestException(
        'The CSV must contain a header and at least one company.',
      );
    }

    const [headers, ...dataRows] = records;

    const normalizedHeaders = headers.map((header) => header.trim());

    const headersAreValid =
      normalizedHeaders.length === EXPECTED_HEADERS.length &&
      EXPECTED_HEADERS.every(
        (expected, index) => normalizedHeaders[index] === expected,
      );

    if (!headersAreValid) {
      throw new BadRequestException(
        `Invalid CSV headers. Expected: ${EXPECTED_HEADERS.join(', ')}`,
      );
    }

    return dataRows.map((values, index) => {
      const recordNumber = index + 2;

      if (values.length !== EXPECTED_HEADERS.length) {
        throw new BadRequestException(
          `CSV record ${recordNumber} has an incorrect number of columns.`,
        );
      }

      return {
        siren: values[0],
        nom: values[1],
        entite: values[2],
        chiffre_affaires: values[3],
        effectif: values[4],
        naf: values[5],
        region: values[6],
        resultat_net: values[7],
      };
    });
  }

  private prepareCompany(
    row: CsvCompanyRow,
    recordNumber: number,
    importedAt: string,
  ): PreparedCompany {
    const siren = row.siren.trim();

    if (!/^\d{9}$/.test(siren)) {
      throw new BadRequestException(
        `Invalid SIREN in CSV record ${recordNumber}.`,
      );
    }

    const name = this.requiredText(
      row.nom,
      'nom',
      recordNumber,
      255,
    );

    const entityName = this.requiredText(
      row.entite,
      'entite',
      recordNumber,
      100,
    );

    const revenue = this.nullableDecimal(
      row.chiffre_affaires,
      'chiffre_affaires',
      recordNumber,
      false,
    );

    const employeeCount = this.nullableInteger(
      row.effectif,
      'effectif',
      recordNumber,
    );

    const nafCode = this.nullableText(
      row.naf,
      'naf',
      recordNumber,
      10,
    );

    const region = this.nullableText(
      row.region,
      'region',
      recordNumber,
      100,
    );

    const netResult = this.nullableDecimal(
      row.resultat_net,
      'resultat_net',
      recordNumber,
      true,
    );

    // Preserve the original CSV values, including empty strings.
    const originalData: Record<string, string> = {
      siren: row.siren,
      nom: row.nom,
      entite: row.entite,
      chiffre_affaires: row.chiffre_affaires,
      effectif: row.effectif,
      naf: row.naf,
      region: row.region,
      resultat_net: row.resultat_net,
    };

    // Record provenance only for values actually supplied.
    const sourceValues: Record<string, string> = {
      siren,
      name,
      entity: entityName,
      revenue: row.chiffre_affaires,
      employeeCount: row.effectif,
      nafCode: row.naf,
      region: row.region,
      netResult: row.resultat_net,
    };

    const provenance: Record<string, ProvenanceEntry> = {};

    for (const [field, value] of Object.entries(sourceValues)) {
      if (value.trim() !== '') {
        provenance[field] = {
          source: 'csv',
          retrievedAt: importedAt,
        };
      }
    }

    return {
      siren,
      name,
      entityName,
      revenue,
      employeeCount,
      nafCode,
      region,
      netResult,
      originalData,
      provenance,
    };
  }

  private requiredText(
    value: string,
    field: string,
    recordNumber: number,
    maxLength: number,
  ): string {
    const normalized = value.trim();

    if (!normalized) {
      throw new BadRequestException(
        `Missing ${field} in CSV record ${recordNumber}.`,
      );
    }

    if (normalized.length > maxLength) {
      throw new BadRequestException(
        `${field} is too long in CSV record ${recordNumber}.`,
      );
    }

    return normalized;
  }

  private nullableText(
    value: string,
    field: string,
    recordNumber: number,
    maxLength: number,
  ): string | null {
    const normalized = value.trim();

    if (normalized === '') {
      return null;
    }

    if (normalized.length > maxLength) {
      throw new BadRequestException(
        `${field} is too long in CSV record ${recordNumber}.`,
      );
    }

    return normalized;
  }

  private nullableDecimal(
    value: string,
    field: string,
    recordNumber: number,
    allowNegative: boolean,
  ): string | null {
    const normalized = value.trim();

    if (normalized === '') {
      return null;
    }

    const pattern = allowNegative
      ? /^-?\d{1,13}(?:\.\d{1,2})?$/
      : /^\d{1,13}(?:\.\d{1,2})?$/;

    if (!pattern.test(normalized)) {
      throw new BadRequestException(
        `Invalid ${field} in CSV record ${recordNumber}.`,
      );
    }

    return normalized;
  }

  private nullableInteger(
    value: string,
    field: string,
    recordNumber: number,
  ): number | null {
    const normalized = value.trim();

    if (normalized === '') {
      return null;
    }

    if (!/^\d+$/.test(normalized)) {
      throw new BadRequestException(
        `Invalid ${field} in CSV record ${recordNumber}.`,
      );
    }

    const parsed = Number(normalized);

    if (
      !Number.isSafeInteger(parsed) ||
      parsed > 2147483647
    ) {
      throw new BadRequestException(
        `${field} is outside the PostgreSQL INTEGER range in CSV record ${recordNumber}.`,
      );
    }

    return parsed;
  }

  private assertNoDuplicateSirens(
    companies: PreparedCompany[],
  ): void {
    const seen = new Set<string>();
    const duplicates = new Set<string>();

    for (const company of companies) {
      if (seen.has(company.siren)) {
        duplicates.add(company.siren);
      }

      seen.add(company.siren);
    }

    if (duplicates.size > 0) {
      throw new ConflictException(
        `Duplicate SIRENs inside CSV: ${[...duplicates].join(', ')}`,
      );
    }
  }
}