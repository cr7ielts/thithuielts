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


# Sửa tay các nhóm câu Reading / Listening bị PDF xáo trộn (bảng, sơ đồ, bài tóm tắt có khung chữ cái)
def set_group(fid, frm, **kw):
    p = os.path.join(T, 'interactive', fid + '.json')
    if not os.path.exists(p): return
    d = json.load(open(p, encoding='utf8'))
    for g in d['groups']:
        if g['from'] == frm: g.update(kw)
    json.dump(d, open(p, 'w', encoding='utf8'), ensure_ascii=False, indent=1)

set_group('p1-do-animals-dream', 1, noteTitle='Research into sleep and dreaming', notes=[
    N('Humans'), B('humans experience REM sleep and non-REM sleep', 1), B('in REM sleep, the eyes and muscles move', 1),
    N('{{1}}'), B('similar brain patterns were observed when active and sleeping (comment: indicative of dreaming)', 1),
    N('Pigeons'), B('when sleeping, pigeons displayed activity in parts of the brain that deal with {{2}} input (comment: may have been dreaming of flying)', 1),
    N('Whales and dolphins'), B('still have {{3}} their brain awake when they sleep', 1),
    B("don't experience REM sleep, as this could affect their sensitivity to {{4}}", 1),
    B('comment: their dreams are probably not very {{5}}', 1)])
set_group('p1-saving-the-saiga', 1, noteTitle='The saiga', notes=[
    N('Adaptations'), B('has a large bulbous nose with swollen nostrils that'),
    N('keep {{1}} out', 2), N('lower the temperature of its {{2}} in summer', 2), N('warm the air entering its lungs in winter', 2),
    B('grows a thick {{3}} in winter, which it loses in spring'),
    N('Reasons for population decline'), B('poaching, especially for the {{4}} of male saiga'),
    B('expansion of farms and settlements, causing'), N("reduction in the size of the saiga's {{5}}", 2),
    N('loss of access to the {{6}} which they use for migration', 2),
    B('various forms of disease, leading to mass mortality events'),
    B('climate change, causing the disappearance of {{7}} which the saiga relied on')])
set_group('p1-the-problems-and-benefits-created-by-the-spread-of-the-water', 8, noteTitle='Generating biogas for domestic use in Dunga', notes=[
    N('First, place water hyacinth together with some {{8}} into a digester'), N('↓'),
    N('Leave the mixture until the {{9}} is completed'), N('↓'),
    N('Capture the gas emitted by the digester and use {{10}} to transport it to individual homes'), N('↓'),
    N('Then use the gas for cooking as well as making water fit for human consumption')])
set_group('p3-artificial-intelligence', 30, noteTitle='AI in government, medicine and the law', notes=[
    N('Neural networks are a promising area of AI technology for governments. However, many politicians overestimate their capabilities, believing that the mere addition of a neural network will produce solutions and promote {{30}}.'),
    N('Most public sector organisations have not set up the necessary {{31}} to manage the huge amount of data required to enable AI to function. Complex bureaucracy is another issue, as each person involved needs {{32}} to access the relevant data, which is often spread across different departments. But the main problem is that few public sector employees have the {{33}} to take full advantage of machine intelligence.'),
    N('The medical profession experimented with an AI programme, but their experts had little faith in its {{34}}, and the programme was abandoned. US courts also abandoned the use of algorithms when it was found that these reflected and magnified the existing {{35}} within the legal profession.')])
OPTS = lambda xs: [{'v': chr(65 + i), 't': t} for i, t in enumerate(xs)]
set_group('p2-how-could-multilingualism-benefit-indias-poorest-schoolchild', 14, noteTitle='Multilingualism in Delhi',
    bank=OPTS(['basic outlook', 'employment opportunities', 'wealthy visitors', 'distant country', 'primary objective', 'similar advantages',
               'thriving economy', 'nearby district', 'dense population', 'new immigrants']), notes=[
    N('The city of Delhi has a {{14}} and as you walk through its streets you hear people speaking a variety of languages. Some of them have spent their entire life in Delhi, while others are {{15}}. Whether they have come from a {{16}} or have travelled from the other side of India, they have all come in search of things such as improved {{17}}.'),
    N('A team of researchers led by Professor Ianthi Tsimpli of Cambridge University is collecting data on primary-age schoolchildren in Delhi and other Indian cities. The {{18}} of the research is to discover why multilingual Indian schoolchildren do not experience {{19}} to those that multilingual schoolchildren in Europe experience.')])
set_group('p3-the-globemakers-the-curious-story-of-an-ancient-craft', 27, noteTitle='A birthday gift',
    bank=OPTS(['educational use', 'rare materials', 'inferior makes', 'product exchange', 'necessary skills', 'international markets',
               'challenging task', 'memorable object', 'internet purchase', 'numerous problems']), notes=[
    N("Peter Bellerby's plan to give his father a globe for his birthday was an unexpectedly {{27}} for which he had to overcome {{28}}."),
    N('He soon learnt that a straightforward {{29}} would not be possible. Some {{30}} that had been intended for {{31}} were available, as were some expensive antique globes, but these were beyond his budget.'),
    N('He even travelled to places where people might still have the {{32}}, but Bellerby could not find what he wanted.')])
