module.exports = {
  apps: [
    {
      name: 'rankflow-api',
      cwd: '/var/www/rankflow-portal/backend',
      script: 'src/server.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: 4050
      },
      error_file: '/var/log/pm2/rankflow-api-error.log',
      out_file: '/var/log/pm2/rankflow-api-out.log',
      merge_logs: true,
      time: true
    },
    {
      name: 'rankflow-worker',
      cwd: '/var/www/rankflow-portal/backend',
      script: 'src/workers/postWorker.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '1500M',
      kill_timeout: 10000,
      env: {
        NODE_ENV: 'production',
        PLAYWRIGHT_HEADLESS: 'true'
      },
      error_file: '/var/log/pm2/rankflow-worker-error.log',
      out_file: '/var/log/pm2/rankflow-worker-out.log',
      merge_logs: true,
      time: true
    }
  ]
};
