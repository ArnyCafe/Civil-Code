#!/usr/bin/env python3
"""
六法全書 本機與 iPad 連線伺服器（純 Python 3 標準函式庫，免安裝任何套件）
- Mac 本機瀏覽器：http://localhost:8640
- iPhone／iPad 同 Wi-Fi 瀏覽器：http://<Mac區網IP>:8640（可加入主畫面並完整離線快取）
- 內建 /api/sync 支援 Mac 與 iPad 一鍵雙向同步畫線、註解與自訂連結
"""

import http.server
import json
import os
import socket
import socketserver
import sys
import urllib.parse
import webbrowser

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
if ".app/Contents/Resources" in ROOT_DIR or not os.access(ROOT_DIR, os.W_OK):
    _app_support = os.path.expanduser("~/Library/Application Support/六法全書")
    os.makedirs(_app_support, exist_ok=True)
    SYNC_FILE = os.path.join(_app_support, "notes-sync.json")
else:
    SYNC_FILE = os.path.join(ROOT_DIR, "notes-sync.json")
DEFAULT_PORT = 8640


def get_lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.5)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        try:
            return socket.gethostbyname(socket.gethostname())
        except Exception:
            return "127.0.0.1"


# ---- Pure-Python QR Code (Byte mode, ECC Level L, Versions 1-4 up to 78 bytes) ----
def _gf_mul(x, y):
    r = 0
    for i in range(8):
        if (y >> i) & 1:
            r ^= x << i
    for i in range(14, 7, -1):
        if (r >> i) & 1:
            r ^= 0x11D << (i - 8)
    return r


def _rs_gen_poly(degree):
    g = [1]
    p = 1
    for _ in range(degree):
        ng = [0] * (len(g) + 1)
        for j, c in enumerate(g):
            ng[j] ^= c
            ng[j + 1] ^= _gf_mul(c, p)
        g = ng
        p = _gf_mul(p, 2)
    return g


def _rs_encode(data, ecc_len):
    gen = _rs_gen_poly(ecc_len)
    rem = list(data) + [0] * ecc_len
    for i in range(len(data)):
        coef = rem[i]
        if coef != 0:
            for j in range(1, len(gen)):
                rem[i + j] ^= _gf_mul(gen[j], coef)
    return rem[len(data):]


def make_qr_matrix(text):
    raw = text.encode("utf-8")
    # (version, total_data_bytes, ecc_bytes, align_pos) for ECC Level L, 1 block
    SPECS = [
        (1, 19, 7, []),
        (2, 34, 10, [18]),
        (3, 55, 15, [22]),
        (4, 80, 20, [26]),
    ]
    spec = None
    for s in SPECS:
        if len(raw) + 2 <= s[1]:
            spec = s
            break
    if not spec:
        return None
    ver, data_cap, ecc_len, aligns = spec
    size = 17 + 4 * ver

    # Bit stream: 0100 (byte mode) + 8-bit length + bytes + terminator + pad
    bits = [0, 1, 0, 0]
    for i in range(7, -1, -1):
        bits.append((len(raw) >> i) & 1)
    for b in raw:
        for i in range(7, -1, -1):
            bits.append((b >> i) & 1)
    bits.extend([0] * min(4, data_cap * 8 - len(bits)))
    while len(bits) % 8 != 0:
        bits.append(0)
    data_bytes = []
    for i in range(0, len(bits), 8):
        val = 0
        for b in bits[i:i + 8]:
            val = (val << 1) | b
        data_bytes.append(val)
    pad_seq = [0xEC, 0x11]
    pi = 0
    while len(data_bytes) < data_cap:
        data_bytes.append(pad_seq[pi % 2])
        pi += 1

    codewords = data_bytes + _rs_encode(data_bytes, ecc_len)
    cw_bits = []
    for b in codewords:
        for i in range(7, -1, -1):
            cw_bits.append((b >> i) & 1)

    grid = [[None] * size for _ in range(size)]
    func = [[False] * size for _ in range(size)]

    def set_fn(r, c, v):
        if 0 <= r < size and 0 <= c < size:
            grid[r][c] = 1 if v else 0
            func[r][c] = True

    # Finder patterns + separators
    for fr, fc in ((0, 0), (0, size - 7), (size - 7, 0)):
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                r, c = fr + dr, fc + dc
                if 0 <= r < size and 0 <= c < size:
                    in_outer = 0 <= dr <= 6 and 0 <= dc <= 6
                    dark = in_outer and (
                        dr in (0, 6) or dc in (0, 6) or (2 <= dr <= 4 and 2 <= dc <= 4)
                    )
                    set_fn(r, c, dark)

    # Alignment patterns
    for ar in aligns:
        for dr in range(-2, 3):
            for dc in range(-2, 3):
                dark = max(abs(dr), abs(dc)) != 1
                set_fn(ar + dr, ar + dc, dark)

    # Timing patterns
    for i in range(8, size - 8):
        set_fn(6, i, i % 2 == 0)
        set_fn(i, 6, i % 2 == 0)

    # Dark module & reserve format info
    set_fn(4 * ver + 9, 8, True)
    for i in range(9):
        if not func[8][i]: set_fn(8, i, False)
        if not func[i][8]: set_fn(i, 8, False)
    for i in range(size - 8, size):
        if not func[8][i]: set_fn(8, i, False)
        if not func[i][8]: set_fn(i, 8, False)

    # Place data bits with mask 0 ((r + c) % 2 == 0)
    bi = 0
    up = True
    c = size - 1
    while c > 0:
        if c == 6:
            c -= 1
        rows = range(size - 1, -1, -1) if up else range(size)
        for r in rows:
            for dc in (0, -1):
                cc = c + dc
                if not func[r][cc]:
                    bit = cw_bits[bi] if bi < len(cw_bits) else 0
                    bi += 1
                    if (r + cc) % 2 == 0:
                        bit ^= 1
                    grid[r][cc] = bit
        up = not up
        c -= 2

    # Format bits for ECC Level L (01) + Mask 0 (000) -> 0b01000 -> 15-bit BCH + XOR 0x5412 = 0x77C4
    fmt = 0x77C4
    f_bits = [(fmt >> i) & 1 for i in range(14, -1, -1)]
    c1 = [(8, 0), (8, 1), (8, 2), (8, 3), (8, 4), (8, 5), (8, 7), (8, 8),
          (7, 8), (5, 8), (4, 8), (3, 8), (2, 8), (1, 8), (0, 8)]
    c2 = [(size - 1, 8), (size - 2, 8), (size - 3, 8), (size - 4, 8), (size - 5, 8),
          (size - 6, 8), (size - 7, 8), (8, size - 8), (8, size - 7), (8, size - 6),
          (8, size - 5), (8, size - 4), (8, size - 3), (8, size - 2), (8, size - 1)]
    for i in range(15):
        r1, x1 = c1[i]
        r2, x2 = c2[i]
        grid[r1][x1] = f_bits[i]
        grid[r2][x2] = f_bits[i]

    return grid


