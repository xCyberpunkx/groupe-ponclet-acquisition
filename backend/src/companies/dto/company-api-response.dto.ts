
import { ApiProperty } from '@nestjs/swagger';

export class CompanyEntityResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Horus' })
  name!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}

export class CompanyApiResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: '111111111' })
  siren!: string;

  @ApiProperty({ example: 'Alpha Logiciels' })
  name!: string;

  @ApiProperty({ type: CompanyEntityResponseDto })
  entity!: CompanyEntityResponseDto;

  @ApiProperty({ type: String, nullable: true, example: '1200000.00' })
  revenue!: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 12 })
  employeeCount!: number | null;

  @ApiProperty({ type: String, nullable: true, example: '6201Z' })
  nafCode!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Grand Est' })
  region!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '85000.00' })
  netResult!: string | null;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Original CSV values, preserving supplied empty strings.',
    example: {
      siren: '111111111',
      nom: 'Alpha Logiciels',
      entite: 'Horus',
      chiffre_affaires: '1200000',
      effectif: '12',
      naf: '6201Z',
      region: 'Grand Est',
      resultat_net: '85000',
    },
  })
  originalData!: Record<string, unknown>;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'Per-field provenance, including source and retrieval timestamp.',
    example: {
      revenue: {
        source: 'csv',
        retrievedAt: '2026-12-29T11:23:08.304Z',
      },
    },
  })
  provenance!: Record<string, unknown>;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}

export class ScoreRunApiResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '100.00',
    description: 'Null when no criterion has a known value.',
  })
  score!: string | null;

  @ApiProperty({ example: '100.00' })
  completeness!: string;

  @ApiProperty({ example: 100 })
  matchingWeight!: number;

  @ApiProperty({ example: 100 })
  knownWeight!: number;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Immutable snapshot of company information.',
  })
  companySnapshot!: Record<string, unknown>;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Immutable snapshot of the scoring configuration.',
  })
  criteriaSnapshot!: Record<string, unknown>;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'Criterion evaluations, values, statuses and provenance.',
    example: {
      score: 100,
      completeness: 100,
      matchingWeight: 100,
      knownWeight: 100,
      totalWeight: 100,
      criteria: [
        {
          code: 'revenue',
          status: 'MATCHING',
          weight: 30,
          value: '1200000.00',
        },
      ],
    },
  })
  resultsSnapshot!: Record<string, unknown>;

  @ApiProperty({ format: 'date-time' })
  calculatedAt!: Date;
}

export class EnrichmentCompanyResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: '444444444' })
  siren!: string;

  @ApiProperty({ example: 'Delta Info' })
  name!: string;

  @ApiProperty({ type: Number, nullable: true, example: 18 })
  employeeCount!: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '125000.00',
  })
  netResult!: string | null;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Field provenance, including synthetic registry metadata.',
  })
  provenance!: Record<string, unknown>;
}

export class RegistryAttemptApiResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['SUCCESS', 'FAILED'] })
  status!: 'SUCCESS' | 'FAILED';

  @ApiProperty({
    type: [String],
    example: ['employeeCount', 'netResult'],
  })
  requestedFields!: string[];

  @ApiProperty({
    type: 'object',
    nullable: true,
    additionalProperties: true,
  })
  responseData!: Record<string, unknown> | null;

  @ApiProperty({ type: String, nullable: true })
  errorMessage!: string | null;

  @ApiProperty({ format: 'date-time' })
  attemptedAt!: Date;

  @ApiProperty({ type: Date, nullable: true, format: 'date-time' })
  completedAt!: Date | null;
}

export class EnrichmentApiResponseDto {
  @ApiProperty({
    enum: ['NOT_NEEDED', 'SUCCESS', 'FAILED'],
    example: 'SUCCESS',
  })
  status!: 'NOT_NEEDED' | 'SUCCESS' | 'FAILED';

  @ApiProperty({ example: 'Registry lookup completed successfully.' })
  message!: string;

  @ApiProperty({
    type: [String],
    example: ['employeeCount', 'netResult'],
  })
  requestedFields!: string[];

  @ApiProperty({
    type: [String],
    example: ['employeeCount', 'netResult'],
  })
  enrichedFields!: string[];

  @ApiProperty({ type: EnrichmentCompanyResponseDto })
  company!: EnrichmentCompanyResponseDto;

  @ApiProperty({
    type: RegistryAttemptApiResponseDto,
    nullable: true,
  })
  registryAttempt!: RegistryAttemptApiResponseDto | null;
}

export class ImportedCompanyApiResponseDto {
  @ApiProperty({ example: '987654321' })
  siren!: string;

  @ApiProperty({ example: 'Temporary API Upload Test' })
  name!: string;

  @ApiProperty({ example: 'Horus' })
  entity!: string;
}

export class CsvImportApiResponseDto {
  @ApiProperty({ example: 1 })
  importedCount!: number;

  @ApiProperty({ type: [ImportedCompanyApiResponseDto] })
  companies!: ImportedCompanyApiResponseDto[];
}
