import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/yizhaochengshi/',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['fallback.html', 'models/*.glb', 'audio/*.ogg'],
      manifest: {
        id: '/yizhaochengshi/',
        name: '一凿成狮·曲阳石雕数字工坊',
        short_name: '一凿成狮',
        description: '把一块汉白玉粗坯雕成曲阳小石狮。',
        lang: 'zh-CN',
        start_url: '/yizhaochengshi/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#1b1815',
        theme_color: '#1b1815',
      },
      workbox: {
        cacheId: 'yizaocengshi-v1',
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{html,js,css,glb,ogg,json}'],
        navigateFallback: '/yizhaochengshi/index.html',
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
  },
});
