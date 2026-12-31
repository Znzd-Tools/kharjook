import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
	allowedDevOrigins: ['192.168.1.149'],
  // The dev badge sits on top of the bottom tab bar on phones.
  devIndicators: false,
  // Screens removed in the simple UI: old bookmarks and notifications still open something useful.
  async redirects() {
    return [
      { source: '/budget', destination: '/manage/categories', permanent: false },
      { source: '/liquidity', destination: '/deadlines', permanent: false },
      { source: '/calendar', destination: '/deadlines', permanent: false },
      { source: '/reports', destination: '/reports/cashflow', permanent: false },
      { source: '/reports/assets', destination: '/pnl', permanent: false },
      { source: '/manage/sell-targets', destination: '/assets', permanent: false },
    ];
  },
};

export default nextConfig;
