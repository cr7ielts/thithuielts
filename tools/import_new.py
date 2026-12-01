# NHẬP ĐỀ MỚI vào ngân hàng đề (cap-nhat-de.cmd gọi script này)
#
#   python import_new.py                  # xem thử: đọc thư mục đề mới, in báo cáo, không ghi gì
#   python import_new.py --save           # ghi vào ngân hàng đề + dời thư mục đã nhập sang "_DA NHAP"
#   python import_new.py --inbox "D:\..." # dùng thư mục khác (mặc định: OneDrive\2. IELTS\DE MOI)
#
# Cách xếp file trong thư mục đề mới (mỗi đề / mỗi bài một thư mục con, tên thư mục = tên hiển thị):
#   DE MOI\READING\Vol 10 Test 1\      đề (.docx hoặc .pdf, 1–3 passage) + đáp án (tên file có chữ key / dap an / answer)
#   DE MOI\LISTENING\Vol 10 Test 1\    đề (.docx/.pdf, 4 section) + đáp án + 4 file audio (tên có số 1..4,
#                                      vd "Part 1.mp3", "Section 2.mp3") — audio cả đề 1 file thì cắt trước thành 4 file
# Đáp án: danh sách theo số câu, mỗi dòng một câu ("1. TRUE", "Câu 14: vii", "24-26 A, C, E" …).
#
# Kết quả:
#   Reading   -> js/data/bank-extra.js (EXTRA_READING) + tools/txt/<id>.txt + tools/interactive/<id>.json
#   Listening -> js/data/bank-listening-new.js (NEW_LISTENING_BANK / NEW_LISTENING_SECTIONS)
#                + audio chép vào media/listening/<id>/ (lên GitHub + hosting, không cần trang Tải file)
# Bài nào không đọc chắc chắn được (thiếu đáp án, không nhận ra nhóm câu hỏi, bảng bị lỗi chữ…) thì KHÔNG nhập,
# được liệt kê trong báo cáo để giáo viên / Claude xử lý tay. Thư mục đó vẫn nằm lại trong DE MOI.
import json, os, re, sys, shutil, zipfile, html, unicodedata, datetime

import parse_reading as P
import extract_interactive as E
import vol9
from gen_vol9 import group_dict, refine, check, alts, slug, ROMANS

T = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(T)
INBOX = r'C:\Users\Admin\OneDrive\2. IELTS\DE MOI'
AUDIO = ('.mp3', '.m4a', '.wav', '.wma', '.aac', '.ogg')
nfc = lambda s: unicodedata.normalize('NFC', s)


# ---------------- đọc file ----------------
def docx_text(p):
    x = zipfile.ZipFile(p).read('word/document.xml').decode('utf8')
    x = re.sub(r'</w:p>', '\n', x); x = re.sub(r'<w:tab/>', '\t', x); x = re.sub(r'<w:br/>', '\n', x)
    return nfc(html.unescape(re.sub(r'<[^>]+>', '', x))).replace('\u00a0', ' ')


def file_text(p):
    ext = os.path.splitext(p)[1].lower()
    if ext == '.docx': return docx_text(p)
    if ext == '.pdf': return nfc(E.pdftext(p)).replace('\r\n', '\n').replace('\r', '')   # pdftotext trên Windows in \r\n
    if ext == '.txt': return nfc(open(p, encoding='utf8', errors='replace').read())
    return ''


# ---------------- làm sạch đề in từ sách Cambridge (PDF) ----------------
BASE_WORDS = set("""a an and the of to in on at for from with by as or but is are was were be been it its this that these those
which who whom whose what when where why how than then there their they them he she his her we our you your i not no can could
would should will may might must do does did have has had more most less such so very also into onto over under about after before
during between because while if each other some any many much few one two three four first second new old up down out off""".split())


_CORPUS = None
def corpus_words():
    """từ vựng để tách chữ dính: mọi từ trong các đề đã có (tools/txt, ~460 bài) + từ điển hệ thống nếu có"""
    global _CORPUS
    if _CORPUS is None:
        _CORPUS = set()
        src = [os.path.join(T, 'txt', f) for f in os.listdir(os.path.join(T, 'txt'))] if os.path.isdir(os.path.join(T, 'txt')) else []
        src += [p for p in ('/usr/share/dict/words',) if os.path.exists(p)]
        for f in src:
            try:
                for tok in open(f, encoding='utf8', errors='ignore').read().split():
                    if '..' in tok: continue
                    for w in re.findall(r"[A-Za-z][A-Za-z'’]*", tok):
                        if len(w) > 1: _CORPUS.add(w.lower())
            except OSError: pass
    return _CORPUS


def segment(letters, vocab):
    """'andtransportation' -> 'and transportation' (tách theo từ có trong đề); không tách được thì giữ nguyên"""
    parts = re.split(r'([,;:])', letters)
    out = []
    for part in parts:
        if not part or part in ',;:': out.append(part); continue
        w = part.lower(); n = len(w)
        best = [None] * (n + 1); best[0] = []
        for i in range(n):
            if best[i] is None: continue
            for j in range(i + 1, min(n, i + 20) + 1):
                if w[i:j] in vocab and (best[j] is None or len(best[i]) + 1 < len(best[j])):
                    best[j] = best[i] + [part[i:j]]
        words = best[n]
        if words and any(len(x) <= 2 and x.lower() not in BASE_WORDS for x in words): words = None   # "to i le tries": tách bậy
        if not words:   # từ lạ (không có trong kho từ): chỉ tách từ chức năng ở đầu, "andtoiletries" -> "and toiletries"
            pre = max((b for b in BASE_WORDS if w.startswith(b) and len(w) - len(b) >= 4), key=len, default='')
            words = [part[:len(pre)], part[len(pre):]] if pre else [part]
        out.append(' '.join(words))
    return re.sub(r'\s+([,;:])', r'\1', ' '.join(x for x in out if x)).strip()


