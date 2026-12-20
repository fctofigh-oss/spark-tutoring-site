// Builds the static site into ./public:
//   src/pages/*.html  + src/partials  ->  public/*.html
//   src/js/*.js (bundled with three.js) -> public/js
//   src/css/styles.css                  -> public/css
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import * as esbuild from 'esbuild';

const root = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const src = path.join(root, 'src');
const out = path.join(root, 'public');
const SITE = 'https://sparktutoring.org';

const JSONLD = `<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'EducationalOrganization',
  name: 'Spark Tutoring',
  url: 'https://sparktutoring.org/',
  logo: 'https://sparktutoring.org/assets/spark-logo-color.png',
  description: 'Free one-on-one K–10 STEM+ tutoring (math, science, technology, engineering, English & languages) from student volunteers, every Saturday 1–5 PM at the Central Branch Library in Columbia, MD.',
  isAccessibleForFree: true,
  email: 'mailto:Fctofigh@gmail.com',
  address: { '@type': 'PostalAddress', streetAddress: '10375 Little Patuxent Pkwy', addressLocality: 'Columbia', addressRegion: 'MD', postalCode: '21044', addressCountry: 'US' },
  openingHoursSpecification: { '@type': 'OpeningHoursSpecification', dayOfWeek: 'https://schema.org/Saturday', opens: '13:00', closes: '17:00' },
}).replace(/</g, '\\u003c')}</script>`;
const FIREBASE_VER = '13.5.1'; // keep in step with the version in src/js
const NAV = [
  ['home', '/', 'About'],
  ['team', '/team', 'Team'],
  ['photos', '/photos', 'Photos'],
  ['donate', '/donate', 'Donate'],
  ['contact', '/contact', 'Contact'],
];

const read = (p) => fs.readFileSync(p, 'utf8');
const hash = (s) => createHash('sha1').update(s).digest('hex').slice(0, 8);

async function bundle() {
  fs.rmSync(path.join(out, 'js'), { recursive: true, force: true }); // drop stale chunks
  const entries = fs.readdirSync(path.join(src, 'js')).filter((f) => f.endsWith('.js') && !f.startsWith('_'));
  const res = await esbuild.build({
    entryPoints: entries.map((f) => path.join(src, 'js', f)),
    outdir: path.join(out, 'js'),
    bundle: true, minify: true, format: 'esm', target: 'es2022', splitting: true,
    external: ['https://*'],
    chunkNames: 'chunks/[name]-[hash]', metafile: true, logLevel: 'warning', legalComments: 'none',
  });
  await esbuild.build({
    entryPoints: [path.join(src, 'css', 'styles.css')], outdir: path.join(out, 'css'),
    bundle: true, minify: true, logLevel: 'warning', external: ['/assets/*', '/fonts/*'],
  });
  return res;
}

