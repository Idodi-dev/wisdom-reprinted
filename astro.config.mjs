import { defineConfig } from 'astro/config';
import { serveSearch } from './src/lib/dev-search.ts';

export default defineConfig({
  site: 'https://idodi-dev.github.io',
  base: '/wisdom-reprinted',
  trailingSlash: 'always',
  integrations: [{
    name: 'dev-search',
    hooks: { 'astro:server:setup': ({ server }) => { server.middlewares.use(serveSearch('dist/pagefind')); } },
  }],
});
