/**
 * 日本香烟扫货利润计算器 — 主交互逻辑
 * - 顶栏 Visa / 银联 / 日元现金 3 渠道汇率一键切换 + 实时拉取 (/api/rates)
 * - 购买渠道双独立页面：
 *     1) 免税版香烟（4 档免税优惠方案按钮 + “不可用各类优惠券”锁定原价规则）
 *     2) 本土版香烟（是否可退税按钮：可退税 ÷1.1 无手续费 / 不可退税按原价）
 *     3) 批量改价（支持键盘回车/方向键连续录入，支持筛选免税版/本土版）
 * - 每个商品预留预览图空位：点击即可查看高清预览图、填图片路径或直接本地选图压缩上传
 * - 自动双端同步（本地 local_data.json / Vercel Upstash Redis）
 */

import {
  RATE_CHANNELS,
  DUTY_FREE_DISCOUNTS,
  BRAND_CATEGORIES,
} from './data.js?v=7';
import {
  getActiveExchangeRate,
  detectChannelFromName,
  getFixedDiscountRate,
  calcProductProfit,
  rankProducts,
  formatCny,
  formatJpy,
  formatPct,
  round1,
} from './calculator.js?v=7';
import {
  loadState,
  saveState,
  saveLocalOnly,
  normalizeState,
  hasLocalSavedState,
  fetchRemoteState,
  pushRemoteStateNow,
  setSyncStatusListener,
  resetState,
  fetchCardNetworkRates,
  exportStateAsJson,
  parseImportedJson,
} from './storage.js?v=7';

// ========================
// 全局状态与权限锁
// ========================
const EDIT_PASSWORD = 'zhang123';
const EDIT_SESSION_KEY = 'jp_cig_edit_unlocked_v1';

let state = loadState();

