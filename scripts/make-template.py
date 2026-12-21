#!/usr/bin/env python3
"""Dựng file Excel soạn bài cho giáo viên từ một bài có sẵn.

Dùng:  python3 scripts/make-template.py 16 [đường-dẫn-ra.xlsx]
Cần:   node, openpyxl.  Bài được đọc bằng scripts/dump-lesson.js.

File có 6 trang tính: Hướng dẫn, Soạn bằng AI (tin nhắn mẫu lấy từ js/ai-prompt.js), Thông tin bài, Câu hỏi, Khởi động, Ghi nhớ.
Trang "Câu hỏi" có: danh sách thả xuống (Dạng, Đáp án), gợi ý khi bấm vào ô,
tô màu ô cần điền / ô bỏ qua theo dạng câu, cột "Kiểm tra" tự báo lỗi, ô tổng kết đếm số câu từng dạng.
"""
import json, os, subprocess, sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.formatting.rule import FormulaRule
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.comments import Comment

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
N = int(sys.argv[1]) if len(sys.argv) > 1 else 16
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, 'mau', 'mau-soan-bai.xlsx')
D = json.loads(subprocess.check_output(['node', os.path.join(ROOT, 'scripts', 'dump-lesson.js'), str(N)]))

# ---------- Kiểu dáng ----------
RED, INK, GREY = '8A1C1C', '1C2E4A', '8C8C8C'
F_TITLE = Font(name='Arial', size=20, bold=True, color=RED)
F_H2 = Font(name='Arial', size=13, bold=True, color=RED)
F_B = Font(name='Arial', size=11, color=INK)
F_BB = Font(name='Arial', size=11, bold=True, color=INK)
F_HEAD = Font(name='Arial', size=11, bold=True, color='FFFFFF')
F_SMALL = Font(name='Arial', size=10, italic=True, color='6B4A3A')
F_STEP = Font(name='Arial', size=26, bold=True, color='FFFFFF')
fill = lambda c: PatternFill('solid', start_color=c, end_color=c)
HEAD_FILL, INPUT, SKIP, ERR, PAPER = fill(RED), fill('FFF8DC'), fill('E6E6E6'), fill('F8D7D7'), fill('FDFBF6')
KIND = {'Trắc nghiệm': 'DCE8F7', 'Sắp xếp': 'DDF0DD', 'Sửa câu sai': 'FBE3CC', 'Điền từ': 'EADDF5'}
thin = Side(style='thin', color='D9CBB5')
BOX = Border(left=thin, right=thin, top=thin, bottom=thin)
WRAP = Alignment(wrap_text=True, vertical='top')
CENTER = Alignment(horizontal='center', vertical='center', wrap_text=True)

def cell(ws, ref, v=None, font=F_B, fl=None, al=WRAP, border=None):
    c = ws[ref]
    if v is not None: c.value = v
    c.font = font; c.alignment = al
    if fl: c.fill = fl
    if border: c.border = border
    return c

# ---------- Chuyển câu hỏi của web sang dòng Excel ----------
CZ, FX = 'Chọn từ điền vào chỗ trống: ', 'Câu này có lỗi. Chọn cách sửa đúng:'
def row_of(q):
    """-> [Dạng, Đề, A, B, C, D, Đáp án, Mảnh ghép, Cách xếp khác, Giải thích, Ghi nhớ, Thời gian] (cột Nguồn: src_of)"""
    f, e = q.get('f') or '', q.get('e') or ''
    if q['t'] == 'order':
        de = q['q'].replace('Sắp xếp thành câu: “', '').rstrip('”')
        alts = ' | '.join(' / '.join(a) for a in (q.get('alts') or []))
        return ['Sắp xếp', de, '', '', '', '', '', ' / '.join(q['w']), alts, e, f, '']
    o = list(q['o']) + [''] * (4 - len(q['o']))
    ans = 'ABCD'[q['a']]
    lim = q.get('lim') or ''
    if q.get('k') == 'Điền từ':
        return ['Điền từ', q['q'].replace(CZ, '', 1), *o[:4], ans, '', '', e, f, '' if lim == 15 else lim]
    if q.get('k') == 'Sửa câu sai':
        return ['Sửa câu sai', q['s'], *o[:4], ans, '', '', e, f, '' if lim == 25 else lim]
    return ['Trắc nghiệm', q['q'], *o[:4], ans, '', '', e, f, lim]

