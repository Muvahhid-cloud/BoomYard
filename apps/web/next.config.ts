import path from 'node:path';
import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@boomyard/core'],
  turbopack: { root: path.join(import.meta.dirname, '../..') },
  poweredByHeader: false,
  // the built-in database for your own computer. The online website uses a real server and never loads it.
  serverExternalPackages: ['@electric-sql/pglite'],
  outputFileTracingExcludes: { '*': ['../../node_modules/@electric-sql/**'] },
  devIndicators: false, // its badge covered the dash bar
};
export default config;