function isSessionUnlocked() {
  try {
    return sessionStorage.getItem(EDIT_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

const ui = {
  isEditMode: isSessionUnlocked(),
  page: getInitialPageFromHash(), // 'duty_free' | 'domestic' | 'bulk'
  priceBasis: 'normal', // 'normal' | 'fast'

  // 免税版页面状态
  dutyFreeSchemeId: 'ana_member_10', // 默认选中 ANA 会员卡 10% OFF（可随时切换 4 档方案）
  dfSearch: '',
  dfBrand: 'ALL',
  dfSortBy: 'profit_desc',
  dfCouponOnly: false,
  dfPositiveOnly: false,
  expandedDfIds: new Set(),

  // 本土版页面状态
  domesticTaxFree: true, // true = 可退税 (÷1.1), false = 不可退税 (原价)
  dmSearch: '',
  dmBrand: 'ALL',
  dmSortBy: 'profit_desc',
  dmPositiveOnly: false,
  expandedDmIds: new Set(),

  // 批量改价页面状态
  bulkChannel: 'ALL', // 'ALL' | 'duty_free' | 'domestic'
  bulkBrand: 'ALL',
  bulkSearch: '',

  // 当前正在上传图片的商品 ID / 优惠券 ID
  pendingImageProductId: null,
  pendingCouponImageId: null,
};

function getInitialPageFromHash() {
  const hash = (window.location.hash || '').replace('#', '');
  if (hash === 'domestic') return 'domestic';
  if (hash === 'coupons') return 'coupons';
  if (hash === 'bulk' && isSessionUnlocked()) return 'bulk';
  return 'duty_free';
}

// ========================
// DOM 引用
// ========================
const els = {
  rateChannelGroup: document.getElementById('rateChannelGroup'),
  activeRateLabel: document.getElementById('activeRateLabel'),
  exchangeRateInput: document.getElementById('exchangeRateInput'),
  syncRateBtn: document.getElementById('syncRateBtn'),
  headerRateMeta: document.getElementById('headerRateMeta'),
  headerRuleMeta: document.getElementById('headerRuleMeta'),
  syncStatusPill: document.getElementById('syncStatusPill'),

  tabDutyFreeBtn: document.getElementById('tabDutyFreeBtn'),
  tabDomesticBtn: document.getElementById('tabDomesticBtn'),
  tabBulkBtn: document.getElementById('tabBulkBtn'),
  tabCouponsBtn: document.getElementById('tabCouponsBtn'),
  dutyFreeCountDesc: document.getElementById('dutyFreeCountDesc'),
  domesticCountDesc: document.getElementById('domesticCountDesc'),
  couponsCountDesc: document.getElementById('couponsCountDesc'),
  pageSummaryMeta: document.getElementById('pageSummaryMeta'),

  pageDutyFree: document.getElementById('pageDutyFree'),
  pageDomestic: document.getElementById('pageDomestic'),
  pageBulk: document.getElementById('pageBulk'),
  pageCoupons: document.getElementById('pageCoupons'),

  toggleEditModeBtn: document.getElementById('toggleEditModeBtn'),
  openSettingsBtn: document.getElementById('openSettingsBtn'),
  openAddProductBtn: document.getElementById('openAddProductBtn'),
  openDataBtn: document.getElementById('openDataBtn'),

  modalBackdrop: document.getElementById('modalBackdrop'),
  modalTitle: document.getElementById('modalTitle'),
  modalBody: document.getElementById('modalBody'),
  modalFooter: document.getElementById('modalFooter'),
  modalCloseBtn: document.getElementById('modalCloseBtn'),

  couponLightbox: document.getElementById('couponLightbox'),
  couponLightboxCloseBtn: document.getElementById('couponLightboxCloseBtn'),
  couponLightboxContent: document.getElementById('couponLightboxContent'),

  importFileInput: document.getElementById('importFileInput'),
  imageUploadInput: document.getElementById('imageUploadInput'),
  couponImageUploadInput: document.getElementById('couponImageUploadInput'),
  toast: document.getElementById('toast'),
};

// ========================
// 工具函数
// ========================
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

let toastTimer = null;
function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2600);
}

function getProfitClass(profit) {
  if (profit === null || profit === undefined) return 'profit-empty';
  if (profit >= 200) return 'profit-high';
  if (profit >= 100) return 'profit-pos';
  if (profit >= 0) return 'profit-thin';
  return 'profit-loss';
}

function formatRateNum(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '0.04300';
  return n.toFixed(5);
}

function getProductsByChannel(channel) {
  return state.products.filter((p) => p.channel === channel);
}

function getAvailableBrands(products) {
  const set = new Set(products.map((p) => p.brand || '其他'));
  return BRAND_CATEGORIES.filter((b) => set.has(b)).concat(
    [...set].filter((b) => !BRAND_CATEGORIES.includes(b))
  );
}

function renderThumbSlot(product) {
  const hasImg = Boolean(product.imageUrl && product.imageUrl.trim());
  if (hasImg) {
    return `
      <button
        type="button"
        class="thumb-slot has-image"
        data-open-image="${escapeHtml(product.id)}"
        title="点击查看高清预览图或更换图片"
      >
        <img src="${escapeHtml(product.imageUrl)}" alt="${escapeHtml(product.name)}" loading="lazy" />
        <span class="thumb-slot-hover-tag">看图</span>
      </button>
    `;
  }
  return `
    <button
      type="button"
      class="thumb-slot"
      data-open-image="${escapeHtml(product.id)}"
      title="点击添加商品预览图"
    >
      <span class="thumb-slot-icon">🖼️</span>
      <span class="thumb-slot-text">待加图</span>
    </button>
  `;
}

function renderBreakdownDrawer(product, calc) {
  const activeChan =
    RATE_CHANNELS.find((c) => c.id === state.config.activeRateChannel)?.label || '当前';

  const origLabel = product.currency === 'CNY'
    ? '① 采购原价（人民币）'
    : product.channel === 'domestic'
      ? '① 日本本土含税原价'
      : '① 机场免税店原价';

  const origVal = product.currency === 'CNY'
    ? formatCny(calc.originalPrice)
    : formatJpy(calc.originalPrice);

  const step2Val = calc.isCnyDirect
    ? formatCny(calc.costCny)
    : formatJpy(calc.costJpy);

  const steps = [
    {
      label: origLabel,
      val: origVal,
      formula: product.currency === 'CNY'
        ? '中国机场/机上直购人民币标价'
        : product.channel === 'domestic'
          ? '含 10% 日本消费税'
          : '免税原价（不含税）',
    },
    {
      label: `② ${calc.appliedRuleLabel}`,
      val: step2Val,
      formula: calc.appliedRuleFormula,
    },
    {
      label: `③ 人民币成本（${activeChan}）`,
      val: formatCny(calc.totalCostCny),
      formula: calc.isCnyDirect
        ? `直购 ${formatCny(calc.costCny)}${calc.extraFeeCny > 0 ? ` + 杂费 ${formatCny(calc.extraFeeCny)}` : ''}`
        : `${formatJpy(calc.costJpy)} × ${calc.exchangeRate}${calc.extraFeeCny > 0 ? ` + 杂费 ${formatCny(calc.extraFeeCny)}` : ''}`,
    },
    {
      label: '④ 正常出售利润 & 溢价率',
      val: calc.normalProfitCny !== null ? formatCny(calc.normalProfitCny, true) : '未填售价',
      formula:
        calc.sellPriceCny !== null
          ? `售价 ${formatCny(calc.sellPriceCny)} − 成本 ${formatCny(calc.totalCostCny)}（溢价率 ${formatPct(calc.normalPremiumPct)}）`
          : '填写出售价后自动计算',
    },
    {
      label: '⑤ 快速出手利润 & 溢价率',
      val: calc.fastProfitCny !== null ? formatCny(calc.fastProfitCny, true) : '未填快速价',
      formula:
        calc.fastSellPriceCny !== null
          ? `快速价 ${formatCny(calc.fastSellPriceCny)} − 成本 ${formatCny(calc.totalCostCny)}（溢价率 ${formatPct(calc.fastPremiumPct)}）`
          : '可点击编辑或批量改价补充',
    },
  ];

  const extraChips = [];
  if (product.discountNote) {
    extraChips.push(`<span class="bd-note-chip"><strong>折扣说明：</strong>${escapeHtml(product.discountNote)}</span>`);
  }
  if (product.popularFlavors) {
    extraChips.push(`<span class="bd-note-chip"><strong>易出手口味：</strong>${escapeHtml(product.popularFlavors)}</span>`);
  }
  if (product.notes) {
    extraChips.push(`<span class="bd-note-chip"><strong>备注：</strong>${escapeHtml(product.notes)}</span>`);
  }

  return `
    <div class="breakdown-box">
      ${steps
        .map(
          (s) => `
        <div class="bd-step">
          <div class="bd-step-label">${s.label}</div>
          <div class="bd-step-val num">${s.val}</div>
          <div class="bd-step-formula num">${s.formula}</div>
        </div>`
        )
        .join('')}
    </div>
    ${extraChips.length > 0 ? `<div class="bd-extra-notes">${extraChips.join('')}</div>` : ''}
  `;
}

// ========================
// 顶栏与 3 渠道汇率渲染
// ========================
function renderHeader() {
  const activeId = state.config.activeRateChannel || 'unionpay';
  const activeEntry = state.config.rates[activeId] || state.config.rates.unionpay;
  const activeChannelObj = RATE_CHANNELS.find((c) => c.id === activeId) || RATE_CHANNELS[1];

  els.rateChannelGroup.innerHTML = RATE_CHANNELS.map((ch) => {
    const entry = state.config.rates[ch.id];
    const isActive = ch.id === activeId;
    return `
      <button
        type="button"
        class="rate-pill ${isActive ? 'active' : ''}"
        data-rate-channel="${ch.id}"
      >
        <span>${ch.label}</span>
        <span class="rate-pill-val">${formatRateNum(entry?.value)}</span>
      </button>
    `;
  }).join('');

  els.activeRateLabel.textContent = activeChannelObj.label;
  els.exchangeRateInput.value = activeEntry.value;
  els.exchangeRateInput.disabled = !ui.isEditMode;
  els.syncRateBtn.style.display = '';

  // 编辑模式 / 只读模式顶部控件控制
  if (els.toggleEditModeBtn) {
    els.toggleEditModeBtn.textContent = ui.isEditMode ? '🔓 编辑模式' : '🔒 只读模式';
    els.toggleEditModeBtn.classList.toggle('btn-lock-edit', ui.isEditMode);
    els.toggleEditModeBtn.classList.toggle('btn-lock-readonly', !ui.isEditMode);
    els.toggleEditModeBtn.title = ui.isEditMode ? '点击切换回只读模式' : '点击输入密码开启编辑模式';
  }
  els.openSettingsBtn.textContent = ui.isEditMode ? '备忘/设置' : '采购备忘';
  els.openAddProductBtn.style.display = ui.isEditMode ? '' : 'none';
  els.openDataBtn.style.display = ui.isEditMode ? '' : 'none';

  const metaParts = [];
  if (activeEntry.source) metaParts.push(activeEntry.source);
  if (activeEntry.detail) metaParts.push(activeEntry.detail);
  if (activeEntry.updatedAt) metaParts.push(`更新 ${activeEntry.updatedAt}`);
  els.headerRateMeta.textContent = metaParts.join(' · ') || '点击“同步卡组织汇率”获取今日实时价';

  const feeStr = Number(state.config.extraFeeCny) > 0
    ? `含额外杂费 ¥${state.config.extraFeeCny}/条`
    : '免税 4 方案 · 本土退税 ÷1.1 无手续费';
  els.headerRuleMeta.textContent = feeStr;

  const dfCount = getProductsByChannel('duty_free').length;
  const dmCount = getProductsByChannel('domestic').length;
  const cpCount = (state.coupons || []).length;
  els.dutyFreeCountDesc.textContent = `机场免税 · ${dfCount}款`;
  els.domesticCountDesc.textContent = `堂吉诃德/便利店 · ${dmCount}款`;
  if (els.couponsCountDesc) {
    els.couponsCountDesc.textContent = `${cpCount}张`;
  }
}

function renderTabs() {
  if (!ui.isEditMode && ui.page === 'bulk') {
    ui.page = 'duty_free';
  }
  const isDf = ui.page === 'duty_free';
  const isDm = ui.page === 'domestic';
  const isBulk = ui.page === 'bulk';
  const isCoupons = ui.page === 'coupons';

  els.tabDutyFreeBtn.classList.toggle('active', isDf);
  els.tabDutyFreeBtn.setAttribute('aria-selected', String(isDf));
  els.tabDomesticBtn.classList.toggle('active', isDm);
  els.tabDomesticBtn.setAttribute('aria-selected', String(isDm));
  els.tabBulkBtn.style.display = ui.isEditMode ? '' : 'none';
  els.tabBulkBtn.classList.toggle('active', isBulk);
  els.tabBulkBtn.setAttribute('aria-selected', String(isBulk));
  if (els.tabCouponsBtn) {
    els.tabCouponsBtn.classList.toggle('active', isCoupons);
    els.tabCouponsBtn.setAttribute('aria-selected', String(isCoupons));
  }

  els.pageDutyFree.style.display = isDf ? '' : 'none';
  els.pageDomestic.style.display = isDm ? '' : 'none';
  els.pageBulk.style.display = isBulk ? '' : 'none';
  if (els.pageCoupons) {
    els.pageCoupons.style.display = isCoupons ? '' : 'none';
  }

  const activeChanLabel =
    RATE_CHANNELS.find((c) => c.id === state.config.activeRateChannel)?.label || '银联';
  const rate = getActiveExchangeRate(state.config);
  const imgCount = state.products.filter((p) => p.imageUrl).length;
  els.pageSummaryMeta.textContent = `共 ${state.products.length} 款商品（已配图 ${imgCount}/${state.products.length}）· 当前 ${activeChanLabel}汇率 ${formatRateNum(rate)}`;
}

// ========================
// 通用桌面表格 + 手机卡片列表渲染器（免税版 & 本土版共用）
// ========================
function renderProductListSection({
  channel,
  rows,
  expandedSet,
  emptyText,
}) {
  if (rows.length === 0) {
    return `
      <div class="card empty-state">
        <div style="font-size: 26px; margin-bottom: 6px;">🚬</div>
        <div>${emptyText}</div>
      </div>
    `;
  }

  const origColHeader = channel === 'domestic' ? '本土含税原价' : '免税原价';
  const costColHeader = channel === 'domestic'
    ? (ui.domesticTaxFree ? '退税后成本' : '含税成本')
    : '折后成本';

  const desktopRowsHtml = rows
    .map(({ product, calc }, idx) => {
      const rank = idx + 1;
      const isExpanded = expandedSet.has(product.id);
      const primaryProfitCls = getProfitClass(calc.profitCny);
      const normalProfitCls = getProfitClass(calc.normalProfitCny);
      const fastProfitCls = getProfitClass(calc.fastProfitCny);

      const unitPrefix = product.currency === 'CNY' ? 'CNY ¥' : 'JPY ¥';
      const origInputStep = product.currency === 'CNY' ? '1' : '10';

      return `
        <tr class="data-row">
          <td>
            <span class="rank-num ${rank <= 3 ? 'top-3' : ''}">${rank}</span>
          </td>
          <td>${renderThumbSlot(product)}</td>
          <td style="min-width: 240px;">
            <div class="model-cell-title">
              <span>${escapeHtml(product.name)}</span>
              <span class="badge badge-brand">${escapeHtml(product.brand)}</span>
              ${calc.isCnyDirect ? '<span class="badge badge-cny">人民币直购</span>' : ''}
              ${
                channel === 'duty_free' && calc.hasFixedDiscount
                  ? `<span class="badge badge-fixed">固定 ${Math.round((1 - calc.effectiveDiscountRate) * 100)}% OFF</span>`
                  : channel === 'duty_free' && calc.couponBlocked && !calc.isCnyDirect
                    ? '<span class="badge badge-nocoupon">不可用券 · 免税原价</span>'
                    : channel === 'duty_free' && !calc.couponBlocked && calc.effectiveDiscountRate < 1
                      ? `<span class="badge badge-discount">${Math.round((1 - calc.effectiveDiscountRate) * 100)}% OFF</span>`
                      : ''
              }
            </div>
            <div class="model-cell-meta">
              ${product.popularFlavors ? `<span class="badge badge-flavor">易出：${escapeHtml(product.popularFlavors)}</span>` : ''}
              ${product.notes ? `<span class="note-inline">${escapeHtml(product.notes)}</span>` : ''}
            </div>
          </td>
          <td class="num">
            ${
              ui.isEditMode
                ? `
            <div class="inline-price-cell">
              <span>${unitPrefix}</span>
              <input
                class="mini-price-input"
                type="number"
                inputmode="decimal"
                step="${origInputStep}"
                min="0"
                value="${product.originalPrice}"
                data-inline-orig="${escapeHtml(product.id)}"
                title="直接修改原价并自动重算"
              />
            </div>`
                : `<div class="readonly-price-main">${product.currency === 'CNY' ? formatCny(product.originalPrice) : formatJpy(product.originalPrice)}</div>`
            }
            <div class="profit-sub" style="margin-top: 3px;">
              ${
                product.currency === 'CNY'
                  ? '中国机场/机上直购'
                  : channel === 'domestic'
                    ? '本土含税价'
                    : '免税不含税价'
              }
            </div>
          </td>
          <td class="num">
            <div style="font-weight: 800; font-size: 15px;">${formatCny(calc.totalCostCny)}</div>
            <div class="profit-sub">
              ${
                calc.isCnyDirect
                  ? '人民币直购'
                  : `${formatJpy(calc.costJpy)}${
                      calc.taxRefundSavedJpy > 0
                        ? ` (退税省${formatJpy(calc.taxRefundSavedJpy)})`
                        : calc.discountSavedJpy > 0
                          ? ` (折省${formatJpy(calc.discountSavedJpy)})`
                          : ''
                    }`
              }
            </div>
          </td>
          <td class="num">
            ${
              ui.isEditMode
                ? `
            <div class="inline-price-stack">
              <div class="inline-price-cell">
                <span>正常 ¥</span>
                <input
                  class="mini-price-input"
                  type="number"
                  inputmode="decimal"
                  step="5"
                  min="0"
                  placeholder="售价"
                  value="${product.sellPriceCny ?? ''}"
                  data-inline-sell="${escapeHtml(product.id)}"
                  title="修改正常出售价格"
                />
              </div>
              <div class="inline-price-cell">
                <span>快速 ¥</span>
                <input
                  class="mini-price-input fast-input"
                  type="number"
                  inputmode="decimal"
                  step="5"
                  min="0"
                  placeholder="可选"
                  value="${product.fastSellPriceCny ?? ''}"
                  data-inline-fast="${escapeHtml(product.id)}"
                  title="修改快速出手/回收价"
                />
              </div>
            </div>`
                : `
            <div class="inline-price-stack">
              <div class="readonly-price-main">正常 ${formatCny(product.sellPriceCny)}</div>
              <div class="readonly-price-sub">${product.fastSellPriceCny ? `快速 ${formatCny(product.fastSellPriceCny)}` : '未填快速价'}</div>
            </div>`
            }
          </td>
          <td class="num">
            <div class="profit-cell-stack">
              <div class="profit-big ${primaryProfitCls}">
                ${formatCny(calc.profitCny, true)}
                <span style="font-size: 12px; font-weight: 700;">(${formatPct(calc.premiumPct)})</span>
              </div>
              <div class="profit-sub">
                ${
                  ui.priceBasis === 'fast'
                    ? calc.fastProfitCny !== null
                      ? `正常价 ${formatCny(calc.normalProfitCny, true)} (${formatPct(calc.normalPremiumPct)})`
                      : `未填快速价 · 按正常价显示`
                    : calc.fastProfitCny !== null
                      ? `快速价 <span class="${fastProfitCls}" style="font-weight:700;">${formatCny(calc.fastProfitCny, true)}</span> (${formatPct(calc.fastPremiumPct)})`
                      : `正常价溢价率 <span class="${normalProfitCls}">${formatPct(calc.normalPremiumPct)}</span>`
                }
              </div>
            </div>
          </td>
          <td style="white-space: nowrap;">
            <button
              type="button"
              class="btn btn-sm btn-ghost"
              data-toggle-bd="${channel}:${escapeHtml(product.id)}"
            >
              ${isExpanded ? '收起' : '明细'}
            </button>
            ${
              ui.isEditMode
                ? `
            <button
              type="button"
              class="btn btn-sm btn-ghost"
              data-duplicate-product="${escapeHtml(product.id)}"
              title="复制此商品的价格与规则，快速新增同价不同款"
            >
              复制
            </button>
            <button
              type="button"
              class="btn btn-sm btn-ghost"
              data-edit-product="${escapeHtml(product.id)}"
            >
              编辑
            </button>`
                : ''
            }
          </td>
        </tr>
        ${
          isExpanded
            ? `
          <tr class="breakdown-row">
            <td colspan="8">${renderBreakdownDrawer(product, calc)}</td>
          </tr>`
            : ''
        }
      `;
    })
    .join('');

  const mobileCardsHtml = rows
    .map(({ product, calc }, idx) => {
      const rank = idx + 1;
      const isExpanded = expandedSet.has(product.id);
      const normalCls = getProfitClass(calc.normalProfitCny);
      const fastCls = getProfitClass(calc.fastProfitCny);

      return `
        <div class="mobile-rank-card">
          <div class="m-card-top">
            ${renderThumbSlot(product)}
            <div class="m-card-info">
              <div class="m-card-title-row">
                <span class="rank-num ${rank <= 3 ? 'top-3' : ''}">${rank}</span>
                <span>${escapeHtml(product.name)}</span>
              </div>
              <div class="m-card-badges">
                <span class="badge badge-brand">${escapeHtml(product.brand)}</span>
                ${calc.isCnyDirect ? '<span class="badge badge-cny">人民币直购</span>' : ''}
                ${
                  channel === 'duty_free' && calc.hasFixedDiscount
                    ? `<span class="badge badge-fixed">固定 ${Math.round((1 - calc.effectiveDiscountRate) * 100)}% OFF</span>`
                    : channel === 'duty_free' && calc.couponBlocked && !calc.isCnyDirect
                      ? '<span class="badge badge-nocoupon">不可用券 · 免税原价</span>'
                      : channel === 'duty_free' && !calc.couponBlocked && calc.effectiveDiscountRate < 1
                        ? `<span class="badge badge-discount">${Math.round((1 - calc.effectiveDiscountRate) * 100)}% OFF</span>`
                        : ''
                }
                ${product.popularFlavors ? `<span class="badge badge-flavor">易出：${escapeHtml(product.popularFlavors)}</span>` : ''}
              </div>
            </div>
          </div>

          <div class="m-profit-grid">
            <div class="m-profit-box normal">
              <div class="m-profit-label">
                <span>正常卖 ${formatCny(calc.sellPriceCny)}</span>
                <span class="num">${formatPct(calc.normalPremiumPct)}</span>
              </div>
              <div class="m-profit-val num ${normalCls}">${formatCny(calc.normalProfitCny, true)}</div>
            </div>
            <div class="m-profit-box fast">
              <div class="m-profit-label">
                <span>快速卖 ${calc.fastSellPriceCny ? formatCny(calc.fastSellPriceCny) : '未填'}</span>
                <span class="num">${calc.fastPremiumPct !== null ? formatPct(calc.fastPremiumPct) : '—'}</span>
              </div>
              <div class="m-profit-val num ${fastCls}">
                ${calc.fastProfitCny !== null ? formatCny(calc.fastProfitCny, true) : '—'}
              </div>
            </div>
          </div>

          <div class="m-cost-strip num">
            <span>
              成本 <strong>${formatCny(calc.totalCostCny)}</strong>
              ${
                calc.isCnyDirect
                  ? '（CNY直购）'
                  : `（${formatJpy(calc.costJpy)}）`
              }
            </span>
            <span>原价 ${calc.isCnyDirect ? formatCny(calc.originalPrice) : formatJpy(calc.originalPrice)}</span>
          </div>

          ${
            product.notes
              ? `<div class="m-note-line">${escapeHtml(product.notes)}</div>`
              : ''
          }

          <div class="m-card-actions">
            <span style="font-size: 11px; color: var(--text-muted);">${escapeHtml(calc.appliedRuleLabel)}</span>
            <div style="display: flex; gap: 6px;">
              <button
                type="button"
                class="btn btn-sm"
                data-toggle-bd="${channel}:${escapeHtml(product.id)}"
              >
                ${isExpanded ? '收起明细' : '算账明细'}
              </button>
              ${
                ui.isEditMode
                  ? `
              <button
                type="button"
                class="btn btn-sm"
                data-duplicate-product="${escapeHtml(product.id)}"
              >
                复制
              </button>
              <button
                type="button"
                class="btn btn-sm"
                data-edit-product="${escapeHtml(product.id)}"
              >
                编辑
              </button>`
                  : ''
              }
            </div>
          </div>

          ${isExpanded ? renderBreakdownDrawer(product, calc) : ''}
        </div>
      `;
    })
    .join('');

  return `
    <div class="card desktop-table-wrap">
      <table class="rank-table">
        <thead>
          <tr>
            <th style="width: 44px;">#</th>
            <th style="width: 72px;">预览图</th>
            <th>商品型号 / 口味与备注</th>
            <th>${origColHeader}</th>
            <th>${costColHeader}</th>
            <th>出售价格 (¥)</th>
            <th>净利润 / 溢价率</th>
            <th style="width: ${ui.isEditMode ? '148px' : '72px'};">操作</th>
          </tr>
        </thead>
        <tbody>${desktopRowsHtml}</tbody>
      </table>
    </div>
    <div class="mobile-rank-list">${mobileCardsHtml}</div>
  `;
}

// ========================
// 页面一：免税版香烟
// ========================
function renderDutyFreePage() {
  const allDf = getProductsByChannel('duty_free');
  const activeScheme =
    DUTY_FREE_DISCOUNTS.find((s) => s.id === ui.dutyFreeSchemeId) || DUTY_FREE_DISCOUNTS[0];

  const opts = {
    dutyFreeSchemeId: activeScheme.id,
    priceBasis: ui.priceBasis,
  };

  // 4 档免税优惠方案卡片
  const eligibleDf = allDf.filter(
    (p) => !p.noCoupon && p.currency !== 'CNY' && getFixedDiscountRate(p) === null
  );
  const schemeTilesHtml = DUTY_FREE_DISCOUNTS.map((scheme) => {
    const rankedEligible = rankProducts(
      eligibleDf.length > 0 ? eligibleDf : allDf,
      state.config,
      { dutyFreeSchemeId: scheme.id, priceBasis: ui.priceBasis },
      'profit_desc'
    );
    const best = rankedEligible[0];
    const isActive = scheme.id === activeScheme.id;

    return `
      <button
        type="button"
        class="scheme-tile ${isActive ? 'active' : ''}"
        data-select-scheme="${scheme.id}"
      >
        <div class="scheme-tile-head">
          <span class="scheme-tile-name">
            <span class="scheme-dot" style="background: ${scheme.color};"></span>
            <span>${escapeHtml(scheme.shortName)}</span>
          </span>
          <span class="scheme-pill">${escapeHtml(scheme.badge)}</span>
        </div>
        <div class="scheme-tile-desc">${escapeHtml(scheme.name)}</div>
        <div class="scheme-tile-stat num">
          可用券最高赚 ${best ? formatCny(best.calc.profitCny, true) : '—'}
        </div>
      </button>
    `;
  }).join('');

  // 筛选与排序
  const brands = getAvailableBrands(allDf);
  const q = ui.dfSearch.trim().toLowerCase();
  const filtered = allDf.filter((p) => {
    if (ui.dfBrand !== 'ALL' && p.brand !== ui.dfBrand) return false;
    if (ui.dfCouponOnly && p.noCoupon) return false;
    if (q) {
      const hay = `${p.name} ${p.brand} ${p.popularFlavors} ${p.notes} ${p.discountNote}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  let rows = rankProducts(filtered, state.config, opts, ui.dfSortBy);
  if (ui.dfPositiveOnly) {
    rows = rows.filter((r) => (r.calc.profitCny ?? -1) > 0);
  }

  const noCouponCount = allDf.filter((p) => p.noCoupon).length;

  els.pageDutyFree.innerHTML = `
    <!-- 4 档免税优惠方案按钮 -->
    <div class="scheme-selector-grid">${schemeTilesHtml}</div>

    <!-- 当前方案规则条 + 正常/快速售价口径切换 -->
    <div class="card rule-banner">
      <div class="rule-banner-info">
        <div class="rule-banner-title">
          <span class="scheme-dot" style="background: ${activeScheme.color};"></span>
          <span>当前方案：${escapeHtml(activeScheme.name)}</span>
          <span class="badge badge-dutyfree">免税原价 × ${activeScheme.discountRate}</span>
          <span class="badge badge-nocoupon">${noCouponCount} 款不可用券（自动锁原价）</span>
        </div>
        <div class="rule-banner-sub">${escapeHtml(activeScheme.description)}</div>
      </div>

      <div class="basis-switch" role="group" aria-label="利润排序口径">
        <button
          type="button"
          class="basis-btn ${ui.priceBasis === 'normal' ? 'active' : ''}"
          data-price-basis="normal"
        >按正常出售价</button>
        <button
          type="button"
          class="basis-btn ${ui.priceBasis === 'fast' ? 'active' : ''}"
          data-price-basis="fast"
        >按快速出手价</button>
      </div>
    </div>

    <!-- 搜索、品牌与排序工具条 -->
    <div class="card filter-toolbar">
      <div class="filter-left">
        <input
          id="dfSearchInput"
          class="search-input"
          type="search"
          placeholder="搜索免税香烟 / 口味 / 备注..."
          value="${escapeHtml(ui.dfSearch)}"
        />
        <div class="chip-row">
          <button type="button" class="chip ${ui.dfBrand === 'ALL' ? 'active' : ''}" data-df-brand="ALL">全部 (${allDf.length})</button>
          ${brands
            .map(
              (b) =>
                `<button type="button" class="chip ${ui.dfBrand === b ? 'active' : ''}" data-df-brand="${escapeHtml(b)}">${escapeHtml(b)}</button>`
            )
            .join('')}
        </div>
      </div>

      <div class="filter-right">
        <label class="toggle-label">
          <input id="dfCouponOnlyCheck" type="checkbox" ${ui.dfCouponOnly ? 'checked' : ''} />
          仅看可用券
        </label>
        <label class="toggle-label">
          <input id="dfPositiveOnlyCheck" type="checkbox" ${ui.dfPositiveOnly ? 'checked' : ''} />
          仅看正利润
        </label>
        <select id="dfSortSelect" class="select-input">
          <option value="profit_desc" ${ui.dfSortBy === 'profit_desc' ? 'selected' : ''}>按利润从高到低</option>
          <option value="premium_desc" ${ui.dfSortBy === 'premium_desc' ? 'selected' : ''}>按溢价率从高到低</option>
          <option value="cost_asc" ${ui.dfSortBy === 'cost_asc' ? 'selected' : ''}>按成本从低到高</option>
          <option value="sell_desc" ${ui.dfSortBy === 'sell_desc' ? 'selected' : ''}>按出售价从高到低</option>
        </select>
      </div>
    </div>

    ${renderProductListSection({
      channel: 'duty_free',
      rows,
      expandedSet: ui.expandedDfIds,
      emptyText: '没有符合筛选条件的免税版香烟，试试清空搜索词或切换品牌。',
    })}
  `;
}

// ========================
// 页面二：本土版香烟
// ========================
function renderDomesticPage() {
  const allDm = getProductsByChannel('domestic');

  // 分别计算可退税 vs 不可退税的最高利润，方便直观对比
  const rankedTaxFree = rankProducts(
    allDm,
    state.config,
    { domesticTaxFree: true, priceBasis: ui.priceBasis },
    'profit_desc'
  );
  const rankedTaxed = rankProducts(
    allDm,
    state.config,
    { domesticTaxFree: false, priceBasis: ui.priceBasis },
    'profit_desc'
  );

  const bestTf = rankedTaxFree[0];
  const bestTx = rankedTaxed[0];

  // 筛选与排序
  const brands = getAvailableBrands(allDm);
  const q = ui.dmSearch.trim().toLowerCase();
  const filtered = allDm.filter((p) => {
    if (ui.dmBrand !== 'ALL' && p.brand !== ui.dmBrand) return false;
    if (q) {
      const hay = `${p.name} ${p.brand} ${p.popularFlavors} ${p.notes} ${p.discountNote}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  let rows = rankProducts(
    filtered,
    state.config,
    { domesticTaxFree: ui.domesticTaxFree, priceBasis: ui.priceBasis },
    ui.dmSortBy
  );
  if (ui.dmPositiveOnly) {
    rows = rows.filter((r) => (r.calc.profitCny ?? -1) > 0);
  }

  els.pageDomestic.innerHTML = `
    <!-- 本土版是否可退税 一键切换按钮 -->
    <div class="tax-toggle-grid" role="group" aria-label="本土版退税开关">
      <button
        type="button"
        class="tax-toggle-btn is-taxfree ${ui.domesticTaxFree ? 'active' : ''}"
        data-domestic-taxfree="true"
      >
        <div class="tax-toggle-main">
          <div class="tax-toggle-title">
            <span>✓ 可退税（原价 ÷ 1.1）</span>
            <span class="badge badge-discount">无手续费</span>
          </div>
          <div class="tax-toggle-sub">堂吉诃德（Donki）等免税店退税直购，直接按含税原价 ÷ 1.1 算成本</div>
        </div>
        <div class="tax-toggle-stat">
          <div class="tax-toggle-stat-val num">${bestTf ? formatCny(bestTf.calc.profitCny, true) : '—'}</div>
          <div class="tax-toggle-stat-label">最高单条利润</div>
        </div>
      </button>

      <button
        type="button"
        class="tax-toggle-btn is-taxed ${!ui.domesticTaxFree ? 'active' : ''}"
        data-domestic-taxfree="false"
      >
        <div class="tax-toggle-main">
          <div class="tax-toggle-title">
            <span>✕ 不可退税（按含税原价）</span>
            <span class="badge badge-cny">原价直算</span>
          </div>
          <div class="tax-toggle-sub">便利店 / 香烟专门店等无法退税场景，直接按日本本土含税原价算成本</div>
        </div>
        <div class="tax-toggle-stat">
          <div class="tax-toggle-stat-val num">${bestTx ? formatCny(bestTx.calc.profitCny, true) : '—'}</div>
          <div class="tax-toggle-stat-label">最高单条利润</div>
        </div>
      </button>
    </div>

    <!-- 当前规则条 + 口径切换 -->
    <div class="card rule-banner">
      <div class="rule-banner-info">
        <div class="rule-banner-title">
          <span class="badge badge-domestic">本土版（含税原价）</span>
          <span>当前计价：${ui.domesticTaxFree ? '已开启退税（成本 = 原价 ÷ 1.1 × 汇率）' : '不退税（成本 = 原价 × 汇率）'}</span>
        </div>
        <div class="rule-banner-sub">提示：80 周年和平铁盒等稀缺款通常只能在香烟专门店购买（多不可退税），选购时请注意切换对比。</div>
      </div>

      <div class="basis-switch" role="group" aria-label="利润排序口径">
        <button
          type="button"
          class="basis-btn ${ui.priceBasis === 'normal' ? 'active' : ''}"
          data-price-basis="normal"
        >按正常出售价</button>
        <button
          type="button"
          class="basis-btn ${ui.priceBasis === 'fast' ? 'active' : ''}"
          data-price-basis="fast"
        >按快速出手价</button>
      </div>
    </div>

    <!-- 搜索、品牌与排序工具条 -->
    <div class="card filter-toolbar">
      <div class="filter-left">
        <input
          id="dmSearchInput"
          class="search-input"
          type="search"
          placeholder="搜索本土香烟 / 口味 / 备注..."
          value="${escapeHtml(ui.dmSearch)}"
        />
        <div class="chip-row">
          <button type="button" class="chip ${ui.dmBrand === 'ALL' ? 'active' : ''}" data-dm-brand="ALL">全部 (${allDm.length})</button>
          ${brands
            .map(
              (b) =>
                `<button type="button" class="chip ${ui.dmBrand === b ? 'active' : ''}" data-dm-brand="${escapeHtml(b)}">${escapeHtml(b)}</button>`
            )
            .join('')}
        </div>
      </div>

      <div class="filter-right">
        <label class="toggle-label">
          <input id="dmPositiveOnlyCheck" type="checkbox" ${ui.dmPositiveOnly ? 'checked' : ''} />
          仅看正利润
        </label>
        <select id="dmSortSelect" class="select-input">
          <option value="profit_desc" ${ui.dmSortBy === 'profit_desc' ? 'selected' : ''}>按利润从高到低</option>
          <option value="premium_desc" ${ui.dmSortBy === 'premium_desc' ? 'selected' : ''}>按溢价率从高到低</option>
          <option value="cost_asc" ${ui.dmSortBy === 'cost_asc' ? 'selected' : ''}>按成本从低到高</option>
          <option value="sell_desc" ${ui.dmSortBy === 'sell_desc' ? 'selected' : ''}>按出售价从高到低</option>
        </select>
      </div>
    </div>

    ${renderProductListSection({
      channel: 'domestic',
      rows,
      expandedSet: ui.expandedDmIds,
      emptyText: '没有符合筛选条件的本土版香烟，试试清空搜索词或切换品牌。',
    })}
  `;
}

// ========================
// 页面三：批量改价
// ========================
function renderBulkPage() {
  const q = ui.bulkSearch.trim().toLowerCase();
  const filtered = state.products.filter((p) => {
    if (ui.bulkChannel !== 'ALL' && p.channel !== ui.bulkChannel) return false;
    if (ui.bulkBrand !== 'ALL' && p.brand !== ui.bulkBrand) return false;
    if (q) {
      const hay = `${p.name} ${p.brand} ${p.popularFlavors} ${p.notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const brands = getAvailableBrands(state.products);
  const opts = {
    domesticTaxFree: ui.domesticTaxFree,
    dutyFreeSchemeId: ui.dutyFreeSchemeId,
    priceBasis: 'normal',
  };

  const desktopRows = filtered
    .map((p, idx) => {
      const calc = calcProductProfit(p, state.config, opts);
      return `
        <tr>
          <td style="width: 68px;">${renderThumbSlot(p)}</td>
          <td>
            <div class="model-cell-title">
              <span>${escapeHtml(p.name)}</span>
              <span class="badge ${p.channel === 'domestic' ? 'badge-domestic' : 'badge-dutyfree'}">
                ${p.channel === 'domestic' ? '本土版' : '免税版'}
              </span>
              <span class="badge badge-brand">${escapeHtml(p.brand)}</span>
            </div>
            <div class="model-cell-meta">
              ${p.noCoupon && p.channel === 'duty_free' ? '<span class="badge badge-nocoupon">不可用券</span>' : ''}
              ${p.notes ? `<span>${escapeHtml(p.notes)}</span>` : ''}
            </div>
          </td>
          <td class="num">
            <input
              type="number"
              inputmode="decimal"
              class="bulk-table-input"
              step="${p.currency === 'CNY' ? '1' : '10'}"
              min="0"
              value="${p.originalPrice}"
              data-bulk-id="${escapeHtml(p.id)}"
              data-bulk-col="orig"
              data-bulk-row="${idx}"
            />
            <div class="profit-sub" style="margin-top: 2px;">${p.currency === 'CNY' ? '人民币原价' : '日元原价'}</div>
          </td>
          <td class="num">
            <input
              type="number"
              inputmode="decimal"
              class="bulk-table-input"
              step="5"
              min="0"
              placeholder="正常价"
              value="${p.sellPriceCny ?? ''}"
              data-bulk-id="${escapeHtml(p.id)}"
              data-bulk-col="sell"
              data-bulk-row="${idx}"
            />
          </td>
          <td class="num">
            <input
              type="number"
              inputmode="decimal"
              class="bulk-table-input fast"
              step="5"
              min="0"
              placeholder="快速价"
              value="${p.fastSellPriceCny ?? ''}"
              data-bulk-id="${escapeHtml(p.id)}"
              data-bulk-col="fast"
              data-bulk-row="${idx}"
            />
          </td>
          <td class="num">
            <div data-bulk-profit="${escapeHtml(p.id)}" style="font-weight: 800;" class="${getProfitClass(calc.normalProfitCny)}">
              ${formatCny(calc.normalProfitCny, true)}
            </div>
            <div data-bulk-cost="${escapeHtml(p.id)}" class="profit-sub">
              成本 ${formatCny(calc.totalCostCny)} · ${formatPct(calc.normalPremiumPct)}
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  const mobileCards = filtered
    .map((p, idx) => {
      const calc = calcProductProfit(p, state.config, opts);
      return `
        <div class="bulk-mobile-card">
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
            <div style="display: flex; align-items: center; gap: 8px; min-width: 0;">
              ${renderThumbSlot(p)}
              <div style="min-width: 0;">
                <div style="font-weight: 700; font-size: 13px;">${escapeHtml(p.name)}</div>
                <div style="display: flex; gap: 4px; margin-top: 3px; flex-wrap: wrap;">
                  <span class="badge ${p.channel === 'domestic' ? 'badge-domestic' : 'badge-dutyfree'}">${p.channel === 'domestic' ? '本土版' : '免税版'}</span>
                  <span data-bulk-profit="${escapeHtml(p.id)}" class="badge badge-normal num">利润 ${formatCny(calc.normalProfitCny, true)}</span>
                </div>
              </div>
            </div>
          </div>

          <div class="bulk-mobile-inputs">
            <div class="bulk-mobile-field">
              <label>原价 (${p.currency === 'CNY' ? '元' : '円'})</label>
              <input
                type="number"
                inputmode="decimal"
                class="bulk-table-input"
                value="${p.originalPrice}"
                data-bulk-id="${escapeHtml(p.id)}"
                data-bulk-col="orig-m"
                data-bulk-row="${idx}"
              />
            </div>
            <div class="bulk-mobile-field">
              <label>正常售价 (¥)</label>
              <input
                type="number"
                inputmode="decimal"
                class="bulk-table-input"
                value="${p.sellPriceCny ?? ''}"
                placeholder="正常价"
                data-bulk-id="${escapeHtml(p.id)}"
                data-bulk-col="sell-m"
                data-bulk-row="${idx}"
              />
            </div>
            <div class="bulk-mobile-field">
              <label>快速出手 (¥)</label>
              <input
                type="number"
                inputmode="decimal"
                class="bulk-table-input fast"
                value="${p.fastSellPriceCny ?? ''}"
                placeholder="可选"
                data-bulk-id="${escapeHtml(p.id)}"
                data-bulk-col="fast-m"
                data-bulk-row="${idx}"
              />
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  els.pageBulk.innerHTML = `
    <div class="card bulk-header-card">
      <div>
        <div style="font-size: 15px; font-weight: 800;">批量修改原价、正常出售价与快速出手价</div>
        <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
          输入即自动保存并同步云端；电脑端按 <strong>Enter</strong> 或 <strong>↑ / ↓</strong> 快速跳行录入，利润实时刷新。
        </div>
      </div>
      <div style="display: flex; gap: 6px; flex-wrap: wrap;">
        <span class="badge badge-dutyfree">免税版 ${getProductsByChannel('duty_free').length} 款</span>
        <span class="badge badge-domestic">本土版 ${getProductsByChannel('domestic').length} 款</span>
      </div>
    </div>

    <div class="card filter-toolbar">
      <div class="filter-left">
        <input
          id="bulkSearchInput"
          class="search-input"
          type="search"
          placeholder="搜索型号 / 品牌 / 备注..."
          value="${escapeHtml(ui.bulkSearch)}"
        />
        <div class="chip-row">
          <button type="button" class="chip ${ui.bulkChannel === 'ALL' ? 'active' : ''}" data-bulk-channel="ALL">全部渠道</button>
          <button type="button" class="chip ${ui.bulkChannel === 'duty_free' ? 'active' : ''}" data-bulk-channel="duty_free">仅免税版</button>
          <button type="button" class="chip ${ui.bulkChannel === 'domestic' ? 'active' : ''}" data-bulk-channel="domestic">仅本土版</button>
        </div>
      </div>
      <div class="filter-right">
        <div class="chip-row">
          <button type="button" class="chip ${ui.bulkBrand === 'ALL' ? 'active' : ''}" data-bulk-brand="ALL">全部品牌</button>
          ${brands
            .map(
              (b) =>
                `<button type="button" class="chip ${ui.bulkBrand === b ? 'active' : ''}" data-bulk-brand="${escapeHtml(b)}">${escapeHtml(b)}</button>`
            )
            .join('')}
        </div>
      </div>
    </div>

    <div class="card desktop-table-wrap bulk-desktop-wrap">
      <table class="rank-table">
        <thead>
          <tr>
            <th>预览图</th>
            <th>商品型号</th>
            <th>采购原价</th>
            <th>正常出售价 (¥)</th>
            <th>快速出手价 (¥)</th>
            <th>当前预估利润</th>
          </tr>
        </thead>
        <tbody>
          ${
            desktopRows ||
            `<tr><td colspan="6" class="empty-state">没有匹配的商品</td></tr>`
          }
        </tbody>
      </table>
    </div>

    <div class="bulk-mobile-list">
      ${mobileCards || `<div class="card empty-state">没有匹配的商品</div>`}
    </div>
  `;
}

// ========================
// 页面四：免税店优惠券
// ========================
function renderCouponsPage() {
  const coupons = state.coupons || [];

  const cardsHtml = coupons
    .map((c) => {
      const hasImg = Boolean(c.imageUrl && c.imageUrl.trim());
      return `
        <div class="coupon-card">
          <button
            type="button"
            class="coupon-thumb-btn"
            data-open-coupon="${escapeHtml(c.id)}"
            title="点击查看大图与可用范围"
          >
            ${
              hasImg
                ? `<img src="${escapeHtml(c.imageUrl)}" alt="${escapeHtml(c.name)}" loading="lazy" />`
                : `<div style="color: #94a3b8; font-size: 13px;">🖼️ 暂无图片</div>`
            }
            <span class="coupon-thumb-hint">点击查看大图</span>
          </button>

          <div class="coupon-card-body">
            <div class="coupon-card-title" data-open-coupon-title="${escapeHtml(c.id)}">
              ${escapeHtml(c.name)}
            </div>
            <div class="coupon-card-scope">
              <strong>可用范围：</strong>${escapeHtml(c.scope || '见图中商店')}
            </div>
            ${
              ui.isEditMode
                ? `
              <div class="coupon-card-actions">
                <button type="button" class="btn btn-sm" data-edit-coupon="${escapeHtml(c.id)}">编辑</button>
                <button type="button" class="btn btn-sm btn-danger" data-delete-coupon="${escapeHtml(c.id)}">删除</button>
              </div>`
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');

  els.pageCoupons.innerHTML = `
    <div class="card coupons-header-card">
      <div>
        <div style="font-size: 15px; font-weight: 800;">机场免税店优惠券汇总</div>
        <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
          点击任意优惠券图片或标题，即可查看高清大图与具体可用范围。
        </div>
      </div>
      ${
        ui.isEditMode
          ? `<button id="addCouponBtn" type="button" class="btn btn-primary btn-sm">+ 上传新优惠券</button>`
          : ''
      }
    </div>

    ${
      coupons.length > 0
        ? `<div class="coupon-grid">${cardsHtml}</div>`
        : `<div class="card empty-state"><div style="font-size: 26px; margin-bottom: 6px;">🎟️</div><div>暂无优惠券</div></div>`
    }
  `;
}

function renderActivePage() {
  if (ui.page === 'duty_free') renderDutyFreePage();
  else if (ui.page === 'domestic') renderDomesticPage();
  else if (ui.page === 'coupons') renderCouponsPage();
  else renderBulkPage();
}

function renderAll() {
  renderHeader();
  renderTabs();
  renderActivePage();
}

function switchPage(page) {
  if (!ui.isEditMode && page === 'bulk') {
    showToast('只读模式下无法使用批量改价，请先解锁编辑模式');
    page = 'duty_free';
  }
  ui.page = page;
  const hashMap = {
    duty_free: '#duty-free',
    domestic: '#domestic',
    bulk: '#bulk',
    coupons: '#coupons',
  };
  if (window.location.hash !== hashMap[page]) {
    history.replaceState(null, '', hashMap[page]);
  }
  renderTabs();
  renderActivePage();
}

// ========================
// 通用弹窗
// ========================
function openModal(title, bodyHtml, footerHtml = '') {
  els.modalTitle.textContent = title;
  els.modalBody.innerHTML = bodyHtml;
  els.modalFooter.innerHTML = footerHtml;
  els.modalBackdrop.classList.remove('hidden');
}

function closeModal() {
  els.modalBackdrop.classList.add('hidden');
  els.modalBody.innerHTML = '';
  els.modalFooter.innerHTML = '';
  ui.pendingImageProductId = null;
  ui.pendingCouponImageId = null;
}

function closeCouponLightbox() {
  if (!els.couponLightbox) return;
  els.couponLightbox.classList.add('hidden');
  els.couponLightboxContent.innerHTML = '';
}

// 1b. 全屏优惠券大图预览弹窗 & 编辑弹窗
function openCouponViewModal(couponId) {
  const coupon = (state.coupons || []).find((c) => c.id === couponId);
  if (!coupon) return;
  const hasImg = Boolean(coupon.imageUrl && coupon.imageUrl.trim());

  els.couponLightboxContent.innerHTML = `
    ${
      hasImg
        ? `<img id="couponLightboxImg" class="coupon-lightbox-img" src="${escapeHtml(coupon.imageUrl)}" alt="${escapeHtml(coupon.name)}" title="点击图片关闭" />`
        : `<div style="color: #cbd5e1; font-size: 16px;">暂无优惠券图片</div>`
    }
    <div class="coupon-lightbox-caption" id="couponLightboxCaption">
      <strong>${escapeHtml(coupon.name)}</strong>
      <span class="coupon-lightbox-scope">可用范围：${escapeHtml(coupon.scope || '见图中商店')}</span>
      ${
        ui.isEditMode
          ? `<button type="button" class="btn btn-sm" id="couponLightboxEditBtn">编辑</button>`
          : ''
      }
    </div>
  `;

  els.couponLightbox.classList.remove('hidden');

  const imgEl = document.getElementById('couponLightboxImg');
  if (imgEl) {
    imgEl.addEventListener('click', closeCouponLightbox);
  }
  const captionEl = document.getElementById('couponLightboxCaption');
  if (captionEl) {
    captionEl.addEventListener('click', (e) => e.stopPropagation());
  }
  const editBtn = document.getElementById('couponLightboxEditBtn');
  if (editBtn) {
    editBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeCouponLightbox();
      openCouponEditModal(coupon.id);
    });
  }
}

function openCouponEditModal(couponId = null) {
  if (!ui.isEditMode) return;
  const isEdit = Boolean(couponId);
  const existing = isEdit ? (state.coupons || []).find((c) => c.id === couponId) : null;
  const c = existing || { id: '', name: '', scope: '见图中商店', imageUrl: '' };

  const bodyHtml = `
    <div class="form-grid">
      <div class="form-field full">
        <label>优惠券名称 *</label>
        <input id="cfName" type="text" placeholder="如：ANA预约8%免税店优惠券（成田可用）" value="${escapeHtml(c.name)}" />
      </div>
      <div class="form-field full">
        <label>可用范围 *</label>
        <input id="cfScope" type="text" placeholder="如：见图中商店 / 羽田T3 109ANA免税店可用" value="${escapeHtml(c.scope)}" />
      </div>
      <div class="form-field full">
        <label>优惠券图片</label>
        <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 4px;">
          <button id="cfUploadBtn" type="button" class="btn btn-sm btn-primary">📷 从手机/电脑选图上传</button>
          <span id="cfUploadStatus" class="form-hint">${c.imageUrl?.startsWith('data:') ? '已选择本地压缩图片' : ''}</span>
        </div>
        <input id="cfImgUrl" type="text" placeholder="./images/xxx.jpg 或 https://..." value="${escapeHtml(c.imageUrl && !c.imageUrl.startsWith('data:') ? c.imageUrl : '')}" />
      </div>
    </div>
  `;

  openModal(
    isEdit ? `编辑优惠券 · ${c.name}` : '上传新优惠券',
    bodyHtml,
    `
      <button type="button" class="btn" id="cfCancelBtn">取消</button>
      <button type="button" class="btn btn-primary" id="cfSaveBtn">${isEdit ? '保存修改' : '添加优惠券'}</button>
    `
  );

  let tempDataUrl = c.imageUrl?.startsWith('data:') ? c.imageUrl : '';
  ui.pendingCouponImageId = 'modal_temp';

  document.getElementById('cfUploadBtn').addEventListener('click', () => {
    els.couponImageUploadInput.value = '';
    els.couponImageUploadInput.click();
  });

  els.couponImageUploadInput.onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      showToast('正在压缩优惠券图片...');
      tempDataUrl = await compressImageFile(file);
      const statusEl = document.getElementById('cfUploadStatus');
      if (statusEl) statusEl.textContent = `已加载：${file.name}`;
      showToast('图片已就绪，点击保存即可');
    } catch (err) {
      showToast(`图片处理失败：${err.message}`);
    }
  };

  document.getElementById('cfCancelBtn').addEventListener('click', closeModal);
  document.getElementById('cfSaveBtn').addEventListener('click', () => {
    const name = document.getElementById('cfName').value.trim();
    const scope = document.getElementById('cfScope').value.trim() || '见图中商店';
    const urlInput = document.getElementById('cfImgUrl').value.trim();
    if (!name) {
      showToast('请填写优惠券名称');
      return;
    }
    const finalImg = urlInput || tempDataUrl || '';
    if (!Array.isArray(state.coupons)) state.coupons = [];

    if (existing) {
      existing.name = name;
      existing.scope = scope;
      existing.imageUrl = finalImg;
    } else {
      state.coupons.push({
        id: `coupon-${Date.now()}`,
        name,
        scope,
        imageUrl: finalImg,
      });
    }
    saveState(state, { immediateRemote: true });
    closeModal();
    renderAll();
    showToast(existing ? '优惠券已更新' : '已添加新优惠券');
  });
}

// 1. 商品预览图弹窗（编辑模式下支持选图/填路径；只读模式下仅看大图）
function openImageModal(productId) {
  const product = state.products.find((p) => p.id === productId);
  if (!product) return;
  ui.pendingImageProductId = product.id;

  const hasImg = Boolean(product.imageUrl && product.imageUrl.trim());
  const stageHtml = hasImg
    ? `
      <div class="image-preview-stage has-image">
        <img id="modalPreviewImg" src="${escapeHtml(product.imageUrl)}" alt="${escapeHtml(product.name)}" />
      </div>`
    : `
      <div class="image-preview-stage">
        <div style="font-size: 36px;">🖼️</div>
        <div style="font-weight: 700; color: var(--text);">暂未添加预览图</div>
        ${
          ui.isEditMode
            ? `
        <div style="font-size: 12px; max-width: 420px;">
          你可以点击下方 <strong>从手机/电脑选图</strong> 直接上传（会自动压缩以便云端同步），
          或者把图片放入项目的 <code>images/</code> 文件夹后填写相对路径（如 <code>./images/peace.jpg</code>）。
        </div>`
            : `<div style="font-size: 12px; max-width: 420px;">当前为只读模式，如需上传图片请先输入密码切换至编辑模式。</div>`
        }
      </div>`;

  const editControlsHtml = ui.isEditMode
    ? `
    <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center;">
      <button id="modalUploadImgBtn" type="button" class="btn btn-primary">
        📷 从手机/电脑选图上传
      </button>
      ${hasImg ? '<button id="modalRemoveImgBtn" type="button" class="btn btn-danger">清除当前图片</button>' : ''}
    </div>
    <div class="form-field">
      <label>或手动填入图片 URL / 本地相对路径</label>
      <input
        id="modalImgUrlInput"
        type="text"
        placeholder="例如：./images/iqos-terea.jpg 或 https://..."
        value="${escapeHtml(product.imageUrl && !product.imageUrl.startsWith('data:') ? product.imageUrl : '')}"
      />
      <div class="form-hint">
        ${product.imageUrl?.startsWith('data:') ? '当前已使用本地上传的压缩图片（已自动保存同步）。' : '支持项目 images/ 目录下的相对路径或任意公开图片链接。'}
      </div>
    </div>`
    : '';

  const bodyHtml = `${stageHtml}${editControlsHtml}`;

  openModal(
    `预览图 · ${product.name}`,
    bodyHtml,
    ui.isEditMode
      ? `
      <button type="button" class="btn" id="modalCancelBtn">关闭</button>
      <button type="button" class="btn btn-primary" id="modalSaveImgUrlBtn">保存路径</button>
    `
      : `<button type="button" class="btn" id="modalCancelBtn">关闭</button>`
  );

  document.getElementById('modalCancelBtn').addEventListener('click', closeModal);

  if (!ui.isEditMode) return;

  document.getElementById('modalUploadImgBtn').addEventListener('click', () => {
    els.imageUploadInput.value = '';
    els.imageUploadInput.click();
  });

  const removeBtn = document.getElementById('modalRemoveImgBtn');
  if (removeBtn) {
    removeBtn.addEventListener('click', () => {
      product.imageUrl = '';
      saveState(state);
      renderAll();
      openImageModal(product.id);
      showToast('已清除预览图');
    });
  }

  document.getElementById('modalSaveImgUrlBtn').addEventListener('click', () => {
    const url = document.getElementById('modalImgUrlInput').value.trim();
    if (!url && product.imageUrl?.startsWith('data:')) {
      closeModal();
      return;
    }
    product.imageUrl = url;
    saveState(state);
    renderAll();
    closeModal();
    showToast(url ? '预览图已保存' : '已清空预览图');
  });
}

// 压缩本地选择的图片（最大边 720px，JPEG 0.78，确保体积小巧可同步到 Redis / localStorage）
function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('无法解析该图片格式'));
      img.onload = () => {
        const maxSide = 720;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        resolve(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// 2. 新增 / 复制 / 编辑商品弹窗
function openProductModal(productId = null, duplicateFromId = null) {
  const isEdit = Boolean(productId);
  const existing = isEdit ? state.products.find((p) => p.id === productId) : null;
  const source = duplicateFromId ? state.products.find((p) => p.id === duplicateFromId) : null;
  const isDuplicate = Boolean(source);
  const defaultChannel = ui.page === 'domestic' ? 'domestic' : 'duty_free';

  const p = existing || (source ? { ...source, name: `${source.name}（新款式）`, imageUrl: '' } : null) || {
    name: '',
    brand: '和平',
    channel: defaultChannel,
    currency: 'JPY',
    originalPrice: 6000,
    noCoupon: false,
    discountNote: '',
    sellPriceCny: '',
    fastSellPriceCny: '',
    popularFlavors: '',
    notes: '',
    imageUrl: '',
  };

  const brandOptions = BRAND_CATEGORIES.map(
    (b) => `<option value="${escapeHtml(b)}" ${p.brand === b ? 'selected' : ''}>${escapeHtml(b)}</option>`
  ).join('');

  const bodyHtml = `
    <div class="form-grid">
      <div class="form-field full">
        <label>商品型号名称 *</label>
        <input id="pfName" type="text" placeholder="如：和平金顶（机场免税）或 七星软包14mg（本土版）" value="${escapeHtml(p.name)}" />
        <div class="form-hint">提示：名称包含“免税”时自动识别为免税版（不含税原价），包含“本土”时自动识别为本土版（含税原价）。</div>
      </div>

      <div class="form-field">
        <label>购买渠道（决定显示在哪个页面）</label>
        <select id="pfChannel">
          <option value="duty_free" ${p.channel === 'duty_free' ? 'selected' : ''}>免税版（原价不含税，支持 4 档免税折扣）</option>
          <option value="domestic" ${p.channel === 'domestic' ? 'selected' : ''}>本土版（原价含税，支持 ÷1.1 退税切换）</option>
        </select>
      </div>

      <div class="form-field">
        <label>品牌分类</label>
        <select id="pfBrand">${brandOptions}</select>
      </div>

      <div class="form-field">
        <label>采购原价 *</label>
        <input id="pfOrig" type="number" step="10" min="0" value="${p.originalPrice}" />
      </div>

      <div class="form-field">
        <label>原价币种</label>
        <select id="pfCurrency">
          <option value="JPY" ${p.currency !== 'CNY' ? 'selected' : ''}>日元 (JPY)</option>
          <option value="CNY" ${p.currency === 'CNY' ? 'selected' : ''}>人民币 (CNY，如中国机场免税)</option>
        </select>
      </div>

      <div class="form-field">
        <label>正常出售价格（人民币 ¥）</label>
        <input id="pfSell" type="number" step="5" min="0" placeholder="如：420" value="${p.sellPriceCny ?? ''}" />
      </div>

      <div class="form-field">
        <label>快速出手价 / 回收价（人民币 ¥，可选）</label>
        <input id="pfFast" type="number" step="5" min="0" placeholder="如：400" value="${p.fastSellPriceCny ?? ''}" />
      </div>

      <div class="form-field full">
        <label class="toggle-label" style="font-size: 13px; color: var(--text);">
          <input id="pfNoCoupon" type="checkbox" ${p.noCoupon ? 'checked' : ''} />
          <strong>不可用各类优惠券</strong>（勾选后，免税版始终按免税原价购买，不参与 10%/8%/5% 折扣）
        </label>
      </div>

      <div class="form-field full">
        <label>固定折扣率（可选，如固定 85 折填 0.85；留空则跟随顶部免税优惠方案）</label>
        <input id="pfFixedDiscount" type="number" step="0.01" min="0.1" max="0.99" placeholder="例如 0.85 代表固定 15% OFF" value="${p.fixedDiscountRate ?? ''}" />
      </div>

      <div class="form-field full">
        <label>折扣说明</label>
        <input id="pfDiscountNote" type="text" placeholder="如：不可用各类优惠券 / 网上预约3件85折" value="${escapeHtml(p.discountNote)}" />
      </div>

      <div class="form-field full">
        <label>易出手口味</label>
        <input id="pfFlavors" type="text" placeholder="如：淡原味、浓薄荷 / 软包 14mg" value="${escapeHtml(p.popularFlavors)}" />
      </div>

      <div class="form-field full">
        <label>备注 / 采购情报</label>
        <textarea id="pfNotes" rows="2" placeholder="如：堂吉诃德有卖 / 海关限2 / 回收渠道">${escapeHtml(p.notes)}</textarea>
      </div>

      <div class="form-field full">
        <label>预览图路径或 URL（可选，也可点击列表缩略图上传）</label>
        <input id="pfImg" type="text" placeholder="./images/xxx.jpg 或 https://..." value="${escapeHtml(p.imageUrl && !p.imageUrl.startsWith('data:') ? p.imageUrl : '')}" />
      </div>
    </div>
  `;

  openModal(
    isEdit ? `编辑商品 · ${p.name}` : isDuplicate ? `复制为新商品 · ${source.name}` : '新增香烟商品',
    bodyHtml,
    `
      ${isEdit ? '<button type="button" class="btn btn-danger" id="pfDeleteBtn" style="margin-right: auto;">删除商品</button>' : ''}
      <button type="button" class="btn" id="pfCancelBtn">取消</button>
      <button type="button" class="btn btn-primary" id="pfSaveBtn">${isEdit ? '保存修改' : isDuplicate ? '保存为新商品' : '添加商品'}</button>
    `
  );

  // 根据名称中的“免税”/“本土”自动联动渠道下拉框
  const nameInput = document.getElementById('pfName');
  const chanSelect = document.getElementById('pfChannel');
  const discountNoteInput = document.getElementById('pfDiscountNote');
  const noCouponCheck = document.getElementById('pfNoCoupon');

  if (isDuplicate && nameInput) {
    nameInput.focus();
    nameInput.select();
  }

  nameInput.addEventListener('input', () => {
    const detected = detectChannelFromName(nameInput.value);
    if (detected) chanSelect.value = detected;
  });

  discountNoteInput.addEventListener('input', () => {
    if (discountNoteInput.value.includes('不可用各类优惠券')) {
      noCouponCheck.checked = true;
    }
  });

  document.getElementById('pfCancelBtn').addEventListener('click', closeModal);

  const delBtn = document.getElementById('pfDeleteBtn');
  if (delBtn && existing) {
    delBtn.addEventListener('click', () => {
      if (!confirm(`确定删除「${existing.name}」吗？`)) return;
      state.products = state.products.filter((item) => item.id !== existing.id);
      saveState(state);
      closeModal();
      renderAll();
      showToast('商品已删除');
    });
  }

  document.getElementById('pfSaveBtn').addEventListener('click', () => {
    const name = nameInput.value.trim();
    const orig = Number(document.getElementById('pfOrig').value);
    if (!name) {
      showToast('请填写商品型号名称');
      return;
    }
    if (!Number.isFinite(orig) || orig < 0) {
      showToast('请填写有效的采购原价');
      return;
    }

    const sellRaw = document.getElementById('pfSell').value.trim();
    const fastRaw = document.getElementById('pfFast').value.trim();
    const fixedRaw = document.getElementById('pfFixedDiscount').value.trim();
    const fixedVal = fixedRaw !== '' && Number(fixedRaw) > 0 && Number(fixedRaw) < 1 ? Number(fixedRaw) : null;
    const imgInputVal = document.getElementById('pfImg').value.trim();
    const discountNote = discountNoteInput.value.trim();
    const noCoupon = noCouponCheck.checked || discountNote.includes('不可用各类优惠券');

    const updated = {
      id: existing ? existing.id : `cig-${Date.now()}`,
      name,
      brand: document.getElementById('pfBrand').value || '其他',
      channel: chanSelect.value === 'domestic' ? 'domestic' : 'duty_free',
      currency: document.getElementById('pfCurrency').value === 'CNY' ? 'CNY' : 'JPY',
      originalPrice: orig,
      noCoupon,
      fixedDiscountRate: fixedVal,
      discountNote,
      sellPriceCny: sellRaw !== '' && Number(sellRaw) > 0 ? Number(sellRaw) : null,
      fastSellPriceCny: fastRaw !== '' && Number(fastRaw) > 0 ? Number(fastRaw) : null,
      popularFlavors: document.getElementById('pfFlavors').value.trim(),
      notes: document.getElementById('pfNotes').value.trim(),
      imageUrl: imgInputVal || (existing?.imageUrl?.startsWith('data:') ? existing.imageUrl : ''),
    };

    if (existing) {
      Object.assign(existing, updated);
    } else if (source) {
      const idx = state.products.findIndex((item) => item.id === source.id);
      if (idx >= 0) {
        state.products.splice(idx + 1, 0, updated);
      } else {
        state.products.unshift(updated);
      }
      ui.page = updated.channel;
    } else {
      state.products.unshift(updated);
      ui.page = updated.channel;
    }

    saveState(state);
    closeModal();
    renderAll();
    showToast(existing ? '商品已更新' : isDuplicate ? '已复制并添加新款式' : '已添加新商品');
  });
}

// 3. 备忘 / 设置弹窗（只读模式下仅展示备忘，不提供修改）
function openSettingsModal() {
  if (!ui.isEditMode) {
    const notesLines = String(state.config.buyingNotes || '暂无采购备忘')
      .split('\n')
      .filter((l) => l.trim())
      .map((l) => `<li style="margin-bottom: 6px;">${escapeHtml(l)}</li>`)
      .join('');

    const bodyHtml = `
      <div style="background: var(--surface-subtle); border: 1px solid var(--border); border-radius: 10px; padding: 12px; font-size: 13px;">
        <div style="font-weight: 700; margin-bottom: 6px;">单条额外固定成本：${formatCny(state.config.extraFeeCny ?? 0)}</div>
        <div style="font-weight: 700; margin: 10px 0 6px;">采购备忘录 & 海关/免税店情报</div>
        <ul style="margin: 0; padding-left: 18px; color: var(--text-secondary); line-height: 1.6;">
          ${notesLines}
        </ul>
      </div>
    `;
    openModal('采购备忘（只读）', bodyHtml, `<button type="button" class="btn" id="setCancelBtn">关闭</button>`);
    document.getElementById('setCancelBtn').addEventListener('click', closeModal);
    return;
  }

  const bodyHtml = `
    <div class="form-grid">
      <div class="form-field full">
        <label>单条额外固定成本（如国内快递运费，人民币 ¥，默认 0）</label>
        <input id="setExtraFee" type="number" step="1" min="0" value="${state.config.extraFeeCny ?? 0}" />
        <div class="form-hint">设为 0 与原表格利润公式完全一致；如果平时包邮发货可填入如 10 或 12，所有利润自动扣除。</div>
      </div>

      <div class="form-field full">
        <label>采购备忘录 & 海关/免税店情报</label>
        <textarea id="setBuyingNotes" rows="7">${escapeHtml(state.config.buyingNotes || '')}</textarea>
      </div>
    </div>
  `;

  openModal(
    '采购备忘与计算设置',
    bodyHtml,
    `
      <button type="button" class="btn" id="setCancelBtn">取消</button>
      <button type="button" class="btn btn-primary" id="setSaveBtn">保存设置</button>
    `
  );

  document.getElementById('setCancelBtn').addEventListener('click', closeModal);
  document.getElementById('setSaveBtn').addEventListener('click', () => {
    const fee = Math.max(0, Number(document.getElementById('setExtraFee').value) || 0);
    state.config.extraFeeCny = fee;
    state.config.buyingNotes = document.getElementById('setBuyingNotes').value.trim();
    saveState(state);
    closeModal();
    renderAll();
    showToast('设置已保存并同步');
  });
}

// 4. 备份与云同步弹窗
function openDataModal() {
  const modeDesc =
    currentStorageMode === 'upstash'
      ? '已连接 Vercel Upstash Redis 云端数据库，电脑与手机修改自动同步（独立存储 Key，不与羽球拍数据冲突）。'
      : currentStorageMode === 'local_file'
        ? '当前为本地预览服务器模式，数据自动保存至项目目录 local_data.json。部署到 Vercel 并绑定 Upstash Redis 即可实现跨设备云同步。'
        : '当前仅保存在当前浏览器本地缓存。在 Vercel 项目 Storage 中关联 Upstash Redis 即可开启手机/电脑实时云同步。';

  const bodyHtml = `
    <div style="background: var(--surface-subtle); border: 1px solid var(--border); border-radius: 10px; padding: 12px; font-size: 13px;">
      <div style="font-weight: 700; margin-bottom: 4px;">云同步状态</div>
      <div style="color: var(--text-secondary);">${modeDesc}</div>
    </div>

    <div style="display: flex; flex-wrap: wrap; gap: 8px;">
      <button id="dataExportBtn" type="button" class="btn btn-primary">导出 JSON 备份</button>
      <button id="dataImportBtn" type="button" class="btn">导入 JSON 恢复</button>
      <button id="dataForcePullBtn" type="button" class="btn">立即从云端拉取</button>
      <button id="dataResetBtn" type="button" class="btn btn-danger" style="margin-left: auto;">恢复初始表格数据</button>
    </div>
  `;

  openModal('数据备份与云同步', bodyHtml, `<button type="button" class="btn" id="dataCloseBtn">关闭</button>`);

  document.getElementById('dataCloseBtn').addEventListener('click', closeModal);
  document.getElementById('dataExportBtn').addEventListener('click', () => {
    exportStateAsJson(state);
    showToast('已下载 JSON 备份文件');
  });
  document.getElementById('dataImportBtn').addEventListener('click', () => {
    els.importFileInput.value = '';
    els.importFileInput.click();
  });
  document.getElementById('dataForcePullBtn').addEventListener('click', async () => {
    await bootstrapRemoteSync(false);
    closeModal();
    showToast('已拉取最新云端数据');
  });
  document.getElementById('dataResetBtn').addEventListener('click', async () => {
    if (!confirm('确定清空自定义修改并恢复为初始 23 款香烟数据吗？')) return;
    state = await resetState();
    closeModal();
    renderAll();
    showToast('已恢复初始数据');
  });
}

// ========================
// 卡组织实时汇率拉取 (/api/rates)
// ========================
async function syncRatesFromServer(silent = false) {
  if (!silent) {
    els.syncRateBtn.disabled = true;
    els.syncRateBtn.textContent = '同步中...';
  }
  try {
    const data = await fetchCardNetworkRates();
    const { rates, updatedAt } = data;

    if (rates.visa?.rate) {
      state.config.rates.visa.value = rates.visa.rate;
      state.config.rates.visa.source = rates.visa.source || 'Visa 实时汇率';
      state.config.rates.visa.detail = rates.visa.visaCnyCardRate
        ? `人民币卡参考 ${rates.visa.visaCnyCardRate}`
        : '';
      state.config.rates.visa.updatedAt = updatedAt;
    }

    if (rates.unionpay?.rate) {
      state.config.rates.unionpay.value = rates.unionpay.rate;
      state.config.rates.unionpay.source = rates.unionpay.source || '银联实时汇率';
      state.config.rates.unionpay.detail = '';
      state.config.rates.unionpay.updatedAt = updatedAt;
    }

    if (rates.cash?.rate) {
      state.config.rates.cash.bocRef = rates.cash.rate;
      if (!state.config.rates.cash.manualLocked) {
        state.config.rates.cash.value = rates.cash.rate;
        state.config.rates.cash.source = rates.cash.source || '中行日元现汇卖出参考';
        state.config.rates.cash.updatedAt = updatedAt;
      } else {
        state.config.rates.cash.detail = `中行现汇参考 ${rates.cash.rate}`;
      }
    }

    if (ui.isEditMode) {
      saveState(state);
    }
    renderAll();
    if (!silent) {
      showToast('已同步最新 Visa / 银联 / 银行日元汇率');
    }
  } catch (err) {
    if (!silent) {
      showToast(`汇率拉取失败：${err.message || '请稍后重试'}`);
    }
  } finally {
    els.syncRateBtn.disabled = false;
    els.syncRateBtn.textContent = '同步卡组织汇率';
  }
}

// 5. 解锁编辑模式密码弹窗
function openUnlockModal() {
  const bodyHtml = `
    <div style="font-size: 13px; color: var(--text-secondary);">
      当前为<strong>只读模式</strong>，可自由切换汇率渠道、免税方案与退税开关查看利润，但无法修改价格或商品数据。
    </div>
    <div class="form-field">
      <label for="unlockPasswordInput">请输入编辑密码</label>
      <input
        id="unlockPasswordInput"
        type="password"
        placeholder="输入密码解锁编辑权限"
        autocomplete="current-password"
      />
      <div id="unlockErrorMsg" class="form-hint" style="color: var(--profit-loss); display: none;"></div>
    </div>
  `;

  openModal(
    '开启编辑模式',
    bodyHtml,
    `
      <button type="button" class="btn" id="unlockCancelBtn">取消</button>
      <button type="button" class="btn btn-primary" id="unlockConfirmBtn">确认解锁</button>
    `
  );

  const pwdInput = document.getElementById('unlockPasswordInput');
  const errMsg = document.getElementById('unlockErrorMsg');
  const confirmBtn = document.getElementById('unlockConfirmBtn');

  setTimeout(() => pwdInput?.focus(), 30);

  const tryUnlock = () => {
    if (pwdInput.value === EDIT_PASSWORD) {
      ui.isEditMode = true;
      try {
        sessionStorage.setItem(EDIT_SESSION_KEY, '1');
      } catch {
        // 忽略 sessionStorage 限制
      }
      closeModal();
      renderAll();
      showToast('已解锁编辑模式');
    } else {
      errMsg.textContent = '密码错误，请重试';
      errMsg.style.display = 'block';
      pwdInput.focus();
      pwdInput.select();
    }
  };

  document.getElementById('unlockCancelBtn').addEventListener('click', closeModal);
  confirmBtn.addEventListener('click', tryUnlock);
  pwdInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      tryUnlock();
    }
  });
}

// ========================
// 事件绑定
// ========================
els.toggleEditModeBtn?.addEventListener('click', () => {
  if (ui.isEditMode) {
    ui.isEditMode = false;
    try {
      sessionStorage.removeItem(EDIT_SESSION_KEY);
    } catch {
      // 忽略
    }
    if (ui.page === 'bulk') {
      ui.page = 'duty_free';
      history.replaceState(null, '', '#duty-free');
    }
    renderAll();
    showToast('已切换回只读模式');
  } else {
    openUnlockModal();
  }
});

els.rateChannelGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-rate-channel]');
  if (!btn) return;
  const ch = btn.dataset.rateChannel;
  if (ch && state.config.rates[ch]) {
    state.config.activeRateChannel = ch;
    if (ui.isEditMode) {
      saveState(state);
    }
    renderAll();
  }
});

els.exchangeRateInput.addEventListener('change', () => {
  if (!ui.isEditMode) return;
  const val = Number(els.exchangeRateInput.value);
  const activeId = state.config.activeRateChannel || 'unionpay';
  if (val > 0.005 && val < 0.25) {
    state.config.rates[activeId].value = val;
    state.config.rates[activeId].source = '手动输入';
    if (activeId === 'cash') {
      state.config.rates.cash.manualLocked = true;
    }
    saveState(state);
    renderAll();
    showToast(`已更新汇率：${val}`);
  }
});

els.syncRateBtn.addEventListener('click', () => syncRatesFromServer(false));

els.tabDutyFreeBtn.addEventListener('click', () => switchPage('duty_free'));
els.tabDomesticBtn.addEventListener('click', () => switchPage('domestic'));
els.tabBulkBtn.addEventListener('click', () => switchPage('bulk'));
els.tabCouponsBtn?.addEventListener('click', () => switchPage('coupons'));

els.openSettingsBtn.addEventListener('click', openSettingsModal);
els.openAddProductBtn.addEventListener('click', () => openProductModal(null));
els.openDataBtn.addEventListener('click', openDataModal);

els.modalCloseBtn.addEventListener('click', closeModal);
els.modalBackdrop.addEventListener('click', (e) => {
  if (e.target === els.modalBackdrop) closeModal();
});
els.couponLightboxCloseBtn?.addEventListener('click', closeCouponLightbox);
els.couponLightbox?.addEventListener('click', (e) => {
  if (e.target === els.couponLightbox || e.target === els.couponLightboxContent) {
    closeCouponLightbox();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (els.couponLightbox && !els.couponLightbox.classList.contains('hidden')) {
      closeCouponLightbox();
    } else if (!els.modalBackdrop.classList.contains('hidden')) {
      closeModal();
    }
  }
});

// JSON 备份导入
els.importFileInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    state = parseImportedJson(text);
    saveState(state, { immediateRemote: true });
    closeModal();
    renderAll();
    showToast(`成功导入 ${state.products.length} 款商品`);
  } catch (err) {
    showToast(`导入失败：${err.message}`);
  }
});

