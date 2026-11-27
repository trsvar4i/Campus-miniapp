// Scrape SAFIA catalog: categories + products (name, description, price, image)
import fs from 'node:fs';
const BASE = 'https://safiabakery.uz/ru/catalog';
const UA = { 'User-Agent': 'Mozilla/5.0' };
const get = async (u) => (await fetch(u, { headers: UA })).text();
const unesc = (h) => h.replace(/\\"/g, '"');

const html = await get(BASE);
const cats = [];
const seen = new Set();
for (const m of html.matchAll(/href="\/ru\/catalog\?category=([0-9a-f-]{36})"><div[^>]*><img alt="([^"]+)"[^>]*?(pc-[0-9a-f-]+\.(?:jpg|png|webp))/g)) {
  if (seen.has(m[1])) continue;
  seen.add(m[1]);
  cats.push({ id: m[1], name: m[2].replace(/&quot;/g, '"').replace(/&amp;/g, '&'), icon: `https://web.safiadelivery.com/api/image/${m[3]}`, items: [] });
}
const re = /\{"id":"([0-9a-f-]{36})","name":"((?:[^"\\]|\\.)*)","description":"((?:[^"\\]|\\.)*)","price":"([\d.]+)","image":"([^"]*)"/g;
const clean = (s) => s.replace(/\\\\r/g, '').replace(/\\\\n/g, '\n').replace(/\\r/g, '').replace(/\\n/g, '\n').replace(/\\u0026/g, '&').replace(/\n{2,}/g, '\n').trim();
for (const c of cats) {
  for (let p = 1; p < 30; p++) {
    const page = unesc(await get(`${BASE}?category=${c.id}${p > 1 ? `&page=${p}` : ''}`));
    let added = 0;
    for (const m of page.matchAll(re)) {
      if (c.items.find(i => i.id === m[1])) continue;
      c.items.push({ id: m[1], name: clean(m[2]), description: clean(m[3]), price: Math.round(parseFloat(m[4])), image: m[5] });
      added++;
    }
    if (!added || !page.includes(`page=${p + 1}`)) break;
  }
  console.log(c.name, c.items.length);
}
// Склеиваем одноимённые категории и убираем дубли товаров
const merged = new Map(); const seenIds = new Set();
for (const c of cats) {
  const k = c.name.trim();
  if (!merged.has(k)) merged.set(k, { id: c.id, name: k, icon: c.icon, items: [] });
  for (const i of c.items) if (!seenIds.has(i.id)) { seenIds.add(i.id); merged.get(k).items.push(i); }
}
const out = [...merged.values()].filter((c) => c.items.length);
fs.writeFileSync(process.argv[2] || new URL('./data/bakery-menu.json', import.meta.url), JSON.stringify(out));
console.log('categories:', out.length, 'items:', seenIds.size);
