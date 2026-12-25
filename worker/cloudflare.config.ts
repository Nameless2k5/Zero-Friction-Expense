// Cloudflare Workers configuration reference for `cf` CLI
export default {
  name: 'chi-tieu-3s-api',
  main: 'src/index.js',
  compatibility_date: '2026-12-24',
  d1_databases: [
    {
      binding: 'DB',
      database_name: 'chi-tieu-3s-db',
      database_id: '4a6759bd-8dc8-4e75-b0d4-bf3f49d00833',
      migrations_dir: 'migrations',
    },
  ],
  observability: {
    enabled: true,
    head_sampling_rate: 1,
    logs: {
      enabled: true,
      invocation_logs: true,
      persist: true,
    },
    traces: {
      enabled: true,
      head_sampling_rate: 1,
      persist: true,
    },
  },
};
