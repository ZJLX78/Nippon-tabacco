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
    name: 'ANA联名信用卡 10% OFF',
    shortName: 'ANA联名信用卡',
    badge: '10% OFF',
    discountRate: 0.90,
    color: '#059669',
    description: 'ANA 联名信用卡专享 9 折（备注“不可用各类优惠券”的商品不参与，仍按免税原价）',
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

/**
 * 免税店优惠券默认列表（可在“优惠券”栏目查看大图与可用范围，编辑模式下可增删改）
 */
export const DEFAULT_COUPONS = [
  {
    id: 'coupon-ana-nrt',
    name: 'ANA预约8%免税店优惠券（成田可用）',
    scope: '见图中商店',
    imageUrl: './images/ANA 8%优惠券（成田可用）.jpeg',
  },
  {
    id: 'coupon-ana-hnd',
    name: 'ANA预约8%免税店优惠券（羽田T2T3可用）',
    scope: '羽田T3 109ANA免税店也可用',
    imageUrl: './images/ANA 8%优惠券（羽田可用）.jpeg',
  },
  {
    id: 'coupon-fasola-nrt',
    name: 'fasola5%优惠券（成田T1T2T3可用）',
    scope: '见图中商店',
    imageUrl: './images/Fasola优惠券.png',
  },
  {
    id: 'coupon-jdf-nrt',
    name: 'Japan duty free5%优惠券（成田T1T2可用）',
    scope: '见图中商店',
    imageUrl: './images/JDF优惠券.jpeg',
  },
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
    "name": "IQOS 烟弹（机场免税）预约3条85折版",
    "brand": "IQOS",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 5500,
    "noCoupon": false,
    "discountNote": "HND T1/T2/T3、KIX T1、NRT T1/T2 网上预约3件85折(¥4,675)；现场3件9折(¥4,950)；关西T2等小机场无折扣",
    "sellPriceCny": 360,
    "fastSellPriceCny": 350,
    "popularFlavors": "淡原味、浓原味、淡薄荷、浓薄荷、各类爆珠",
    "notes": "",
    "imageUrl": "./images/terea.jpg",
    "fixedDiscountRate": 0.85
  },
  {
    "id": "cig-1796392657304",
    "name": "IQOS 烟弹（机场免税）",
    "brand": "IQOS",
    "channel": "duty_free",
    "currency": "JPY",
    "originalPrice": 5500,
    "noCoupon": false,
    "discountNote": "HND T1/T2/T3、KIX T1、NRT T1/T2 网上预约3件85折(¥4,675)；现场3件9折(¥4,950)；关西T2等小机场无折扣",
    "sellPriceCny": 360,
    "fastSellPriceCny": 350,
    "popularFlavors": "淡原味、浓原味、淡薄荷、浓薄荷、各类爆珠",
    "notes": "",
    "imageUrl": "data:image/jpeg;base64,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"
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