function renderPages(version) {
  const partial = (n) => read(path.join(src, 'partials', `${n}.html`));
  const header = partial('header');
  const footer = partial('footer');
  const pages = fs.readdirSync(path.join(src, 'pages')).filter((f) => f.endsWith('.html'));
  for (const file of pages) {
    const raw = read(path.join(src, 'pages', file));
    const m = raw.match(/^<!--\s*(\{[\s\S]*?\})\s*-->\s*/);
    if (!m) throw new Error(`${file}: missing front matter`);
    const meta = JSON.parse(m[1]);
    const body = raw.slice(m[0].length);
    const name = file.replace(/\.html$/, '');
    const urlPath = name === 'index' ? '/' : name === '404' ? null : `/${name}`;
    const title = meta.title ? `${meta.title} · Spark Tutoring` : 'Spark Tutoring · Free K–10 STEM+ tutoring in Columbia, MD';
    const nav = NAV.map(([key, href, label]) =>
      `<a href="${href}"${meta.nav === key ? ' aria-current="page"' : ''}>${label}</a>`).join('');
    const pageScripts = ['main', ...(meta.scripts || [])];
    const scripts = pageScripts
      .map((s) => `<script type="module" src="/js/${s}.js?v=${version}"></script>`).join('');
    const preloads = pageScripts
      .map((s) => `<link rel="modulepreload" href="/js/${s}.js?v=${version}">`).join('\n');
    const usesFirebase = (meta.scripts || []).some((s) => ['account', 'book', 'manage', 'team', 'photos', 'sat', 'apply'].includes(s));
    const preconnects = usesFirebase
      ? '<link rel="preconnect" href="https://www.gstatic.com" crossorigin>\n<link rel="preconnect" href="https://firestore.googleapis.com" crossorigin>'
        // pages that can't show their content without Firebase start fetching it with the page itself
        + ((meta.scripts || []).some((s) => ['account', 'book', 'manage'].includes(s))
          ? ['app', 'auth', 'firestore'].map((m) => `\n<link rel="modulepreload" href="https://www.gstatic.com/firebasejs/${FIREBASE_VER}/firebase-${m}.js">`).join('') : '')
      : '';
    const specRules = `<script type="speculationrules">{"prerender":[{"where":{"and":[{"href_matches":"/*"},{"not":{"href_matches":["/api/*","/booking*","/account*","/unsubscribe*"]}},{"not":{"selector_matches":"[target=_blank]"}}]},"eagerness":"moderate"}],"prefetch":[{"where":{"href_matches":"/account*"},"eagerness":"moderate"}]}</script>`;
    const html = `<!doctype html>
<html lang="en" class="no-js">
<head>
<meta charset="utf-8">
<script>(function(d){var c=d.documentElement.classList;c.remove('no-js');try{var u=JSON.parse(localStorage.getItem('spark_portal_user')||'null');if(u&&u.email&&!u.preview&&location.hash!=='#signout'){c.add('signed-in');if(/^\\/account(\\.html)?\\/?$/.test(location.pathname))c.add('dash-loading')}}catch(e){}var rm=false;try{var p=JSON.parse(localStorage.getItem('spark_a11y_prefs')||'null');if(p){if(p.textSize==='lg')c.add('a11y-text-lg');if(p.textSize==='xl')c.add('a11y-text-xl');if(p.reduceMotion){c.add('a11y-reduce-motion');rm=true;}if(p.highContrast)c.add('a11y-high-contrast');if(p.readingSpacing)c.add('a11y-reading-spacing');if(p.underlineLinks)c.add('a11y-underline-links');}}catch(e){}try{var m=matchMedia,n=navigator.connection;if(!rm&&!m('(prefers-reduced-motion: reduce)').matches&&!(n&&n.saveData)&&window.WebGL2RenderingContext){c.add('sky-3d');setTimeout(function(){if(!c.contains('has-webgl'))c.remove('sky-3d')},5000)}}catch(e){}})(document)</script>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${meta.description}">
<meta name="theme-color" content="#071538">
${meta.noindex ? '<meta name="robots" content="noindex, nofollow">' : ''}
${urlPath ? `<link rel="canonical" href="${SITE}${urlPath}">` : ''}
<meta property="og:type" content="website">
<meta property="og:site_name" content="Spark Tutoring">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${meta.description}">
<meta property="og:image" content="${SITE}/assets/og-image.png">
${urlPath ? `<meta property="og:url" content="${SITE}${urlPath}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/svg+xml" href="/assets/favicon.svg">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<link rel="preload" href="/fonts/bricolage.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/figtree.woff2" as="font" type="font/woff2" crossorigin>
${preconnects}
<link rel="stylesheet" href="/css/styles.css?v=${version}">
${preloads}
${meta.head || ''}
${urlPath === '/' ? JSONLD : ''}
${scripts}
${specRules}
</head>
<body class="page-${name}"${meta.sky ? ` data-sky-mode="${meta.sky}"` : ''}>
<a class="skip-link" href="#main">Skip to content</a>
${header.replace('{{nav}}', nav)}
<main id="main">
${body}
</main>
${meta.footer === false ? '' : footer.replace('{{year}}', String(new Date().getFullYear()))}
</body>
</html>
`;
    fs.writeFileSync(path.join(out, `${name}.html`), html.replace(/\n{3,}/g, '\n'));
  }
  return pages.length;
}

async function buildAll() {
  const t = Date.now();
  await bundle();
  const version = hash(read(path.join(out, 'css', 'styles.css')) + fs.readdirSync(path.join(out, 'js')).map((f) => {
    const p = path.join(out, 'js', f);
    return fs.statSync(p).isFile() ? read(p) : '';
  }).join(''));
  const n = renderPages(version);
  console.log(`[build] ${n} pages in ${Date.now() - t} ms`);
}

await buildAll();

if (process.argv.includes('--watch')) {
  let timer;
  fs.watch(src, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => buildAll().catch((e) => console.error('[build] failed:', e.message)), 120);
  });
  console.log('[build] watching src/ for changes');
}
