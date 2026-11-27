// Собирает data/menu.json из снимка safiadelivery.com (data/delivery-menu.txt):
// цены и фото — с доставки (обычные цены, без акций), описания — с safiabakery.uz (data/bakery-menu.json) по названию.
// Категории сгруппированы как в Яндекс Еде; исходная категория сайта остаётся подзаголовком (sub).
import fs from 'node:fs';
import crypto from 'node:crypto';

const dir = new URL('./data/', import.meta.url);
const GROUPS = [
  // порядок для залога «посидеть с ноутбуком»: сначала то, что берут к кофе, торты — ближе к концу
  ['drinks', 'Напитки', ['Кофе', 'Холодные напитки', 'Чаи']],
  ['pastry', 'Пирожные', ['Пирожные', 'Чизкейки', 'Мини пирожные', 'Пирожные Картошка', 'Штучные эклеры', 'Тарталетки']],
  ['bakery', 'Пекарня', ['Слоенная выпечка', 'Сытная выпечка', 'Сладкая выпечка', 'Кексы', 'Хлеба Австрии', 'Полуфабрикаты']],
  ['grab', 'Grab&Go', ['Grab&Go']],
  ['pies', 'Пироги', ['Пироги кусочками', 'Пироги']],
  ['sweets', 'Вкусняшки', ['Вкусняшки', 'Имбирные пряники', 'Макаронсы']],
  ['sets', 'Сеты Safia', ['Печенье', 'Эклеры в упаковке']],
  ['pp', 'ПП продукция', ['ПП продукция']],
  ['cakes', 'Торты', ['Круглые торты', 'Прямоугольные торты', 'Мини торты', 'Рулеты', 'Новый год 2027']],
  ['candles', 'Свечки', ['Свечки']],
];

const norm = (s) => s.toLowerCase().replace(/ё/g, 'е').replace(/[^а-яa-z0-9]/g, '');
const tidy = (s) => s.replace(/\.$/, '').replace(/^ЧАЙ ЗЕЛЁНЫЙ С ЛИМОНОМ$/, 'Чай зелёный с лимоном').trim();

// Описания (и id для совместимости со старыми бронями) — из каталога safiabakery.uz
const bakery = new Map();
for (const c of JSON.parse(fs.readFileSync(new URL('bakery-menu.json', dir), 'utf8')))
  for (const i of c.items) if (!bakery.has(norm(i.name))) bakery.set(norm(i.name), i);

// Расширения картинок доставки (по умолчанию .jpg)
const EXT = new Map(fs.readFileSync(new URL('delivery-image-ext.txt', dir), 'utf8').split(/\s+/).filter((t) => /^[0-9a-f]{8}\./.test(t)).map((t) => t.split('.')));

// Снимок доставки
const src = new Map();
let cur = null;
for (const line of fs.readFileSync(new URL('delivery-menu.txt', dir), 'utf8').split(/\r?\n/)) {
  if (line === '##') { cur = null; continue; }
  if (!line || line.startsWith('# ')) continue;
  if (!cur) { cur = line.trim(); src.set(cur, []); continue; }
  const [name, price, imgId] = line.split('|');
  src.get(cur).push({ name: tidy(name), price: Number(price), imgId });
}

const used = new Set();
const unmapped = [...src.keys()].filter((k) => !GROUPS.some((g) => g[2].includes(k)));
const out = GROUPS.map(([id, name, subs]) => {
  const items = [];
  for (const sub of subs) {
    for (const it of src.get(sub) ?? []) {
      const b = bakery.get(norm(it.name));
      const itemId = b?.id ?? crypto.createHash('md5').update(it.name).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*/, '$1-$2-$3-$4-$5');
      if (used.has(itemId)) continue; // дубли между категориями сайта
      used.add(itemId);
      items.push({
        id: itemId,
        name: it.name,
        description: b?.description ?? '',
        price: it.price,
        // фото с safiabakery.uz лёгкие (идут через их оптимизатор), с доставки — до 450 КБ, поэтому они запасные
        image: b?.image || (it.imgId ? `https://cc.safiadelivery.com/api/image/${it.imgId}_small.${EXT.get(it.imgId.slice(0, 8)) ?? 'jpg'}` : ''),
        sub,
      });
    }
  }
  return { id, name, icon: items.find((i) => i.image)?.image ?? null, items };
}).filter((g) => g.items.length);

fs.writeFileSync(new URL('menu.json', dir), JSON.stringify(out));
console.log(out.map((g) => `${g.name}: ${g.items.length}`).join('\n'));
console.log('всего:', out.reduce((n, g) => n + g.items.length, 0), '| не вошли категории:', unmapped.join(', ') || '—');
