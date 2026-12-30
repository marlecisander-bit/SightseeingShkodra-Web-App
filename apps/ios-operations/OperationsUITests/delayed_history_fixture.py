from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from zoneinfo import ZoneInfo
import json
import time

class Handler(BaseHTTPRequestHandler):
    def reply(self, payload):
        data = json.dumps(payload).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length", 0)))
        self.reply(dict(accessToken="fixture", refreshToken="fixture", userId="fixture"))

    def do_GET(self):
        query = parse_qs(urlparse(self.path).query)
        now = datetime.now(ZoneInfo("Europe/Tirane"))
        if query.get("view") == ["today"]:
            self.reply(dict(date=str(now.date()), timezone="Europe/Tirane", departures=[], manifestIncluded=True))
            return
        older = "before" in query
        if older:
            time.sleep(12)
        sequence = 1 if older else 2
        self.reply(dict(items=[dict(id=f"00000000-0000-0000-0000-{sequence:012d}", booking_id="fixture",
                                    kind="cancelled" if older else "confirmed", occurred_at=now.isoformat(),
                                    adminPath="/admin", changes={}, sequence=sequence)], next=None if older else "2"))

ThreadingHTTPServer(("127.0.0.1", 4490), Handler).serve_forever()
