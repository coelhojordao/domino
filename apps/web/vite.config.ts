import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Depois do build: preenche contato/responsável/endereço nas páginas estáticas
 * e gera robots.txt, sitemap.xml e ads.txt (exigido pelo AdSense).
 */
function sitePages(env: Record<string, string>): Plugin {
  const site = (env.VITE_SITE_URL || 'https://dominobrasil.online').replace(/\/$/, '');
  const email = env.VITE_CONTACT_EMAIL || '[defina VITE_CONTACT_EMAIL]';
  const owner = env.VITE_OWNER_NAME || 'Jordão';
  const client = env.VITE_ADSENSE_CLIENT || 'ca-pub-2378451179644882';
  const updated = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  let outDir = 'dist';
  return {
    name: 'site-pages',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir; },
    writeBundle() {
      for (const f of readdirSync(outDir).filter((f) => f.endsWith('.html'))) {
        const p = join(outDir, f);
        let html = readFileSync(p, 'utf8')
          .replaceAll('__CONTACT_EMAIL__', email)
          .replaceAll('__OWNER__', owner)
          .replaceAll('__UPDATED__', updated);
        // sem endereço definido, tira as tags que dependem dele
        html = site ? html.replaceAll('__SITE_URL__', site) : html.replace(/^.*__SITE_URL__.*\n/gm, '');
        writeFileSync(p, html);
      }
      const pages = ['', 'regras.html', 'estrategias.html', 'variacoes.html', 'historia.html', 'privacidade.html', 'termos.html'];
      writeFileSync(join(outDir, 'robots.txt'), `User-agent: *\nAllow: /\n${site ? `Sitemap: ${site}/sitemap.xml\n` : ''}`);
      if (site) {
        writeFileSync(join(outDir, 'sitemap.xml'),
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
            pages.map((p) => `  <url><loc>${site}/${p}</loc></url>`).join('\n')}\n</urlset>\n`);
      }
      if (client) {
        writeFileSync(join(outDir, 'ads.txt'), `google.com, ${client.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`);
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return { base: './', plugins: [react(), sitePages(env)] };
});
