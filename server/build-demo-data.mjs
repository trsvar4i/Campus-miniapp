// Данные для статического демо (GitHub Pages, без сервера): кампусы со схемами мест и меню — в web/public/demo/.
// Запускается автоматически перед `npm run build:demo` в web/.
import fs from 'node:fs';
import { CAMPUSES, FEATURES } from './src/campuses.js';

const out = new URL('../web/public/demo/', import.meta.url);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(new URL('campuses.json', out), JSON.stringify({ campuses: CAMPUSES, features: FEATURES }));
fs.copyFileSync(new URL('./data/menu.json', import.meta.url), new URL('menu.json', out));
console.log(`demo data: ${CAMPUSES.length} кампусов, меню скопировано`);
