import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';
import path from 'path';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { minify } from 'html-minifier-terser';
import fs from 'fs';

export default defineConfig({
    build: {
        lib: {
            entry: path.resolve(__dirname, 'src/index.ts'), // SDK入口
            name: 'MemoryMonitor',
            fileName: (format) => `memory-monitor.${format}.js`,
            formats: ['es', 'umd', 'cjs'],
        },
        outDir: 'dist',

    },
    plugins: [
        dts({
            insertTypesEntry: true,
        }),
        viteStaticCopy({
            targets: [
                { src: 'src/index.html', dest: '.' },
            ],
        }),

        {
            name: 'html-minify',
            apply: 'build',
            closeBundle: async () => {
                const htmlPath = path.resolve(__dirname, 'dist/index.html');
                if (fs.existsSync(htmlPath)) {
                    const content = fs.readFileSync(htmlPath, 'utf-8');
                    const minified = await minify(content, {
                        collapseWhitespace: true,
                        removeComments: true,
                        minifyCSS: true,
                        minifyJS: true,
                        removeAttributeQuotes: false,
                    });
                    fs.writeFileSync(htmlPath, minified, 'utf-8');
                }
            },
        },
    ],
});
