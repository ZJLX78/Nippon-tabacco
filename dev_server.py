"""
本地预览服务器
同时提供：
  - 静态页面托管
  - GET /api/rates：实时卡组织汇率接口
  - GET / POST / DELETE /api/state：本地文件持久化（local_data.json），使所有浏览器与预览窗口数据自动同步
用法：python dev_server.py [port]
"""

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import sys

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from api.rates import get_all_rates_payload
from api.state import load_persisted_state, save_persisted_state, delete_persisted_state


class DevHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT_DIR, **kwargs)

    def _send_json(self, status_code: int, obj: dict):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/api/rates":
            try:
                payload = get_all_rates_payload()
                self._send_json(200 if payload.get("ok") else 502, payload)
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        if path == "/api/state":
            try:
                self._send_json(200, load_persisted_state())
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        super().do_GET()

    def do_POST(self):
        path = self.path.split("?")[0]
        if path == "/api/state":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
                payload = json.loads(raw)
                result = save_persisted_state(payload)
                self._send_json(200, result)
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        self.send_error(404)

    def do_DELETE(self):
        path = self.path.split("?")[0]
        if path == "/api/state":
            try:
                self._send_json(200, delete_persisted_state())
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        self.send_error(404)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8766
    server = ThreadingHTTPServer(("127.0.0.1", port), DevHandler)
    print(f"Serving Cigarette Profit Calc at http://127.0.0.1:{port} (with /api/rates & /api/state)")
    server.serve_forever()