COLS = ['Dạng', 'Đề / câu', 'A', 'B', 'C', 'D', 'Đáp án', 'Mảnh ghép', 'Cách xếp khác', 'Giải thích', 'Ghi nhớ', 'Thời gian (giây)', 'Kiểm tra', 'Trang giáo trình']
WID = [14, 42, 22, 22, 22, 22, 9, 30, 22, 46, 10, 10, 26, 22]
TIPS = {  # gợi ý hiện khi bấm vào ô (tiêu đề tối đa 32 ký tự, nội dung tối đa 255)
    'Dạng': ('Dạng câu', 'Chọn trong danh sách: Trắc nghiệm, Sắp xếp, Sửa câu sai, Điền từ. Các ô cần điền sẽ sáng vàng, ô bỏ qua chuyển xám.'),
    'Đề / câu': ('Đề / câu', 'Trắc nghiệm: câu hỏi. Sửa câu sai: câu SAI cần sửa. Điền từ: câu có chỗ trống ____ (4 dấu gạch dưới). Sắp xếp: nghĩa tiếng Việt của câu.'),
    'A': ('Lựa chọn A', 'Điền 4 lựa chọn A, B, C, D. Web tự xáo thứ tự cho học sinh, nên đáp án đúng để ở ô nào cũng được.'),
    'Đáp án': ('Đáp án đúng', 'Chọn A, B, C hoặc D: ô chứa lựa chọn đúng. Dạng Sắp xếp để trống.'),
    'Mảnh ghép': ('Mảnh ghép (chỉ dạng Sắp xếp)', 'Viết câu ĐÚNG, cách các mảnh bằng dấu / . Ví dụ: 楼下 / 上来 / 一个 / 人. Web tự xáo trộn cho học sinh.'),
    'Cách xếp khác': ('Cách xếp khác (không bắt buộc)', 'Nếu có thứ tự khác cũng đúng, viết thêm ở đây, mỗi cách cách nhau bằng dấu | . Ví dụ: 我 / 昨天 / 去了 | 昨天 / 我 / 去了'),
    'Giải thích': ('Giải thích', 'Hiện cho học sinh sau khi trả lời. Một hai câu ngắn, nói vì sao đúng.'),
    'Ghi nhớ': ('Khung Ghi nhớ (không bắt buộc)', 'Gõ mã khung công thức trong trang Ghi nhớ, ví dụ cx. Để trống nếu không cần.'),
    'Thời gian (giây)': ('Thời gian (không bắt buộc)', 'Số giây cho câu này trong phòng thi (5 đến 120). Để trống: web dùng mặc định.'),
    'Trang giáo trình': ('Trang giáo trình (không bắt buộc)', 'Trang giáo trình hoặc số slide có kiến thức của câu, ví dụ GT tr.45. Bài soạn bằng AI sẽ tự ghi. Học sinh không thấy cột này.'),
}

wb = Workbook()

# ============ 1. Hướng dẫn ============
g = wb.active; g.title = '📖 Hướng dẫn'
g.sheet_view.showGridLines = False
for col, w in zip('ABCDEFGHIJ', [3, 16, 30, 22, 22, 22, 22, 9, 30, 3]): g.column_dimensions[col].width = w
for r in range(1, 60):
    for col in 'ABCDEFGHIJ': g[f'{col}{r}'].fill = PAPER
