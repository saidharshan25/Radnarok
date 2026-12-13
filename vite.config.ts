import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { isValidUpiId } from './src/lib/upi';

function verifyVercelConfigPlugin() {
  return {
    name: 'verify-vercel-config',
    configResolved(config: { command: string }) {
      if (config.command !== 'build') return;
      const apiUrl = (process.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');
      const strictEnv =
        process.env.VERCEL === '1' || process.env.STRICT_DEPLOY_CHECK === '1';
      const strictDeploy = strictEnv || Boolean(apiUrl);

      const errors: string[] = [];

      const vercelPath = path.resolve(process.cwd(), 'vercel.json');
      if (fs.existsSync(vercelPath)) {
        const raw = fs.readFileSync(vercelPath, 'utf8');
        if (raw.includes('RENDER_URL')) {
          const msg =
            '[DEPLOY CONFIG ERROR] vercel.json still contains placeholder RENDER_URL. Replace every RENDER_URL in vercel.json (rewrites and CSP connect-src) with your Render service domain before deploying.';
          if (strictDeploy) {
            errors.push(msg);
          } else {
            console.error(`\n${msg}\n`);
          }
        }

        if (apiUrl) {
          let origin: string;
          try {
            origin = new URL(apiUrl).origin;
          } catch {
            throw new Error(`[DEPLOY CONFIG ERROR] Invalid VITE_API_URL: "${apiUrl}"`);
          }
          if (!raw.includes(origin)) {
            errors.push(
              `[DEPLOY CONFIG ERROR] vercel.json CSP connect-src does not allow VITE_API_URL origin "${origin}".`
            );
          }
        }
      }

      const eventConfigPath = path.resolve(process.cwd(), 'src', 'config', 'event.ts');
      const eventRaw = fs.existsSync(eventConfigPath)
        ? fs.readFileSync(eventConfigPath, 'utf8')
        : '';
      const upiMatch = eventRaw.match(/export\s+const\s+UPI_ID\s*=\s*['"]([^'"]*)['"]/);
      const extractedUpiId = upiMatch?.[1] ?? '';
      const upiIdToCheck =
        process.env.UPI_ID !== undefined ? process.env.UPI_ID : extractedUpiId;

      if (!isValidUpiId(upiIdToCheck)) {
        const msg = `[DEPLOY CONFIG ERROR] UPI_ID is invalid or still placeholder ("${upiIdToCheck}"). Set UPI_ID to a valid name@handle UPI VPA before deploying.`;
        if (strictEnv) {
          errors.push(msg);
        } else {
          console.error(`\n${msg}\n`);
        }
      }

      if (errors.length > 0) {
        throw new Error(errors.join('\n'));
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
