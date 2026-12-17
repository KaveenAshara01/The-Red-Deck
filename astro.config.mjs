import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import react from '@astrojs/react';
import localUploads from './scripts/local-uploads.mjs';
export default defineConfig({ adapter: cloudflare(), integrations: [react()], vite: { plugins: [localUploads()] } });