// 本地选择图片并自动压缩保存
els.imageUploadInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file || !ui.pendingImageProductId) return;
  const product = state.products.find((p) => p.id === ui.pendingImageProductId);
  if (!product) return;

  try {
    showToast('正在压缩并保存图片...');
    const dataUrl = await compressImageFile(file);
    product.imageUrl = dataUrl;
    saveState(state, { immediateRemote: true });
    renderAll();
    openImageModal(product.id);
    showToast(`已为「${product.name}」添加预览图`);
  } catch (err) {
    showToast(`图片处理失败：${err.message}`);
  }
});

// 主内容区点击委托
document.querySelector('main').addEventListener('click', (e) => {
  // 点击优惠券标题也可查看大图
  const couponTitle = e.target.closest('[data-open-coupon-title]');
  if (couponTitle) {
    openCouponViewModal(couponTitle.dataset.openCouponTitle);
    return;
  }

  const target = e.target.closest('button');
  if (!target) return;

  if (target.id === 'addCouponBtn') {
    openCouponEditModal(null);
    return;
  }
  if (target.dataset.openCoupon) {
    openCouponViewModal(target.dataset.openCoupon);
    return;
  }
  if (target.dataset.editCoupon) {
    openCouponEditModal(target.dataset.editCoupon);
    return;
  }
  if (target.dataset.deleteCoupon) {
    const cid = target.dataset.deleteCoupon;
    const c = (state.coupons || []).find((item) => item.id === cid);
    if (c && confirm(`确定删除优惠券「${c.name}」吗？`)) {
      state.coupons = state.coupons.filter((item) => item.id !== cid);
      saveState(state, { immediateRemote: true });
      renderAll();
      showToast('已删除优惠券');
    }
    return;
  }

  // 切换免税版 4 档优惠方案
  if (target.dataset.selectScheme) {
    ui.dutyFreeSchemeId = target.dataset.selectScheme;
    renderDutyFreePage();
    return;
  }

  // 切换本土版是否可退税
  if (target.dataset.domesticTaxfree !== undefined) {
    ui.domesticTaxFree = target.dataset.domesticTaxfree === 'true';
    renderDomesticPage();
    return;
  }

  // 切换正常价 / 快速出手价口径
  if (target.dataset.priceBasis) {
    ui.priceBasis = target.dataset.priceBasis;
    renderActivePage();
    return;
  }

  // 品牌筛选
  if (target.dataset.dfBrand) {
    ui.dfBrand = target.dataset.dfBrand;
    renderDutyFreePage();
    return;
  }
  if (target.dataset.dmBrand) {
    ui.dmBrand = target.dataset.dmBrand;
    renderDomesticPage();
    return;
  }
  if (target.dataset.bulkChannel) {
    ui.bulkChannel = target.dataset.bulkChannel;
    renderBulkPage();
    return;
  }
  if (target.dataset.bulkBrand) {
    ui.bulkBrand = target.dataset.bulkBrand;
    renderBulkPage();
    return;
  }

  // 展开/收起算账明细
  if (target.dataset.toggleBd) {
    const [ch, id] = target.dataset.toggleBd.split(':');
    const set = ch === 'domestic' ? ui.expandedDmIds : ui.expandedDfIds;
    set.has(id) ? set.delete(id) : set.add(id);
    renderActivePage();
    return;
  }

  // 打开商品预览图弹窗
  if (target.dataset.openImage) {
    openImageModal(target.dataset.openImage);
    return;
  }

  // 复制商品为新款式
  if (target.dataset.duplicateProduct) {
    openProductModal(null, target.dataset.duplicateProduct);
    return;
  }

  // 编辑商品
  if (target.dataset.editProduct) {
    openProductModal(target.dataset.editProduct);
  }
});

