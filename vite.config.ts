import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * @imgly/background-removal fetches & caches the CPU ONNX WASM at runtime via
 * ort.env.wasm.wasmPaths, so the statically emitted 24 MB WebGPU .jsep.wasm
 * asset from onnxruntime-web is unused dead weight inside the Android APK.
 */
function stripUnusedOrtJsepWasm(): Plugin {
  return {
    name: 'strip-unused-ort-jsep-wasm',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const fileName of Object.keys(bundle)) {
        if (/ort-wasm-simd-threaded\.jsep.*\.wasm$/.test(fileName)) {
          delete bundle[fileName];
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), stripUnusedOrtJsepWasm()],
  optimizeDeps: {
    exclude: ['@imgly/background-removal', 'onnxruntime-web'],
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 600,
  },
});
