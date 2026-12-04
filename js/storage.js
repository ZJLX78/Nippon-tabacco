/**
 * 本地缓存 + 后端自动同步（/api/state：本地文件 local_data.json / Vercel Upstash Redis）
 * 以及实时卡组织汇率同步（/api/rates）与 JSON 导入导出
 */
import { DEFAULT_CONFIG, DEFAULT_PRODUCTS, DEFAULT_COUPONS } from './data.js?v=7';

const STORAGE_KEY = 'jp_cigarette_profit_calc_v1';

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function mergeConfig(savedConfig) {
  const base = deepClone(DEFAULT_CONFIG);
  if (!savedConfig) return base;
  return {
    ...base,
    ...savedConfig,
    rates: {
      visa: { ...base.rates.visa, ...(savedConfig.rates?.visa || {}) },
      unionpay: { ...base.rates.unionpay, ...(savedConfig.rates?.unionpay || {}) },
      cash: { ...base.rates.cash, ...(savedConfig.rates?.cash || {}) },
    },
  };
}

function normalizeProduct(p) {
  return {
    id: p.id || `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: p.name || '未命名香烟',
    brand: p.brand || '其他',
    channel: p.channel === 'domestic' ? 'domestic' : 'duty_free',
    currency: p.currency === 'CNY' ? 'CNY' : 'JPY',
    originalPrice: Number(p.originalPrice) || 0,
    noCoupon: Boolean(p.noCoupon),
    fixedDiscountRate:
      p.fixedDiscountRate !== null && p.fixedDiscountRate !== '' && Number(p.fixedDiscountRate) > 0 && Number(p.fixedDiscountRate) < 1
        ? Number(p.fixedDiscountRate)
        : null,
    discountNote: p.discountNote || '',
    sellPriceCny: p.sellPriceCny !== null && p.sellPriceCny !== '' && Number(p.sellPriceCny) > 0
      ? Number(p.sellPriceCny)
      : null,
    fastSellPriceCny: p.fastSellPriceCny !== null && p.fastSellPriceCny !== '' && Number(p.fastSellPriceCny) > 0
      ? Number(p.fastSellPriceCny)
      : null,
    popularFlavors: p.popularFlavors || '',
    notes: p.notes || '',
    imageUrl: p.imageUrl || '',
  };
}

function normalizeCoupon(c) {
  return {
    id: c.id || `coupon-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: c.name || '未命名优惠券',
    scope: c.scope || '见图中商店',
    imageUrl: c.imageUrl || '',
  };
}

export function normalizeState(parsed) {
  if (!parsed || typeof parsed !== 'object') return getDefaultState();
  return {
    config: mergeConfig(parsed.config),
    products:
      Array.isArray(parsed.products) && parsed.products.length > 0
        ? parsed.products.map(normalizeProduct)
        : deepClone(DEFAULT_PRODUCTS),
    coupons:
      Array.isArray(parsed.coupons) && parsed.coupons.length > 0
        ? parsed.coupons.map(normalizeCoupon)
        : deepClone(DEFAULT_COUPONS),
    savedAt: parsed.savedAt || null,
  };
}

export function hasLocalSavedState() {
  try {
    return Boolean(localStorage.getItem(STORAGE_KEY));
  } catch {
    return false;
  }
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultState();
    return normalizeState(JSON.parse(raw));
  } catch (err) {
    console.warn('读取本地存储失败，使用默认数据:', err);
    return getDefaultState();
  }
}

export function saveLocalOnly(state) {
  const savedAt = state.savedAt || new Date().toISOString();
  state.savedAt = savedAt;
  const payload = {
    version: 1,
    config: state.config,
    products: state.products,
    coupons: state.coupons || deepClone(DEFAULT_COUPONS),
    savedAt,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (err) {
    console.error('保存浏览器缓存失败:', err);
  }
  return payload;
}

// 后端防抖同步
let syncTimer = null;
let onSyncStatusChange = null;

export function setSyncStatusListener(fn) {
  onSyncStatusChange = fn;
}

function emitSyncStatus(status, storage, detail = '') {
  if (typeof onSyncStatusChange === 'function') {
    onSyncStatusChange({ status, storage, detail });
  }
}

export function saveState(state, { immediateRemote = false } = {}) {
  state.savedAt = new Date().toISOString();
  const payload = saveLocalOnly(state);

  emitSyncStatus('saving', null);
  clearTimeout(syncTimer);

  const pushNow = async () => {
    try {
      const res = await fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json?.ok) {
        emitSyncStatus('synced', json.storage);
      } else {
        emitSyncStatus('local_only', json?.storage || 'browser_only', json?.error || '');
      }
    } catch (err) {
      emitSyncStatus('error', null, err.message || '同步失败');
    }
  };

  if (immediateRemote) {
    pushNow();
  } else {
    syncTimer = setTimeout(pushNow, 280);
  }
}

export async function fetchRemoteState() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch('/api/state', {
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

export async function pushRemoteStateNow(state) {
  const payload = saveLocalOnly(state);
  const res = await fetch('/api/state', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return await res.json();
}

export function getDefaultState() {
  return {
    config: deepClone(DEFAULT_CONFIG),
    products: deepClone(DEFAULT_PRODUCTS),
    coupons: deepClone(DEFAULT_COUPONS),
    savedAt: null,
  };
}

export async function resetState() {
  localStorage.removeItem(STORAGE_KEY);
  try {
    await fetch('/api/state', { method: 'DELETE' });
  } catch {
    // 忽略离线重置错误
  }
  return getDefaultState();
}

/**
 * 调用后端 /api/rates 拉取实时 Visa / 银联 / 中行日元汇率
 */
export async function fetchCardNetworkRates() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch('/api/rates', { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`接口返回 HTTP ${res.status}`);
    const data = await res.json();
    if (!data?.ok || !data.rates) {
      throw new Error(data?.error || '未能解析卡组织汇率');
    }
    return data;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

export function exportStateAsJson(state) {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    config: state.config,
    products: state.products,
    coupons: state.coupons || deepClone(DEFAULT_COUPONS),
    savedAt: state.savedAt || new Date().toISOString(),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateTag = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `日本香烟利润表备份_${dateTag}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseImportedJson(text) {
  const parsed = JSON.parse(text);
  if (!parsed || !Array.isArray(parsed.products)) {
    throw new Error('备份文件格式不正确，缺少 products 数据');
  }
  return normalizeState(parsed);
}
