#!/usr/bin/env python3
"""
Tạo phông tự lưu (không gọi Google khi học sinh mở trang) trong thư mục fonts/:
  - kai-400.woff2, kai-500.woff2: LXGW WenKai (Khải thư, bản GIẢN THỂ), CHỈ gồm các chữ Hán đang dùng trong trang và bài.
    Không dùng bản "LXGW WenKai TC" trên Google Fonts: bản đó vẽ một số chữ theo chuẩn phồn thể (vd 真 thành 眞).
  - vi-400.woff2, vi-600.woff2, vi-700.woff2: Be Vietnam Pro, chữ Latin + tiếng Việt.
Cả hai phông theo giấy phép SIL OFL 1.1 (fonts/OFL-*.txt).

Chạy lại MỖI KHI THÊM BÀI hoặc thêm chữ Hán mới vào giao diện:
    pip install fonttools brotli
    python3 scripts/build-fonts.py
Lần đầu cần mạng để tải bản phông đầy đủ (lưu tạm ở .font-cache/, không đưa lên git).
Chữ Hán không có trong phông tự lưu vẫn hiện được: trình duyệt lấy phông Khải/phông hệ thống thay thế.
"""
import os, re, sys, glob, urllib.request
from fontTools import subset

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, '.font-cache')
OUT = os.path.join(ROOT, 'fonts')
KAI_URL = 'https://github.com/lxgw/LxgwWenKai/releases/download/v1.510/LXGWWenKai-%s.ttf'
SRC = {  # tên tệp gốc -> (họ phông Google, độ đậm) hoặc địa chỉ tải thẳng
    'wks-Regular.ttf': KAI_URL % 'Regular', 'wks-Medium.ttf': KAI_URL % 'Medium',
    'bvp400.ttf': ('Be Vietnam Pro', 400), 'bvp600.ttf': ('Be Vietnam Pro', 600), 'bvp700.ttf': ('Be Vietnam Pro', 700),
}
# Chỉ chữ Hán; dấu câu (。，！…) để trình duyệt lấy từ phông hệ thống cho đều với chữ Việt bên cạnh.
CJK = re.compile(r'[\u2e80-\u2fdf\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]')
# Latin cơ bản, Latin-1, Latin mở rộng A/B, dấu tiếng Việt, dấu câu chung, ký hiệu hay dùng
# bỏ dấu gạch dưới U+005F: chỗ trống ____ lấy từ phông hệ thống cho liền nét
VI_RANGES = 'U+0000-005E,U+0060-024F,U+0300-0323,U+1EA0-1EF9,U+2000-206F,U+20AB,U+2190-2193,U+2212,U+2713,U+2717,U+00D7'


def fetch(name):
    path = os.path.join(CACHE, name)
    if os.path.exists(path):
        return path
    os.makedirs(CACHE, exist_ok=True)
    if isinstance(SRC[name], str):
        print('tải', SRC[name])
        urllib.request.urlretrieve(SRC[name], path)
        return path
    fam, w = SRC[name]
    css_url = 'https://fonts.googleapis.com/css2?family=%s:wght@%d' % (fam.replace(' ', '+'), w)
    req = urllib.request.Request(css_url, headers={'User-Agent': 'Wget/1.0'})  # UA cũ -> trả 1 tệp TTF đầy đủ
    css = urllib.request.urlopen(req).read().decode()
    url = re.search(r'url\((https://[^)]+)\)', css).group(1)
    print('tải', fam, w)
    urllib.request.urlretrieve(url, path)
    return path


def used_chars():
    files = [os.path.join(ROOT, 'index.html')]
    for pat in ('*/index.html', 'js/*.js', 'js/data/*.js'):
        files += glob.glob(os.path.join(ROOT, pat))
    chars = set()
    for f in files:
        if '/node_modules/' in f:
            continue
        with open(f, encoding='utf-8') as fh:
            chars |= set(CJK.findall(fh.read()))
    return ''.join(sorted(chars))


def make(src, out, **kw):
    opts = subset.Options()
    opts.flavor = 'woff2'
    opts.layout_features = ['*']
    opts.name_IDs = ['*']
    opts.notdef_outline = True
    font = subset.load_font(src, opts)
    s = subset.Subsetter(opts)
    s.populate(**kw)
    s.subset(font)
    subset.save_font(font, out, opts)
    print('%-16s %6.1f KB' % (os.path.basename(out), os.path.getsize(out) / 1024))


def main():
    os.makedirs(OUT, exist_ok=True)
    zh = used_chars()
    print(len(zh), 'chữ Hán')
    for w, f in ((400, 'Regular'), (500, 'Medium')):
        make(fetch('wks-%s.ttf' % f), os.path.join(OUT, 'kai-%d.woff2' % w), text=zh)
    uni = []
    for part in VI_RANGES.split(','):
        a, _, b = part[2:].partition('-')
        uni += range(int(a, 16), int(b or a, 16) + 1)
    for w in (400, 600, 700):
        make(fetch('bvp%d.ttf' % w), os.path.join(OUT, 'vi-%d.woff2' % w), unicodes=uni)


if __name__ == '__main__':
    sys.exit(main())
