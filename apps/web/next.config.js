/**
 * @type {import('next').NextConfig}
 */
const nextConfig = {
  output: 'standalone',
  experimental: {
    serverComponentsExternalPackages: ['pdfkit', 'argon2'],
  },
  images: {
    domains: ['localhost', 'your-cdn-domain.com'],
  },
}

module.exports = nextConfig