// 搜索框与批量改价实时输入（保持输入框焦点不丢失）
document.querySelector('main').addEventListener('input', (e) => {
  const el = e.target;

  if (el.id === 'dfSearchInput') {
    const pos = el.selectionStart;
    ui.dfSearch = el.value;
    renderDutyFreePage();
    const next = document.getElementById('dfSearchInput');
    if (next) {
      next.focus();
      next.setSelectionRange(pos, pos);
    }
    return;
  }

  if (el.id === 'dmSearchInput') {
    const pos = el.selectionStart;
    ui.dmSearch = el.value;
    renderDomesticPage();
    const next = document.getElementById('dmSearchInput');
    if (next) {
      next.focus();
      next.setSelectionRange(pos, pos);
    }
    return;
  }

  if (el.id === 'bulkSearchInput') {
    const pos = el.selectionStart;
    ui.bulkSearch = el.value;
    renderBulkPage();
    const next = document.getElementById('bulkSearchInput');
    if (next) {
      next.focus();
      next.setSelectionRange(pos, pos);
    }
    return;
  }

  // 批量改价实时保存与局部利润刷新
  if (el.dataset.bulkId) {
    const product = state.products.find((p) => p.id === el.dataset.bulkId);
    if (!product) return;
    const col = el.dataset.bulkCol || '';
    const raw = el.value.trim();

    if (col.startsWith('orig')) {
      const val = Number(raw);
      if (Number.isFinite(val) && val >= 0) {
        product.originalPrice = val;
      }
    } else if (col.startsWith('sell')) {
      product.sellPriceCny = raw !== '' && Number(raw) > 0 ? Number(raw) : null;
    } else if (col.startsWith('fast')) {
      product.fastSellPriceCny = raw !== '' && Number(raw) > 0 ? Number(raw) : null;
    }

    const calc = calcProductProfit(product, state.config, {
      domesticTaxFree: ui.domesticTaxFree,
      dutyFreeSchemeId: ui.dutyFreeSchemeId,
      priceBasis: 'normal',
    });

    document.querySelectorAll(`[data-bulk-profit="${product.id}"]`).forEach((node) => {
      if (node.classList.contains('badge')) {
        node.textContent = `利润 ${formatCny(calc.normalProfitCny, true)}`;
      } else {
        node.textContent = formatCny(calc.normalProfitCny, true);
        node.className = getProfitClass(calc.normalProfitCny);
      }
    });
    document.querySelectorAll(`[data-bulk-cost="${product.id}"]`).forEach((node) => {
      node.textContent = `成本 ${formatCny(calc.totalCostCny)} · ${formatPct(calc.normalPremiumPct)}`;
    });

    saveState(state);
    el.classList.add('bulk-saved-flash');
    setTimeout(() => el.classList.remove('bulk-saved-flash'), 450);
  }
});

