import { journal } from './seo/journal.mjs'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { validateBuild } from './build-config.js'

export default defineConfig(({ mode }) => {
 const env = loadEnv(mode, process.cwd(), '')
 const stage = validateBuild(env, env.VERCEL === '1')
 return { define: {'import.meta.env.RELAY_UNAVAILABLE': JSON.stringify(stage === 'accounts-only')}, plugins: [react(),journal()], build: { assetsInlineLimit: 0 } }
})
