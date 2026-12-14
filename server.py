#!/usr/bin/env python3
"""
零依赖本地 Web 服务器，用于运行「眠眠 · 星夜早睡陪伴」手机 PWA。
启动后可在电脑浏览器访问，也可在同一 Wi-Fi 下的手机浏览器打开并「添加到主屏幕」。
"""

import http.server
import os
import socket
import socketserver
import subprocess
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
ROOT_DIR = os.path.dirname(os.path.abspath(__file__))


class SleepAppHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'application/javascript; charset=utf-8',
        '.mjs': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.html': 'text/html; charset=utf-8',
        '.svg': 'image/svg+xml',
        '.json': 'application/manifest+json; charset=utf-8',
        '.png': 'image/png',
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT_DIR, **kwargs)

    def end_headers(self):
        # 开发预览时禁用强缓存，方便立即看到改动
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


def get_lan_ip():
    # macOS 优先读取 Wi-Fi / 以太网网卡 IP，无需外网连通
    for iface in ('en0', 'en1'):
        try:
            out = subprocess.check_output(['ipconfig', 'getifaddr', iface], stderr=subprocess.DEVNULL).decode().strip()
            if out:
                return out
        except Exception:
            pass
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('8.8.8.8', 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return None


class ReusableTCPServer(socketserver.TCPServer):
    allow_reuse_address = True


def main():
    lan_ip = get_lan_ip()
    port = PORT
    httpd = None
    for candidate in range(PORT, PORT + 20):
        try:
            httpd = ReusableTCPServer(('0.0.0.0', candidate), SleepAppHandler)
            port = candidate
            break
        except OSError:
            continue
    if httpd is None:
        print(f'❌ 端口 {PORT}~{PORT + 19} 均被占用，请手动指定其他端口，例如: python3 server.py 9000')
        sys.exit(1)

    with httpd:
        print('=' * 56)
        print('🌙 眠眠 · 星夜早睡陪伴 (Mobile Web App / PWA) 已启动！')
        print(f'💻 本机电脑访问: http://localhost:{port}')
        if lan_ip:
            print(f'📱 同一 Wi-Fi 手机访问: http://{lan_ip}:{port}')
            print('   iPhone Safari: 点底部分享按钮 →「添加到主屏幕」')
            print('   Android Chrome: 点右上角菜单 →「添加到主屏幕 / 安装应用」')
        print('按 Ctrl+C 停止服务')
        print('=' * 56)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print('\n服务已停止，祝你今晚好梦 🌙')


if __name__ == '__main__':
    main()