def qr_to_svg(url, module_px=5):
    mat = make_qr_matrix(url)
    if not mat:
        return ""
    n = len(mat)
    quiet = 3
    dim = (n + quiet * 2) * module_px
    rects = []
    for r in range(n):
        for c in range(n):
            if mat[r][c]:
                x = (c + quiet) * module_px
                y = (r + quiet) * module_px
                rects.append(f'<rect x="{x}" y="{y}" width="{module_px}" height="{module_px}"/>')
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{dim}" height="{dim}" viewBox="0 0 {dim} {dim}">'
        f'<rect width="{dim}" height="{dim}" fill="#ffffff"/>'
        f'<g fill="#111827">{"".join(rects)}</g></svg>'
    )


def qr_to_ascii(url):
    mat = make_qr_matrix(url)
    if not mat:
        return ""
    lines = []
    n = len(mat)
    pad = 2
    full = [[0] * (n + pad * 2) for _ in range(pad)]
    for row in mat:
        full.append([0] * pad + row + [0] * pad)
    full.extend([[0] * (n + pad * 2) for _ in range(pad)])
    for r in range(0, len(full), 2):
        top = full[r]
        bot = full[r + 1] if r + 1 < len(full) else [0] * len(top)
        line = []
        for a, b in zip(top, bot):
            if a and b: line.append("█")
            elif a and not b: line.append("▀")
            elif not a and b: line.append("▄")
            else: line.append(" ")
        lines.append("".join(line))
    return "\n".join(lines)


class SixLawsHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT_DIR, **kwargs)

    def log_message(self, format, *args):
        pass  # Keep terminal clean for QR display

    def _send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        path = urllib.parse.urlparse(self.path).path
        if path == "/" or path.endswith((".html", ".css", ".js", ".json")):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/info":
            port = self.server.server_address[1]
            ip = get_lan_ip()
            lan_url = f"http://{ip}:{port}/"
            self._send_json({
                "ok": True,
                "lanUrl": lan_url,
                "localUrl": f"http://localhost:{port}/",
                "qrSvg": qr_to_svg(lan_url, 4),
                "webDir": os.path.realpath(ROOT_DIR),
            })
            return

        if parsed.path == "/api/sync":
            data = None
            if os.path.exists(SYNC_FILE):
                try:
                    with open(SYNC_FILE, "r", encoding="utf-8") as f:
                        data = json.load(f)
                except Exception:
                    data = None
            self._send_json({"ok": True, "data": data})
            return

        super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/sync":
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length)
            try:
                payload = json.loads(raw.decode("utf-8"))
                tmp = SYNC_FILE + ".tmp"
                with open(tmp, "w", encoding="utf-8") as f:
                    json.dump(payload, f, ensure_ascii=False, indent=2)
                os.replace(tmp, SYNC_FILE)
                self._send_json({"ok": True})
            except Exception as e:
                self._send_json({"ok": False, "error": str(e)}, status=400)
            return
        self.send_error(404)


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else DEFAULT_PORT
    no_open = "--no-open" in sys.argv

    socketserver.TCPServer.allow_reuse_address = True
    httpd = None
    for p in range(port, port + 20):
        try:
            httpd = socketserver.ThreadingTCPServer(("0.0.0.0", p), SixLawsHandler)
            port = p
            break
        except OSError:
            continue
    if not httpd:
        print("無法綁定連接埠，請關閉占用程式後重試。")
        sys.exit(1)

    ip = get_lan_ip()
    local_url = f"http://localhost:{port}/"
    lan_url = f"http://{ip}:{port}/"

    print("=" * 58)
    print("  📚 六法全書｜互動學習法典（Mac / iPad 伺服器已啟動）")
    print("=" * 58)
    print(f"  💻 Mac 開啟網址 ： {local_url}")
    print(f"  📱 iPhone／iPad 同 Wi-Fi： {lan_url}")
    print("-" * 58)
    print("  iPad 相機掃描下方 QR Code → Safari「分享 → 加入主畫面」")
    print("  接著點「設定 → 全部快取」，之後沒網路也能 100% 離線使用！")
    print("-" * 58)
    qr_txt = qr_to_ascii(lan_url)
    if qr_txt:
        print(qr_txt)
    print("-" * 58)
    print("  按 Ctrl + C 可結束伺服器。")

    if not no_open:
        try:
            webbrowser.open(local_url)
        except Exception:
            pass

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n伺服器已關閉。")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
