import io, os, random, sys
from reportlab.pdfgen import canvas
from reportlab.lib.units import mm
from reportlab.lib.pagesizes import A4, A5, letter, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import Color, black, red, blue, yellow
from pypdf import PdfReader, PdfWriter
from pypdf.generic import NameObject, NumberObject, DictionaryObject, BooleanObject
from PIL import Image
out = sys.argv[1]
pdfmetrics.registerFont(TTFont('DV', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'))
pdfmetrics.registerFont(TTFont('LS', '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'))
VI = 'Tiếng Việt có dấu: Hà Nội, Đà Nẵng, Huế, Cần Thơ — ĂÂĐÊÔƠƯ ăâđêôơư ỳỷỹỵ'

def ruler_page(c, w, h, label):
    # khung cách mép đúng 10 mm, nét 0,25 pt
    c.setLineWidth(0.25); c.setStrokeColor(black)
    c.rect(10*mm, 10*mm, w-20*mm, h-20*mm)
    # ô vuông đặc 5x5 mm cách mỗi góc 15 mm
    for (x, y) in [(15*mm, 15*mm), (w-20*mm, 15*mm), (15*mm, h-20*mm), (w-20*mm, h-20*mm)]:
        c.rect(x, y, 5*mm, 5*mm, fill=1, stroke=0)
    # thước ngang 100 mm, vạch mỗi 10 mm, cách mép trên 50 mm
    y = h - 50*mm
    c.setLineWidth(0.5); c.line(20*mm, y, 120*mm, y)
    for i in range(11):
        x = 20*mm + i*10*mm; c.line(x, y, x, y + (4*mm if i % 5 == 0 else 2*mm))
    c.setFont('DV', 7); c.drawString(20*mm, y - 4*mm, '0'); c.drawString(118*mm, y - 4*mm, '100 mm')
    # thước dọc 100 mm cách mép trái 30 mm, từ 60 mm tới 160 mm tính từ mép trên
    x = 30*mm; c.line(x, h - 60*mm, x, h - 160*mm)
    for i in range(11):
        yy = h - 60*mm - i*10*mm; c.line(x, yy, x + (4*mm if i % 5 == 0 else 2*mm), yy)
    # chữ
    c.setFont('DV', 40); c.drawString(45*mm, h - 85*mm, label)
    c.setFont('DV', 12); c.drawString(45*mm, h - 100*mm, VI)
    c.setFont('LS', 6); 
    for i in range(12):
        c.drawString(45*mm, h - 110*mm - i*2.6*mm, f'Dòng chữ 6 pt số {i+1}: The quick brown fox jumps over the lazy dog 0123456789 — {VI[:30]}')
    # nét mảnh 0,1 pt
    c.setLineWidth(0.1)
    for i in range(20):
        c.line(45*mm + i*1.5*mm, h - 150*mm, 45*mm + i*1.5*mm, h - 170*mm)

def make(name, pages, extra=None):
    c = canvas.Canvas(os.path.join(out, name), pagesize=pages[0][0])
    for i, (size, label) in enumerate(pages):
        c.setPageSize(size)
        ruler_page(c, size[0], size[1], label)
        if extra: extra(c, size, i)
        c.showPage()
    c.save()

make('t01-a4-ruler.pdf', [(A4, 'Trang 1 / 3'), (A4, 'Trang 2 / 3'), (A4, 'Trang 3 / 3')])
make('t02-mixed-orient.pdf', [(A4, 'P1 doc'), (landscape(A4), 'P2 ngang'), (A4, 'P3 xoay 90')])
r = PdfReader(os.path.join(out, 't02-mixed-orient.pdf')); w = PdfWriter()
for i, p in enumerate(r.pages):
    if i == 2: p.rotate(90)
    w.add_page(p)
w.write(os.path.join(out, 't02-mixed-orient.pdf'))
make('t03-landscape.pdf', [(landscape(A4), 'Ngang 1 / 2'), (landscape(A4), 'Ngang 2 / 2')])
make('t04-letter.pdf', [(letter, 'Letter 1 / 1')])
make('t05-mixed-size.pdf', [(A4, 'A4'), (A5, 'A5')])

# Biểu mẫu có hình hiển thị (AP): ô chữ, ô đánh dấu
c = canvas.Canvas(os.path.join(out, 't06-form-ap.pdf'), pagesize=A4)
ruler_page(c, A4[0], A4[1], 'Bieu mau')
c.setFont('DV', 12); c.drawString(45*mm, 120*mm, 'Họ tên:')
f = c.acroForm
f.textfield(name='hoten', value='NGUYEN VAN A 12345', x=70*mm, y=117*mm, width=90*mm, height=9*mm, fontName='Helvetica', fontSize=12, borderWidth=1, borderColor=black, fillColor=Color(0.9, 0.95, 1), textColor=blue, annotationFlags='print')
c.drawString(45*mm, 100*mm, 'Đồng ý:')
f.checkbox(name='dongy', checked=True, x=70*mm, y=98*mm, size=8*mm, buttonStyle='check', borderColor=black, fillColor=Color(1, 1, 0.8), textColor=red, annotationFlags='print')
f.textfield(name='khongin', value='KHONG IN O NAY', x=70*mm, y=80*mm, width=90*mm, height=9*mm, fontName='Helvetica', fontSize=12, annotationFlags='')
c.showPage(); c.save()
# Biểu mẫu thiếu AP: bỏ /AP của ô chữ, bật NeedAppearances
r = PdfReader(os.path.join(out, 't06-form-ap.pdf')); w = PdfWriter(clone_from=r)
for a in w.pages[0]['/Annots']:
    a = a.get_object()
    if a.get('/T') == 'hoten' and '/AP' in a: del a['/AP']
w._root_object['/AcroForm'][NameObject('/NeedAppearances')] = BooleanObject(True)
w.write(os.path.join(out, 't07-form-noap.pdf'))

# Tô sáng (Highlight, AP Multiply, cờ In) + hình vuông không có cờ In (không được in)
c = canvas.Canvas(os.path.join(out, 't08-highlight.pdf'), pagesize=A4)
ruler_page(c, A4[0], A4[1], 'To sang'); c.showPage(); c.save()
r = PdfReader(os.path.join(out, 't08-highlight.pdf')); w = PdfWriter(clone_from=r)
from pypdf.generic import ArrayObject, FloatObject, StreamObject, TextStringObject
def ap_stream(w_, h_, ops, multiply):
    s = StreamObject()
    res = DictionaryObject()
    if multiply:
        gs = DictionaryObject({NameObject('/Type'): NameObject('/ExtGState'), NameObject('/BM'): NameObject('/Multiply'), NameObject('/ca'): FloatObject(1)})
        res[NameObject('/ExtGState')] = DictionaryObject({NameObject('/G0'): gs})
    s.update({NameObject('/Type'): NameObject('/XObject'), NameObject('/Subtype'): NameObject('/Form'), NameObject('/BBox'): ArrayObject([FloatObject(0), FloatObject(0), FloatObject(w_), FloatObject(h_)]), NameObject('/Resources'): res})
    s.set_data(ops.encode())
    return w.add_object(s) if hasattr(w, 'add_object') else w._add_object(s)
x0, y0 = 45*mm, A4[1] - 104*mm
hw, hh = 120*mm, 8*mm
hl = DictionaryObject({NameObject('/Type'): NameObject('/Annot'), NameObject('/Subtype'): NameObject('/Highlight'), NameObject('/F'): NumberObject(4),
    NameObject('/Rect'): ArrayObject([FloatObject(x0), FloatObject(y0), FloatObject(x0+hw), FloatObject(y0+hh)]),
    NameObject('/QuadPoints'): ArrayObject([FloatObject(v) for v in [x0, y0+hh, x0+hw, y0+hh, x0, y0, x0+hw, y0]]),
    NameObject('/C'): ArrayObject([FloatObject(1), FloatObject(1), FloatObject(0)]),
    NameObject('/AP'): DictionaryObject({NameObject('/N'): ap_stream(hw, hh, f'/G0 gs 1 1 0 rg 0 0 {hw:.2f} {hh:.2f} re f', True)})})
sq = DictionaryObject({NameObject('/Type'): NameObject('/Annot'), NameObject('/Subtype'): NameObject('/Square'), NameObject('/F'): NumberObject(0),
    NameObject('/Rect'): ArrayObject([FloatObject(150*mm), FloatObject(40*mm), FloatObject(190*mm), FloatObject(80*mm)]),
    NameObject('/AP'): DictionaryObject({NameObject('/N'): ap_stream(40*mm, 40*mm, f'1 0 0 rg 0 0 {40*mm:.2f} {40*mm:.2f} re f', False)})})
annots = ArrayObject([w._add_object(hl), w._add_object(sq)])
w.pages[0][NameObject('/Annots')] = annots
w.write(os.path.join(out, 't08-highlight.pdf'))

# Cấm in / chỉ in chất lượng thấp
r = PdfReader(os.path.join(out, 't01-a4-ruler.pdf'))
for name, perm in [('t09-restricted.pdf', 0xFFFFF0C0 & ~(1 << 2) & ~(1 << 11)), ('t09b-lowres.pdf', (0xFFFFF0C0 | (1 << 2)) & ~(1 << 11))]:
    w = PdfWriter(clone_from=r)
    w.encrypt(user_password='', owner_password='chu-so-huu', permissions_flag=perm, algorithm='AES-128')
    w.write(os.path.join(out, name))
# Hỏng
open(os.path.join(out, 't10-corrupt.pdf'), 'wb').write(b'%PDF-1.7\n' + bytes(random.Random(7).getrandbits(8) for _ in range(5000)))
# Ảnh
img = Image.new('RGB', (1200, 900))
px = img.load()
rnd = random.Random(3)
for yy in range(900):
    for xx in range(1200):
        px[xx, yy] = ((xx * 255) // 1199, (yy * 255) // 899, (rnd.randrange(60) + 100))
bio = io.BytesIO(); img.save(bio, 'JPEG', quality=90); bio.seek(0)
from reportlab.lib.utils import ImageReader
c = canvas.Canvas(os.path.join(out, 't11-image.pdf'), pagesize=A4)
ruler_page(c, A4[0], A4[1], 'Anh')
c.drawImage(ImageReader(bio), 45*mm, 20*mm, width=120*mm, height=90*mm)
c.showPage(); c.save()
# Trong suốt + hoà trộn Screen (PDFium in cả trang thành ảnh ở độ phân giải máy in)
c = canvas.Canvas(os.path.join(out, 't12-blend.pdf'), pagesize=A4)
ruler_page(c, A4[0], A4[1], 'Hoa tron')
c.setFillAlpha(0.5); c.setFillColor(red); c.rect(50*mm, 30*mm, 60*mm, 40*mm, fill=1, stroke=0)
c.setFillColor(blue); c.rect(80*mm, 45*mm, 60*mm, 40*mm, fill=1, stroke=0)
c.showPage(); c.save()
r = PdfReader(os.path.join(out, 't12-blend.pdf')); w = PdfWriter(clone_from=r)
gs = w.pages[0]['/Resources']['/ExtGState']
for k in gs: gs[k].get_object()[NameObject('/BM')] = NameObject('/Screen')
w.write(os.path.join(out, 't12-blend.pdf'))
# Nhiều trang (đo thời gian)
make('t14-40pages.pdf', [(A4, f'Trang {i+1} / 40') for i in range(40)])
print('ok')
