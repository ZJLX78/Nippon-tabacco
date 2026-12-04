/**
 * 日本香烟扫货利润计算器 — 默认配置、优惠方案与商品数据
 * - 3 渠道实时汇率：Visa / 银联 / 日元现金
 * - 2 大购买渠道（独立页面）：免税版（含 4 档免税优惠方案 + 不可用券保护）、本土版（含是否可退税开关，÷1.1 无手续费）
 * - 每个商品预留 imageUrl 预览图字段，支持后续添加图片路径或本地上传预览
 */

export const RATE_CHANNELS = [
  { id: 'visa', label: 'Visa', fullLabel: 'Visa 汇率' },
  { id: 'unionpay', label: '银联', fullLabel: '银联汇率' },
  { id: 'cash', label: '日元现金', fullLabel: '日元现金汇率' },
];

/**
 * 免税版 4 种优惠方案按钮
 */
export const DUTY_FREE_DISCOUNTS = [
  {
    id: 'ana_member_10',
    name: 'ANA免税店会员卡 10% OFF',
    shortName: 'ANA会员卡',
    badge: '10% OFF',
    discountRate: 0.90,
    color: '#059669',
    description: 'ANA Duty Free 会员卡专享 9 折（备注“不可用各类优惠券”的商品不参与，仍按免税原价）',
  },
  {
    id: 'ana_reserve_8',
    name: 'ANA免税店预约 8% OFF',
    shortName: 'ANA预约',
    badge: '8% OFF',
    discountRate: 0.92,
    color: '#2563eb',
    description: 'ANA Duty Free 官网提前预约享 92 折（不可用券商品仍按免税原价）',
  },
  {
    id: 'other_reserve_5',
    name: 'ANA及其他免税店预约 5% OFF',
    shortName: '预约 5% OFF',
    badge: '5% OFF',
    discountRate: 0.95,
    color: '#7c3aed',
    description: 'ANA 及 Fa-So-La / JAL / KIX 等免税店网上预约 95 折（不可用券商品仍按免税原价）',
  },
  {
    id: 'no_discount',
    name: '免税店无折扣',
    shortName: '免税原价',
    badge: '无折扣',
    discountRate: 1.00,
    color: '#475569',
    description: '小机场或现场直购无折扣，全部商品按免税店原价计算成本',
  },
];

export const BRAND_CATEGORIES = [
  'IQOS',
  '和平',
  '七星',
  '梅比乌斯',
  '卡比龙',
  '其他',
];

export const DEFAULT_CONFIG = {
  activeRateChannel: 'unionpay', // 'visa' | 'unionpay' | 'cash'
  rates: {
    visa: {
      value: 0.04162,
      source: 'Visa 美元卡默认（点击同步最新）',
      detail: '',
      updatedAt: null,
    },
    unionpay: {
      value: 0.04158,
      source: '银联默认（点击同步最新）',
      detail: '',
      updatedAt: null,
    },
    cash: {
      value: 0.043,
      source: '表格默认 0.043（可手改实际换汇价）',
      detail: '',
      updatedAt: null,
      manualLocked: false,
      bocRef: null,
    },
  },
  // 额外单条运费/杂费（默认 0，与原表算法完全一致；需要时可在设置中调）
  extraFeeCny: 0,
  // 采购备忘录
  buyingNotes: [
    '海关免税额度提醒：普通香烟每人通常限带 2 条（400 支）；IQOS 设备海关限 2 台，和烟草额度不冲突。',
    '堂吉诃德（Donki）购买本土版香烟支持免税退税且无退税手续费（直接 原价 ÷ 1.1）。',
    '80 周年和平铁盒等稀缺本土版 Donki 和便利店通常无货，需要去香烟专门店，且大多只能买到散盒。',
    'IQOS 烟弹在 HND T1/T2/T3、KIX T1、NRT T1/T2 网上预约有 3 件 85 折（¥4,675/条），现场 3 件 9 折（¥4,950/条）；关西 T2 等小机场无折扣。',
    'IQOS 设备（一体机 / 翻盖旗舰）及全部卡比龙系列均“不可用各类优惠券”，在机场免税店始终按免税原价购买。',
  ].join('\n'),
};