# chân trang sách Cambridge in lỗi: "10 p.118I 19", "1'1 p. 1m1", "lop.11111~ p. 99" (đôi khi dính cuối một dòng chữ)
FOOT_LINE = re.compile(r'p\.\s?[\dIlO1][\w~@]{1,6}')
FOOT_TAIL = re.compile(r'\s{2,}(?:\S{1,5}\s{1,3}){0,3}\S{0,6}p\.\s?[\dIlO1][\w~@]{1,6}(?:\s{1,3}\S{0,6}p\.\s?[\w~@]{1,7})?\s*$')
CUT_TAIL = re.compile(r'\s*(?:READING PASSAGE\s*\d|You should spend about|PART\s*\d\s+Questions|SECTION\s*\d\s+Questions)\b.*$', re.S)


def tidy(data):
    """dọn chữ thừa trong nội dung làm trên máy: tiêu đề phần sau dính vào câu cuối, dòng chấm sau chỗ trống, chân trang"""
    def fix(t, cut=True):
        if not isinstance(t, str): return t
        if cut: t = re.sub(r'\s+(?:Listening|Reading)$', '', CUT_TAIL.sub('', t))
        t = FOOT_TAIL.sub('', t)
        t = re.sub(r'(\{\{\d+(?::[^}]*)?\}\})\s*\.{2,}', r'\1', t)
        t = re.sub(r'\s*\.{4,}\s*', ' ', t)
        return re.sub(r'\s+([.,;:)])', r'\1', re.sub(r'\s{2,}', ' ', t)).strip()
    for g in data.get('groups', []):
        for k in ('instruction', 'noteTitle'):
            if g.get(k): g[k] = fix(g[k])
        for q in g.get('questions', []):
            q['text'] = fix(q.get('text', ''))
            for o in q.get('options', []): o['t'] = fix(o['t'])
        for o in g.get('bank', []) + g.get('options', []): o['t'] = fix(o['t'])
        if g.get('notes'):
            g['notes'] = [dict(it, text=fix(it['text'])) for it in g['notes']]
            # dòng chỉ còn tiêu đề phần sau / chân trang thì bỏ
            g['notes'] = [it for it in g['notes'] if it['text'] or '{{' in it['text']]
            while g['notes'] and re.fullmatch(r'(?i)(reading passage \d|you should spend.*|[\W\d]*)', g['notes'][-1]['text']) and '{{' not in g['notes'][-1]['text']:
                g['notes'].pop()
    for ps in [data.get('passage')] + list(data.get('passages') or []):
        if ps: ps['paras'] = merge_paras([dict(pp, text=fix(pp['text'], cut=False)) for pp in ps.get('paras', []) if fix(pp['text'], cut=False)])
    return data


def merge_paras(paras):
    """đoạn bị cắt giữa câu (xuống trang / dòng trống thừa trong PDF): nối vào đoạn trước"""
    out = []
    for pp in paras:
        if out and not pp.get('mark') and pp['text'][:1].islower() and not re.search(r'[.?!:"”’)]\s*$', out[-1]['text']):
            out[-1] = dict(out[-1], text=out[-1]['text'] + ' ' + pp['text'])
        else: out.append(pp)
    return out


def cam_clean(text):
    """đề PDF sách Cambridge: bỏ số trang / "Test 1" ở đầu-cuối trang; chữ in đè lên dòng chấm chỗ trống
    ("31 ......a..n..d...t.r.a..n..sportation") -> "31 ...... and transportation" """
    if not re.search(r'(?i)you should spend about|SECTION\s+1|PART\s+1', text): return text
    vocab = set(BASE_WORDS) | corpus_words()
    for tok in text.split():
        if '..' in tok: continue                     # mảnh chữ dính dấu chấm, không phải từ thật
        for w in re.findall(r"[A-Za-z][A-Za-z'’]*", tok):
            if len(w) > 1: vocab.add(w.lower())
    keep = []
    for line in text.split('\n'):
        line = FOOT_TAIL.sub('', line.rstrip())
        st = line.strip()
        if FOOT_LINE.search(st) and len(st) < 45 and not re.search(r'[a-z]{4,}', st.replace('p.', '')): continue
        lead = len(line) - len(line.lstrip())
        if re.fullmatch(r'(?i)test\s*\d', st): continue                                   # đầu trang "Test 1"
        if lead >= 30 and re.fullmatch(r'(?i)listening|reading', st): continue               # đầu trang "Listening"
        if lead >= 20 and re.search(r'p\.\s*\d{2,}', st) and len(st) < 40: continue           # "1ap. 1231 1@ p. 1141 79"
        if lead >= 20 and re.fullmatch(r'\d{1,3}(?:\s+p\.\s*\d+\S*(?:\s+\d+)?)?', st): continue   # số trang "10 p.118I 19"
        keep.append(line)
    text = re.sub(r'\ufffd{5,}[-–\ufffd]*', '.' * 30, '\n'.join(keep))             # dòng chấm in thành ký tự hỏng
    def undot(m):
        s = m.group(0)
        lead = re.match(r'\.+', s).group(0)
        letters = re.sub(r'\.', '', s[len(lead):])
        return f'{lead} {segment(letters, vocab)}' if letters else s
    text = re.sub(r"\.{3,}(?:[A-Za-z,'’]\.*)+", undot, text)
    # mảnh chữ còn rời sau chỗ trống: "indicate d" -> "indicated", "win te r" -> "winter"
    isword = lambda t: t.lower() in BASE_WORDS or (len(t) > 2 and t.lower() in vocab)
    def merge(line):
        if '...' not in line: return line
        toks = line.split(' ')
        out, i = [], 0
        while i < len(toks):
            done = False
            for j in range(min(len(toks), i + 5), i + 1, -1):
                part = toks[i:j]
                tail = re.search(r'[,.;:]$', part[-1])
                core = part[:-1] + [part[-1].rstrip(',.;:')]
                if all(re.fullmatch(r'[A-Za-z]+', t) for t in core) and not all(isword(t) for t in core):
                    joined, p = ''.join(core), tail.group(0) if tail else ''
                    if len(joined) >= 4 and joined.lower() in vocab:
                        out.append(joined + p); i = j; done = True; break
                    sg = segment(joined, vocab).split()
                    if 1 < len(sg) <= len(core) and sg != core and all(w.lower() in vocab for w in sg):
                        out.append(' '.join(sg) + p); i = j; done = True; break
            if not done: out.append(toks[i]); i += 1
        return ' '.join(out)
    text = '\n'.join(merge(l) for l in text.split('\n'))
    # chữ dính nhau do PDF mất khoảng trắng: "ofthe" -> "of the", "1908and" -> "1908 and", ",Gwendoline" -> ", Gwendoline"
    def unglue(m):
        w = m.group(0)
        if w.lower() in vocab or len(w) < 5: return w
        sg = segment(w, vocab).split()
        return ' '.join(sg) if 2 <= len(sg) <= 3 and any(x.lower() in BASE_WORDS for x in sg) and all(x.lower() in vocab for x in sg) else w
    text = re.sub(r'(?<![\w.])[A-Za-z]{5,}(?![\w.])', unglue, text)
    text = re.sub(r'(?<=\d)(?=(?!(?:th|st|nd|rd|s)\b)[a-z]{2,}\b)', ' ', text)
    return re.sub(r'(?<=[a-z]),(?=[A-Za-z])|(?<=\d),(?=[A-Za-z])', ', ', text)


