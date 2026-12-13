import '../load-env.js';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;

/**
 * Single server-side Supabase client using SUPABASE_SERVICE_ROLE_KEY (secret key).
 * Never import this file from frontend src/ code or use the publishable key here.
 */
export function getSupabaseServiceClient(): SupabaseClient | null {
  if (cachedClient) return cachedClient;

  const url = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    return null;
  }

  if (serviceRoleKey.startsWith('sb_publishable_') || serviceRoleKey.startsWith('VITE_')) {
    console.error(
      '[SUPABASE CONFIG ERROR] SUPABASE_SERVICE_ROLE_KEY must be the secret key (sb_secret_ / service_role), not the publishable key.'
    );
  }

  cachedClient = createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
    },
  });

  return cachedClient;
}
