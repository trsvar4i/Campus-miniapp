// Скачивает фото меню один раз, ужимает до 480px WebP и кладёт в web/public/menu/<id>.webp.
// Дальше приложение грузит их со своего сервера: быстро и не зависит от сайтов SAFIA.
// Запуск после build-menu.mjs: node build-images.mjs   (уже скачанные пропускаются; --force — перекачать всё)
import fs from 'node:fs';
import sharp from 'sharp';

const MENU = new URL('./data/menu.json', import.meta.url);
const OUT = new URL('../web/public/menu/', import.meta.url);
const FORCE = process.argv.includes('--force');
const WIDTH = 480;

fs.mkdirSync(OUT, { recursive: true });
const menu = JSON.parse(fs.readFileSync(MENU, 'utf8'));
const items = menu.flatMap((g) => g.items);

async function fetchImage(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise((r) => setTimeout(r, 800 * attempt));
    }
  }
}

let done = 0, skipped = 0, failed = 0, bytes = 0;
async function processItem(it) {
  const src = it.imageSrc || it.image;
  if (!src) return;
  const file = new URL(`${it.id}.webp`, OUT);
  if (!FORCE && fs.existsSync(file)) {
    it.imageSrc = src; it.image = `/menu/${it.id}.webp`; skipped++; return;
  }
  try {
    const buf = await fetchImage(src);
    const out = await sharp(buf).rotate().resize({ width: WIDTH, height: WIDTH, fit: 'cover', withoutEnlargement: true }).webp({ quality: 72 }).toBuffer();
    fs.writeFileSync(file, out);
    bytes += out.length;
    it.imageSrc = src; it.image = `/menu/${it.id}.webp`; done++;
  } catch (e) {
    failed++;
    console.warn('не удалось:', it.name, '—', e.message);
  }
}

// 6 запросов параллельно — бережно к серверам SAFIA
const queue = [...items];
await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await processItem(queue.shift()); }));

// иконка категории — фото первой позиции
for (const g of menu) g.icon = g.items.find((i) => i.image)?.image ?? null;
fs.writeFileSync(MENU, JSON.stringify(menu));
console.log(`скачано ${done} (${Math.round(bytes / 1024)} КБ), уже было ${skipped}, ошибок ${failed}, без фото ${items.filter((i) => !i.image).length}`);