def is_key(name):
    return bool(re.search(r'(?i)key|đáp\s*án|dap\s*an|answer|giải thích|explain', nfc(name)))


def split_files(d):
    fs = sorted(os.listdir(d))
    docs = [f for f in fs if os.path.splitext(f)[1].lower() in ('.docx', '.pdf', '.txt') and not f.startswith('~$')]
    keys = [os.path.join(d, f) for f in docs if is_key(f)]
    papers = [os.path.join(d, f) for f in docs if not is_key(f)]
    audio = [os.path.join(d, f) for f in fs if os.path.splitext(f)[1].lower() in AUDIO]
    return papers, keys, audio


KEY_SKIP = re.compile(r'(?i)^(?:reading|listening|(?:reading\s+)?passage\s*\d|section\s*\d|part\s*\d|questions?\s+\d|answer\s*key|test\s*\d|page\s*\d|\d+\s*$)')
KEY_STOP = re.compile(r'(?i)^(?:if you score|0\s*[-–]\s*\d+\s+\S)')
EITHER = re.compile(r'(?i)\b(?:in\s+(?:either|any)\s+order|either\s+order)\b')


def key_chunks(text):
    """tách dòng đáp án: bảng 2 cột trên một dòng ("1 TRUE      14 iv") thành từng cặp; bỏ tiêu đề, dừng ở bảng quy đổi điểm"""
    out = []
    for raw in text.split('\n'):
        l = raw.strip()
        if not l: continue
        if KEY_STOP.match(l): break
        for c in re.split(r'\s{2,}(?=\d{1,2}\b)', l):
            c = re.sub(r'^\s*(?:Q\.?|Question)\s*(\d)', r'\1', c.strip(), flags=re.I)
            if c and not KEY_SKIP.match(c): out.append(c)
    return out


def cam_keys(text):
    """đáp án in trong sách Cambridge (pdftotext -layout): 2 cột, tiêu đề "Reading Passage 1, Questions 1-13" /
    "Part 1, Questions 1-10", "21&22 IN EITHER ORDER" + chữ cái ở các dòng sau, "NOTGIVEN" dính chữ, "/" in thành "I".
    -> {số câu: đáp án} hoặc {} nếu không phải kiểu này"""
    if not re.search(r'(?i)reading passage\s*1|part\s*1\s*,?\s*questions', text): return {}
    text = re.split(r'(?im)^\s*if you score', text)[0]
    left, right = [], []
    for line in text.split('\n'):
        for m in re.finditer(r'\S+(?:\s{1,2}\S+)*', line):
            (right if m.start() >= 30 else left).append(m.group(0).strip())
    out, pend = {}, []
    for seg in left + right:
        seg = re.sub(r'(?i)\bin\s*either\s*order\b', '', seg).strip()
        seg = re.sub(r'NOT\s*GIVEN', 'NOT GIVEN', seg)
        if not seg or re.match(r'(?i)^(reading|listening|passage|questions?\b|part\s*\d|test\b|i?\s*test\s*\d|answer key|in resource|[-g]\s|-$|\d{3,}$)', seg): continue
        m = re.match(r'^(\d{1,2})\s*(?:&|and|[-–])\s*(\d{1,2})\b\s*(.*)$', seg)
        if m:
            pend = list(range(int(m.group(1)), int(m.group(2)) + 1))
            letters = re.findall(r'\b[A-K]\b', m.group(3))
            for q, v in zip(pend, letters): out[q] = v
            pend = pend[len(letters):]
            continue
        if pend and re.fullmatch(r'[A-K]', seg):
            out[pend.pop(0)] = seg; continue
        m = re.match(r'^(\d{1,2})\s+(.+)$', seg)
        if m:
            v = re.sub(r'(?<=\S) I (?=\S)', ' / ', m.group(2)).strip()
            out[int(m.group(1))] = v
    # "21&22" (chọn 2 trong 5): lưu cả nhóm cho từng câu như đáp án VOL ("B,D")
    groups = {}
    for line in re.finditer(r'(?m)(\d{1,2})\s*(?:&|and)\s*(\d{1,2})', text):
        a, b = int(line.group(1)), int(line.group(2))
        if all(q in out for q in range(a, b + 1)):
            v = ','.join(sorted(out[q] for q in range(a, b + 1)))
            for q in range(a, b + 1): groups[q] = v
    out.update(groups)
    return {q: v for q, v in out.items() if 1 <= q <= 40 and v}


