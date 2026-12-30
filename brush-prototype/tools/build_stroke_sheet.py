"""由 strokes/strokes.json 產生毛筆挖空六字的逐筆分解總覽圖（SVG）。
用法（專案根目錄）：python brush-prototype/tools/build_stroke_sheet.py
"""
import io, json, os, shutil

HERE = os.path.dirname(os.path.abspath(__file__))
PROTO = os.path.dirname(HERE)
OUT = os.path.join(os.path.dirname(PROTO), 'docs', 'stroke-preview')
CHARS = '𠊎尞係恁兜仰'   # 要和 app.js 的 TARGET_CHARS 一致
CELL, LABEL, PAD, HEAD = 110, 168, 30, 90

def glyph(x, y, size, paths, last_red=False):
    k = size * .86 / 1024
    body = ''.join('<path d="%s" fill="%s"/>' % (p, '#d2342a' if last_red and i == len(paths) - 1 else '#24221d')
                   for i, p in enumerate(paths) if p)
    return '<g transform="translate(%.1f %.1f) scale(%.5f %.5f)">%s</g>' % (
        x + size * .07, y + size * .07 + 900 * k, k, -k, body)

def main():
    with io.open(os.path.join(PROTO, 'strokes', 'strokes.json'), encoding='utf-8') as f:
        data = json.load(f)
    cols = max(len(data[c]['s']) for c in CHARS)
    width = PAD * 2 + LABEL + cols * CELL
    height = HEAD + len(CHARS) * (CELL + 16) + 50
    out = ['<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d" font-family="Microsoft JhengHei, sans-serif">' % (width, height, width, height),
           '<rect width="100%" height="100%" fill="#fffcf5"/>',
           '<text x="%d" y="52" font-size="30" font-weight="700" fill="#355b4d">阿黑的客字繪卷・預習生字逐筆分解</text>' % PAD,
           '<text x="%d" y="78" font-size="15" fill="#746e60">紅色是這一步要寫的筆畫</text>' % PAD]
    for row, ch in enumerate(CHARS):
        strokes = data[ch]['s']
        y = HEAD + row * (CELL + 16)
        out.append(glyph(PAD, y, CELL, strokes))
        out.append('<text x="%d" y="%d" font-size="15" fill="#746e60">%d 筆</text>' % (PAD + CELL + 4, y + CELL - 10, len(strokes)))
        for n in range(len(strokes)):
            x = PAD + LABEL + n * CELL
            out.append('<rect x="%d" y="%d" width="%d" height="%d" fill="#fff" stroke="#d6c9b2"/>' % (x, y, CELL, CELL))
            out.append(glyph(x, y, CELL, strokes[:n + 1], last_red=True))
    out.append('<text x="%d" y="%d" font-size="13" fill="#746e60">筆畫資料：hanzi-writer-data 2.0.1（Arphic Public License，見同資料夾 ARPHICPL.txt）；𠊎 由偏旁拼合。</text>' % (PAD, height - 20))
    out.append('</svg>')
    os.makedirs(OUT, exist_ok=True)
    dest = os.path.join(OUT, 'stroke-order-sheet.svg')
    with io.open(dest, 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(out) + '\n')
    shutil.copy(os.path.join(PROTO, 'strokes', 'ARPHICPL.txt'), os.path.join(OUT, 'ARPHICPL.txt'))
    print(width, height, dest)

if __name__ == '__main__':
    main()
