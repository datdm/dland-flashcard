import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ['pg', 'bcrypt'],
  allowedDevOrigins: ['**.run.app', '**.google.com', '127.0.0.1', 'localhost'],
};

export default nextConfig;