def parse_keys(text):
    cam = cam_keys(text)
    if len(cam) >= 13: return cam
    """đáp án theo số câu — dùng lại bộ đọc đáp án của VOL 9 (chấp nhận 'Câu 7:', '7. A', '7 TRUE', '24-26 A, C, E',
    '21&22 IN EITHER ORDER' + các chữ cái ở dòng sau, bảng 2 cột kiểu sách Cambridge, danh sách 40 dòng)"""
    lines, chunks, i = [], key_chunks(text), 0
    while i < len(chunks):
        l = chunks[i]; i += 1
        m = re.match(r'^(\d{1,2})\s*(?:&|and|' + vol9.DASH + r')\s*(\d{1,2})\s*[.):]?\s*(.*)$', l)   # 21&22 / 21–22
        if m:
            a, b, v = int(m.group(1)), int(m.group(2)), EITHER.sub('', m.group(3)).strip(' .:')
            if not v:   # các chữ cái nằm ở dòng sau
                got = []
                while i < len(chunks) and len(got) < b - a + 1 and re.fullmatch(r'[A-K]', chunks[i].strip()):
                    got.append(chunks[i].strip()); i += 1
                v = ', '.join(got)
            lines.append(f'Câu {a}-{b}: {v}'); continue
        m = re.match(r'^(\d{1,2})\s*[.):]?\s+(.+)$', l)      # "7. TRUE" / "7) TRUE" / "7 TRUE" -> kiểu "Câu 7:"
        lines.append(f'Câu {m.group(1)}: {m.group(2)}' if m else l)
    old = vol9.keytext
    vol9.keytext = lambda n: '\n'.join(lines)
    try: return vol9.keys(0)
    finally: vol9.keytext = old


def setname_of(folder):
    """"Vol 10 Test 1" -> ("Actual Test Vol 10", "Test 1") · "Cam 21 Test 1" -> ("Cambridge IELTS 21", "Test 1")
    · tên khác -> ("Đề mới", tên thư mục)"""
    m = re.match(r'(?i)^\s*(?:cam(?:bridge)?)\s*(?:ielts\s*)?(\d+)\s*[-–_ ]*\s*test\s*(\d+)', folder)
    if m: return f'Cambridge IELTS {m.group(1)}', f'Test {m.group(2)}'
    m = re.match(r'(?i)^\s*(?:actual\s*test\s*)?vol(?:ume)?\.?\s*(\d+)\s*[-–_ ]*\s*test\s*(\d+)', folder)
    if m: return f'Actual Test Vol {m.group(1)}', f'Test {m.group(2)}'
    return 'Đề mới', folder.strip()


def existing_ids():
    ids = set()
    for f, c in [('bank-reading.js', 'READING_BANK'), ('bank-vol8.js', 'VOL8_READING'), ('bank-vol9.js', 'VOL9_READING'),
                 ('bank-extra.js', 'EXTRA_READING'), ('bank-listening.js', 'LISTENING_BANK'), ('bank-listening.js', 'LISTENING_SECTIONS'),
                 ('bank-listening-new.js', 'NEW_LISTENING_BANK'), ('bank-listening-new.js', 'NEW_LISTENING_SECTIONS')]:
        try: ids |= {x['id'] for x in E.js_items(f, c)}
        except (IndexError, FileNotFoundError): pass
    return ids


BAD_CHARS = re.compile('[\ufffd\uf0b7\uf0a7\uf076\uf0d8]')   # ký tự hỏng / ký hiệu Wingdings khi bảng bị đọc sai


def build_interactive(kind, item, text):
    """bóc nội dung làm trên máy; trả (data, lỗi)"""
    os.makedirs(os.path.join(T, 'txt'), exist_ok=True)
    cache = os.path.join(T, 'txt', item['id'] + '.txt')
    open(cache, 'w', encoding='utf8', newline='\n').write(text)
    try:
        data = tidy(E.build(item, kind, E.drop_junk(text)))
        bad = E.check(data, item)
    except Exception as ex:
        data, bad = None, [f'lỗi bóc nội dung: {type(ex).__name__}: {ex}']
    if data and BAD_CHARS.search(json.dumps(data, ensure_ascii=False)):
        bad = (bad or []) + ['có ký tự hỏng (bảng / gạch đầu dòng đọc sai) — cần sửa tay']
    if bad: os.remove(cache)
    return data, bad


def alts_all(v):
    """các cách viết được chấp nhận: "a / b", "a or b" + phần trong ngoặc là tuỳ chọn:
    "metal(s)" -> metal, metals · "(the) 13(th) (of) January" -> 13 January, the 13th of January, …"""
    out = []
    for x in alts(v):
        opts = re.findall(r'\(([^()]*)\)', x)
        if not opts or len(opts) > 4: out.append(x); continue
        for mask in range(1 << len(opts)):
            it = iter(range(len(opts)))
            y = re.sub(r'\(([^()]*)\)', lambda m: m.group(1) if mask >> next(it) & 1 else '', x)
            y = re.sub(r'\s+', ' ', y).strip()
            if y and y not in out: out.append(y)
    return out or [v]


