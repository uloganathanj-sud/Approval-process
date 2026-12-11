import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

/** Apps Script build: swap the Firebase Drive helper for the Apps Script one. */
function gasModules(): Plugin {
  const target = path.resolve(rootDir, 'src/lib/googleDrive.ts');
  return {
    name: 'gas-modules',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!source.includes('googleDrive')) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (resolved && path.normalize(resolved.id) === target) {
        return path.resolve(rootDir, 'src/lib/googleDrive.gas.ts');
      }
      return null;
    },
  };
}

export default defineConfig(({ mode }) => {
  const isGas = mode === 'gas';
  return {
    define: {
      'import.meta.env.VITE_TARGET': JSON.stringify(isGas ? 'gas' : 'web'),
    },
    plugins: [
      react(),
      tailwindcss(),
      ...(isGas
        ? [gasModules(), viteSingleFile({ removeViteModuleLoader: true })]
        : [
            // Copies src/assets into dist/ so root-relative URLs like
            // "/src/assets/images/..." still resolve in production builds. Do not remove.
            {
              name: 'copy-unbundled-src-assets',
              apply: 'build' as const,
              closeBundle(error?: Error): void {
                if (error) return;
                const distDir = path.resolve(rootDir, 'dist');
                const srcAssets = path.resolve(rootDir, 'src/assets');
                const distAssets = path.resolve(distDir, 'src/assets');
                if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
                  fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
                }
              },
            },
          ]),
    ],
    build: isGas
      ? { outDir: 'dist-gas', emptyOutDir: true, assetsInlineLimit: 100_000_000 }
      : undefined,
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