cell(g, 'B2', 'Soạn bài cho quiz ngữ pháp  ·  汉语教程', F_TITLE, al=Alignment(vertical='center'))
g.row_dimensions[2].height = 34
cell(g, 'B3', 'Đọc trang này một lần (30 giây). Sau đó chỉ cần sửa trong trang "✏️ Câu hỏi".', F_SMALL, al=Alignment())

# ① Ba bước
cell(g, 'B5', '① Ba bước', F_H2, al=Alignment())
steps = [('1', '✏️  Sang trang "✏️ Câu hỏi", điền vào các ô màu VÀNG NHẠT. Ô xám là ô bỏ qua.', '2D6A4F'),
         ('2', '💾  Lưu file (Ctrl + S). Cột "Kiểm tra" cuối mỗi dòng phải hiện ✓.', '1C4E80'),
         ('3', '⬆️  Vào trang giáo viên → tab Bài học → kéo file vào. Web sẽ chỉ đúng dòng nếu còn chỗ sai.', RED)]
r = 6
for num, text, color in steps:
    cell(g, f'B{r}', num, F_STEP, fill(color), CENTER)
    g.merge_cells(f'C{r}:I{r}')
    cell(g, f'C{r}', text, Font(name='Arial', size=13, bold=True, color=INK), fill('FFFFFF'), Alignment(vertical='center', wrap_text=True, indent=1), BOX)
    g.row_dimensions[r].height = 40
    r += 1

# ② Mỗi dạng câu điền thế nào
r += 1
cell(g, f'B{r}', '② Mỗi dạng câu điền thế nào  (ô gạch xám = để trống)', F_H2, al=Alignment()); r += 1
heads = ['Dạng', 'Đề / câu', 'A', 'B', 'C', 'D', 'Đáp án', 'Mảnh ghép']
for i, h in enumerate(heads):
    cell(g, f'{"BCDEFGHI"[i]}{r}', h, F_HEAD, HEAD_FILL, CENTER, BOX)
r += 1
ex = [('Trắc nghiệm', 'Câu tồn hiện nào viết ĐÚNG?', '楼下上来了一个人。', '楼下上来了王老师。', '一个人楼下上来了。', '上来楼下一个人了。', 'A', None),
      ('Sửa câu sai', '楼上搬来了小李。   ← câu SAI', '楼上搬来了一个人。', '楼上搬了来小李。', '小李楼上搬来了。', '楼上搬来小李了一个。', 'A', None),
      ('Điền từ', '前面开过来____出租车。   ← có ____', '一辆', '一个', '一件', '一张', 'A', None),
      ('Sắp xếp', 'Dưới lầu có một người đi lên.   ← nghĩa tiếng Việt', None, None, None, None, None, '楼下 / 上来 / 一个 / 人')]
hatch = PatternFill('lightUp', start_color='BFBFBF', end_color='FFFFFF')
for row in ex:
    kf = fill(KIND[row[0]])
    for i, v in enumerate(row):
        ref = f'{"BCDEFGHI"[i]}{r}'
        if v is None: cell(g, ref, '', fl=hatch, border=BOX)
        else: cell(g, ref, v, F_BB if i == 0 else F_B, kf, CENTER if i in (0, 6) else WRAP, BOX)
    g.row_dimensions[r].height = 36
    r += 1
cell(g, f'B{r}', 'Web tự xáo thứ tự 4 lựa chọn và các mảnh ghép cho mỗi học sinh, nên đáp án đúng để ở ô A cũng được.', F_SMALL, al=Alignment()); r += 2