# ---------------- READING ----------------
def uncolumn(block):
    """bài đọc in 2 cột (pdftotext -layout đặt hai cột cạnh nhau): mỗi trang đọc hết cột trái rồi tới cột phải.
    Chỉ đụng phần bài đọc (trước dòng "Questions" đầu tiên sau bài)."""
    m = re.search(r'(?m)^\s*Questions\s+\d', block[200:])
    cut = 200 + m.start() if m else len(block)
    body, rest = block[:cut], block[cut:]
    out_pages = []
    for page in re.split(r'\f|\n[^\S\n]*\d{1,3}[^\S\n]*\n', body):   # trang mới: ký tự sang trang hoặc dòng chỉ có số trang
        lines = page.split('\n')
        starts = [len(mm.group(1)) + len(mm.group(2)) for l in lines for mm in [re.match(r'^(.{25,}?\S)( {2,})\S', l)] if mm and 30 <= len(mm.group(1)) + len(mm.group(2)) <= 70]
        if len(starts) < 8: out_pages.append(page); continue
        b = max(set(starts), key=starts.count)
        left, right = [], []
        for l in lines:
            if len(l) > b and l[b - 2:b] == '  ' and l[b] != ' ' and l[:b].strip():
                left.append(l[:b].rstrip()); right.append(l[b:].strip())
            elif l.strip() and len(l) - len(l.lstrip()) >= b - 3:
                right.append(l.strip()); left.append('')      # cột trái trống ở dòng này = hết đoạn
            else:
                left.append(l.rstrip()); right.append('')     # cột phải trống ở dòng này = hết đoạn
        out_pages.append('\n'.join(left) + '\n\n' + '\n'.join(right))
    return '\n'.join(out_pages) + rest


def cam_title(block):
    """sách Cambridge: tên bài nằm ngay sau câu "You should spend about 20 minutes on Questions …, which are based on
    Reading Passage n below." (câu này có thể xuống 2–3 dòng)"""
    lines = [l.strip() for l in block.split('\n')]
    for i, l in enumerate(lines):
        # khối bài đọc có khi bắt đầu bằng "Passage 1 below." (câu hướng dẫn bị cắt sang khối trước)
        if not re.search(r'(?i)you should spend about|^passage\s*\d\s*below', l): continue
        near = range(i, min(i + 4, len(lines)))
        j = next((k for k in near if re.search(r'(?i)\bbelow\b', lines[k])),
                 next((k for k in near if re.search(r'(?i)passage\s*\d\s*\.?\s*$', lines[k])), i))
        raw = block.split('\n')
        for k in range(j + 1, min(j + 8, len(lines))):
            nxt = lines[k]
            if nxt and not re.match(r'(?i)^(questions?\b|\d{1,2}[\s.)_]|[A-H]\s{2,})', nxt):
                title = re.sub(r'\s{2,}', ' ', nxt)
                # tên bài xuống dòng: "…created by the spread" + "of the water hyacinth in Kenya"
                for cont in [x for x in raw[k + 1:k + 5] if x.strip()][:2]:
                    c = cont.strip()
                    if len(cont) - len(cont.lstrip()) < 8 or re.search(r'[.?!]$', title): break
                    if re.search(r'(?i)\b(of|by|the|in|an|a|for|and|to|on|at|with)$', title) or c[0].islower():
                        title += ' ' + re.sub(r'\s{2,}', ' ', c)
                    else: break
                title = re.sub(r':(?=\S)', ': ', re.sub(r'(?<=[a-z])(?=[A-Z][a-z])', ' ', title))   # "review:The", "UlbeBosma"
                return title[:140]
        return ''
    return ''


def reading_folder(d, have):
    """-> [(item, data)], [lỗi]"""
    name = os.path.basename(d)
    papers, keys, _ = split_files(d)
    if not papers: return [], ['không thấy file đề (.docx/.pdf)']
    if not keys: return [], ['không thấy file đáp án (tên file cần có chữ key / dap an / answer)']
    text = cam_clean('\n'.join(file_text(p) for p in papers))
    key = {}
    for k in keys: key.update(parse_keys(file_text(k)))
    if not key: return [], ['không đọc được đáp án']
    romans = re.findall(r'(?m)^\s*(' + P.ROMAN_RE + r')\s{1,}[A-Z]', text)
    hmax = max([ROMANS.index(r.lower()) + 1 for r in romans if r.lower() in ROMANS] or [10])
    blocks = vol9.passages(text)
    if not blocks:   # một passage, không có dòng "PASSAGE n": đoán số passage theo số câu
        gs = P.pdf_groups(text)
        lo = min((a for a, *_ in gs), default=1)
        blocks = [(1 if lo <= 13 else 2 if lo <= 27 else 3, text)]
    setname, test = setname_of(name)
    out, errs = [], []
    for num, block in blocks:
        if E.two_columns(block): block = uncolumn(block)
        gs = P.pdf_groups(block)
        if not gs: errs.append(f'passage {num}: không thấy nhóm câu hỏi ("Questions x-y")'); continue
        title = cam_title(block) or vol9.title_of(block) or f'{name} · Passage {num}'
        groups = refine([group_dict(a, b, kd, ins, hmax) for a, b, kd, ins in gs], key)
        for g, (a, b, kd, ins) in zip(groups, gs):
            if g['kind'] != kd: g.update(group_dict(g['from'], g['to'], g['kind'], ins, hmax))
        lo, hi = groups[0]['from'], groups[-1]['to']
        kind_of = lambda q: next((g['kind'] for g in groups if g['from'] <= q <= g['to']), 'other')
        item = {'id': f'p{num}-{slug(title)}', 'part': num, 'title': title, 'set': setname, 'testTitle': test, 'files': [],
                'groups': groups, 'key': {str(q): (alts_all(key[q]) if kind_of(q) == 'gap' else [key[q]]) for q in range(lo, hi + 1) if q in key}}
        bad = check(item, block, key)
        if item['id'] in have: bad = [f'trùng bài đã có ({item["id"]})']
        if bad: errs.append(f'passage {num} "{title}": ' + '; '.join(bad)[:200]); continue
        data, bad = build_interactive('reading', item, block)
        if bad: errs.append(f'passage {num} "{title}": ' + '; '.join(bad)[:200]); continue
        out.append((item, data))
    return out, errs


