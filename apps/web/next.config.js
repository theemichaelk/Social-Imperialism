/** @type {import('next').NextConfig} */
const { execSync } = require('child_process');
const isStaticExport = process.env.STATIC_EXPORT === '1';

function resolveBuildSha() {
  if (process.env.NEXT_PUBLIC_BUILD_SHA) return process.env.NEXT_PUBLIC_BUILD_SHA;
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || 'dev';
  } catch {
    return 'dev';
  }
}

const nextConfig = {
  env: {
    NEXT_PUBLIC_BUILD_SHA: resolveBuildSha(),
  },
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  reactStrictMode: true,
  ...(isStaticExport
    ? {
        output: 'export',
        trailingSlash: true,
        images: { unoptimized: true },
      }
    : {
        async redirects() {
          return [
            { source: '/mobile', destination: '/mobile/index.html', permanent: false },
            { source: '/delete-account', destination: '/account-deletion', permanent: false },
          ];
        },
        async rewrites() {
          const apiOrigin = process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
          return [
            {
              source: '/api/:path*',
              destination: `${apiOrigin}/api/:path*`,
            },
            {
              source: '/health',
              destination: `${apiOrigin}/health`,
            },
            {
              source: '/oauth/callback',
              destination: `${apiOrigin}/api/oauth/callback`,
            },
            {
              source: '/r/:code',
              destination: `${apiOrigin}/r/:code`,
            },
          ];
        },
      }),
};

module.exports = nextConfig;