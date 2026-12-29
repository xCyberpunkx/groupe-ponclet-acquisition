
import {
  Body,
  Controller,
  Get,
  Put,
  UseGuards,
} from '@nestjs/common';

import {
  ApiBadRequestResponse,
  ApiBody,
  ApiInternalServerErrorResponse,
  ApiOkResponse,
  ApiOperation,
  ApiSecurity,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  ScoringConfigurationApiResponseDto,
} from './dto/scoring-configuration-response.dto.js';
import { DemoAuthGuard } from '../auth/demo-auth.guard.js';

import { UpdateScoringConfigurationDto } from './dto/update-scoring-configuration.dto.js';

import {
  ScoringConfigurationService,
} from './scoring-configuration.service.js';

@ApiTags('Scoring')
@ApiSecurity('demo-user')
@Controller('scoring/configuration')
@UseGuards(DemoAuthGuard)
export class ScoringConfigurationController {
  constructor(
    private readonly configurationService: ScoringConfigurationService,
  ) {}

  /**
   * GET /scoring/configuration
   */
  @Get()
  @ApiOperation({
    summary: 'Retrieve scoring configuration',
    description:
      'Returns the five mandatory scoring criteria, their weights and thresholds.',
  })
  @ApiOkResponse({
  type: ScoringConfigurationApiResponseDto,
  description: 'Current scoring configuration.',
})
  @ApiUnauthorizedResponse({
    description: 'Missing or invalid demo identity.',
  })
  @ApiInternalServerErrorResponse({
    description: 'Stored scoring configuration is invalid.',
  })
  findConfiguration() {
    return this.configurationService.findConfiguration();
  }

  /**
   * PUT /scoring/configuration
   */
  @Put()
  @ApiOperation({
    summary: 'Update scoring configuration',
    description:
      'Updates all five scoring criteria atomically. Their weights must total exactly 100.',
  })
  @ApiBody({
    type: UpdateScoringConfigurationDto,
  })
  @ApiOkResponse({
  type: ScoringConfigurationApiResponseDto,
  description: 'Updated scoring configuration.',
})
  @ApiBadRequestResponse({
    description:
      'Invalid criteria, thresholds, duplicate codes or incorrect total weight.',
  })
  @ApiUnauthorizedResponse({
    description: 'Missing or invalid demo identity.',
  })
  @ApiInternalServerErrorResponse({
    description: 'Database configuration error.',
  })
  updateConfiguration(
    @Body() dto: UpdateScoringConfigurationDto,
  ) {
    return this.configurationService.updateConfiguration(dto);
  }
}
