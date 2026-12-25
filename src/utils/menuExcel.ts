import * as XLSX from 'xlsx';
import type { ImageKey, MenuItem, ModifierType } from '../types';
import { sanitizeClientImageUrl } from './imageCompress';

export const EXCEL_TEMPLATE_COLUMNS = [
  'nama_menu',
  'kategori',
  'harga_jual',
  'hpp',
  'modifier_group',
  'tersedia',
  'favorit',
  'tombol_cepat',
  'image_url',
] as const;

export interface ParsedMenuImportRow {
  rowNumber: number;
  name: string;
  category: string;
  sellPrice: number;
  hpp: number;
  modifierGroup: ModifierType;
  imageKey: ImageKey;
  isAvailable: boolean;
  isBestSeller: boolean;
  isQuickCheckout: boolean;
  hasImageUrlColumn: boolean;
  imageUrl: string | null;
  status: 'valid' | 'error';
  errors: string[];
  warnings: string[];
  isDuplicate: boolean;
  existingMenuId?: string;
}

export interface ParsedMenuImportResult {
  totalRows: number;
  validRows: ParsedMenuImportRow[];
  errorRows: ParsedMenuImportRow[];
  allRows: ParsedMenuImportRow[];
  newCategories: string[];
  quickCheckoutRequestedCount: number;
  quickCheckoutCapped: boolean;
}

export function guessMenuImageKey(category: string): ImageKey {
  const lower = category.toLowerCase();
  if (lower.includes('bubur')) return 'bubur';
  if (lower.includes('roti')) return 'roti';
  if (lower.includes('goreng') || lower.includes('camil')) return 'gorengan';
  if (lower.includes('kopi') || lower.includes('es') || lower.includes('minum')) return 'kopi';
  return 'mie';
}

export function downloadMenuTemplate(
  existingMenus: MenuItem[],
  existingCategories: string[],
  quickCheckoutMenuIds: string[]
): void {
  const fallbackCat1 = existingCategories[0] ?? 'Mie & Telur';
  const fallbackCat2 = existingCategories[1] ?? 'Minuman';

  const rows: Record<string, string | number>[] =
    existingMenus.length > 0
      ? existingMenus.map((m) => {
          // Omit base64 data URLs from Excel cells to respect Excel's 32k char cell limit;
          // re-importing with blank image_url preserves the menu's existing custom photo.
          const exportUrl =
            m.imageUrl && /^https?:\/\//i.test(m.imageUrl) ? m.imageUrl : '';
          return {
            nama_menu: m.name,
            kategori: m.category,
            harga_jual: m.sellPrice,
            hpp: m.hpp,
            modifier_group: m.modifierType === 'none' ? '' : m.modifierType,
            tersedia: m.isAvailable ? 'YA' : 'TIDAK',
            favorit: m.isBestSeller ? 'YA' : 'TIDAK',
            tombol_cepat: quickCheckoutMenuIds.includes(m.id) ? 'YA' : 'TIDAK',
            image_url: exportUrl,
          };
        })
      : [
          {
            nama_menu: 'Indomie Goreng',
            kategori: fallbackCat1,
            harga_jual: 10000,
            hpp: 4200,
            modifier_group: 'mie',
            tersedia: 'YA',
            favorit: 'YA',
            tombol_cepat: 'TIDAK',
            image_url: '',
          },
          {
            nama_menu: 'Es Teh Manis',
            kategori: fallbackCat2,
            harga_jual: 5000,
            hpp: 1500,
            modifier_group: 'minuman',
            tersedia: 'YA',
            favorit: 'TIDAK',
            tombol_cepat: 'YA',
            image_url: '',
          },
        ];

  const worksheet = XLSX.utils.json_to_sheet(rows, {
    header: [...EXCEL_TEMPLATE_COLUMNS],
  });
  worksheet['!cols'] = [
    { wch: 26 }, // nama_menu
    { wch: 22 }, // kategori
    { wch: 13 }, // harga_jual
    { wch: 11 }, // hpp
    { wch: 16 }, // modifier_group
    { wch: 11 }, // tersedia
    { wch: 10 }, // favorit
    { wch: 14 }, // tombol_cepat
    { wch: 30 }, // image_url
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Menu_Warkop_PD_28');
  XLSX.writeFile(workbook, 'Template_Menu_Warkop_PD_28.xlsx');
}

function parseYesNo(raw: unknown, defaultVal: boolean): { value: boolean; invalid: boolean } {
  const s = String(raw ?? '').trim().toUpperCase();
  if (!s) return { value: defaultVal, invalid: false };
  if (['YA', 'Y', 'YES', 'TRUE', '1'].includes(s)) return { value: true, invalid: false };
  if (['TIDAK', 'T', 'NO', 'FALSE', '0'].includes(s)) return { value: false, invalid: false };
  return { value: defaultVal, invalid: true };
}

function parseIntegerPrice(raw: unknown): { value: number; isValid: boolean; isEmpty: boolean } {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { value: 0, isValid: false, isEmpty: true };
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return { value: Math.round(raw), isValid: true, isEmpty: false };
  }
  const cleaned = String(raw)
    .trim()
    .replace(/rp/gi, '')
    .replace(/\s+/g, '')
    .replace(/\./g, '')
    .replace(/,/g, '.');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return { value: 0, isValid: false, isEmpty: false };
  }
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return { value: 0, isValid: false, isEmpty: false };
  return { value: Math.round(n), isValid: true, isEmpty: false };
}

function normalizeKey(row: Record<string, unknown>, target: string): { exists: boolean; value: unknown } {
  for (const key of Object.keys(row)) {
    if (key.trim().toLowerCase() === target) {
      return { exists: true, value: row[key] };
    }
  }
  return { exists: false, value: undefined };
}