# ③ Thao tác hay làm
cell(g, f'B{r}', '③ Thêm, bỏ, đổi thứ tự câu', F_H2, al=Alignment()); r += 1
for icon, what, how in [('➕', 'Thêm câu', 'Gõ vào dòng trống đầu tiên bên dưới các câu đã có. Không cần chèn dòng.'),
                        ('🗑️', 'Bỏ câu', 'Bấm chuột phải vào số dòng bên trái → Xoá (Delete).'),
                        ('↕️', 'Đổi thứ tự', 'Cắt cả dòng rồi chèn vào chỗ mới. Thứ tự trong file là thứ tự học sinh làm.'),
                        ('🆕', 'Soạn bài mới', 'Lưu file thành tên khác (ví dụ bai-18.xlsx), đổi số bài ở trang "ℹ️ Thông tin bài", rồi sửa đè lên các câu mẫu.'),
                        ('🤖', 'Nhờ AI soạn', 'Xem trang "🤖 Soạn bằng AI": gửi tin nhắn mẫu cho ChatGPT, Gemini… kèm giáo trình, dán kết quả vào web.')]:
    cell(g, f'B{r}', f'{icon}  {what}', F_BB, al=Alignment(vertical='center'))
    g.merge_cells(f'C{r}:I{r}'); cell(g, f'C{r}', how, al=Alignment(vertical='center', wrap_text=True))
    g.row_dimensions[r].height = 22; r += 1

# ④ Lỗi hay gặp
r += 1
cell(g, f'B{r}', '④ Bốn lỗi hay gặp', F_H2, al=Alignment()); r += 1
for h, col in zip(['✗ Sai', '✓ Đúng', 'Vì sao'], 'CEG'):
    cell(g, f'{col}{r}', h, F_HEAD, HEAD_FILL, CENTER, BOX)
g.merge_cells(f'C{r}:D{r}'); g.merge_cells(f'E{r}:F{r}'); g.merge_cells(f'G{r}:I{r}'); r += 1
for bad, good, why in [('楼下上来一个人', '楼下 / 上来 / 一个 / 人', 'Mảnh ghép cách nhau bằng dấu /'),
                       ('前面开过来出租车。', '前面开过来____出租车。', 'Điền từ phải có chỗ trống ____'),
                       ('(Đáp án để trống)', 'A', 'Chọn A, B, C hoặc D trong danh sách'),
                       ('這本書', '这本书', 'Dùng chữ giản thể')]:
    cell(g, f'C{r}', bad, Font(name='Arial', size=11, color='A30F0F'), fill('FBEAEA'), WRAP, BOX); g.merge_cells(f'C{r}:D{r}')
    cell(g, f'E{r}', good, Font(name='Arial', size=11, color='0B5D2A', bold=True), fill('E6F4EA'), WRAP, BOX); g.merge_cells(f'E{r}:F{r}')
    cell(g, f'G{r}', why, border=BOX); g.merge_cells(f'G{r}:I{r}')
    g.row_dimensions[r].height = 22; r += 1

r += 1
g.merge_cells(f'B{r}:I{r}')
cell(g, f'B{r}', '💬  Không chắc? Cứ tải lên: web sẽ chỉ đúng dòng cần sửa, chưa có gì thay đổi cho học sinh cho tới khi bạn bấm Xuất bản.',
     Font(name='Arial', size=12, bold=True, color='2D6A4F'), fill('E6F4EA'), Alignment(vertical='center', wrap_text=True, indent=1), BOX)
g.row_dimensions[r].height = 34; r += 2
cell(g, f'B{r}', 'Gợi ý: bấm vào một ô bất kỳ trong trang "✏️ Câu hỏi" sẽ hiện hướng dẫn cho đúng ô đó.', F_SMALL, al=Alignment())

