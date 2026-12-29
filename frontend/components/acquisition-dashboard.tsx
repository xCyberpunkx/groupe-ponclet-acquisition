
'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  ApiError,
  enrichCompany,
  getCompanies,
  getCompanyHistory,
  getScoringConfiguration,
  recalculateCompany,
  uploadCompaniesCsv,
} from '@/services/api';

import type {
  CompanyRow,
  CriterionStatus,
  DemoUser,
  ScoringConfiguration,
} from '@/types/api';

const STATUS_STYLES: Record<CriterionStatus, string> = {
  MATCHING: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  NOT_MATCHING: 'bg-rose-50 text-rose-700 border-rose-200',
  UNKNOWN: 'bg-amber-50 text-amber-700 border-amber-200',
  UNAVAILABLE: 'bg-slate-100 text-slate-600 border-slate-200',
};

function formatMoney(value: string | null): string {
  if (value === null) return 'Non renseigné';

  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(Number(value));
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function formatScore(value: string | null): string {
  return value === null ? 'Non calculé' : `${Number(value).toFixed(2)} %`;
}

function scoreColor(value: string | null): string {
  if (value === null) return 'text-slate-400';

  const score = Number(value);

  if (score >= 75) return 'text-emerald-700';
  if (score >= 50) return 'text-amber-700';

  return 'text-rose-700';
}

function StatusBadge({ status }: { status: CriterionStatus }) {
  const labels: Record<CriterionStatus, string> = {
    MATCHING: 'Correspondance',
    NOT_MATCHING: 'Non correspondant',
    UNKNOWN: 'Inconnu',
    UNAVAILABLE: 'Indisponible',
  };

  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[status]}`}
    >
      {labels[status]}
    </span>
  );
}

function MetricCard({
  label,
  value,
  description,
}: {
  label: string;
  value: string;
  description: string;
}) {
  return (
    <div className="kpi-card">
      <p>{label}</p>
      <p>{value}</p>
      <p>{description}</p>
    </div>
  );
}

export default function AcquisitionDashboard() {
  const [demoUser, setDemoUser] = useState<DemoUser>('horus');

  const [rows, setRows] = useState<CompanyRow[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] =
    useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [showHistory, setShowHistory] = useState(false);
  const [showConfiguration, setShowConfiguration] = useState(false);
  const [configuration, setConfiguration] =
    useState<ScoringConfiguration | null>(null);
  const [configurationLoading, setConfigurationLoading] =
    useState(false);
  const [activeSidebarSection, setActiveSidebarSection] =
    useState<'dashboard' | 'targets' | 'criteria'>('dashboard');

  /**
   * Retrieve companies and their existing histories.
   *
   * This performs GET requests only.
   * It never creates a new score run.
   */
  const refreshDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const companies = await getCompanies(demoUser);

      const historyEntries = await Promise.all(
        companies.map(async (company) => {
          const history = await getCompanyHistory(
            company.id,
            demoUser,
          );

          return {
            company,
            history,
            latestRun: history[0] ?? null,
          };
        }),
      );

      setRows(historyEntries);

      setSelectedCompanyId((current) => {
        if (
          current &&
          companies.some((company) => company.id === current)
        ) {
          return current;
        }

        return companies[0]?.id ?? null;
      });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? `${err.message} (HTTP ${err.status})`
          : err instanceof Error
            ? err.message
            : 'Impossible de charger les entreprises.',
      );
    } finally {
      setLoading(false);
    }
  }, [demoUser]);

  useEffect(() => {
    void refreshDashboard();
  }, [refreshDashboard]);

  /**
   * Search and order companies by score descending,
   * then completeness descending.
   *
   * Unevaluated companies appear after evaluated companies.
   */
  const sortedRows = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return [...rows]
      .filter(({ company }) => {
        return (
          !normalizedSearch ||
          company.name.toLowerCase().includes(normalizedSearch) ||
          company.siren.includes(normalizedSearch)
        );
      })
      .sort((a, b) => {
        const scoreA =
          a.latestRun?.score === null ||
          a.latestRun === null
            ? null
            : Number(a.latestRun.score);

        const scoreB =
          b.latestRun?.score === null ||
          b.latestRun === null
            ? null
            : Number(b.latestRun.score);

        if (scoreA === null && scoreB !== null) return 1;
        if (scoreB === null && scoreA !== null) return -1;

        if (scoreA !== null && scoreB !== null && scoreA !== scoreB) {
          return scoreB - scoreA;
        }

        const completenessA = Number(
          a.latestRun?.completeness ?? 0,
        );

        const completenessB = Number(
          b.latestRun?.completeness ?? 0,
        );

        if (completenessA !== completenessB) {
          return completenessB - completenessA;
        }

        return a.company.name.localeCompare(b.company.name);
      });
  }, [rows, search]);

  const selectedRow = rows.find(
    (row) => row.company.id === selectedCompanyId,
  ) ?? null;

  const evaluatedRows = rows.filter(
    (row) => row.latestRun?.score !== null && row.latestRun !== null,
  );

  const averageScore = evaluatedRows.length
    ? evaluatedRows.reduce(
        (total, row) => total + Number(row.latestRun!.score),
        0,
      ) / evaluatedRows.length
    : null;

  const averageCompleteness = rows.length
    ? rows.reduce(
        (total, row) =>
          total + Number(row.latestRun?.completeness ?? 0),
        0,
      ) / rows.length
    : null;

  const notify = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 5000);
  };

  /**
   * Explicit user action: calculate a new immutable score run.
   */
  async function handleRecalculate(companyId: string) {
    setBusyAction('score');

    try {
      await recalculateCompany(companyId, demoUser);

      await refreshDashboard();

      notify('Nouvelle évaluation enregistrée avec succès.');
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Échec du calcul.',
      );
    } finally {
      setBusyAction(null);
    }
  }

  /**
   * Explicit user action: enrich missing registry fields.
   */
  async function handleEnrichment(companyId: string) {
    setBusyAction('enrich');

    try {
      const result = await enrichCompany(companyId, demoUser);

      await refreshDashboard();

      notify(
        `${result.message} Fournisseur synthétique : fictional-registry-simulator.`,
      );
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Échec de l’enrichissement.',
      );
    } finally {
      setBusyAction(null);
    }
  }

  /**
   * Upload a CSV through the existing authenticated API.
   */
  async function handleCsvUpload(file: File) {
    setBusyAction('upload');

    try {
      const result = await uploadCompaniesCsv(file, demoUser);

      await refreshDashboard();

      notify(
        `${result.importedCount} entreprise(s) importée(s) avec succès.`,
      );
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Échec de l’import CSV.',
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleShowConfiguration(forceOpen = false) {
    if (configuration) {
      setShowConfiguration((current) => forceOpen || !current);
      return;
    }

    setConfigurationLoading(true);

    try {
      const result = await getScoringConfiguration(demoUser);

      setConfiguration(result);
      setShowConfiguration(true);
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Impossible de charger la configuration.',
      );
    } finally {
      setConfigurationLoading(false);
    }
  }

  function navigateToDashboard() {
    setActiveSidebarSection('dashboard');
    setShowConfiguration(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function navigateToTargets() {
    setActiveSidebarSection('targets');
    setShowConfiguration(false);
    document.getElementById('acquisition-targets')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }

  function navigateToScoringCriteria() {
    setActiveSidebarSection('criteria');
    void handleShowConfiguration(true);
  }

  useEffect(() => {
    if (activeSidebarSection === 'criteria' && showConfiguration) {
      document.getElementById('scoring-criteria')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
  }, [activeSidebarSection, showConfiguration]);

  const selectedCompany = selectedRow?.company ?? null;
  const latestRun = selectedRow?.latestRun ?? null;

  return (
    <div className="app-shell">
      {/* Sidebar */}
      <aside className="app-sidebar">
        <div className="sidebar-brand">
          <div className="brand-label">GROUPE PONCELET</div>
          <h1>Acquisition Intelligence</h1>
          <p>Target analysis platform</p>
        </div>

        <nav className="sidebar-nav" aria-label="Navigation principale">
          <button
            type="button"
            className={`sidebar-link ${activeSidebarSection === 'dashboard' ? 'active' : ''}`}
            onClick={navigateToDashboard}
            aria-current={activeSidebarSection === 'dashboard' ? 'page' : undefined}
          >
            <span aria-hidden="true">▦</span>
            Dashboard
          </button>
          <button
            type="button"
            className={`sidebar-link ${activeSidebarSection === 'targets' ? 'active' : ''}`}
            onClick={navigateToTargets}
            aria-current={activeSidebarSection === 'targets' ? 'page' : undefined}
          >
            <span aria-hidden="true">◈</span>
            Acquisition targets
          </button>
          <button
            type="button"
            className={`sidebar-link ${activeSidebarSection === 'criteria' ? 'active' : ''}`}
            onClick={navigateToScoringCriteria}
            disabled={configurationLoading}
            aria-current={activeSidebarSection === 'criteria' ? 'page' : undefined}
          >
            <span aria-hidden="true">◎</span>
            Scoring criteria
          </button>
        </nav>

        <div className="sidebar-footer">
          <p>DEMO ENVIRONMENT</p>
          <p>Groupe Poncelet</p>
          <p>Acquisition analysis</p>
        </div>
      </aside>

      {/* Main content */}
      <main className="app-main">
        <header className="app-topbar">
          <div className="topbar-inner">
            <div>
              <h2>Tableau de bord</h2>
              <p>Analyse des cibles d’acquisition</p>
            </div>

            <div className="topbar-controls">
              <label htmlFor="demo-entity">Entité de démonstration</label>
              <select
                id="demo-entity"
                value={demoUser}
                onChange={(event) => {
                  setDemoUser(event.target.value as DemoUser);
                  setSelectedCompanyId(null);
                  setConfiguration(null);
                  setShowConfiguration(false);
                  setShowHistory(false);
                }}
              >
                <option value="horus">Horus</option>
                <option value="strong">Strong</option>
              </select>

              <button
                onClick={() => void refreshDashboard()}
                disabled={loading}
                className="button-secondary"
              >
                ↻ Actualiser
              </button>
            </div>
          </div>
        </header>

        <div className="app-content">
          {/* Page heading */}
          <section className="page-heading">
              <div>
                <p className="eyebrow">ACQUISITION OVERVIEW</p>
                <h1>Analyse des entreprises</h1>
                <p>Consultez, comparez et évaluez vos cibles d’acquisition.</p>
              </div>

              <div className="page-actions">
                <button
                  onClick={() => void handleShowConfiguration()}
                  disabled={configurationLoading}
                  className="button-secondary"
                >
                  {configurationLoading
                    ? 'Chargement...'
                    : 'Configuration'}
                </button>

                <label className={`button-primary ${busyAction ? 'is-disabled' : ''}`}>
                  {busyAction === 'upload' ? 'Import...' : '+ Importer CSV'}

                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    disabled={busyAction !== null}
                    onChange={async (event) => {
                      const input = event.currentTarget;
                      const file = input.files?.[0];

                      if (file) {
                        await handleCsvUpload(file);
                      }

                      input.value = '';
                    }}
                  />
                </label>
              </div>
            </section>

            {/* Notifications */}
            {notice && (
              <div
                role="status"
                className="notice notice-info"
              >
                {notice}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="notice notice-error"
              >
                <strong>Erreur API : </strong>
                {error}
                <p className="mt-1 text-xs">
                  Vérifiez que NestJS fonctionne sur le port 3000.
                </p>
              </div>
            )}

            {/* Summary metrics */}
            <section className="kpi-grid" aria-label="Indicateurs clés">
              <MetricCard
                label="Entreprises"
                value={loading ? '...' : String(rows.length)}
                description={`Entité ${demoUser.toUpperCase()}`}
              />

              <MetricCard
                label="Évaluations disponibles"
                value={loading ? '...' : String(evaluatedRows.length)}
                description="Calculs historiques existants"
              />

              <MetricCard
                label="Score moyen"
                value={
                  averageScore === null
                    ? '—'
                    : `${averageScore.toFixed(2)} %`
                }
                description="Sur les entreprises évaluées"
              />

              <MetricCard
                label="Complétude moyenne"
                value={
                  averageCompleteness === null
                    ? '—'
                    : `${averageCompleteness.toFixed(2)} %`
                }
                description="Données connues sur le poids total"
              />
            </section>

            {/* Configuration panel */}
            {showConfiguration && configuration && (
              <section id="scoring-criteria" className="configuration-panel">
                <div>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-slate-900">
                      Configuration du scoring
                    </h3>

                    <p className="mt-1 text-xs text-slate-500">
                      Configuration partagée — poids total : {configuration.totalWeight}
                    </p>
                  </div>

                  <button
                    onClick={() => setShowConfiguration(false)}
                    className="button-quiet"
                  >
                    Fermer
                  </button>
                </div>

                <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
                  {configuration.criteria.map((criterion) => (
                    <div
                      key={criterion.code}
                      className="configuration-criterion"
                    >
                      <p className="text-sm font-semibold text-slate-800">
                        {criterion.label}
                      </p>

                      <p className="mt-2 text-2xl font-semibold text-slate-900">
                        {criterion.weight}%
                      </p>

                      <pre className="mt-2 whitespace-pre-wrap break-words text-xs text-slate-500">
                        {JSON.stringify(criterion.configuration, null, 2)}
                      </pre>
                    </div>
                  ))}
                </div>

                <p className="mt-4 text-xs text-slate-500">
                  Les modifications de configuration sont effectuées via l’API documentée.
                  Les anciennes évaluations conservent leurs propres instantanés.
                </p>
                </div>
              </section>
            )}

            {/* Companies table and company details */}
            <section id="acquisition-targets" className="workspace-grid">
              {/* Company table */}
              <div className="company-table-panel">
                <div className="table-panel-header">
                  <div>
                    <h3>Cibles d’acquisition</h3>
                    <p>Classement par score, puis complétude</p>
                  </div>

                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Rechercher une entreprise..."
                    aria-label="Rechercher une entreprise"
                    className="company-search"
                  />
                </div>

                {loading ? (
                  <div className="p-12 text-center text-sm text-slate-500">
                    Chargement des entreprises...
                  </div>
                ) : sortedRows.length === 0 ? (
                  <div className="p-12 text-center">
                    <p className="font-medium text-slate-700">
                      Aucune entreprise trouvée
                    </p>

                    <p className="mt-2 text-sm text-slate-500">
                      Modifiez votre recherche ou changez d’entité.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left">
                      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-5 py-3 font-medium">Entreprise</th>
                          <th className="px-4 py-3 font-medium">Score</th>
                          <th className="px-4 py-3 font-medium">Complétude</th>
                          <th className="px-4 py-3 font-medium">État</th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-slate-100">
                        {sortedRows.map((row) => {
                          const isSelected =
                            row.company.id === selectedCompanyId;

                          const hasScore =
                            row.latestRun?.score !== null &&
                            row.latestRun !== null;

                          return (
                            <tr
                              key={row.company.id}
                              onClick={() =>
                                setSelectedCompanyId(row.company.id)
                              }
                              className={`company-row ${isSelected ? 'is-selected' : ''}`}
                            >
                              <td className="px-5 py-4">
                                <p className="font-semibold text-slate-900">
                                  {row.company.name}
                                </p>

                                <p className="mt-1 text-xs text-slate-500">
                                  SIREN {row.company.siren}
                                </p>
                              </td>

                              <td className={`px-4 py-4 font-semibold ${scoreColor(row.latestRun?.score ?? null)}`}>
                                {formatScore(row.latestRun?.score ?? null)}
                              </td>

                              <td className="px-4 py-4">
                                <div className="flex items-center gap-2">
                                  <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                                    <div
                                      className="completeness-fill"
                                      style={{
                                        width: `${Number(row.latestRun?.completeness ?? 0)}%`,
                                      }}
                                    />
                                  </div>

                                  <span className="text-xs text-slate-600">
                                    {row.latestRun
                                      ? `${Number(row.latestRun.completeness).toFixed(0)}%`
                                      : '—'}
                                  </span>
                                </div>
                              </td>

                              <td className="px-4 py-4">
                                {hasScore ? (
                                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                                    Évalué
                                  </span>
                                ) : (
                                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500">
                                    À évaluer
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-400">
                  {sortedRows.length} résultat(s) affiché(s).
                  Les entreprises non évaluées restent visibles.
                </div>
              </div>

              {/* Company detail panel */}
              <aside className="company-detail-panel">
                {!selectedCompany ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    Sélectionnez une entreprise pour consulter ses détails.
                  </div>
                ) : (
                  <>
                    <div className="company-detail-header">
                      <div>Dossier entreprise · {selectedCompany.entity.name}</div>
                      <h3>{selectedCompany.name}</h3>
                      <p>SIREN {selectedCompany.siren}</p>

                      <div className="detail-metrics">
                        <div>
                          <p>Score actuel</p>
                          <p className={scoreColor(latestRun?.score ?? null)}>
                            {latestRun?.score === null || !latestRun
                              ? '—'
                              : `${Number(latestRun.score).toFixed(2)}%`}
                          </p>
                        </div>

                        <div>
                          <p>Complétude</p>
                          <p>
                            {latestRun
                              ? `${Number(latestRun.completeness).toFixed(2)}%`
                              : '—'}
                          </p>
                        </div>
                      </div>

                      <div className="detail-actions">
                        <button
                          onClick={() =>
                            void handleRecalculate(selectedCompany.id)
                          }
                          disabled={busyAction !== null}
                          className="button-primary"
                        >
                          {busyAction === 'score'
                            ? 'Calcul...'
                            : '↻ Recalculer'}
                        </button>

                        <button
                          onClick={() =>
                            void handleEnrichment(selectedCompany.id)
                          }
                          disabled={busyAction !== null}
                          className="button-secondary"
                        >
                          {busyAction === 'enrich'
                            ? 'Enrichissement...'
                            : 'Enrichir les données'}
                        </button>

                        <button
                          onClick={() => setShowHistory((current) => !current)}
                          className="button-secondary"
                        >
                          Historique ({selectedRow?.history.length ?? 0})
                        </button>
                      </div>
                    </div>

                    <div className="company-detail-body">
                      <h4>Informations générales</h4>

                      <div className="company-facts">
                        <DetailRow
                          label="Chiffre d'affaires"
                          value={formatMoney(selectedCompany.revenue)}
                        />

                        <DetailRow
                          label="Effectif"
                          value={
                            selectedCompany.employeeCount === null
                              ? 'Non renseigné'
                              : `${selectedCompany.employeeCount} salariés`
                          }
                        />

                        <DetailRow
                          label="Code NAF"
                          value={selectedCompany.nafCode ?? 'Non renseigné'}
                        />

                        <DetailRow
                          label="Région"
                          value={selectedCompany.region ?? 'Non renseignée'}
                        />

                        <DetailRow
                          label="Résultat net"
                          value={formatMoney(selectedCompany.netResult)}
                        />
                      </div>

                      <div className="my-5 border-t border-slate-100" />

                      <h4>Évaluation des critères</h4>

                      {!latestRun ? (
                        <div className="mt-3 rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
                          Cette entreprise n'a pas encore de calcul historique.
                          Lancez explicitement une évaluation pour connaître son score.
                        </div>
                      ) : (
                        <div className="criterion-list">
                          {latestRun.resultsSnapshot.criteria.map(
                            (criterion) => (
                              <div
                                key={criterion.code}
                                className="criterion-row"
                              >
                                <div className="criterion-heading">
                                  <span className="text-sm font-medium text-slate-800">
                                    {criterion.label}
                                    <span className="ml-2 text-xs text-slate-400">
                                      {criterion.weight}%
                                    </span>
                                  </span>

                                  <StatusBadge status={criterion.status} />
                                </div>

                                <p>
                                  Valeur : {criterion.value ?? 'Non renseignée'}
                                </p>

                                {criterion.provenance && (
                                  <p className="criterion-provenance">
                                    Source : {criterion.provenance.source}
                                    {' · '}
                                    {formatDate(
                                      criterion.provenance.retrievedAt,
                                    )}

                                    {criterion.provenance.synthetic
                                      ? ' · Données synthétiques'
                                      : ''}
                                  </p>
                                )}
                              </div>
                            ),
                          )}
                        </div>
                      )}

                      {latestRun && (
                        <p className="mt-4 text-xs text-slate-400">
                          Dernier calcul : {formatDate(latestRun.calculatedAt)}
                        </p>
                      )}

                      {/* Historical calculations */}
                      {showHistory && (
                        <div className="mt-6 border-t border-slate-100 pt-5">
                          <h4 className="font-semibold text-slate-900">
                            Historique des évaluations
                          </h4>

                          {selectedRow?.history.length === 0 ? (
                            <p className="mt-3 text-sm text-slate-500">
                              Aucun historique disponible.
                            </p>
                          ) : (
                            <div className="mt-3 space-y-3">
                              {selectedRow?.history.map((run) => (
                                <div
                                  key={run.id}
                                  className="rounded-lg border border-slate-200 p-3"
                                >
                                  <div className="flex justify-between gap-3">
                                    <strong className="text-sm text-slate-900">
                                      {formatScore(run.score)}
                                    </strong>

                                    <span className="text-xs text-slate-400">
                                      {formatDate(run.calculatedAt)}
                                    </span>
                                  </div>

                                  <p className="mt-1 text-xs text-slate-500">
                                    Complétude : {run.completeness}%
                                  </p>

                                  <p className="mt-1 text-xs text-slate-500">
                                    Configuration enregistrée dans l'instantané historique.
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      <details className="mt-6 border-t border-slate-100 pt-4">
                        <summary className="cursor-pointer text-sm font-semibold text-slate-700">
                          Voir les données CSV originales
                        </summary>

                        <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                          {JSON.stringify(
                            selectedCompany.originalData,
                            null,
                            2,
                          )}
                        </pre>
                      </details>
                    </div>
                  </>
                )}
              </aside>
            </section>

            <footer className="app-footer">
              <span>Groupe Poncelet · Acquisition Intelligence</span>

              <a
                href="http://localhost:3000/api/docs"
                target="_blank"
                rel="noreferrer"
                className="footer-link"
              >
                API Documentation ↗
              </a>
            </footer>
          </div>
        </main>
    </div>
  );
}

function DetailRow({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}
