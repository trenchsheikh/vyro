// Reject incomplete configurations and non-public keys before Vite can emit them.
export function validateBuild(env, hosted) {
 const url = env.VITE_SUPABASE_URL
 const key = env.VITE_SUPABASE_PUBLISHABLE_KEY
 const allowed = new Set(['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'VITE_TURNSTILE_SITE_KEY', 'VITE_ALLOW_SIGNUP', 'VITE_PREMIUM_PRICE'])
 for (const name of Object.keys(env)) {
   if (name.startsWith('VITE_') && !name.startsWith('VITE_VERCEL_') && !allowed.has(name)) throw Error('Unrecognised public environment variable. Check VITE_ names.')
 }
 if (env.VITE_ALLOW_SIGNUP === 'true' && (!url || !env.VITE_TURNSTILE_SITE_KEY)) throw Error('Configure account services and CAPTCHA before signup.')
 if (!key && !url) return 'preview'
 if (!key || !url) throw Error('Set both Supabase public settings together.')
 if (!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) throw Error('Use the Supabase publishable key. Never put secrets in VITE_ variables.')
 if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url) &&
    (hosted || !/^http:\/\/127\.0\.0\.1:\d+$/.test(url))) throw Error('Invalid Supabase project URL.')
 if (hosted && Boolean(env.TURN_KEY_ID) !== Boolean(env.TURN_KEY_API_TOKEN)) throw Error('Configure both TURN credentials together.')
 if (hosted && !env.TURN_KEY_ID) return 'accounts-only'
 return 'backend'
}
