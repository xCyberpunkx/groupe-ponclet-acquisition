import { Injectable } from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import type {
  RegistryField,
  RegistryLookupInput,
  RegistryLookupResult,
} from './registry.types.js';

type RegistrySimulatorMode =
  | 'success'
  | 'failure';

@Injectable()
export class RegistrySimulatorService {
  private readonly mode: RegistrySimulatorMode;

  constructor(
    private readonly configService: ConfigService,
  ) {
    const configuredMode =
      this.configService.get<string>(
        'REGISTRY_SIMULATOR_MODE',
      ) ?? 'failure';

    if (
      configuredMode !== 'success' &&
      configuredMode !== 'failure'
    ) {
      throw new Error(
        'REGISTRY_SIMULATOR_MODE must be either success or failure.',
      );
    }

    this.mode = configuredMode;
  }

  /**
   * Simulate an external registry lookup.
   *
   * All successful responses contain explicitly synthetic data.
   */
  lookup(
    input: RegistryLookupInput,
  ): RegistryLookupResult {
    // 1. Simulate an unsuccessful registry request.
    if (this.mode === 'failure') {
      return {
        status: 'FAILED',
        provider: 'fictional-registry-simulator',
        synthetic: true,

        errorMessage:
          'Synthetic registry failure: external registry unavailable.',
      };
    }

    // 2. Prepare an empty response.
    const data: Partial<
      Record<RegistryField, number | string>
    > = {};

    // 3. Return only the requested fields.
    if (input.fields.includes('employeeCount')) {
      data.employeeCount = 18;
    }

    if (input.fields.includes('netResult')) {
      data.netResult = '125000.00';
    }

    // 4. Clearly identify the response as synthetic.
    return {
      status: 'SUCCESS',
      provider: 'fictional-registry-simulator',
      synthetic: true,
      data,

      note:
        'Synthetic test data only. These values do not represent verified company financial information.',
    };
  }
}