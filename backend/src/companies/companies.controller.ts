import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOperation,
  ApiSecurity,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiInternalServerErrorResponse,
} from '@nestjs/swagger';
import {
  CompanyApiResponseDto,
  ScoreRunApiResponseDto,
  EnrichmentApiResponseDto,
  CsvImportApiResponseDto,
} from './dto/company-api-response.dto.js';
import {
  CsvImportService,
} from './csv-import.service.js';

import type {
  CsvImportResult,
} from './csv-import.service.js';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DemoAuthGuard } from '../auth/demo-auth.guard.js';

import type { AuthenticatedRequest } from '../auth/authenticated-request.js';

import { Company } from '../entities/company.entity.js';
import { ScoreRun } from '../entities/score-run.entity.js';

import { EnrichmentService } from '../registry/enrichment.service.js';

import type { EnrichmentResult } from '../registry/enrichment.service.js';

import { CompaniesService } from './companies.service.js';
import { ScoringRunsService } from '../scoring/scoring-runs.service.js';

interface UploadedCsvFile {
  originalname: string;
  size: number;
  buffer: Buffer;
}

@ApiTags('Companies')
@ApiSecurity('demo-user')
@Controller('companies')
@UseGuards(DemoAuthGuard)

export class CompaniesController {
  constructor(
  private readonly companiesService: CompaniesService,
  private readonly scoringRunsService: ScoringRunsService,
  private readonly enrichmentService: EnrichmentService,
  private readonly csvImportService: CsvImportService,
) {}
  /**
 * POST /companies/import
 *
 * Import CSV companies belonging to the authenticated entity.
 */
@Post('import')
@UseInterceptors(
  FileInterceptor('file', {
    limits: {
      fileSize: 1024 * 1024,
    },
  }),
)
@ApiOperation({
  summary: 'Import companies from CSV',
  description:
    'Imports a CSV file containing companies belonging exclusively to the authenticated entity.',
})
@ApiConsumes('multipart/form-data')
@ApiBody({
  schema: {
    type: 'object',
    required: ['file'],
    properties: {
      file: {
        type: 'string',
        format: 'binary',
      },
    },
  },
})
@ApiCreatedResponse({
  type: CsvImportApiResponseDto,
  description: 'CSV imported successfully.',
})
@ApiBadRequestResponse({
  description: 'Missing, oversized or invalid CSV file.',
})
@ApiConflictResponse({
  description: 'One or more SIRENs already exist.',
})
@ApiForbiddenResponse({
  description: 'The CSV contains companies from another entity.',
})
@ApiUnauthorizedResponse({
  description: 'Missing or invalid demo identity.',
})

async importCsv(
  @UploadedFile() file: UploadedCsvFile | undefined,
  @Req() request: AuthenticatedRequest,
): Promise<CsvImportResult> {
  if (!file) {
    throw new BadRequestException(
      'A CSV file is required.',
    );
  }

  if (
    !file.originalname.toLowerCase().endsWith('.csv')
  ) {
    throw new BadRequestException(
      'Only CSV files are accepted.',
    );
  }

  if (!Buffer.isBuffer(file.buffer) || file.size === 0) {
    throw new BadRequestException(
      'The uploaded CSV file is empty or invalid.',
    );
  }

  // Create a unique temporary directory.
  const temporaryDirectory = await mkdtemp(
    join(tmpdir(), 'ponclet-csv-'),
  );

  const temporaryFilePath = join(
    temporaryDirectory,
    'upload.csv',
  );

  try {
    // Store the uploaded buffer temporarily.
    await writeFile(
      temporaryFilePath,
      file.buffer,
      { flag: 'wx' },
    );

    // The user's entity comes from the authenticated database user.
    return await this.csvImportService.importFromFile(
      temporaryFilePath,
      request.demoUser.entity.name,
    );
  } finally {
    // Always remove the temporary file and directory.
    await rm(temporaryDirectory, {
      recursive: true,
      force: true,
    });
  }
}
  /**
   * GET /companies
   */
  @Get()
  @ApiOperation({
  summary: 'List acquisition target companies',
  description:
    'Returns companies belonging exclusively to the authenticated business entity.',
})
@ApiOkResponse({
  type: CompanyApiResponseDto,
  isArray: true,
})
@ApiUnauthorizedResponse()
  findAll(
    @Req() request: AuthenticatedRequest,
  ): Promise<Company[]> {
    return this.companiesService.findAllForEntity(
      request.demoUser.entity.id,
    );
  }

