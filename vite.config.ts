import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function verifyVercelConfigPlugin() {
  return {
    name: 'verify-vercel-config',
    configResolved(config: { command: string }) {
      if (config.command !== 'build') return;
      const vercelPath = path.resolve(process.cwd(), 'vercel.json');
      if (!fs.existsSync(vercelPath)) return;
      const raw = fs.readFileSync(vercelPath, 'utf8');
      const apiUrl = (process.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');
      const strictDeploy =
        process.env.VERCEL === '1' ||
        process.env.STRICT_DEPLOY_CHECK === '1' ||
        Boolean(apiUrl);

      if (raw.includes('RENDER_URL')) {
        const msg =
          '[DEPLOY CONFIG ERROR] vercel.json still contains placeholder RENDER_URL. Replace every RENDER_URL in vercel.json (rewrites and CSP connect-src) with your Render service domain before deploying.';
        if (strictDeploy) {
          throw new Error(msg);
        }
        console.error(`\n${msg}\n`);
      }

      if (apiUrl) {
        let origin: string;
        try {
          origin = new URL(apiUrl).origin;
        } catch {
          throw new Error(`[DEPLOY CONFIG ERROR] Invalid VITE_API_URL: "${apiUrl}"`);
        }
        if (!raw.includes(origin)) {
          throw new Error(
            `[DEPLOY CONFIG ERROR] vercel.json CSP connect-src does not allow VITE_API_URL origin "${origin}".`
          );
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), verifyVercelConfigPlugin()],
  server: {
    port: 5173,
    watch: {
      ignored: [
        '**/public/images/**',
        '**/server/**',
        '**/supabase/**',
        '**/.agents/**',
        '**/scripts/**',
      ],
    },
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-motion': ['framer-motion', 'gsap'],
          'vendor-icons': ['lucide-react'],
          'vendor-supabase': ['@supabase/supabase-js'],
        },
      },
    },
  },
});