export async function parseAndValidateMenuFile(
  file: File,
  existingMenus: MenuItem[],
  existingCategories: string[]
): Promise<ParsedMenuImportResult> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!['xlsx', 'xls', 'csv'].includes(ext)) {
    throw new Error('Format file tidak didukung. Gunakan .xlsx, .xls, atau .csv.');
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('File spreadsheet kosong atau tidak memiliki sheet.');
  }

  const sheet = workbook.Sheets[sheetName];
  const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: true,
  });

  if (rawObjects.length === 0) {
    throw new Error('Tidak ada baris data yang ditemukan di dalam file.');
  }

  const existingByKey = new Map<string, MenuItem>();
  for (const m of existingMenus) {
    const key = `${m.name.trim().toLowerCase()}::${m.category.trim().toLowerCase()}`;
    existingByKey.set(key, m);
  }

  const existingCatLower = new Set(existingCategories.map((c) => c.trim().toLowerCase()));
  const newCategoryMap = new Map<string, string>();
  const allRows: ParsedMenuImportRow[] = [];
  let quickRequested = 0;

  rawObjects.forEach((rawRow, idx) => {
    const rowNumber = idx + 2; // row 1 is header
    const name = String(normalizeKey(rawRow, 'nama_menu').value ?? '').trim();
    const category = String(normalizeKey(rawRow, 'kategori').value ?? '').trim();
    const priceRaw = parseIntegerPrice(normalizeKey(rawRow, 'harga_jual').value);
    const hppRaw = parseIntegerPrice(normalizeKey(rawRow, 'hpp').value);
    const modRaw = String(normalizeKey(rawRow, 'modifier_group').value ?? '').trim().toLowerCase();
    const availRaw = parseYesNo(normalizeKey(rawRow, 'tersedia').value, true);
    const favRaw = parseYesNo(normalizeKey(rawRow, 'favorit').value, false);
    const quickRaw = parseYesNo(normalizeKey(rawRow, 'tombol_cepat').value, false);
    const imageUrlField = normalizeKey(rawRow, 'image_url');
    const rawImgStr = String(imageUrlField.value ?? '').trim();

    // Skip completely empty trailing rows
    if (!name && !category && priceRaw.isEmpty && hppRaw.isEmpty && !rawImgStr) {
      return;
    }

    const errors: string[] = [];
    const warnings: string[] = [];

    if (!name) errors.push('Nama menu kosong');
    if (!category) errors.push('Kategori kosong');
    if (!priceRaw.isValid || priceRaw.value <= 0) {
      errors.push('Harga jual harus angka > 0');
    }
    if (!hppRaw.isValid || hppRaw.value < 0) {
      if (hppRaw.isEmpty) {
        errors.push('HPP wajib diisi (minimal 0)');
      } else {
        errors.push('HPP harus angka >= 0');
      }
    }
    if (priceRaw.isValid && hppRaw.isValid && priceRaw.value > 0 && hppRaw.value > priceRaw.value) {
      warnings.push('HPP melebihi harga jual');
    }

    let modifierGroup: ModifierType = 'none';
    if (modRaw && modRaw !== 'none' && modRaw !== '-') {
      if (modRaw === 'mie' || modRaw === 'roti' || modRaw === 'minuman') {
        modifierGroup = modRaw;
      } else {
        errors.push(`modifier_group tidak dikenal ("${modRaw}")`);
      }
    }

    if (availRaw.invalid) warnings.push('Kolom tersedia tidak standar (default YA)');
    if (favRaw.invalid) warnings.push('Kolom favorit tidak standar (default TIDAK)');
    if (quickRaw.invalid) warnings.push('Kolom tombol_cepat tidak standar (default TIDAK)');

    let sanitizedImageUrl: string | null = null;
    let hasImageUrlColumn = false;
    if (rawImgStr) {
      const checked = sanitizeClientImageUrl(rawImgStr);
      if (checked) {
        sanitizedImageUrl = checked;
        hasImageUrlColumn = true;
      } else {
        warnings.push('image_url tidak valid (diabaikan)');
      }
    }

    const matchKey = `${name.toLowerCase()}::${category.toLowerCase()}`;
    const matched = name && category ? existingByKey.get(matchKey) : undefined;

    let isQuick = quickRaw.value;
    if (errors.length === 0 && isQuick) {
      quickRequested += 1;
      if (quickRequested > 3) {
        isQuick = false;
        warnings.push('Batas maks. 3 tombol cepat terlampaui (diabaikan)');
      }
    }

    if (errors.length === 0 && category && !existingCatLower.has(category.toLowerCase())) {
      if (!newCategoryMap.has(category.toLowerCase())) {
        newCategoryMap.set(category.toLowerCase(), category);
      }
    }

    allRows.push({
      rowNumber,
      name,
      category,
      sellPrice: priceRaw.value,
      hpp: hppRaw.value,
      modifierGroup,
      imageKey: guessMenuImageKey(category),
      isAvailable: availRaw.value,
      isBestSeller: favRaw.value,
      isQuickCheckout: isQuick,
      hasImageUrlColumn,
      imageUrl: sanitizedImageUrl,
      status: errors.length === 0 ? 'valid' : 'error',
      errors,
      warnings,
      isDuplicate: Boolean(matched),
      existingMenuId: matched?.id,
    });
  });

  const validRows = allRows.filter((r) => r.status === 'valid');
  const errorRows = allRows.filter((r) => r.status === 'error');

  return {
    totalRows: allRows.length,
    validRows,
    errorRows,
    allRows,
    newCategories: Array.from(newCategoryMap.values()),
    quickCheckoutRequestedCount: quickRequested,
    quickCheckoutCapped: quickRequested > 3,
  };
}