  /**
   * GET /companies/:companyId
   */
  @Get(':companyId')
  @ApiOperation({
  summary: 'Retrieve company details',
})
@ApiParam({
  name: 'companyId',
  type: String,
  format: 'uuid',
})
@ApiOkResponse({
  type: CompanyApiResponseDto,
})
@ApiBadRequestResponse({
  description: 'Invalid company UUID.',
})
@ApiNotFoundResponse({
  description: 'Company not found in the authenticated entity.',
})
@ApiUnauthorizedResponse()
  findOne(
    @Param('companyId', new ParseUUIDPipe()) companyId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<Company> {
    return this.companiesService.findOneForEntity(
      companyId,
      request.demoUser.entity.id,
    );
  }

  /**
   * POST /companies/:companyId/score-runs
   */
  @Post(':companyId/score-runs')
  @ApiOperation({
  summary: 'Calculate and save a new company score',
  description:
    'Creates a new immutable historical score run using the current scoring configuration.',
})
@ApiParam({
  name: 'companyId',
  type: String,
  format: 'uuid',
})
@ApiCreatedResponse({
  type: ScoreRunApiResponseDto,
})
@ApiBadRequestResponse({
  description: 'Invalid company UUID or scoring configuration.',
})
@ApiNotFoundResponse({
  description: 'Company not found in the authenticated entity.',
})
@ApiUnauthorizedResponse()
@ApiInternalServerErrorResponse({
  description: 'Scoring configuration or stored company data is invalid.',
})
  calculate(
    @Param('companyId', new ParseUUIDPipe()) companyId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<ScoreRun> {
    return this.scoringRunsService.calculateAndSave(
      companyId,
      request.demoUser.entity.id,
    );
  }

  /**
   * GET /companies/:companyId/score-runs
   */
  @Get(':companyId/score-runs')
  @ApiOperation({
  summary: 'Retrieve historical score calculations',
  description:
    'Returns immutable calculations, newest first, including the exact configuration used for each calculation.',
})
@ApiParam({
  name: 'companyId',
  type: String,
  format: 'uuid',
})
@ApiOkResponse({
  type: ScoreRunApiResponseDto,
  isArray: true,
})
@ApiBadRequestResponse({
  description: 'Invalid company UUID.',
})
@ApiNotFoundResponse({
  description: 'Company not found in the authenticated entity.',
})
@ApiUnauthorizedResponse()
  findHistory(
    @Param('companyId', new ParseUUIDPipe()) companyId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<ScoreRun[]> {
    return this.scoringRunsService.findHistory(
      companyId,
      request.demoUser.entity.id,
    );
  }

  /**
   * POST /companies/:companyId/enrich
   */
  @Post(':companyId/enrich')
  @ApiOperation({
  summary: 'Enrich missing company information',
  description:
    'Attempts synthetic registry enrichment for missing employee count and net result. Existing values are never overwritten.',
})
@ApiParam({
  name: 'companyId',
  type: String,
  format: 'uuid',
})
@ApiCreatedResponse({
  type: EnrichmentApiResponseDto,
  description:
    'Enrichment result. Synthetic registry responses are explicitly labelled.',
})
@ApiBadRequestResponse({
  description: 'Invalid company UUID.',
})
@ApiNotFoundResponse({
  description: 'Company not found in the authenticated entity.',
})
@ApiUnauthorizedResponse()
@ApiInternalServerErrorResponse({
  description: 'Invalid registry response or internal persistence error.',
})
  enrich(
    @Param('companyId', new ParseUUIDPipe()) companyId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<EnrichmentResult> {
    return this.enrichmentService.enrichCompany(
      companyId,
      request.demoUser.entity.id,
      request.demoUser.id,
    );
  }
}