# ---------------- LISTENING ----------------
SEC = re.compile(r'(?im)^[^\S\n]*(?:SECTION|PART)\s+([1-4])\b')


def audio_for(audio, k):
    """file audio của section k: tên có số k (Part 1, Section 1, S1, P1, _1 …)"""
    for a in audio:
        b = os.path.splitext(os.path.basename(a))[0]
        if re.search(rf'(?i)(?:part|section|sec|s|p|phần)\s*0?{k}\b', b) or re.fullmatch(rf'\D*0?{k}', b): return a
    return None


def listening_folder(d, have):
    """-> (bài cả đề, [section], {đường dẫn audio nguồn: đích}), [lỗi]"""
    name = os.path.basename(d)
    papers, keys, audio = split_files(d)
    if not papers: return None, ['không thấy file đề (.docx/.pdf)']
    if not keys: return None, ['không thấy file đáp án']
    srcs = [audio_for(audio, k) for k in range(1, 5)]
    if not all(srcs):
        return None, [f'cần 4 file audio có số 1–4 trong tên (đang có {len(audio)} file' + (': cắt audio cả đề thành 4 phần trước' if len(audio) == 1 else '') + ')']
    text = cam_clean('\n'.join(file_text(p) for p in papers))
    key = {}
    for k in keys: key.update(parse_keys(file_text(k)))
    if len(key) < 40: return None, [f'đáp án chỉ có {len(key)}/40 câu']
    setname, test = setname_of(name)
    tid = slug(f'{setname} {test}' if setname != 'Đề mới' else name)
    pdf_src = next((p for p in papers if p.lower().endswith('.pdf')), None)
    pdf_path = f'media/listening/{tid}/paper.pdf'
    if tid in have:   # đã có trên web (nhập trước đó / Claude dựng tay): chỉ chép trang đề PDF cho phần bản đồ, rồi coi như xong
        return ('dup', {pdf_src: os.path.join(PROJ, *pdf_path.split('/'))} if pdf_src else {}), []
    hits = [(m.start(), int(m.group(1))) for m in SEC.finditer(text)]
    parts = {}
    for i, (pos, k) in enumerate(hits):
        parts.setdefault(k, text[pos:hits[i + 1][0] if i + 1 < len(hits) else len(text)])
    if sorted(parts) != [1, 2, 3, 4]: return None, ['không tách được 4 section trong đề (cần dòng "SECTION 1"… hoặc "PART 1"…)']
    copies, secs, errs = {}, [], []
    for k in range(1, 5):
        block = parts[k]
        gs = P.pdf_groups(block)
        groups = refine([group_dict(a, b, kd, ins, 10) for a, b, kd, ins in gs], key)
        if not groups or groups[0]['from'] != (k - 1) * 10 + 1 or groups[-1]['to'] != k * 10:
            errs.append(f'section {k}: nhóm câu hỏi không đủ {(k - 1) * 10 + 1}–{k * 10}'); continue
        kind_of = lambda q: next((g['kind'] for g in groups if g['from'] <= q <= g['to']), 'other')
        ext = os.path.splitext(srcs[k - 1])[1].lower()
        path = f'media/listening/{tid}/audio-{k}{ext}'
        copies[srcs[k - 1]] = os.path.join(PROJ, *path.split('/'))
        lines = [l.strip() for l in block.split('\n')[1:] if l.strip() and not re.match(r'(?i)^questions?\b', l.strip())]
        sec = {'id': f'{tid}-s{k}', 'test': tid, 'set': setname, 'testTitle': test, 'section': k,
               'title': (lines[0][:80] if lines else f'Section {k}'),
               'files': [{'src': '', 'path': path, 'type': 'audio', 'label': f'Section {k}'}],
               'groups': groups, 'key': {str(q): (alts_all(key[q]) if kind_of(q) == 'gap' else [key[q]]) for q in range((k - 1) * 10 + 1, k * 10 + 1) if q in key}}
        # điền nhãn bản đồ / sơ đồ: cần hình -> đưa trang PDF chứa hình lên web cùng audio
        if pdf_src and re.search(r'(?i)label the (?:map|plan|diagram)|complete the (?:diagram|flow-?chart)', block):
            page = text[:text.find(block)].count('\f') + 1
            sec['files'].insert(0, {'src': '', 'path': pdf_path, 'type': 'pdf', 'label': 'PDF', 'pages': [page, page]})
            copies[pdf_src] = os.path.join(PROJ, *pdf_path.split('/'))
        data, bad = build_interactive('section', sec, block)
        if bad: errs.append(f'section {k}: ' + '; '.join(bad)[:200]); continue
        if any(f['type'] == 'pdf' for f in sec['files']): data['paper'] = True
        secs.append((sec, data))
    drop = lambda ids: [os.remove(c) for c in (os.path.join(T, 'txt', i + '.txt') for i in ids) if os.path.exists(c)]
    if errs: drop([s['id'] for s, _ in secs]); return None, errs
    full = {'id': tid, 'set': setname, 'title': test, 'files': [f for s, _ in secs for f in s['files'] if f['type'] == 'audio'],
            'groups': [g for s, _ in secs for g in s['groups']], 'key': {q: v for s, _ in secs for q, v in s['key'].items()}}
    fdata, bad = build_interactive('listening', full, text)
    if bad: drop([s['id'] for s, _ in secs]); return None, ['cả đề: ' + '; '.join(bad)[:200]]
    return (full, fdata, secs, copies), []


