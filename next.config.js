/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Named imports from these two packages used to drag the whole barrel into a
  // page; this makes the compiler keep only the symbols that are really used.
  experimental: {
    optimizePackageImports: ["lucide-react", "framer-motion"],
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "cdn.safarino.ir" },
    ],
  },
};

module.exports = nextConfig;
