import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@api-watchdog/check-engine", "@api-watchdog/database", "@api-watchdog/queue", "@api-watchdog/validation"],
  webpack: (config) => {
    config.resolve.extensionAlias = {
      ...(config.resolve.extensionAlias ?? {}),
      ".js": [".ts", ".tsx", ".js"],
    };
    return config;
  },
};

export default nextConfig;
