import type { CategoryDef, CategoryId } from './types.ts';

export function normalizeVietnamese(text: string): string {
  return text
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const CATEGORIES: readonly CategoryDef[] = [
  {
    id: 'food',
    name: 'Ăn uống',
    shortName: 'Ăn uống',
    icon: '🍜',
    color: '#f97316',
    keywords: [
      'com tam', 'com trua', 'com toi', 'com binh dan', 'com van phong',
      'bun bo', 'bun rieu', 'bun cha', 'bun dau', 'bun thit nuong',
      'hu tieu', 'banh mi', 'banh canh', 'banh cuon', 'banh xeo',
      'xoi', 'chao', 'pho', 'mi quang', 'mi cay', 'mi goi', 'mien',
      'an sang', 'an trua', 'an toi', 'an vat', 'an dem', 'an nhau',
      'nhau', 'lau', 'nuong', 'buffet', 'sushi', 'pizza', 'burger', 'ga ran',
      'kfc', 'lotteria', 'jollibee', 'hai san', 'oc', 'che', 'kem',
      'trai cay', 'hoa qua', 'thit', 'ca', 'rau', 'trung', 'gao',
      'di cho', 'tap hoa', 'bua trua', 'bua sang', 'bua toi',
      'com', 'bun', 'mi', 'tra', 'an', 'do an', 'shopeefood', 'grabfood', 'befood',
      'food', 'lunch', 'dinner', 'breakfast',
    ],
  },
  {
    id: 'cafe',
    name: 'Cà phê & Đồ uống',
    shortName: 'Cà phê',
    icon: '☕',
    color: '#b45309',
    keywords: [
      'ca phe', 'cafe', 'coffee', 'highlands', 'phuc long', 'starbucks',
      'the coffee house', 'katinat', 'cong caphe', 'trung nguyen', 'phe la',
      'tra sua', 'tra dao', 'tra chanh', 'tra tac', 'tra vai', 'tra xanh',
      'bac xiu', 'espresso', 'latte', 'americano', 'cappuccino', 'matcha',
      'sinh to', 'nuoc ep', 'nuoc mia', 'sting', 'pepsi', 'coca', 'nuoc ngot',
      'nuoc suoi', 'bia', 'ruou', 'cocktail', 'do uong', 'nuoc uong',
      'cf', 'ts', 'caphe', 'drink',
    ],
  },
  {
    id: 'transport',
    name: 'Đi lại & Xăng xe',
    shortName: 'Đi lại',
    icon: '⛽',
    color: '#2563eb',
    keywords: [
      'do xang', 'xang xe', 'xang', 'dau xe', 'nhot', 'thay nhot',
      'gui xe', 'giu xe', 've xe', 'xe buyt', 'xe bus', 'bus', 'metro',
      'grab', 'grabcar', 'grabbike', 'xanh sm', 'xanhsm', 'be', 'becar', 'bebike', 'taxi', 'mai linh', 'vinasun',
      'sua xe', 'va xe', 'bom xe', 'rua xe', 'bao duong', 'phu tung',
      've tau', 've may bay', 'may bay', 'tau hoa', 'limousine',
      'qua phat', 'cau duong', 'etc', 'epass', 'vetc', 'tram thu phi',
      'ship', 'giao hang', 'di lai', 'xe om', 'di chuyen', 'parking', 'uber', 'fuel', 'gas',
    ],
  },
  {
    id: 'shopping',
    name: 'Mua sắm',
    shortName: 'Mua sắm',
    icon: '🛍️',
    color: '#db2777',
    keywords: [
      'sieu thi', 'bach hoa xanh', 'bhx', 'winmart', 'coopmart', 'lotte',
      'aeon', 'go', 'bigc', 'circle k', 'ministop', 'gs25', 'familymart', '7eleven',
      'shopee', 'lazada', 'tiki', 'tiktok shop', 'tiktok',
      'quan ao', 'ao', 'quan', 'vay', 'giay', 'dep', 'tui xach', 'balo',
      'my pham', 'son', 'kem chong nang', 'sua rua mat', 'dau goi', 'sua tam',
      'dien thoai', 'tai nghe', 'sac', 'chuot', 'ban phim', 'laptop', 'phu kien',
      'do gia dung', 'noi com', 'mua do', 'mua sam', 'qua tang', 'sinh nhat',
      'shopping', 'uniqlo', 'zara', 'nike', 'adidas',
    ],
  },
  {
    id: 'bills',
    name: 'Nhà cửa & Hóa đơn',
    shortName: 'Hóa đơn',
    icon: '🏠',
    color: '#7c3aed',
    keywords: [
      'tien nha', 'thue nha', 'nha tro', 'phong tro', 'chung cu',
      'tien dien', 'dien nuoc', 'tien nuoc', 'dien', 'nuoc',
      'internet', 'wifi', 'cap quang', '4g', '5g', 'nap card', 'nap tien', 'dien thoai', 'cuoc',
      'phi dich vu', 'phi quan ly', 'rac', 'tien rac', 've sinh', 'gas', 'binh gas',
      'bao hiem', 'hoc phi', 'tien hoc', 'tra gop', 'vay', 'lai', 'ngan hang',
      'hoa don', 'bill', 'icloud', 'google one', 'chatgpt', 'youtube premium', 'netflix', 'spotify',
      'nha', 'tro', 'rent', 'electric',
    ],
  },
  {
    id: 'health',
    name: 'Sức khỏe',
    shortName: 'Sức khỏe',
    icon: '💊',
    color: '#059669',
    keywords: [
      'thuoc', 'mua thuoc', 'tiem thuoc', 'nha thuoc', 'pharmacity', 'long chau', 'an khang',
      'kham benh', 'benh vien', 'phong kham', 'bac si', 'nha khoa', 'kham rang', 'xet nghiem',
      'vitamin', 'thuc pham chuc nang', 'tpcn', 'khau trang', 'dau gio',
      'gym', 'tap gym', 'yoga', 'pilates', 'boi', 'cau long', 'bong da', 'pickleball',
      'chay bo', 'the thao', 'massage', 'suc khoe', 'kham', 'spa',
      'health', 'doctor', 'clinic', 'pharmacy',
    ],
  },
  {
    id: 'entertainment',
    name: 'Giải trí',
    shortName: 'Giải trí',
    icon: '🎬',
    color: '#0891b2',
    keywords: [
      'xem phim', 'rap phim', 'cgv', 'lotte cinema', 'galaxy', 'bhd', 'beta',
      've xem', 'concert', 'nhac', 'karaoke', 'bida', 'bowling', 'board game',
      'game', 'nap game', 'steam', 'ps5', 'nintendo', 'net', 'quan net',
      'du lich', 'khach san', 'homestay', 'resort', 'tour', 'cam trai', 'picnic',
      'sach', 'truyen', 'nha sach', 'fahasa', 'phuong nam',
      'giai tri', 'choi', 'di choi', 'bar', 'pub', 'club', 'cinema', 'movie',
    ],
  },
  {
    id: 'other',
    name: 'Khác',
    shortName: 'Khác',
    icon: '📌',
    color: '#64748b',
    keywords: [
      'khac', 'linh tinh', 'biu xiu', 'tip', 'li xi', 'mung cuoi', 'dam cuoi',
      'dam gio', 'tu thien', 'quyen gop', 'phat', 'nop phat', 'cat toc', 'toc', 'lam mong', 'nail',
      'other',
    ],
  },
];

export const CATEGORY_MAP: Record<CategoryId, CategoryDef> = CATEGORIES.reduce(
  (acc, cat) => {
    acc[cat.id] = cat;
    return acc;
  },
  {} as Record<CategoryId, CategoryDef>
);

export function getCategory(id: CategoryId): CategoryDef {
  return CATEGORY_MAP[id] ?? CATEGORY_MAP.other;
}

export interface KeywordEntry {
  keyword: string;
  categoryId: CategoryId;
}

export const SORTED_KEYWORDS: KeywordEntry[] = CATEGORIES.flatMap((cat) =>
  cat.keywords.map((kw) => ({
    keyword: normalizeVietnamese(kw),
    categoryId: cat.id,
  }))
)
  .filter((entry) => entry.keyword.length > 0)
  .sort((a, b) => b.keyword.length - a.keyword.length);