# ============ 1b. Soạn bằng AI ============
# Lời nhắn chung (chưa điền số bài, tên bài) lấy từ js/ai-prompt.js, mỗi dòng một ô ở cột B:
# bôi đen cả cột rồi sao chép sẽ ra đúng từng dòng (một ô nhiều dòng thì Excel thêm dấu ngoặc kép khi sao chép).
PROMPT = subprocess.check_output(['node', '-e', "process.stdout.write(require(process.argv[1]).buildPrompt({}))", os.path.join(ROOT, 'js', 'ai-prompt.js')]).decode('utf8').split('\n')
a = wb.create_sheet('🤖 Soạn bằng AI')
a.sheet_view.showGridLines = False
a.column_dimensions['A'].width = 3; a.column_dimensions['B'].width = 120
cell(a, 'B2', 'Nhờ AI soạn bài (ChatGPT, Gemini, Claude…)', F_TITLE, al=Alignment(vertical='center'))
a.row_dimensions[2].height = 34
cell(a, 'B3', 'AI soạn nháp từ giáo trình, web kiểm tra từng câu, bạn duyệt rồi mới xuất bản. Học sinh chỉ thấy bài sau khi bạn bấm Xuất bản.', F_SMALL, al=Alignment())
how = [('1', 'Bôi đen khung tin nhắn mẫu bên dưới (bấm ô B11, giữ Shift, bấm ô cuối khung) rồi Ctrl + C.', '2D6A4F'),
       ('2', 'Mở trang AI, dán (Ctrl + V), sửa các chỗ [trong ngoặc vuông], đính kèm giáo trình / slide của bài, rồi gửi.', '1C4E80'),
       ('3', 'AI trả về bài dạng chữ (#BÀI, #CÂU…). Trang giáo viên → tab Bài học → 🤖 Soạn bằng AI → bước 3: dán vào → Xuất bản.', RED)]
for i, (num, text, color) in enumerate(how):
    r = 5 + i
    cell(a, f'B{r}', f'{num}.  {text}', Font(name='Arial', size=12, bold=True, color='FFFFFF'), fill(color), Alignment(vertical='center', wrap_text=True, indent=1), BOX)
    a.row_dimensions[r].height = 34
cell(a, 'B8', 'Nhanh hơn: bấm "🤖 Soạn bằng AI" trên trang giáo viên, web dẫn từng bước và tự điền số bài vào tin nhắn. '
     'Cũng có thể gửi cả file Excel này cho AI và nhắn: "Làm theo trang 🤖 Soạn bằng AI trong file, dùng giáo trình tôi gửi kèm."',
     Font(name='Arial', size=11, bold=True, color='2D6A4F'), fill('E6F4EA'), Alignment(vertical='center', wrap_text=True, indent=1), BOX)
a.row_dimensions[8].height = 40
cell(a, 'B10', '▼ Tin nhắn mẫu gửi AI (từ ô B11 đến hết khung)', F_H2, al=Alignment())
MONO = Font(name='Consolas', size=11, color=INK)
for i, line in enumerate(PROMPT):
    cell(a, f'B{11 + i}', line if line else None, MONO, fill('FFF8DC'), Alignment(vertical='top'))
cell(a, f'B{11 + len(PROMPT)}', '▲ Hết tin nhắn mẫu', F_SMALL, al=Alignment())

# ============ 2. Thông tin bài ============
t = wb.create_sheet('ℹ️ Thông tin bài')
t.sheet_view.showGridLines = False
t.column_dimensions['A'].width = 3; t.column_dimensions['B'].width = 18; t.column_dimensions['C'].width = 36; t.column_dimensions['D'].width = 50
cell(t, 'B2', 'Thông tin bài', F_TITLE, al=Alignment())
title = D['title'].split('·', 1)[-1].strip() if '·' in D['title'] else D['title']
for rr, (k, v, hint) in enumerate([('Số bài', D['n'], 'Số bài trong giáo trình, từ 13 đến 25'), ('Tên bài', title, 'Tên ngắn, ví dụ 把字句')], start=4):
    cell(t, f'B{rr}', k, F_BB, al=Alignment(vertical='center'))
    cell(t, f'C{rr}', v, Font(name='Arial', size=14, bold=True, color=INK), INPUT, Alignment(horizontal='left', vertical='center', indent=1), BOX)
    cell(t, f'D{rr}', hint, F_SMALL, al=Alignment(vertical='center'))
    t.row_dimensions[rr].height = 28
