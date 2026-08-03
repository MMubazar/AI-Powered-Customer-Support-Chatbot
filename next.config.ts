import type { NextConfig } from 'next';

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Required by the runtime stage of web/Dockerfile.
  output: 'standalone',
  poweredByHeader: false,

  images: {
    // Attachments are served by the API, so its host must be allowed.
    remotePatterns: [
      { protocol: 'http', hostname: 'localhost' },
      { protocol: 'http', hostname: '127.0.0.1' },
      ...(apiUrl.startsWith('https')
        ? [{ protocol: 'https' as const, hostname: new URL(apiUrl).hostname }]
        : []),
    ],
  },

  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=(self)' },
        ],
      },
      {
        // The widget is meant to be embedded in a customer's own site, so it must
        // not inherit the SAMEORIGIN frame rule above.
        source: '/widget',
        headers: [{ key: 'X-Frame-Options', value: 'ALLOWALL' }],
      },
    ];
  },
};

export default nextConfig;
