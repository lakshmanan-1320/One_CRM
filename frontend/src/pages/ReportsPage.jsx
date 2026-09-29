import { useEffect, useState } from 'react';
import api from '../services/api';

const MetricCard = ({ label, value, description }) => (
  <div className="rounded-xl border bg-white p-5 shadow-sm">
    <p className="text-sm font-medium text-gray-500">{label}</p>
    <p className="mt-2 text-3xl font-semibold text-gray-900">
      {value ?? '—'}
    </p>
    <p className="mt-2 text-xs text-gray-500">{description}</p>
  </div>
);

export default function ReportsPage() {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;

    const loadReport = async () => {
      try {
        setLoading(true);
        setError('');

        const result = await api.getPlatformReport();

        if (mounted) {
          setReport(result?.widgets ?? null);
        }
      } catch (err) {
        if (mounted) {
          setError(
            err.response?.data?.message ||
              err.message ||
              'Unable to load platform reports.'
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    loadReport();

    return () => {
      mounted = false;
    };
  }, []);

  const metrics = report
    ? [
        {
          label: 'Total Clients',
          value: report.clients?.total,
          description: 'All registered clients',
        },
        {
          label: 'Active Clients',
          value: report.clients?.active,
          description: 'Clients currently active',
        },
        {
          label: 'Suspended Clients',
          value: report.clients?.suspended,
          description: 'Clients currently suspended',
        },
        {
          label: 'Platform Users',
          value: report.users,
          description: 'Users reported by the dashboard API',
        },
        {
          label: 'Leads',
          value: report.leads,
          description: 'Leads reported by the dashboard API',
        },
        {
          label: 'Deals',
          value: report.deals,
          description: 'Deals reported by the dashboard API',
        },
        {
          label: 'Active Subscriptions',
          value: report.activeSubscriptions,
          description: 'Subscriptions currently active',
        },
      ]
    : [];

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Reports & Analytics</h1>
          <p className="mt-1 text-sm text-gray-500">
            Current overview of platform activity and client status.
          </p>
        </div>

        <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
          Current metrics
        </span>
      </div>

      {loading ? (
        <div className="rounded-lg border bg-white p-6 text-sm text-gray-500">
          Loading platform metrics...
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      ) : !report ? (
        <div className="rounded-lg border bg-white p-6 text-sm text-gray-500">
          No report data is available.
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {metrics.map((metric) => (
              <MetricCard key={metric.label} {...metric} />
            ))}
          </div>

          <section className="rounded-xl border bg-white p-5">
            <h2 className="mb-4 font-semibold">Client Status</h2>

            <div className="space-y-4">
              {[
                {
                  label: 'Active',
                  value: report.clients?.active ?? 0,
                },
                {
                  label: 'Suspended',
                  value: report.clients?.suspended ?? 0,
                },
              ].map((item) => {
                const total = report.clients?.total ?? 0;
                const percentage =
                  total > 0 ? (item.value / total) * 100 : 0;

                return (
                  <div key={item.label}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="text-gray-600">{item.label}</span>
                      <span className="font-medium">
                        {item.value} ({percentage.toFixed(0)}%)
                      </span>
                    </div>

                    <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                      <div
                        className="h-full rounded-full bg-blue-600"
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}