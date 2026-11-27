// Кампусы SAFIA при частных университетах и лицеях Ташкента.
// Адреса и координаты — ориентировочные (для пилота), уточняются при запуске точки.

const ZONE_PRESETS = {
  quiet: { name: 'Тихая зона', desc: 'Без разговоров и звонков', icon: '🤫' },
  cowork: { name: 'Коворкинг', desc: 'Общие столы для работы', icon: '💻' },
  window: { name: 'У окна', desc: 'Барная стойка с видом', icon: '🪟' },
  group: { name: 'Групповые столы', desc: 'Для проектов на 4 человека', icon: '👥' },
  pods: { name: 'Капсулы', desc: 'Закрытые места для созвонов', icon: '🎧' },
};

const FEATURES = {
  power: 'Розетка 220V',
  usbc: 'USB-C 65W',
  usba: 'USB-A',
  hdmi: 'Монитор + HDMI',
  lamp: 'Настольная лампа',
  ethernet: 'Ethernet',
};

// Генерирует места зоны: rows x cols, у каждого места свой набор входов.
function zone(key, prefix, rows, cols, features, extra = {}) {
  const seats = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      seats.push({
        id: `${prefix}${r * cols + c + 1}`,
        row: r,
        col: c,
        features: typeof features === 'function' ? features(r, c) : features,
      });
    }
  }
  return { key, ...ZONE_PRESETS[key], cols, seats, ...extra };
}

const base = ['power', 'usbc', 'usba'];