// 筛选器与表格内联改价
document.querySelector('main').addEventListener('change', (e) => {
  const el = e.target;

  if (el.id === 'dfCouponOnlyCheck') {
    ui.dfCouponOnly = el.checked;
    renderDutyFreePage();
    return;
  }
  if (el.id === 'dfPositiveOnlyCheck') {
    ui.dfPositiveOnly = el.checked;
    renderDutyFreePage();
    return;
  }
  if (el.id === 'dfSortSelect') {
    ui.dfSortBy = el.value;
    renderDutyFreePage();
    return;
  }
  if (el.id === 'dmPositiveOnlyCheck') {
    ui.dmPositiveOnly = el.checked;
    renderDomesticPage();
    return;
  }
  if (el.id === 'dmSortSelect') {
    ui.dmSortBy = el.value;
    renderDomesticPage();
    return;
  }

  // 表格内联修改原价
  if (el.dataset.inlineOrig) {
    const product = state.products.find((p) => p.id === el.dataset.inlineOrig);
    const val = Number(el.value);
    if (product && Number.isFinite(val) && val >= 0) {
      product.originalPrice = val;
      saveState(state);
      renderActivePage();
      showToast(`${product.name} 原价已更新`);
    }
    return;
  }

  // 表格内联修改正常出售价
  if (el.dataset.inlineSell) {
    const product = state.products.find((p) => p.id === el.dataset.inlineSell);
    const raw = el.value.trim();
    if (product) {
      product.sellPriceCny = raw !== '' && Number(raw) > 0 ? Number(raw) : null;
      saveState(state);
      renderActivePage();
      showToast(`${product.name} 正常售价已保存`);
    }
    return;
  }

  // 表格内联修改快速出手价
  if (el.dataset.inlineFast) {
    const product = state.products.find((p) => p.id === el.dataset.inlineFast);
    const raw = el.value.trim();
    if (product) {
      product.fastSellPriceCny = raw !== '' && Number(raw) > 0 ? Number(raw) : null;
      saveState(state);
      renderActivePage();
      showToast(`${product.name} 快速出手价已保存`);
    }
  }
});

