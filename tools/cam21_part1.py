# Cambridge IELTS 21 — dựng tay phần ghi chú / bảng của Listening Part 1 (bảng nhiều cột, PDF đọc ra bị xáo trộn).
# Chạy lại được: python tools/cam21_part1.py  (ghi vào tools/interactive/, rồi chạy gen_interactive.py)
import json, os
T = os.path.dirname(os.path.abspath(__file__))
N = lambda text, level=0, bullet='': {'level': level, 'bullet': bullet, 'text': text}
B = lambda text, level=0: N(text, level, '•')

PART1 = {
  1: [  # Oyster Bay Sailing Club
    {'from': 1, 'to': 6, 'kind': 'gap', 'instruction': 'Complete the table below. Write ONE WORD AND/OR A NUMBER for each answer.',
     'noteTitle': 'Oyster Bay Sailing Club Courses', 'notes': [
        N('Taster day'),
        B('What you learn: introduction to sailing', 1),
        B('Cost: £120 if booking one place', 1),
        B('Other information: small groups (max {{1}} people)', 1),
        N('Level 1'),
        B('What you learn: basic theory, e.g. understanding the {{2}} and tides; basic sailing skills including {{3}} information', 1),
        B('Cost: £200; {{4}} available for club members; all inclusive (plus a useful {{5}})', 1),
        B('Other information: a {{6}} at the end of the course for all participants', 1)]},
    {'from': 7, 'to': 10, 'kind': 'gap', 'instruction': 'Complete the notes below. Write ONE WORD ONLY for each answer.',
     'noteTitle': 'General information', 'notes': [
        B('Participants must be able to swim.'),
        B('Bring suitable clothing, a {{7}} and toiletries (e.g. shampoo).'),
        B('There is a {{8}} at the club.'),
        B('Online training {{9}} are recommended.'),
        B('{{10}} are available for course participants.')]},
  ],
  2: [  # One-day classes at Steynford College
    {'from': 1, 'to': 10, 'kind': 'gap', 'instruction': 'Complete the table below. Write ONE WORD AND/OR A NUMBER for each answer.',
     'noteTitle': 'One-day classes at Steynford College', 'notes': [
        N('Vietnamese food'), B('Date: {{1}}', 1), B('Cost: £59', 1), B('It provides information on the use of herbs.', 1),
        N('Bread making'), B('Date: 20 March', 1), B('Cost: £{{2}}', 1), B('Participants make white bread, sourdough and {{3}}.', 1),
        B('There is also an extra charge for ingredients.', 1),
        N('Face massage'), B('Date: 23 February', 1), B('Cost: £35', 1), B('The teacher trained in {{4}}.', 1), B('Bring a {{5}}.', 1),
        B('There are no places at present.', 1),
        N('Candle making'), B('Date: {{6}}', 1), B('Cost: £52', 1), B('Only {{7}} ingredients are used.', 1), B('The candles can be used as presents.', 1),
        N('Silk painting'), B('Date: 18 May', 1), B('Cost: £{{8}}', 1), B('Bring an apron or old {{9}}.', 1),
        N('DIY for beginners'), B('Date: 24 February', 1), B('Cost: £125', 1), B('Learn how to use a drill, saw and {{10}}, and put up a shelf.', 1)]},
  ],
  3: [  # Ferry to Shetland Islands
    {'from': 1, 'to': 10, 'kind': 'gap', 'instruction': 'Complete the notes below. Write ONE WORD AND/OR A NUMBER for each answer.',
     'noteTitle': 'Ferry to Shetland Islands', 'notes': [
        B('Name of ferry company: {{1}} Ferries'),
        B('Ferries depart seven times per {{2}} in summer'),
        B('Cost for four people with car: a little less than £{{3}}'),
        B('Cancellation policy: receive a {{4}} (if cancelled a month in advance)'),
        N('Advice'),
        B('Cabins: book one with a {{5}}; luxury cabins have a TV'),
        B('Bring snacks and {{6}} for the children'),
        B('A {{7}} is required for the dog kennels'),
        B('Try to see {{8}} in the morning'),
        B('If time, visit {{9}} Castle'),
        B('The {{10}} restaurant in a nearby village is recommended')]},
  ],
  4: [  # Survey about shopping in Broadbeach
    {'from': 1, 'to': 10, 'kind': 'gap', 'instruction': 'Complete the form below. Write ONE WORD ONLY for each answer.',
     'noteTitle': 'Survey about shopping in Broadbeach', 'notes': [
        N('Name: Martyn {{1}}'),
        N("Today's journey to Broadbeach town centre: used his {{2}}"),
        N("Purpose of today's trip: has visited the {{3}}; looking for a new {{4}}; collecting {{5}} (after repair)"),
        N('Preferred day for shopping: {{6}}'),
        N('Opinions about shopping in the town centre'),
        B('Finds the service in shops is excellent'),
        B('Thinks there are too many places selling {{7}}'),
        B('Would like more places to buy {{8}}'),
        N('Opinions about new out-of-town Shopping Centre'),
        B('Likes the {{9}} best'),
        B('Believes the {{10}} is unnecessary')]},
  ],
}

