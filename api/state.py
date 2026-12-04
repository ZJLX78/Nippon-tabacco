"""
Vercel Python Serverless Function: /api/state
提供统一的状态读写接口，实现多浏览器 / 电脑与手机自动同步：
  - 若配置了 Vercel Upstash Redis / Vercel KV 环境变量（UPSTASH_REDIS_REST_URL + TOKEN 或 KV_REST_API_URL + TOKEN）：
    直接通过纯 HTTP REST API 读写云端 Redis（零第三方依赖），使用独立 Key 避免与羽球拍项目冲突。
  - 若在本地运行（dev_server.py，未设置 VERCEL 环境变量）：
    自动读写项目目录下的 local_data.json 文件，使本机所有浏览器与预览窗口共享同一份数据。
  - 若已部署到 Vercel 但尚未挂载云存储：
    安全降级返回 browser_only 状态，页面仍可正常使用浏览器本地缓存。
"""

from http.server import BaseHTTPRequestHandler
import json
import os
import urllib.request

STATE_KEY = "cigarette_profit_calc:state:v1"
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCAL_DATA_FILE = os.path.join(ROOT_DIR, "local_data.json")


def _get_upstash_creds():
    url = os.environ.get("UPSTASH_REDIS_REST_URL") or os.environ.get("KV_REST_API_URL")
    token = os.environ.get("UPSTASH_REDIS_REST_TOKEN") or os.environ.get("KV_REST_API_TOKEN")
    if url and token:
        return url.rstrip("/"), token
    return None, None


def _upstash_cmd(cmd_list):
    url, token = _get_upstash_creds()
    if not url:
        raise RuntimeError("Upstash credentials missing")
    body = json.dumps(cmd_list, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=8) as resp:
        return json.loads(resp.read().decode("utf-8"))


def get_storage_mode():
    url, _ = _get_upstash_creds()
    if url:
        return "upstash"
    if os.environ.get("VERCEL"):
        return "browser_only"
    return "local_file"


def load_persisted_state():
    mode = get_storage_mode()

    if mode == "upstash":
        res = _upstash_cmd(["GET", STATE_KEY])
        raw = res.get("result")
        data = json.loads(raw) if isinstance(raw, str) and raw else None
        return {"ok": True, "storage": "upstash", "data": data}

    if mode == "local_file":
        if not os.path.exists(LOCAL_DATA_FILE):
            return {"ok": True, "storage": "local_file", "data": None}
        with open(LOCAL_DATA_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        return {"ok": True, "storage": "local_file", "data": data}

    return {"ok": True, "storage": "browser_only", "data": None}


def save_persisted_state(payload: dict):
    mode = get_storage_mode()
    if not isinstance(payload, dict) or not isinstance(payload.get("products"), list):
        raise ValueError("无效的状态数据格式")

    if mode == "upstash":
        raw = json.dumps(payload, ensure_ascii=False)
        _upstash_cmd(["SET", STATE_KEY, raw])
        return {"ok": True, "storage": "upstash", "savedAt": payload.get("savedAt")}

    if mode == "local_file":
        tmp_path = LOCAL_DATA_FILE + ".tmp"
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        os.replace(tmp_path, LOCAL_DATA_FILE)
        return {"ok": True, "storage": "local_file", "savedAt": payload.get("savedAt")}

    return {
        "ok": False,
        "storage": "browser_only",
        "error": "Vercel 尚未关联 Upstash Redis 云存储，当前仅保存于浏览器本地",
    }


def delete_persisted_state():
    mode = get_storage_mode()

    if mode == "upstash":
        _upstash_cmd(["DEL", STATE_KEY])
        return {"ok": True, "storage": "upstash"}

    if mode == "local_file":
        if os.path.exists(LOCAL_DATA_FILE):
            os.remove(LOCAL_DATA_FILE)
        return {"ok": True, "storage": "local_file"}

    return {"ok": True, "storage": "browser_only"}


class handler(BaseHTTPRequestHandler):
    def _send_json(self, status_code: int, obj: dict):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        try:
            self._send_json(200, load_persisted_state())
        except Exception as exc:
            self._send_json(500, {"ok": False, "error": str(exc)})

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
            payload = json.loads(raw)
            result = save_persisted_state(payload)
            self._send_json(200, result)
        except Exception as exc:
            self._send_json(400, {"ok": False, "error": str(exc)})

    def do_DELETE(self):
        try:
            self._send_json(200, delete_persisted_state())
        except Exception as exc:
            self._send_json(500, {"ok": False, "error": str(exc)})
