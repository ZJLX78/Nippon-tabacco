/**
 * 日本香烟扫货利润计算引擎
 * - 严格区分：
 *   1) 本土版（含税原价）：可退税 => 原价 ÷ 1.1（堂吉诃德无手续费）；不可退税 => 原价
 *   2) 免税版（免税原价）：按所选免税优惠方案打折（10%off / 8%off / 5%off / 无折扣）；
 *      若商品备注“不可用各类优惠券”或 noCoupon === true，则强制按免税原价（×1.0）计算！
 *   3) 人民币计价特例（如中国机场/飞机免税）：直接按人民币原价计算成本，不乘日元汇率。
 */

import { DUTY_FREE_DISCOUNTS } from './data.js?v=7';

export function getActiveExchangeRate(config) {
  const channel = config.activeRateChannel || 'unionpay';
  const entry = config.rates?.[channel];
  const val = Number(entry?.value);
  if (val > 0) return val;
  return 0.043;
}

/**
 * 根据商品名称自动判断渠道与是否禁用优惠券
 */
export function detectChannelFromName(name) {
  const str = String(name || '');
  if (str.includes('免税')) return 'duty_free';
  if (str.includes('本土')) return 'domestic';
  return null;
}

export function isCouponDisabled(product) {
  if (!product) return false;
  if (product.noCoupon) return true;
  const note = String(product.discountNote || '');
  return note.includes('不可用各类优惠券') || note.includes('不可享受机场免税店');
}

export function getFixedDiscountRate(product) {
  if (!product) return null;
  const val = Number(product.fixedDiscountRate);
  if (Number.isFinite(val) && val > 0 && val < 1) return val;
  if (String(product.name || '').includes('85折')) return 0.85;
  return null;
}

/**
 * 计算单款商品在当前模式（本土退税开关 / 免税优惠方案）下的完整成本、利润与溢价率
 * @param {object} product
 * @param {object} config
 * @param {object} options { domesticTaxFree: boolean, dutyFreeSchemeId: string, priceBasis: 'normal' | 'fast' }
 */
