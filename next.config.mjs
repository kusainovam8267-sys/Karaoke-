/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Аудиофайлы для Whisper / разделения дорожек могут весить десятки МБ
    serverActions: { bodySizeLimit: "50mb" },
  },
};
export default nextConfig;