# ---------------- ghi kết quả ----------------
def write_js(path, header, consts):
    lines = ['// =====================================================================', *[f'//  {h}' for h in header],
             '// =====================================================================']
    for name, items in consts:
        lines.append(f'export const {name} = [')
        lines += ['  ' + json.dumps(x, ensure_ascii=False, separators=(',', ':')) + ',' for x in items]
        lines.append('];')
    open(path, 'w', encoding='utf8', newline='\n').write('\n'.join(lines) + '\n')


def save_interactive(item_id, data):
    os.makedirs(os.path.join(T, 'interactive'), exist_ok=True)
    json.dump(data, open(os.path.join(T, 'interactive', item_id + '.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)


def group_loose(skill_dir):
    """file bỏ thẳng trong READING\\ / LISTENING\\ (vd Cam21_Test1_Reading.pdf, Cam21_Test1_Section1.mp3):
    xếp vào thư mục theo phần tên trước "TestN" -> "Cam 21 Test 1\\". Trả về danh sách thư mục đã tạo."""
    made, left = [], []
    for f in sorted(os.listdir(skill_dir)):
        p = os.path.join(skill_dir, f)
        if not os.path.isfile(p) or f.startswith(('~$', '.')): continue
        m = re.match(r'(?i)^(.+?test[\s_-]*\d+)', os.path.splitext(f)[0])
        if not m: left.append(f); continue
        name = re.sub(r'(?<=[A-Za-z])(?=\d)', ' ', re.sub(r'[\s_-]+', ' ', m.group(1))).strip()
        name = re.sub(r'(?i)\bcam\b', 'Cam', re.sub(r'(?i)\btest\b', 'Test', name))
        d = os.path.join(skill_dir, name)
        os.makedirs(d, exist_ok=True)
        shutil.move(p, os.path.join(d, f))
        if name not in made: made.append(name)
    for f in left: print(f'  [!] {os.path.basename(skill_dir)}\\{f}: không biết thuộc đề nào (tên file cần có "Test 1".."Test 4") — bỏ qua')
    return made


def dump_failed(skill, d):
    """đề nhập lỗi: chép chữ của đề + đáp án vào inbox/nhap-loi/ (đẩy lên GitHub) để Claude sửa tay từ cloud"""
    out = os.path.join(PROJ, 'inbox', 'nhap-loi', skill, os.path.basename(d))
    os.makedirs(out, exist_ok=True)
    papers, keys, audio = split_files(d)
    for f in papers + keys:
        try:
            open(os.path.join(out, os.path.splitext(os.path.basename(f))[0] + '.txt'), 'w', encoding='utf8').write(file_text(f))
        except Exception as e:
            print(f'  [!] không đọc được {os.path.basename(f)}: {e}')
    if audio and skill == 'listening':   # chép luôn audio lên web để Claude dựng nốt đề mà không cần máy giáo viên
        setname, test = setname_of(os.path.basename(d))
        tid = slug(f'{setname} {test}' if setname != 'Đề mới' else os.path.basename(d))
        lines = []
        for k in range(1, 5):
            a = audio_for(audio, k)
            if not a: continue
            dst = os.path.join(PROJ, 'media', 'listening', tid, f'audio-{k}{os.path.splitext(a)[1].lower()}')
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            if not os.path.exists(dst): shutil.copy2(a, dst)
            lines.append(f'Section {k}: {os.path.basename(a)} -> media/listening/{tid}/{os.path.basename(dst)}')
        open(os.path.join(out, 'audio.txt'), 'w', encoding='utf8').write('\n'.join(lines))
    return out


def layout_hint(inbox):
    """Không nhập được gì: in ra trong DE MOI đang có gì để biết file bị đặt sai chỗ nào"""
    out = [f'Trong {inbox} đang có:']
    def show(d, depth, pad):
        try: names = sorted(os.listdir(d))
        except OSError: return
        names = [n for n in names if not n.startswith(('_', '~$', '.'))]
        if not names and depth == 0: out.append(pad + '(trống)')
        for n in names[:30]:
            p = os.path.join(d, n)
            out.append(f'{pad}{n}{os.sep if os.path.isdir(p) else ""}')
            if os.path.isdir(p) and depth < 2: show(p, depth + 1, pad + '    ')
        if len(names) > 30: out.append(f'{pad}… và {len(names) - 30} mục khác')
    show(inbox, 0, '  ')
    out.append('Cần xếp: DE MOI\\READING\\Cam 21 Test 1\\ (đề + key), DE MOI\\LISTENING\\Cam 21 Test 1\\ (đề + key + Part 1..4.mp3)…')
    return '\n'.join(out)


def main():
    save = '--save' in sys.argv
    inbox = sys.argv[sys.argv.index('--inbox') + 1] if '--inbox' in sys.argv else INBOX
    if not os.path.isdir(inbox):
        os.makedirs(os.path.join(inbox, 'READING'), exist_ok=True)
        os.makedirs(os.path.join(inbox, 'LISTENING'), exist_ok=True)
        os.makedirs(os.path.join(inbox, 'FORECAST'), exist_ok=True)
        print(f'Đã tạo thư mục đề mới: {inbox}\n  Bỏ đề vào READING\\<tên đề>\\ hoặc LISTENING\\<tên đề>\\ rồi chạy lại.')
        return 0
    have = existing_ids()
    done_dirs, report = [], []
    new_read, new_lt, new_ls, copies = [], [], [], {}

    for sk in ('READING', 'LISTENING'):
        if os.path.isdir(os.path.join(inbox, sk)):
            made = group_loose(os.path.join(inbox, sk))
            if made: print(f'Đã xếp file trong {sk}\\ vào thư mục: ' + ', '.join(made))

    rdir = os.path.join(inbox, 'READING')
    for f in sorted(os.listdir(rdir)) if os.path.isdir(rdir) else []:
        d = os.path.join(rdir, f)
        if not os.path.isdir(d) or f.startswith('_'): continue
        ok, errs = reading_folder(d, have)
        report.append(f'READING  {f}: nhập {len(ok)} passage' + (f' · LỖI: ' + ' | '.join(errs) if errs else ''))
        for item, data in ok:
            new_read.append(item); have.add(item['id'])
            if save: save_interactive(item['id'], data)
        real = [e for e in errs if 'trùng bài đã có' not in e]   # bài đã có trên web thì không tính là lỗi
        if not real and (ok or errs): done_dirs.append(d)
        if real and save: dump_failed('reading', d)

    ldir = os.path.join(inbox, 'LISTENING')
    for f in sorted(os.listdir(ldir)) if os.path.isdir(ldir) else []:
        d = os.path.join(ldir, f)
        if not os.path.isdir(d) or f.startswith('_'): continue
        res, errs = listening_folder(d, have)
        if res and res[0] == 'dup':
            report.append(f'LISTENING {f}: đã có trên web, bỏ qua')
            copies.update(res[1]); done_dirs.append(d); continue
        if errs:
            report.append(f'LISTENING {f}: KHÔNG nhập · LỖI: ' + ' | '.join(errs))
            if save: dump_failed('listening', d)
            continue
        full, fdata, secs, cp = res
        report.append(f'LISTENING {f}: nhập cả đề + 4 section ({full["id"]})')
        new_lt.append(full); have.add(full['id'])
        new_ls += [s for s, _ in secs]
        copies.update(cp)
        if save:
            save_interactive(full['id'], fdata)
            for s, data in secs: save_interactive(s['id'], data)
        done_dirs.append(d)

    print('\n'.join(report) if report else 'Không thấy thư mục đề nào trong READING\\<tên đề>\\ hay LISTENING\\<tên đề>\\.')
    if not report: print(layout_hint(inbox))
    total = len(new_read) + len(new_lt)
    if not save:
        for x in new_read + new_lt + new_ls:
            c = os.path.join(T, 'txt', x['id'] + '.txt')
            if os.path.exists(c) and x['id'] not in existing_ids(): os.remove(c)
        print(f'\n(xem thử) sẽ nhập {len(new_read)} passage Reading, {len(new_lt)} đề Listening. Chạy với --save để ghi.')
        return 0
    if not total:
        for src, dst in copies.items():
            os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copy2(src, dst)
        stamp = datetime.date.today().isoformat()
        for d in done_dirs:   # đề đã có trên web: dời đi cho khỏi báo lại mỗi tối
            dst = os.path.join(inbox, '_DA NHAP', stamp, os.path.basename(os.path.dirname(d)), os.path.basename(d))
            os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.move(d, dst)
        print('\nKhông có bài mới nào nhập được.')
        return 0

    # Reading: nối vào bank-extra.js
    old = E.js_items('bank-extra.js', 'EXTRA_READING')
    if new_read: write_js(os.path.join(PROJ, 'js', 'data', 'bank-extra.js'),
             ['NGÂN HÀNG ĐỀ READING — ĐỀ SƯU TẦM / ĐỀ MỚI (không có trong sách Cambridge / VOL 1-9)',
              'Đề sưu tầm: thêm tay. Đề mới: tools/import_new.py (cap-nhat-de.cmd). Không có PDF nên làm thẳng trên web (files: []);',
              'nội dung hiển thị ở js/data/interactive/<id>.json, giải thích ở js/data/explain/<id>.json'],
             [('EXTRA_READING', old + new_read)])
    # Listening: bank-listening-new.js
    if new_lt:
        try:
            lt, ls = E.js_items('bank-listening-new.js', 'NEW_LISTENING_BANK'), E.js_items('bank-listening-new.js', 'NEW_LISTENING_SECTIONS')
        except (IndexError, FileNotFoundError):
            lt, ls = [], []
        write_js(os.path.join(PROJ, 'js', 'data', 'bank-listening-new.js'),
                 ['NGÂN HÀNG ĐỀ LISTENING — ĐỀ MỚI (tools/import_new.py, cap-nhat-de.cmd)',
                  'Audio ở media/listening/<id>/ (lên hosting cùng bản web, không qua Firebase Storage).'],
                 [('NEW_LISTENING_BANK', lt + new_lt), ('NEW_LISTENING_SECTIONS', ls + new_ls)])
    for src, dst in copies.items():   # audio + trang đề PDF (bản đồ) -> media/listening/<id>/
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copy2(src, dst)
    # dời thư mục đã nhập xong
    stamp = datetime.date.today().isoformat()
    for d in done_dirs:
        dst = os.path.join(inbox, '_DA NHAP', stamp, os.path.basename(os.path.dirname(d)), os.path.basename(d))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.move(d, dst)
    print(f'\nĐÃ NHẬP {len(new_read)} passage Reading, {len(new_lt)} đề Listening. Thư mục đã nhập chuyển sang "_DA NHAP\\{stamp}".')
    return 0


if __name__ == '__main__':
    sys.exit(main())
