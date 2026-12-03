import path from 'path';
import { defineConfig } from '@lark-apaas/coding-preset-vite-react';

// Match the preset's local gateway context for the additional public-media routes.
const mediaHeaders: Record<string, string> = process.env.SUDA_WEBUSER
  ? { 'x-larkgw-suda-webuser': encodeURIComponent(process.env.SUDA_WEBUSER) }
  : {};

export default defineConfig({
  server: {
    proxy: {
      // Public media are served by Nest in production and during local QA.
      [`${process.env.CLIENT_BASE_PATH ?? ''}/assets/`]: {
        target: `http://localhost:${process.env.SERVER_PORT ?? 3000}`,
        changeOrigin: true,
        headers: mediaHeaders,
      },
      [`${process.env.CLIENT_BASE_PATH ?? ''}/icon-`]: {
        target: `http://localhost:${process.env.SERVER_PORT ?? 3000}`,
        changeOrigin: true,
        headers: mediaHeaders,
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'client/src'),
    },
  },
});
