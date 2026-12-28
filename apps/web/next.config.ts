import path from 'node:path';
import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@boomyard/core'],
  turbopack: { root: path.join(import.meta.dirname, '../..') },
  poweredByHeader: false,
  devIndicators: false, // its badge covered the dash bar
};
export default config;