/**
 * 23 款去重整理后的完整商品列表（严格按“本土”/“免税”划分为 2 个购买渠道页面）
 * 字段说明：
 *  - id: 唯一标识
 *  - name: 商品型号名称（保留“免税”/“本土”标识）
 *  - brand: 品牌分类（IQOS / 和平 / 七星 / 梅比乌斯 / 卡比龙 / 其他）
 *  - channel: 'duty_free' | 'domestic'
 *  - currency: 'JPY' | 'CNY'（默认 JPY；中国机场/飞机免税为 CNY）
 *  - originalPrice: 原价（免税版=免税原价；本土版=本土含税原价）
 *  - noCoupon: boolean（是否备注“不可用各类优惠券”，true 时免税版始终按免税原价算）
 *  - discountNote: 折扣/活动说明
 *  - sellPriceCny: 正常出售价格（人民币）
 *  - fastSellPriceCny: 快速出手价 / 黄牛回收价（人民币，可为空）
 *  - popularFlavors: 易出手口味
 *  - notes: 备注 / 渠道情报
 *  - imageUrl: 商品预览图 URL 或相对路径（如 ./images/xxx.jpg）或压缩 DataURL
 */
export const DEFAULT_PRODUCTS = [
  {
    "id": "df-iqos-terea",
    "name": "IQOS 烟弹（机场免税）",
    "brand": "IQOS",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 5500,
    "noCoupon": false,
    "discountNote": "HND T1/T2/T3、KIX T1、NRT T1/T2 网上预约3件85折(¥4,675)；现场3件9折(¥4,950)；关西T2等小机场无折扣",
    "sellPriceCny": 360,
    "fastSellPriceCny": 350,
    "popularFlavors": "淡原味、浓原味、淡薄荷、浓薄荷",
    "notes": "快速出手价 350，热门刚需；若凑 3 件网约 85 折成本更低",
    "imageUrl": "./images/terea.jpg"
  },
  {
    "id": "df-iqos-one",
    "name": "IQOS 一体机（机场免税）",
    "brand": "IQOS",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 3580,
    "noCoupon": true,
    "discountNote": "不可用各类优惠券",
    "sellPriceCny": 280,
    "fastSellPriceCny": null,
    "popularFlavors": "",
    "notes": "海关限 2，和烟不冲突",
    "imageUrl": "./images/IQOS一体机.jpg"
  },
  {
    "id": "df-iqos-prime",
    "name": "IQOS 翻盖旗舰（机场免税）",
    "brand": "IQOS",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 8980,
    "noCoupon": true,
    "discountNote": "不可用各类优惠券",
    "sellPriceCny": 560,
    "fastSellPriceCny": 500,
    "popularFlavors": "",
    "notes": "海关限 2，和烟不冲突",
    "imageUrl": "./images/IQOS旗舰机.jpg"
  },
  {
    "id": "df-peace-tin",
    "name": "和平铁盒/蓝铁盒（机场免税）",
    "brand": "和平",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 9000,
    "noCoupon": false,
    "discountNote": "HND 网上预约可用 95 折等免税方案",
    "sellPriceCny": 600,
    "fastSellPriceCny": 580,
    "popularFlavors": "",
    "notes": "快速出手价 580",
    "imageUrl": "./images/和平蓝铁盒.jpg"
  },
  {
    "id": "cig-1796387841787",
    "name": "和平80周年金铁盒（机场免税）（新款式）",
    "brand": "和平",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 10000,
    "noCoupon": false,
    "discountNote": "HND 网上预约可用 95 折等免税方案",
    "sellPriceCny": 750,
    "fastSellPriceCny": 700,
    "popularFlavors": "",
    "notes": "最近不太好买 能找到的话建议直接拿下",
    "imageUrl": "./images/和平80周年金铁盒.jpg"
  },
  {
    "id": "df-peace-gold-silver",
    "name": "和平金顶/金鼎（机场免税）",
    "brand": "和平",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 4400,
    "noCoupon": false,
    "discountNote": "支持机场免税店各类预约/会员折扣",
    "sellPriceCny": 330,
    "fastSellPriceCny": 310,
    "popularFlavors": "",
    "notes": "溢价率高，常规机场易买到",
    "imageUrl": "./images/和平金顶.jpg"
  },
  {
    "id": "cig-1796387579429",
    "name": "和平软包黄和平/软黄（机场免税）",
    "brand": "和平",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 4400,
    "noCoupon": false,
    "discountNote": "支持机场免税店各类预约/会员折扣",
    "sellPriceCny": 330,
    "fastSellPriceCny": 310,
    "popularFlavors": "",
    "notes": "溢价率高，常规机场易买到",
    "imageUrl": "./images/和平软黄.jpg"
  },
  {
    "id": "cig-1796387556574",
    "name": "和平银顶/银鼎（机场免税）",
    "brand": "和平",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 4400,
    "noCoupon": false,
    "discountNote": "支持机场免税店各类预约/会员折扣",
    "sellPriceCny": 330,
    "fastSellPriceCny": 310,
    "popularFlavors": "",
    "notes": "溢价率高，常规机场易买到",
    "imageUrl": "./images/和平银顶.jpg"
  },
  {
    "id": "df-peace-cigarillo",
    "name": "和平小雪茄（免税）",
    "brand": "和平",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 6000,
    "noCoupon": false,
    "discountNote": "支持机场免税店折扣",
    "sellPriceCny": 400,
    "fastSellPriceCny": 10,
    "popularFlavors": "",
    "notes": "",
    "imageUrl": "./images/和平小雪茄.jpg"
  },
  {
    "id": "df-sevenstars-jp",
    "name": "七星（机场免税）",
    "brand": "七星",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 4400,
    "noCoupon": false,
    "discountNote": "支持机场免税店折扣",
    "sellPriceCny": 310,
    "fastSellPriceCny": 290,
    "popularFlavors": "软包 14mg",
    "notes": "免税版不是很受欢迎、不好卖，找好买家再带；三藏 290 收，小红书“橘子酱在东京” 300 收（过年前涨到 320）\n有不同浓度和包装，购买价格一样，不是软包14出售价格偏低",
    "imageUrl": "./images/七星.jpg"
  },
  {
    "id": "df-sevenstars-cn",
    "name": "七星 银辉七星 / 硬盒 10mg（中国机场/飞机免税）",
    "brand": "七星",
    "channel": "duty_free",
    "currency": "CNY",
    "originalPrice": 170,
    "noCoupon": true,
    "discountNote": "中国机场/机上人民币直购（不适用日本免税店优惠券）",
    "sellPriceCny": 230,
    "fastSellPriceCny": null,
    "popularFlavors": "",
    "notes": "假货太多，不好卖（原价为人民币 ¥170，不乘日元汇率）",
    "imageUrl": "./images/七星硬盒.jpg"
  },
  {
    "id": "df-mevius-slim5",
    "name": "梅比乌斯 / 七星蓝莓爆珠 细支（机场免税）",
    "brand": "梅比乌斯",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 3600,
    "noCoupon": false,
    "discountNote": "支持机场免税店折扣",
    "sellPriceCny": 270,
    "fastSellPriceCny": 235,
    "popularFlavors": "5mg",
    "notes": "有不同浓度1mg和5mg 价格一样",
    "imageUrl": "./images/梅比乌斯蓝莓爆珠.jpg"
  },
  {
    "id": "df-mevius-regular",
    "name": "梅比乌斯 / 七星蜜瓜爆珠（机场免税）",
    "brand": "梅比乌斯",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 4000,
    "noCoupon": false,
    "discountNote": "支持机场免税店折扣",
    "sellPriceCny": 300,
    "fastSellPriceCny": null,
    "popularFlavors": "8mg",
    "notes": "有不同浓度5mg/8mg 价格一样",
    "imageUrl": "./images/梅比乌斯蜜瓜爆珠.jpg"
  },
  {
    "id": "df-chapman-green",
    "name": "绿卡比龙总裁（机场免税）",
    "brand": "卡比龙",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 11000,
    "noCoupon": true,
    "discountNote": "不可用各类优惠券（不可享受机场免税店折扣）",
    "sellPriceCny": 750,
    "fastSellPriceCny": null,
    "popularFlavors": "",
    "notes": "",
    "imageUrl": "./images/绿卡比龙.jpg"
  },
  {
    "id": "df-chapman-silver",
    "name": "银卡比龙总裁（机场免税）",
    "brand": "卡比龙",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 10000,
    "noCoupon": true,
    "discountNote": "不可用各类优惠券（不可享受机场免税店折扣）",
    "sellPriceCny": 700,
    "fastSellPriceCny": null,
    "popularFlavors": "",
    "notes": "",
    "imageUrl": "./images/灰卡比龙总裁.jpg"
  },
  {
    "id": "df-chapman-black",
    "name": "黑卡比龙总裁（机场免税）",
    "brand": "卡比龙",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 11000,
    "noCoupon": true,
    "discountNote": "不可用各类优惠券（不可享受机场免税店折扣）",
    "sellPriceCny": 750,
    "fastSellPriceCny": null,
    "popularFlavors": "",
    "notes": "",
    "imageUrl": "./images/黑卡比龙总裁.jpg"
  },
  {
    "id": "df-chapman-brown",
    "name": "棕卡比龙总裁（机场免税）",
    "brand": "卡比龙",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 13000,
    "noCoupon": true,
    "discountNote": "不可用各类优惠券（不可享受机场免税店折扣）",
    "sellPriceCny": 800,
    "fastSellPriceCny": null,
    "popularFlavors": "",
    "notes": "",
    "imageUrl": "./images/棕卡比龙总裁.jpg"
  },
  {
    "id": "dm-peace-80th",
    "name": "80周年和平铁盒（本土版）",
    "brand": "和平",
    "channel": "domestic",
    "currency": "JPY",
    "originalPrice": 10000,
    "noCoupon": false,
    "discountNote": "香烟专门店为主（通常不退税）",
    "sellPriceCny": 1000,
    "fastSellPriceCny": null,
    "popularFlavors": "",
    "notes": "不好买，大概率只能买到散盒，需要去香烟专门店，Donki 和便利店无",
    "imageUrl": "./images/和平80周年纪念铁盒（本土日税）.jpg"
  },
  {
    "id": "dm-peace-tin",
    "name": "和平铁盒/蓝铁盒（本土版）",
    "brand": "和平",
    "channel": "domestic",
    "currency": "JPY",
    "originalPrice": 10000,
    "noCoupon": false,
    "discountNote": "退税与不退税差异大，可通过上方按钮一键切换",
    "sellPriceCny": 720,
    "fastSellPriceCny": 700,
    "popularFlavors": "",
    "notes": "快速出手价 700；本土版有市场，但是本土版能退税的版本不好买",
    "imageUrl": "./images/和平蓝铁盒.jpg"
  },
  {
    "id": "dm-peace-can",
    "name": "和平铁罐（本土版）",
    "brand": "和平",
    "channel": "domestic",
    "currency": "JPY",
    "originalPrice": 1500,
    "noCoupon": false,
    "discountNote": "部分堂吉诃德可退税购买",
    "sellPriceCny": 120,
    "fastSellPriceCny": 110,
    "popularFlavors": "",
    "notes": "部分堂吉诃德能买到，快速出手价 110，溢价率极高",
    "imageUrl": "./images/和平铁罐.jpg"
  },
  {
    "id": "dm-peace-gold10",
    "name": "和平金顶/金鼎（本土版）",
    "brand": "和平",
    "channel": "domestic",
    "currency": "JPY",
    "originalPrice": 6000,
    "noCoupon": false,
    "discountNote": "堂吉诃德可退税，便利店不退税",
    "sellPriceCny": 420,
    "fastSellPriceCny": 400,
    "popularFlavors": "金顶 10mg",
    "notes": "堂吉诃德、便利店有卖；400 为快速出售价",
    "imageUrl": "./images/和平金顶.jpg"
  },
  {
    "id": "cig-1796387974571",
    "name": "和平银顶/银鼎（本土版）",
    "brand": "和平",
    "channel": "domestic",
    "currency": "JPY",
    "originalPrice": 6000,
    "noCoupon": false,
    "discountNote": "堂吉诃德可退税，便利店不退税",
    "sellPriceCny": 420,
    "fastSellPriceCny": 400,
    "popularFlavors": "金顶 10mg",
    "notes": "堂吉诃德、便利店有卖；400 为快速出售价",
    "imageUrl": "./images/和平银顶.jpg"
  },
  {
    "id": "cig-1796387995551",
    "name": "和平软包黄和平/软黄（本土版）",
    "brand": "和平",
    "channel": "domestic",
    "currency": "JPY",
    "originalPrice": 6000,
    "noCoupon": false,
    "discountNote": "堂吉诃德可退税，便利店不退税",
    "sellPriceCny": 420,
    "fastSellPriceCny": 400,
    "popularFlavors": "金顶 10mg",
    "notes": "堂吉诃德、便利店有卖；400 为快速出售价",
    "imageUrl": "./images/和平软黄.jpg"
  },
  {
    "id": "dm-sevenstars-soft14",
    "name": "七星 软包 14mg（本土版）",
    "brand": "七星",
    "channel": "domestic",
    "currency": "JPY",
    "originalPrice": 6000,
    "noCoupon": false,
    "discountNote": "堂吉诃德可退税，便利店不退税",
    "sellPriceCny": 420,
    "fastSellPriceCny": 400,
    "popularFlavors": "软包 14mg",
    "notes": "堂吉诃德、便利店有卖；400 为快速出售价",
    "imageUrl": "./images/七星.jpg"
  },
  {
    "id": "dm-sevenstars-hard",
    "name": "七星 7mg / 10mg 硬盒（本土版）",
    "brand": "七星",
    "channel": "domestic",
    "currency": "JPY",
    "originalPrice": 6000,
    "noCoupon": false,
    "discountNote": "堂吉诃德可退税，便利店不退税",
    "sellPriceCny": 350,
    "fastSellPriceCny": 345,
    "popularFlavors": "",
    "notes": "硬盒不好卖，价格卖不高，快速出手价 345，不推荐",
    "imageUrl": "./images/七星硬盒.jpg"
  },
  {
    "id": "dm-iqos-terea",
    "name": "IQOS 烟弹（本土版）",
    "brand": "IQOS",
    "channel": "domestic",
    "currency": "JPY",
    "originalPrice": 6400,
    "noCoupon": false,
    "discountNote": "堂吉诃德可退税（÷1.1）",
    "sellPriceCny": 380,
    "fastSellPriceCny": 350,
    "popularFlavors": "淡原味、浓原味、淡薄荷、浓薄荷",
    "notes": "快速出手价 350；IQOS 不太讲究本土版，优先推荐机场免税版",
    "imageUrl": "./images/terea.jpg"
  },
  {
    "id": "dm-iqos-one",
    "name": "IQOS 一体机（本土版）",
    "brand": "IQOS",
    "channel": "domestic",
    "currency": "JPY",
    "originalPrice": 3900,
    "noCoupon": false,
    "discountNote": "堂吉诃德可退税（÷1.1）",
    "sellPriceCny": 288,
    "fastSellPriceCny": null,
    "popularFlavors": "",
    "notes": "海关限 2，和烟不冲突",
    "imageUrl": "./images/IQOS一体机.jpg"
  },
  {
    "id": "dm-iqos-prime",
    "name": "IQOS 翻盖旗舰（本土版）",
    "brand": "IQOS",
    "channel": "domestic",
    "currency": "JPY",
    "originalPrice": 9800,
    "noCoupon": false,
    "discountNote": "堂吉诃德可退税（÷1.1）",
    "sellPriceCny": 580,
    "fastSellPriceCny": null,
    "popularFlavors": "",
    "notes": "海关限 2，和烟不冲突",
    "imageUrl": "./images/IQOS旗舰机.jpg"
  }
];