dv = DataValidation(type='whole', operator='between', formula1='13', formula2='25', showErrorMessage=True,
                    errorTitle='Số bài', error='Số bài phải từ 13 đến 25.', promptTitle='Số bài', prompt='Gõ số bài, từ 13 đến 25.')
t.add_data_validation(dv); dv.add('C4')

# ============ 3. Câu hỏi ============
q = wb.create_sheet('✏️ Câu hỏi')
HR, FIRST, LAST = 3, 4, 63   # dòng tiêu đề, dòng câu đầu, dòng cuối có sẵn định dạng (60 câu)
for i, w in enumerate(WID): q.column_dimensions[chr(65 + i)].width = w
# Ô tổng kết
q.merge_cells('A1:N1')
rng = f'$A${FIRST}:$A${LAST}'
q['A1'] = (f'="Đang có "&COUNTA({rng})&" câu:   "&COUNTIF({rng},"Trắc nghiệm")&" trắc nghiệm  ·  "&COUNTIF({rng},"Sắp xếp")&" sắp xếp  ·  "'
           f'&COUNTIF({rng},"Sửa câu sai")&" sửa câu sai  ·  "&COUNTIF({rng},"Điền từ")&" điền từ      (khuôn gợi ý: 6 · 5 · 5 · 4)'
           f'"&IF(COUNTIF($M${FIRST}:$M${LAST},"⚠*")>0,"      ⚠ Còn "&COUNTIF($M${FIRST}:$M${LAST},"⚠*")&" dòng cần sửa (tô đỏ)","      ✓ Không thấy lỗi")')
q['A1'].font = Font(name='Arial', size=12, bold=True, color=RED); q['A1'].alignment = Alignment(vertical='center')
q.row_dimensions[1].height = 26
q.merge_cells('A2:N2')
cell(q, 'A2', 'Ô vàng = cần điền · ô xám = bỏ qua · dòng đỏ = còn thiếu, xem cột "Kiểm tra". Bấm vào ô để xem hướng dẫn.', F_SMALL, al=Alignment(vertical='center'))
for i, h in enumerate(COLS):
    cell(q, f'{chr(65 + i)}{HR}', h, F_HEAD, HEAD_FILL, CENTER, BOX)
q.row_dimensions[HR].height = 30
q.freeze_panes = f'C{FIRST}'

rows = [row_of(x) for x in D['qs']]
for r in range(FIRST, LAST + 1):
    vals = rows[r - FIRST] if r - FIRST < len(rows) else [''] * 12
    for i, v in enumerate(vals):
        c = cell(q, f'{chr(65 + i)}{r}', v if v != '' else None, F_BB if i == 0 else F_B,
                 al=CENTER if i in (0, 6, 10, 11) else WRAP, border=BOX)
    A, Bc, H, I = f'$A{r}', f'$B{r}', f'$G{r}', f'$H{r}'
    q[f'M{r}'] = (f'=IF({A}="","",IF({Bc}="","⚠ Thiếu đề / câu",IF({A}="Sắp xếp",IF(ISERROR(SEARCH("/",{I})),"⚠ Mảnh ghép cần dấu /",'
                  f'IF(LEN({I})-LEN(SUBSTITUTE({I},"/",""))<2,"⚠ Cần ít nhất 3 mảnh","✓")),'
                  f'IF(COUNTA($C{r}:$F{r})<4,"⚠ Thiếu lựa chọn (cần đủ A–D)",IF({H}="","⚠ Chưa chọn đáp án",'
                  f'IF(AND({A}="Điền từ",ISERROR(SEARCH("____",{Bc}))),"⚠ Đề thiếu chỗ trống ____","✓"))))))')
    q[f'M{r}'].font = F_BB; q[f'M{r}'].alignment = CENTER; q[f'M{r}'].border = BOX
    src = (D['qs'][r - FIRST].get('src') or None) if r - FIRST < len(rows) else None
    cell(q, f'N{r}', src, Font(name='Arial', size=10, color='6B4A3A'), fill('FFFCEB'), WRAP, BOX)
    if r - FIRST < len(rows): q.row_dimensions[r].height = 45