for fid in ('cambridge-ielts-21-test-2-s4', 'cambridge-ielts-21-test-2'):
    set_group(fid, 31, instruction='Complete the notes below. Write ONE WORD ONLY for each answer.', noteTitle='Challenges facing the cruise ship industry', notes=[
        N('Problems with overtourism'), B('{{31}} is one of the worst problems.'),
        B('A tourist {{32}} is being introduced in some cities to reduce numbers, e.g. Barcelona.'),
        B("Bruges: action was taken to limit day trips from the nearby port because the city was becoming a 'theme park' (e.g. many shops were only stocking {{33}} and souvenirs)."),
        B('Dubrovnik: limits the number of tourists by managing the {{34}} of cruise ship arrivals.'),
        N('Problems of perception'), B('Cruises are generally associated with the elderly.'), B('There is an assumption about the {{35}} of cruises'),
        B('People think there may be too many {{36}}'),
        N('Solutions'), N('Cruise lines are attracting younger customers by:'), B('becoming more sustainable e.g. using hybrid engines.'),
        B('having a wide range of activities e.g. boxing, {{37}} and well-being programmes.'), B('offering a diverse selection of food including {{38}} options'),
        B('providing reliable {{39}}'), B('improving marketing on social media with high quality {{40}}')])
for fid in ('cambridge-ielts-21-test-4-s4', 'cambridge-ielts-21-test-4'):
    set_group(fid, 31, instruction='Complete the notes below. Write ONE WORD ONLY for each answer.', noteTitle='Music therapy for surgical patients', notes=[
        N('Background'), B('Surgery impacts patients because they may experience discomfort or unwelcome changes to their {{31}}'),
        B('Current post-surgical strategies focus mainly on pain relief.'),
        N('Recent research'), B('A study reviewed data from about 100 {{32}} and found that listening to music'),
        N("improved hospital patients' sense of wellbeing.", 2), N('reduced the length of their stay.', 2),
        B('The patients in the study all listened to music with a {{33}} effect.'),
        B('The music was mostly played through music {{34}}'), B('Patients reported an absence or low levels of {{35}}'),
        B("Medical records confirmed that patients who were played music in hospital needed less {{36}} than those who weren't played music."),
        B('The best results were achieved when patients were played music while they were {{37}}'),
        B('The study concluded that playing music was effective because it served as a {{38}}'),
        B('The researchers recommend playing either music or sounds from {{39}} to all surgical patients.'),
        B('A future study will investigate the best {{40}} for the music.')])
for fid, frm, title in (('cambridge-ielts-21-test-1-s4', 31, 'Sources of rubber'), ('cambridge-ielts-21-test-1', 31, 'Sources of rubber'),
                        ('cambridge-ielts-21-test-3-s4', 31, 'Invasive species'), ('cambridge-ielts-21-test-3', 31, 'Invasive species')):
    set_group(fid, frm, instruction='Complete the notes below. Write ONE WORD ONLY for each answer.', noteTitle=title)
# "£" in thành "•" trước số tiền; tên riêng viết thường
for p in glob.glob(os.path.join(T, 'interactive', 'cambridge-ielts-21-*.json')) + glob.glob(os.path.join(T, 'interactive', 'p2-why-we-need-silence.json')):
    s0 = s = open(p, encoding='utf8').read()
    s = re.sub(r'•(?=\d)', '£', s).replace('Eric pfeifer', 'Eric Pfeifer')
    if s != s0: open(p, 'w', encoding='utf8').write(s)
print('xong sửa nhóm câu')


# lỗi chữ trong bài đọc (PDF dính chữ / OCR)
PFIX = {
  'p1-the-davies-sisters': [('•while', 'While'), ('contemporaiy', 'contemporary'), ('Jean- Baptiste', 'Jean-Baptiste'),
      ('• philanthropic:', '* philanthropic:'), ('•• Old Master:', '** Old Master:'),
      ('developed in France in the late 1800s by Renoir, including his well-known painting', 'developed in France in the late 1800s')],
  'p2-why-we-need-silence': [('excessivenoise', 'excessive noise'), ('mufflessound', 'muffles sound'), ('I-hour', '1-hour')],
  'p3-book-review-the-world-of-sugar-by-ulbe-bosma': [('sugar- growing', 'sugar-growing')],
  'p1-saving-the-saiga': [('Pasteure//a', 'Pasteurella'), ('all- time', 'all-time')],
  'p2-the-problems-of-getting-around-the-city-of-dar-es-salaam': [('Phases II and Ill', 'Phases II and III')],
  'p1-the-problems-and-benefits-created-by-the-spread-of-the-water': [('clean- burning', 'clean-burning'), ('Biogas lnternational', 'Biogas International')],
  'p3-rethinking-the-past': [('rudimentary artwork- on', 'rudimentary artwork - on')],
  'p2-how-could-multilingualism-benefit-indias-poorest-schoolchild': [('11-year- old', '11-year-old')],
  'p3-the-globemakers-the-curious-story-of-an-ancient-craft': [('Peter Belferby', 'Peter Bellerby'), ('Coronel Ii', 'Coronelli'), ('Crates of Mall us', 'Crates of Mallus')],
  'p2-mapungubwe': [(' * palisade: typically a row of closely placed, high vertical wooden or iron posts used as a means of defence', ''),
      ('predates the hilltop structures.', 'predates the hilltop structures. (* palisade: typically a row of closely placed, high vertical wooden or iron posts used as a means of defence)')],
}
for fid, pairs in PFIX.items():
    p = os.path.join(T, 'interactive', fid + '.json')
    s0 = s = open(p, encoding='utf8').read()
    for a, b in pairs:
        if a in b and b in s: continue   # kiểu nối thêm chữ: đã nối rồi thì thôi (chạy lại không nhân đôi)
        s = s.replace(a, b)
    if s != s0: open(p, 'w', encoding='utf8').write(s); print('sửa bài đọc', fid)