export function calcProductProfit(product, config, options = {}) {
  const {
    domesticTaxFree = true,
    dutyFreeSchemeId = 'other_reserve_5',
    priceBasis = 'normal',
  } = options;

  const rate = getActiveExchangeRate(config);
  const extraFeeCny = Math.max(0, Number(config.extraFeeCny) || 0);
  const originalPrice = Number(product.originalPrice) || 0;
  const isCnyDirect = product.currency === 'CNY';

  let costJpy = null;
  let costCny = 0;
  let effectiveDiscountRate = 1.0;
  let taxRefundSavedJpy = 0;
  let discountSavedJpy = 0;
  let couponBlocked = false;
  let hasFixedDiscount = false;
  let appliedRuleLabel = '';
  let appliedRuleFormula = '';

  if (isCnyDirect) {
    // 中国机场 / 飞机免税（人民币直购）
    costJpy = null;
    costCny = originalPrice;
    couponBlocked = true;
    appliedRuleLabel = '人民币免税直购';
    appliedRuleFormula = `¥${round2(originalPrice)}（不换算日元，不叠加日本免税券）`;
  } else if (product.channel === 'domestic') {
    // 本土版：原价为日本本土含税价
    if (domesticTaxFree) {
      costJpy = originalPrice / 1.1;
      taxRefundSavedJpy = originalPrice - costJpy;
      appliedRuleLabel = '本土退税（÷1.1 无手续费）';
      appliedRuleFormula = `${formatJpy(originalPrice)} ÷ 1.1 = ${formatJpy(costJpy)}`;
    } else {
      costJpy = originalPrice;
      appliedRuleLabel = '本土不退税（按含税原价）';
      appliedRuleFormula = `按含税原价 ${formatJpy(originalPrice)}`;
    }
    costCny = costJpy * rate;
  } else {
    // 免税版：原价为免税店不含税原价
    const scheme =
      DUTY_FREE_DISCOUNTS.find((d) => d.id === dutyFreeSchemeId) || DUTY_FREE_DISCOUNTS[3];
    const fixedRate = getFixedDiscountRate(product);
    couponBlocked = isCouponDisabled(product);

    if (fixedRate !== null) {
      hasFixedDiscount = true;
      effectiveDiscountRate = fixedRate;
      costJpy = originalPrice * effectiveDiscountRate;
      discountSavedJpy = originalPrice - costJpy;
      const offPct = Math.round((1 - effectiveDiscountRate) * 100);
      appliedRuleLabel = `固定 ${offPct}% OFF（不随方案变动）`;
      appliedRuleFormula = `${formatJpy(originalPrice)} × ${effectiveDiscountRate} = ${formatJpy(costJpy)}`;
    } else if (couponBlocked) {
      effectiveDiscountRate = 1.0;
      costJpy = originalPrice;
      appliedRuleLabel = '不可用券 · 免税原价';
      appliedRuleFormula = `该商品不可用各类优惠券，锁定免税原价 ${formatJpy(originalPrice)}`;
    } else {
      effectiveDiscountRate = scheme.discountRate;
      costJpy = originalPrice * effectiveDiscountRate;
      discountSavedJpy = originalPrice - costJpy;
      if (effectiveDiscountRate < 1) {
        const offPct = Math.round((1 - effectiveDiscountRate) * 100);
        appliedRuleLabel = `${scheme.shortName} (${offPct}% OFF)`;
        appliedRuleFormula = `${formatJpy(originalPrice)} × ${effectiveDiscountRate} = ${formatJpy(costJpy)}`;
      } else {
        appliedRuleLabel = '免税店无折扣';
        appliedRuleFormula = `按免税原价 ${formatJpy(originalPrice)}`;
      }
    }
    costCny = costJpy * rate;
  }

  const totalCostCny = costCny + extraFeeCny;

  // 正常出售价利润 & 溢价率
  const sellPriceCny = Number(product.sellPriceCny) > 0 ? Number(product.sellPriceCny) : null;
  const normalProfitCny = sellPriceCny !== null ? round2(sellPriceCny - totalCostCny) : null;
  const normalPremiumPct =
    normalProfitCny !== null && totalCostCny > 0
      ? round1((normalProfitCny / totalCostCny) * 100)
      : null;

  // 快速出手价利润 & 溢价率
  const fastSellPriceCny =
    Number(product.fastSellPriceCny) > 0 ? Number(product.fastSellPriceCny) : null;
  const fastProfitCny = fastSellPriceCny !== null ? round2(fastSellPriceCny - totalCostCny) : null;
  const fastPremiumPct =
    fastProfitCny !== null && totalCostCny > 0
      ? round1((fastProfitCny / totalCostCny) * 100)
      : null;

  // 主排序口径（若选择了快速出手价但该商品未填快速出手价，则回退展示正常价用于比较，并标记 fallback）
  let primaryProfitCny = normalProfitCny;
  let primaryPremiumPct = normalPremiumPct;
  let primarySellPriceCny = sellPriceCny;
  let primaryBasisUsed = 'normal';

  if (priceBasis === 'fast') {
    if (fastProfitCny !== null) {
      primaryProfitCny = fastProfitCny;
      primaryPremiumPct = fastPremiumPct;
      primarySellPriceCny = fastSellPriceCny;
      primaryBasisUsed = 'fast';
    } else {
      primaryBasisUsed = 'normal_fallback';
    }
  }

  return {
    productId: product.id,
    channel: product.channel,
    isCnyDirect,
    originalPrice: round2(originalPrice),
    costJpy: costJpy !== null ? round2(costJpy) : null,
    costCny: round2(costCny),
    extraFeeCny: round2(extraFeeCny),
    totalCostCny: round2(totalCostCny),
    exchangeRate: rate,
    effectiveDiscountRate,
    taxRefundSavedJpy: round2(taxRefundSavedJpy),
    discountSavedJpy: round2(discountSavedJpy),
    couponBlocked,
    hasFixedDiscount,
    appliedRuleLabel,
    appliedRuleFormula,

    sellPriceCny: sellPriceCny !== null ? round2(sellPriceCny) : null,
    normalProfitCny,
    normalPremiumPct,

    fastSellPriceCny: fastSellPriceCny !== null ? round2(fastSellPriceCny) : null,
    fastProfitCny,
    fastPremiumPct,

    profitCny: primaryProfitCny,
    premiumPct: primaryPremiumPct,
    primarySellPriceCny,
    primaryBasisUsed,
  };
}

/**
 * 按指定规则排序商品列表
 */
export function rankProducts(products, config, options = {}, sortBy = 'profit_desc') {
  const rows = products.map((product) => ({
    product,
    calc: calcProductProfit(product, config, options),
  }));

  rows.sort((a, b) => {
    switch (sortBy) {
      case 'premium_desc':
        return (b.calc.premiumPct ?? -Infinity) - (a.calc.premiumPct ?? -Infinity);
      case 'cost_asc':
        return a.calc.totalCostCny - b.calc.totalCostCny;
      case 'sell_desc':
        return (b.calc.sellPriceCny ?? -Infinity) - (a.calc.sellPriceCny ?? -Infinity);
      case 'profit_desc':
      default: {
        const pa = a.calc.profitCny ?? -Infinity;
        const pb = b.calc.profitCny ?? -Infinity;
        if (pb !== pa) return pb - pa;
        return (b.calc.premiumPct ?? -Infinity) - (a.calc.premiumPct ?? -Infinity);
      }
    }
  });

  return rows;
}

export function round2(val) {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function round1(val) {
  return Math.round((val + Number.EPSILON) * 10) / 10;
}

export function formatCny(val, showSign = false) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = showSign ? (val > 0 ? '+' : val < 0 ? '-' : '') : val < 0 ? '-' : '';
  const abs = Math.abs(val);
  const str = Number.isInteger(abs) ? abs.toLocaleString('zh-CN') : abs.toFixed(1);
  return `${sign}¥${str}`;
}

export function formatJpy(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `¥${Math.round(val).toLocaleString('zh-CN')}`;
}

export function formatPct(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `${val > 0 ? '+' : ''}${val.toFixed(1)}%`;
}
