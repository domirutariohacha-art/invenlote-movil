// Datos públicos del proyecto de Supabase de InvenLote (tienda-pos).
// La publishable key puede ir en la app: la seguridad la ponen las reglas (RLS) de cada tabla.
// La secret key NUNCA va aquí.
export const config = {
  SUPABASE_URL: 'https://zrrvbujfgwkmnexwfgxh.supabase.co',
  SUPABASE_KEY: 'sb_publishable_Cs_StaLjUs6WzB4ywsQFgw_aVAC4P9G',
  // «Entrar con Google»: el ID de la credencial web del proyecto InvenLote en Google Cloud (es público, no es secreto).
  GOOGLE_WEB_CLIENT_ID: '198461391566-l4csfrij3fshmanmt6798o60mchjl3n3.apps.googleusercontent.com',
} as const;