export const CAMPUSES = [
  {
    id: 'wiut',
    name: 'Westminster',
    fullName: 'Westminster International University in Tashkent',
    kind: 'Университет',
    address: 'ул. Истикбол, 12, Мирабадский район',
    lat: 41.3006, lng: 69.2764,
    hours: '08:00 – 23:00',
    color: ['#1f2a44', '#3b4a78'],
    zones: [
      zone('quiet', 'Q', 3, 6, (r) => (r === 0 ? [...base, 'lamp'] : base)),
      zone('cowork', 'C', 2, 6, [...base, 'ethernet']),
      zone('window', 'W', 1, 8, ['power', 'usbc']),
      zone('pods', 'P', 1, 4, [...base, 'hdmi', 'lamp']),
    ],
  },
  {
    id: 'inha',
    name: 'Inha',
    fullName: 'Inha University in Tashkent',
    kind: 'Университет',
    address: 'ул. Зиёлилар, 9, Мирзо-Улугбекский район',
    lat: 41.3386, lng: 69.3345,
    hours: '08:00 – 23:00',
    color: ['#0b3d91', '#2f6fd6'],
    zones: [
      zone('cowork', 'C', 3, 6, [...base, 'ethernet']),
      zone('quiet', 'Q', 2, 6, [...base, 'lamp']),
      zone('group', 'G', 2, 4, (r, c) => (c % 2 ? base : [...base, 'hdmi'])),
      zone('pods', 'P', 1, 4, [...base, 'hdmi']),
    ],
  },
  {
    id: 'interhouse',
    name: 'Interhouse',
    fullName: 'International School Interhouse',
    kind: 'Лицей',
    address: 'Мирабадский район',
    lat: 41.2925, lng: 69.2712,
    hours: '08:00 – 21:00',
    color: ['#7a1f2b', '#c0392b'],
    zones: [
      zone('quiet', 'Q', 3, 5, [...base, 'lamp']),
      zone('group', 'G', 2, 4, base),
      zone('window', 'W', 1, 6, ['power', 'usbc']),
    ],
  },
  {
    id: 'webster',
    name: 'Webster',
    fullName: 'Webster University in Tashkent',
    kind: 'Университет',
    address: 'Шайхантахурский район',
    lat: 41.3218, lng: 69.2486,
    hours: '08:00 – 23:00',
    color: ['#1d3c6e', '#d4a017'],
    zones: [
      zone('cowork', 'C', 3, 6, base),
      zone('quiet', 'Q', 2, 5, [...base, 'lamp']),
      zone('pods', 'P', 1, 3, [...base, 'hdmi']),
    ],
  },
  {
    id: 'team',
    name: 'TEAM University',
    fullName: 'TEAM University Tashkent',
    kind: 'Университет',
    address: 'Яккасарайский район',
    lat: 41.2867, lng: 69.2559,
    hours: '08:00 – 22:00',
    color: ['#0f5132', '#20c997'],
    zones: [
      zone('cowork', 'C', 2, 6, base),
      zone('group', 'G', 2, 4, [...base, 'hdmi']),
      zone('window', 'W', 1, 6, ['power', 'usbc']),
    ],
  },
  {
    id: 'akfa',
    name: 'Akfa University',
    fullName: 'Akfa University',
    kind: 'Университет',
    address: 'Юнусабадский район',
    lat: 41.3646, lng: 69.2869,
    hours: '08:00 – 22:00',
    color: ['#7b2cbf', '#c77dff'],
    zones: [
      zone('quiet', 'Q', 2, 6, [...base, 'lamp']),
      zone('cowork', 'C', 2, 6, [...base, 'ethernet']),
      zone('pods', 'P', 1, 4, [...base, 'hdmi']),
    ],
  },
  {
    id: 'millat',
    name: 'Millat Umidi',
    fullName: 'Millat Umidi University',
    kind: 'Университет',
    address: 'Мирзо-Улугбекский район',
    lat: 41.3302, lng: 69.3103,
    hours: '08:00 – 22:00',
    color: ['#003049', '#f77f00'],
    zones: [
      zone('cowork', 'C', 3, 5, base),
      zone('group', 'G', 2, 4, base),
      zone('window', 'W', 1, 6, ['power', 'usbc']),
    ],
  },
  {
    id: 'amity',
    name: 'Amity',
    fullName: 'Amity University Tashkent',
    kind: 'Университет',
    address: 'Шайхантахурский район',
    lat: 41.3258, lng: 69.2574,
    hours: '08:00 – 22:00',
    color: ['#14213d', '#fca311'],
    zones: [
      zone('quiet', 'Q', 2, 5, [...base, 'lamp']),
      zone('cowork', 'C', 2, 6, base),
    ],
  },
  {
    id: 'mdis',
    name: 'MDIS Tashkent',
    fullName: 'Management Development Institute of Singapore in Tashkent',
    kind: 'Университет',
    address: 'Мирабадский район',
    lat: 41.2969, lng: 69.2853,
    hours: '08:00 – 22:00',
    color: ['#8d0801', '#e5383b'],
    zones: [
      zone('cowork', 'C', 2, 6, base),
      zone('quiet', 'Q', 2, 4, [...base, 'lamp']),
      zone('pods', 'P', 1, 3, [...base, 'hdmi']),
    ],
  },
  {
    id: 'cau',
    name: 'Central Asian University',
    fullName: 'Central Asian University',
    kind: 'Университет',
    address: 'Мирзо-Улугбекский район',
    lat: 41.3409, lng: 69.3472,
    hours: '08:00 – 22:00',
    color: ['#023e8a', '#48cae4'],
    zones: [
      zone('cowork', 'C', 2, 6, [...base, 'ethernet']),
      zone('group', 'G', 2, 4, [...base, 'hdmi']),
      zone('window', 'W', 1, 6, ['power', 'usbc']),
    ],
  },
  {
    id: 'bst',
    name: 'British School',
    fullName: 'The British School of Tashkent',
    kind: 'Лицей',
    address: 'Мирабадский район',
    lat: 41.2894, lng: 69.2801,
    hours: '08:00 – 21:00',
    color: ['#012169', '#c8102e'],
    zones: [
      zone('quiet', 'Q', 2, 5, [...base, 'lamp']),
      zone('group', 'G', 2, 4, base),
    ],
  },
];

export { FEATURES };

export function findSeat(campusId, seatId) {
  const campus = CAMPUSES.find((c) => c.id === campusId);
  if (!campus) return null;
  for (const z of campus.zones) {
    const seat = z.seats.find((s) => s.id === seatId);
    if (seat) return { campus, zone: z, seat };
  }
  return null;
}

export const totalSeats = (campus) => campus.zones.reduce((n, z) => n + z.seats.length, 0);
