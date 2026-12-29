
import type {
  Company,
  CsvImportResult,
  DemoUser,
  EnrichmentResult,
  ScoreRun,
  ScoringConfiguration,
} from '@/types/api';

const API_PREFIX = '/backend-api';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function apiRequest<T>(
  path: string,
  demoUser: DemoUser,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);

  headers.set('x-demo-user', demoUser);

  if (
    options.body !== undefined &&
    !(options.body instanceof FormData)
  ) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(
    `${API_PREFIX}${path}`,
    {
      ...options,
      headers,
      cache: 'no-store',
    },
  );

  const contentType = response.headers.get('content-type');

  let data: unknown = null;

  if (contentType?.includes('application/json')) {
    data = await response.json();
  }

  if (!response.ok) {
    const errorMessage =
      typeof data === 'object' &&
      data !== null &&
      'message' in data
        ? String(data.message)
        : `API request failed with status ${response.status}.`;

    throw new ApiError(errorMessage, response.status);
  }

  return data as T;
}

export function getCompanies(
  demoUser: DemoUser,
): Promise<Company[]> {
  return apiRequest<Company[]>(
    '/companies',
    demoUser,
  );
}

export function getCompanyHistory(
  companyId: string,
  demoUser: DemoUser,
): Promise<ScoreRun[]> {
  return apiRequest<ScoreRun[]>(
    `/companies/${companyId}/score-runs`,
    demoUser,
  );
}

export function recalculateCompany(
  companyId: string,
  demoUser: DemoUser,
): Promise<ScoreRun> {
  return apiRequest<ScoreRun>(
    `/companies/${companyId}/score-runs`,
    demoUser,
    {
      method: 'POST',
    },
  );
}

export function enrichCompany(
  companyId: string,
  demoUser: DemoUser,
): Promise<EnrichmentResult> {
  return apiRequest<EnrichmentResult>(
    `/companies/${companyId}/enrich`,
    demoUser,
    {
      method: 'POST',
    },
  );
}

export function uploadCompaniesCsv(
  file: File,
  demoUser: DemoUser,
): Promise<CsvImportResult> {
  const formData = new FormData();

  formData.append('file', file);

  return apiRequest<CsvImportResult>(
    '/companies/import',
    demoUser,
    {
      method: 'POST',
      body: formData,
    },
  );
}

export function getScoringConfiguration(
  demoUser: DemoUser,
): Promise<ScoringConfiguration> {
  return apiRequest<ScoringConfiguration>(
    '/scoring/configuration',
    demoUser,
  );
}