# Danh sách thả xuống + gợi ý khi bấm vào ô
def dv_list(col, items, title, msg):
    d = DataValidation(type='list', formula1='"' + ','.join(items) + '"', allow_blank=True, showErrorMessage=True,
                       errorTitle=title, error='Chọn một giá trị trong danh sách.', promptTitle=title, prompt=msg)
    q.add_data_validation(d); d.add(f'{col}{FIRST}:{col}{LAST}')
dv_list('A', list(KIND), *TIPS['Dạng'])
dv_list('G', ['A', 'B', 'C', 'D'], *TIPS['Đáp án'])
for col, key in [('B', 'Đề / câu'), ('C', 'A'), ('D', 'A'), ('E', 'A'), ('F', 'A'), ('H', 'Mảnh ghép'), ('I', 'Cách xếp khác'), ('J', 'Giải thích'), ('K', 'Ghi nhớ'), ('N', 'Trang giáo trình')]:
    d = DataValidation(type='custom', formula1='TRUE', allow_blank=True, showErrorMessage=False, promptTitle=TIPS[key][0], prompt=TIPS[key][1])
    q.add_data_validation(d); d.add(f'{col}{FIRST}:{col}{LAST}')
dt = DataValidation(type='whole', operator='between', formula1='5', formula2='120', allow_blank=True, showErrorMessage=True,
                    errorTitle='Thời gian', error='Số giây từ 5 đến 120, hoặc để trống.', promptTitle=TIPS['Thời gian (giây)'][0], prompt=TIPS['Thời gian (giây)'][1])
q.add_data_validation(dt); dt.add(f'L{FIRST}:L{LAST}')
for col, key in [('B', 'Đề / câu'), ('H', 'Mảnh ghép'), ('G', 'Đáp án'), ('K', 'Ghi nhớ')]:
    q[f'{col}{HR}'].comment = Comment(TIPS[key][1], 'Hướng dẫn', width=300, height=110)

# Tô màu theo dạng (thứ tự: lỗi trước, rồi bỏ qua, rồi cần điền, rồi màu dạng)
# Tô màu: mọi quy tắc trên CÙNG một vùng (LibreOffice/WPS không chồng được nhiều vùng), xét cột bằng COLUMN().
# Thứ tự = ưu tiên; khớp một quy tắc thì dừng.
R = f'A{FIRST}:M{LAST}'
A0, M0, C0 = f'$A{FIRST}', f'$M{FIRST}', f'A{FIRST}'   # C0: ô hiện tại (tương đối)
col = lambda lo, hi=None: f'COLUMN()={lo}' if hi is None else f'AND(COLUMN()>={lo},COLUMN()<={hi})'
rules = [
    (f'AND(COLUMN()=13,LEFT({M0},1)="⚠")', fill('E8A0A0'), Font(color='7A0000', bold=True)),
    (f'AND(COLUMN()=13,{M0}="✓")', fill('D4EDDA'), Font(color='0B5D2A', bold=True)),
    (f'AND({A0}="Sắp xếp",{col(3, 7)})', SKIP, Font(color=GREY)),
    (f'AND({A0}<>"",{A0}<>"Sắp xếp",{col(8, 9)})', SKIP, Font(color=GREY)),
    (f'AND(LEFT({M0},1)="⚠",{C0}="",OR(AND({A0}="Sắp xếp",OR(COLUMN()=2,COLUMN()=8)),AND({A0}<>"Sắp xếp",{col(2, 7)})))', fill('FFD966'), None),
    (f'AND(LEFT({M0},1)="⚠",COLUMN()<13)', ERR, None),
] + [(f'AND(COLUMN()=1,{A0}="{k}")', fill(c), None) for k, c in KIND.items()] + [
    (f'AND({A0}<>"",COLUMN()<13)', INPUT, None),
    (f'AND({A0}="",COLUMN()=1)', fill('FFFCEB'), None),
]
for i, (f_, fl_, fo_) in enumerate(rules, 1):
    rule = FormulaRule(formula=[f_], fill=fl_, font=fo_) if fo_ else FormulaRule(formula=[f_], fill=fl_)
    rule.priority = i; rule.stopIfTrue = True
    q.conditional_formatting.add(R, rule)

