"""
Vercel Python Serverless Function: /api/rates
抓取实时卡组织与银行日元汇率（均折算为 1 JPY = ? CNY）：
  1. 银联汇率：主源 https://www.kylc.com/uprate/jpy.html ，备选 银联国际官方 JSON
  2. Visa 汇率：主源 https://www.kylc.com/huilv/i-visa/usd/jpy.html (JPY->USD)
               × 中国银行美元现汇卖出价 (https://www.kylc.com/huilv/d-boc-usd.html)
               同时返回 Visa 人民币卡直连参考价 (https://www.kylc.com/huilv/i-visa/cny/jpy.html)
  3. 日元现金/现汇参考：中国银行日元现汇卖出价 (https://www.kylc.com/huilv/d-boc-jpy.html)
"""

from http.server import BaseHTTPRequestHandler
import json
import re
import urllib.request
from datetime import datetime, timedelta, timezone

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)


def _fetch_text(url: str, timeout: int = 8) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": UA,
            "Accept": "text/html,application/json;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="ignore")


def _strip_html(html: str) -> str:
    text = re.sub(r"<script.*?</script>", " ", html, flags=re.S | re.I)
    text = re.sub(r"<style.*?</style>", " ", text, flags=re.S | re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", text)


def fetch_unionpay_rate():
    # 1. 主源：快易理财网银联日元汇率
    try:
        html = _fetch_text("https://www.kylc.com/uprate/jpy.html")
        text = _strip_html(html)
        m = re.search(r"中国银联\s+(0\.0[3-7]\d{2,5})", text)
        if not m:
            m = re.search(r"1000\s*日元\s*=\s*([3-7]\d\.\d{1,4})\s*人民币", text)
            if m:
                rate = round(float(m.group(1)) / 1000.0, 6)
                return {
                    "rate": rate,
                    "source": "快易理财 · 银联汇率",
                    "url": "https://www.kylc.com/uprate/jpy.html",
                }
        else:
            rate = round(float(m.group(1)), 6)
            return {
                "rate": rate,
                "source": "快易理财 · 银联汇率",
                "url": "https://www.kylc.com/uprate/jpy.html",
            }
    except Exception:
        pass

    # 2. 备选源：银联国际官方公开 JSON（按北京时间回溯最多 5 天以避开周末/未发布）
    tz_bj = timezone(timedelta(hours=8))
    now_bj = datetime.now(tz_bj)
    for delta in range(0, 6):
        day_str = (now_bj - timedelta(days=delta)).strftime("%Y%m%d")
        url = f"https://www.unionpayintl.com/upload/jfimg/{day_str}.json"
        try:
            data = json.loads(_fetch_text(url, timeout=6))
            for item in data.get("exchangeRateJson", []):
                if item.get("transCur") == "JPY" and item.get("baseCur") == "CNY":
                    rate = round(float(item["rateData"]), 6)
                    if 0.02 < rate < 0.12:
                        return {
                            "rate": rate,
                            "source": f"银联国际官方 ({day_str})",
                            "url": url,
                        }
        except Exception:
            continue

    return None


def fetch_boc_rate(currency: str):
    """获取中国银行现汇卖出价（usd 或 jpy）"""
    url = f"https://www.kylc.com/huilv/d-boc-{currency}.html"
    try:
        html = _fetch_text(url)
        text = _strip_html(html)
        m = re.search(r"20\d{2}-\d{2}-\d{2}\s+(\d+\.\d{3,6})", text)
        if m:
            val = float(m.group(1))
            if currency == "usd" and 5.0 < val < 10.0:
                return {"rate": round(val, 5), "date": text[m.start():m.start() + 10], "url": url}
            if currency == "jpy" and 0.02 < val < 0.12:
                return {"rate": round(val, 6), "date": text[m.start():m.start() + 10], "url": url}
    except Exception:
        pass
    return None


def fetch_visa_rate():
    """
    获取 Visa 汇率：
      - 主算法：从 https://www.kylc.com/huilv/i-visa/usd/jpy.html 读取 JPY->USD，
                乘以中行美元现汇卖出价，还原国内 Visa 美元入账卡的实际人民币结算汇率。
      - 同步抓取 https://www.kylc.com/huilv/i-visa/cny/jpy.html 作为 Visa 人民币卡参考。
    """
    visa_jpy_usd = None
    visa_usd_date = None
    visa_cny_direct = None

    try:
        html_usd = _fetch_text("https://www.kylc.com/huilv/i-visa/usd/jpy.html")
        text_usd = _strip_html(html_usd)
        m = re.search(r"汇率:\s*(0\.00\d{3,6})\s*\(([^)]+)\)", text_usd)
        if m:
            visa_jpy_usd = float(m.group(1))
            visa_usd_date = m.group(2).strip()
    except Exception:
        pass

    try:
        html_cny = _fetch_text("https://www.kylc.com/huilv/i-visa/cny/jpy.html")
        text_cny = _strip_html(html_cny)
        m2 = re.search(r"汇率:\s*(0\.0[3-7]\d{3,6})", text_cny)
        if m2:
            visa_cny_direct = round(float(m2.group(1)), 6)
    except Exception:
        pass

    boc_usd = fetch_boc_rate("usd")

    if visa_jpy_usd and boc_usd:
        effective_cny = round(visa_jpy_usd * boc_usd["rate"], 6)
        return {
            "rate": effective_cny,
            "source": f"Visa美元卡 ({visa_jpy_usd} × 中行美元卖出 {boc_usd['rate']})",
            "visaJpyToUsd": visa_jpy_usd,
            "bocUsdToCny": boc_usd["rate"],
            "visaCnyCardRate": visa_cny_direct,
            "date": visa_usd_date or boc_usd["date"],
            "url": "https://www.kylc.com/huilv/i-visa/usd/jpy.html",
        }

    if visa_cny_direct:
        return {
            "rate": visa_cny_direct,
            "source": "快易理财 · Visa人民币卡",
            "visaCnyCardRate": visa_cny_direct,
            "url": "https://www.kylc.com/huilv/i-visa/cny/jpy.html",
        }

    return None


def get_all_rates_payload():
    tz_bj = timezone(timedelta(hours=8))
    now_str = datetime.now(tz_bj).strftime("%Y-%m-%d %H:%M")

    unionpay = fetch_unionpay_rate()
    visa = fetch_visa_rate()
    boc_jpy = fetch_boc_rate("jpy")

    cash = None
    if boc_jpy:
        cash = {
            "rate": boc_jpy["rate"],
            "source": f"中行日元现汇卖出参考 ({boc_jpy['date']})",
            "url": boc_jpy["url"],
        }

    return {
        "ok": bool(unionpay or visa or cash),
        "updatedAt": now_str,
        "rates": {
            "visa": visa,
            "unionpay": unionpay,
            "cash": cash,
        },
    }


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        payload = get_all_rates_payload()
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(200 if payload["ok"] else 502)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "s-maxage=1800, stale-while-revalidate=3600")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)