// 批量改价键盘快捷键：Enter / ArrowDown 跳下一行，ArrowUp 跳上一行
document.querySelector('main').addEventListener('keydown', (e) => {
  const el = e.target;
  if (el.dataset.bulkCol && (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    e.preventDefault();
    const row = Number(el.dataset.bulkRow);
    const nextRow = e.key === 'ArrowUp' ? row - 1 : row + 1;
    const nextInput = document.querySelector(
      `[data-bulk-col="${el.dataset.bulkCol}"][data-bulk-row="${nextRow}"]`
    );
    if (nextInput) {
      nextInput.focus();
      nextInput.select();
    } else {
      el.blur();
      showToast('已保存');
    }
    return;
  }

  if (
    e.key === 'Enter' &&
    (el.dataset.inlineOrig || el.dataset.inlineSell || el.dataset.inlineFast)
  ) {
    el.blur();
  }
});

// 监听 hash 变化（支持浏览器前进/后退在免税版与本土版页面之间切换）
window.addEventListener('hashchange', () => {
  const next = getInitialPageFromHash();
  if (next !== ui.page) {
    ui.page = next;
    renderTabs();
    renderActivePage();
  }
});

// ========================
// 同步状态指示器与启动初始化
// ========================
let currentStorageMode = null;

function updateSyncBadge({ status, storage, detail }) {
  if (storage) currentStorageMode = storage;
  const pill = els.syncStatusPill;
  if (!pill) return;

  pill.classList.remove('synced', 'saving', 'warn');
  if (status === 'saving') {
    pill.textContent = '同步中...';
    pill.classList.add('saving');
  } else if (status === 'synced') {
    const label =
      currentStorageMode === 'upstash'
        ? '云端已同步'
        : currentStorageMode === 'local_file'
          ? '本地文件已同步'
          : '已保存';
    pill.textContent = `✓ ${label}`;
    pill.classList.add('synced');
  } else if (status === 'local_only') {
    pill.textContent = '仅浏览器缓存';
    pill.title = detail || '未关联云存储时仅存于当前浏览器';
    pill.classList.add('warn');
  } else if (status === 'error') {
    pill.textContent = '同步失败(已存本地)';
    pill.title = detail || '';
    pill.classList.add('warn');
  }
}

setSyncStatusListener(updateSyncBadge);

async function bootstrapRemoteSync(isFocusRefresh = false) {
  try {
    const res = await fetchRemoteState();
    const storage = res.storage;

    if (res.data) {
      const serverState = normalizeState(res.data);
      const serverTs = serverState.savedAt ? Date.parse(serverState.savedAt) : 0;
      const localTs = state.savedAt ? Date.parse(state.savedAt) : 0;

      if (!isFocusRefresh || serverTs > localTs) {
        state = serverState;
        saveLocalOnly(state);
        renderAll();
      }
      updateSyncBadge({ status: 'synced', storage });
    } else if (!isFocusRefresh) {
      if (hasLocalSavedState() && storage !== 'browser_only') {
        const pushRes = await pushRemoteStateNow(state);
        updateSyncBadge({
          status: pushRes?.ok ? 'synced' : 'local_only',
          storage: pushRes?.storage || storage,
        });
      } else {
        updateSyncBadge({
          status: storage === 'browser_only' ? 'local_only' : 'synced',
          storage,
        });
      }
    }

    if (!isFocusRefresh && (!state.config.rates.unionpay.updatedAt || !state.config.rates.visa.updatedAt)) {
      syncRatesFromServer(true);
    }
  } catch (err) {
    if (!isFocusRefresh) {
      updateSyncBadge({ status: 'local_only', storage: 'browser_only', detail: err.message });
      if (!state.config.rates.unionpay.updatedAt || !state.config.rates.visa.updatedAt) {
        syncRatesFromServer(true);
      }
    }
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    bootstrapRemoteSync(true);
  }
});

// 首次渲染 + 启动云端同步
renderAll();
bootstrapRemoteSync(false);
