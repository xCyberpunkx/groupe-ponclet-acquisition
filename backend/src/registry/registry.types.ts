/**
 * Fields that the fictional external registry can provide.
 */
export type RegistryField =
  | 'employeeCount'
  | 'netResult';

/**
 * A successful synthetic registry response.
 */
export interface RegistrySuccessResult {
  status: 'SUCCESS';

  provider: 'fictional-registry-simulator';

  synthetic: true;

  data: Partial<
    Record<RegistryField, number | string>
  >;

  note: string;
}

/**
 * A simulated registry failure.
 */
export interface RegistryFailureResult {
  status: 'FAILED';

  provider: 'fictional-registry-simulator';

  synthetic: true;

  errorMessage: string;
}

/**
 * The registry can either succeed or fail.
 */
export type RegistryLookupResult =
  | RegistrySuccessResult
  | RegistryFailureResult;

/**
 * Parameters required to perform a lookup.
 */
export interface RegistryLookupInput {
  siren: string;

  fields: readonly RegistryField[];
}