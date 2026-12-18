import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { validateBuild } from './build-config.js'

export default defineConfig(({ mode }) => {
 const env = loadEnv(mode, process.cwd(), '')
 validateBuild(env, env.VERCEL === '1')
 return { plugins: [react()], build: { assetsInlineLimit: 0 } }
})
