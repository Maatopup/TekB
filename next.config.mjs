const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https: wss:",
      "frame-ancestors *",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  },
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // LiteSpeed/Passenger already compresses responses. Compressing again in
  // Node doubles CPU and memory use on shared hosting and gives no benefit.
  compress: false,
  // Sandbox preview hosts (*.e2b.app), local subdomain tenants and localhost
  // must be allowed to load dev assets/HMR from the dev server.
  allowedDevOrigins: ['*.e2b.app', '*.localhost', 'localhost', '127.0.0.1'],
  // Never bundle native modules into the server build. better-sqlite3 must be
  // loaded from node_modules so its platform-specific binary is used.
  serverExternalPackages: ['better-sqlite3', 'nodemailer', 'web-push'],
  outputFileTracingIncludes: {
    '/api/**': ['./drizzle/**/*.sql'],
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