for t, groups in PART1.items():
    for fid in (f'cambridge-ielts-21-test-{t}-s1', f'cambridge-ielts-21-test-{t}'):
        p = os.path.join(T, 'interactive', fid + '.json')
        d = json.load(open(p, encoding='utf8'))
        d['groups'] = groups + [g for g in d['groups'] if g['from'] > 10]
        json.dump(d, open(p, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
        print('ok', fid)


# Lỗi chữ do PDF / OCR trong nội dung Cam 21 (sửa sau khi nhập)
import glob, re
FIX = [('lmown', 'known'), ('lmow', 'know'), ('Provenc;alLandscape', 'Provençal Landscape'), ('c;', 'ç'),
       ('souv enirs', 'souvenirs'), ('sum mer', 'summer'), ('we ren\'t', 'weren\'t'), ('them usic', 'the music'),
       ('Dares Salaam', 'Dar es Salaam'), ('ofthe ', 'of the '), ('aimost', 'almost'), ('make sit', 'makes it'),
       ('well- being', 'well-being'), ('Professor lanthi', 'Professor Ianthi')]
CAM = ['davies', 'silence', 'world-of-sugar', 'animals-dream', 'mapungubwe', 'p3-artificial-intelligence', 'saiga', 'dar-es',
       'p3-rethinking-the-past', 'created-by-the-spread', 'multilingualism', 'globemakers', 'cambridge-ielts-21']
for p in glob.glob(os.path.join(T, 'interactive', '*.json')):
    if not any(k in os.path.basename(p) for k in CAM): continue
    s0 = s = open(p, encoding='utf8').read()
    for a, b in FIX: s = s.replace(a, b)
    if 'artificial-intelligence' in p: s = re.sub(r'\bAl\b', 'AI', s)   # "Al" = AI (chữ I in thành l)
    if s != s0: open(p, 'w', encoding='utf8').write(s); print('sửa chữ', os.path.basename(p))


# đoạn văn bị cắt giữa câu -> nối lại (cùng luật với import_new.merge_paras)
import sys
sys.path.insert(0, T)
from import_new import merge_paras
for p in glob.glob(os.path.join(T, 'interactive', 'p*.json')):
    if not any(k in os.path.basename(p) for k in CAM): continue
    d = json.load(open(p, encoding='utf8'))
    if not d.get('passage'): continue
    n0 = len(d['passage']['paras']); d['passage']['paras'] = merge_paras(d['passage']['paras'])
    if len(d['passage']['paras']) != n0:
        json.dump(d, open(p, 'w', encoding='utf8'), ensure_ascii=False, indent=1); print('nối đoạn', os.path.basename(p), n0, '->', len(d['passage']['paras']))