# ============ 4. Khởi động ============
k = wb.create_sheet('💡 Khởi động')
k.column_dimensions['A'].width = 6; k.column_dimensions['B'].width = 90; k.column_dimensions['C'].width = 22
k.merge_cells('A1:C1')
cell(k, 'A1', 'Mẩu kiến thức ngắn hiện xoay vòng trên điện thoại học sinh lúc chờ trong phòng (mỗi mẩu ~6 giây). Tối đa 8 mẩu, mỗi mẩu nên dưới 110 ký tự.', F_SMALL, al=Alignment(wrap_text=True, vertical='center'))
k.row_dimensions[1].height = 32
for i, h in enumerate(['STT', 'Mẩu kiến thức', 'Độ dài']):
    cell(k, f'{"ABC"[i]}2', h, F_HEAD, HEAD_FILL, CENTER, BOX)
for i in range(8):
    r = 3 + i
    cell(k, f'A{r}', i + 1, F_BB, al=CENTER, border=BOX)
    cell(k, f'B{r}', D['tips'][i] if i < len(D['tips']) else None, F_B, INPUT, WRAP, BOX)
    k[f'C{r}'] = f'=IF(B{r}="","",IF(LEN(B{r})>110,"⚠ "&LEN(B{r})&" ký tự: hơi dài",LEN(B{r})&" ký tự ✓"))'
    k[f'C{r}'].font = F_B; k[f'C{r}'].alignment = CENTER; k[f'C{r}'].border = BOX
    k.row_dimensions[r].height = 34
k.conditional_formatting.add('C3:C10', FormulaRule(formula=['LEFT(C3,1)="⚠"'], fill=ERR))
k.freeze_panes = 'A3'

# ============ 5. Ghi nhớ ============
m = wb.create_sheet('📌 Ghi nhớ')
m.column_dimensions['A'].width = 12; m.column_dimensions['B'].width = 90
m.merge_cells('A1:B1')
cell(m, 'A1', 'Khung công thức hiện trong phần phản hồi sau mỗi câu. Đặt mã ngắn (chữ thường, không dấu), rồi gõ mã đó vào cột "Ghi nhớ" của câu hỏi.', F_SMALL, al=Alignment(wrap_text=True, vertical='center'))
m.row_dimensions[1].height = 32
for i, h in enumerate(['Mã', 'Công thức']):
    cell(m, f'{"AB"[i]}2', h, F_HEAD, HEAD_FILL, CENTER, BOX)
items = list(D['forms'].items())
for i in range(10):
    r = 3 + i
    kk, vv = items[i] if i < len(items) else (None, None)
    cell(m, f'A{r}', kk, F_BB, INPUT, CENTER, BOX)
    cell(m, f'B{r}', vv, F_B, INPUT, WRAP, BOX)
    m.row_dimensions[r].height = 30
m.freeze_panes = 'A3'

wb.active = 0
os.makedirs(os.path.dirname(OUT), exist_ok=True)
wb.save(OUT)
print('Đã tạo', OUT, '-', len(rows), 'câu,', len(D['tips']), 'mẩu khởi động,', len(items), 'khung ghi nhớ')
