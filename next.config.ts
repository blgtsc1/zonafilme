import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'image.tmdb.org',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        pathname: '/**',
      },
    ],
  },
  output: 'standalone',
  transpilePackages: ['motion'],
  async headers() {
    const tizenCorsHeaders = [
      { key: 'Access-Control-Allow-Origin', value: '*' },
      { key: 'Access-Control-Allow-Methods', value: 'GET, HEAD, OPTIONS' },
      { key: 'Access-Control-Allow-Headers', value: 'Content-Type, Accept, Range' },
    ];
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains; preload',
          },
        ],
      },
      { source: '/api/movies/catalog', headers: tizenCorsHeaders },
      { source: '/api/movies/search', headers: tizenCorsHeaders },
      { source: '/api/series', headers: tizenCorsHeaders },
      { source: '/api/subtitles/lookup', headers: tizenCorsHeaders },
      { source: '/api/subtitles/file/:path*', headers: tizenCorsHeaders },
      { source: '/api/hls-proxy', headers: tizenCorsHeaders },
    ];
  },
  async rewrites() {
    return {
      fallback: [
        {
          source: '/:key.txt',
          destination: '/api/indexnow-key?key=:key',
        },
      ],
    };
  },
  webpack: (config, { dev }) => {
    if (dev && process.env.DISABLE_HMR === 'true') {
      config.watchOptions = {
        ignored: /.*/,
      };
    }
    return config;
  },
};

export default nextConfig;
