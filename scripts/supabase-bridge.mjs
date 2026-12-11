import { createClient } from '@supabase/supabase-js';

const modules = window.GaleniaModules;
const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = modules.config;
const url = SUPABASE_URL.trim();
const key = SUPABASE_PUBLISHABLE_KEY.trim();
let client = null;
let configurationError = '';

if (url || key) {
  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== 'https:') {
      throw new Error('La URL de Supabase debe usar HTTPS.');
    }
    if (!key) {
      throw new Error('Falta la clave Publishable de Supabase.');
    }
    client = createClient(url, key, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
        storageKey: 'galenia_supabase_auth_v1'
      }
    });
  } catch (error) {
    configurationError = error.message || 'La configuración de Supabase no es válida.';
  }
}

modules.supabase = Object.freeze({
  client,
  configured: !!client,
  configurationError
});
