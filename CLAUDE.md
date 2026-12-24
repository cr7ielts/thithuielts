# IELTS practice web (thithuielts)

Vanilla JS (ES modules, không build) + Firebase (Auth, Firestore, Storage, Hosting). Giao diện song ngữ Việt/Anh qua `L(vi, en)` trong `js/i18n.js`.

## Quy trình làm việc
- Chỉ làm trên nhánh **`firebase-app`**. Không push / force-push `main`.
- Không deploy từ cloud bằng tay. Commit + push lên `firebase-app` là **GitHub Actions tự deploy** (hosting + firestore + storage rules, ~1–2 phút). `deploy.cmd` trên máy giáo viên vẫn dùng được khi cần.
- Trả lời người dùng bằng tiếng Việt, ngắn gọn, không vòng vo.
- Thử nhanh không cần Firebase: đổi `apiKey` trong `js/config.js` thành `"PASTE_DEMO"` (bản sao ở thư mục tạm, không commit) → chế độ demo lưu localStorage. Playwright + Chromium có sẵn ở `/opt/pw-browsers`.
- Kiểm tra cú pháp: `node --check <file>`.

## Cấu trúc chính
- `css/glass.css`: lớp giao diện Liquid Glass (kính mờ, nền màu loang, mỗi mục menu một màu), nạp sau `styles.css`, chỉ ghi đè; bỏ link trong `index.html` là về giao diện cũ.
- `css/vintage.css` + `css/fern.svg`: theme Vintage Green (xanh rêu/ô liu, giấy kem, chữ nâu gỗ, font Lora + Courier Prime; khung mọc lên như lá, viền đung đưa, dương xỉ ở góc, nút chính hình lá). Nạp sau `glass.css`; bỏ link `vintage.css` là về Liquid Glass.
- Bộ giao diện (skin): người dùng bấm nút bảng màu ở thanh trên để chọn 8 giao diện (Vintage mặc định, Liquid Glass, Ocean, Sakura, Neon, Mochi, Tối giản, Cổ điển) + Sáng/Tối/Theo máy. Danh sách `SKINS` ở `js/theme.js` phải khớp đoạn script trong `index.html` (bật/tắt `<link id="skin-*">`); lưu `ielts:skin` trong localStorage. Giáo viên chọn skin thì ghi Firestore `settings/site` (`saveSiteSkin`), học sinh tự áp theo và không đổi được (vẫn chọn Sáng/Tối). File màu: `css/ocean.css`, `sakura.css`, `neon.css`, `mochi.css`, `mono.css`. Nền động từng skin: `js/bgfx.js` + `css/bgfx.css` (lá rơi, cánh hoa, bọt nước, quả cầu kính, hạt neon + lưới, chấm trôi, vòng tròn lơ lửng, viên mochi bóng nhún; tắt khi máy bật giảm chuyển động).
- `js/app.js`: router (hash), trang chủ, Thi thử (`exams`).
- `js/packs.js`: Gói đề theo quý (`#packs`, `#packs/<gói>`, `#pack/<gói>/<bài>`): Speaking Forecast (từ `speaking-tests.js`), Writing Real Tests (`js/data/writing-real.js`, Task 2 thí sinh báo lại), Reading Forecast; đếm đã làm/tổng theo `testId` bài nộp (`pack:<gói>:<bài>` hoặc `bank:reading:<id>`). `renderSpeaking`/`renderWriting` nhận đề riêng qua tham số.
- `js/scorecards.js`: thẻ điểm học viên (IELTS/TOEIC, Overall + L/R/S/W + ngày thi), Firestore `scoreCards` (ai cũng đọc, giáo viên sửa), hiện ở trang đăng nhập + trang chủ. `js/showcase.js`: khối Vấn đề → Cách xử lý ở trang đăng nhập, ảnh thật ở `img/showcase/`.
- Làm bài trên máy (`js/bank/exam.js`): nút Chưa chắc (lưu kèm nháp `<draftKey>:flags`), bảng Danh sách câu hỏi, thanh tiến độ dưới cùng (`.cdi-dock`), hỏi lại khi chuyển Part còn câu trống; hộp nộp bài liệt kê câu trống/chưa chắc.
- `js/bank/`: Ngân hàng đề. `bank.js` (danh sách, làm bài, thi thử ghép đề `mockr`/`mockl`), `exam.js` (giao diện làm trên máy, chia theo Part), `review.js` + `listen-review.js` (xem lại, giải thích; đề ghép `mockl` lấy lời thoại + giải thích của từng section từ đề gốc).
- `js/homework/`: bài tập về nhà theo lớp. `memes.js` = meme nhận xét (40 meme mèo i-melts theo 10 sắc thái + ảnh giáo viên tải lên ở `memes`/Storage `memes/`, gợi ý theo điểm; lưu `teacherMeme` trong bài nộp). `quizdoc.js`/`quizview.js` = bài kiểm tra dựng từ file Word.
- `js/sets/`: Học phần kiểu Quizlet. `store.js` (học phần Firestore `studySets` + `liveDb` realtime, chế độ thử dùng localStorage/BroadcastChannel), `cards.js` (ref `my:<id>`/`deck:<id>`/`saved`, dựng câu hỏi), `modes.js` (Thẻ ghi nhớ, Learn, Write, Spell, Test, Match), `views.js` (thư viện, chi tiết, soạn), `live*.js` (live game: giáo viên host `liveGames/<pin>` + `liveKeys/<pin>` chứa đáp án, học sinh vào bằng mã 6 số / QR; 3 chế độ solo, teamscore, race), `qgen.js` (sinh câu hỏi nhiều mức: nghĩa, điền câu, chính tả, gõ; đáp án bẫy), `mastery.js` (mức thành thạo từng từ của học sinh, localStorage + SRS), `ai-qgen.js` (Gemini soạn câu hỏi riêng; học phần lưu trường `ai`, bộ có sẵn lưu `aiPacks/deck_<id>`; bật/tắt `AI_QUIZ` trong config), `qview.js` (giao diện 1 câu), `qr.js` (tạo QR + quét camera; thư viện ở `js/vendor/qrcode.js`, `jsqr.js`). Giáo viên phải mở tab host suốt trận (trình duyệt giáo viên chấm điểm). Sửa rules phải `deploy.cmd`.
- `js/vocab/`, `js/wordplay/`: Từ vựng (SRS, game), Idioms, Puns.
- `js/news/views.js`: Đọc báo khoa học (`#news`, `#news/<id>`, `#news/words`). Bài soạn sẵn ở `js/data/news.js`; giáo viên dán bài thật vào Firestore `newsArticles`. Bấm từ → tra (bộ từ vựng có sẵn → cache máy → Gemini qua `AI_QUIZ`); highlight, từ đã lưu, ghi chú lưu localStorage theo uid; xuất từ đã lưu thành học phần.
- `firestore.rules`: đáp án (`assignmentKeys`) chỉ đọc được khi đã nộp và (qua hạn hoặc `keyAfterSubmit`; nếu bật `secondAttempt` thì phải nộp xong lần 2).
- Homework "Cho làm lần 2" (`secondAttempt`, bài Reading/Listening/quiz/bank/Speaking): bài nộp có `attempt` 1|2, lần 1 giữ trong `firstAttempt`.

## Dữ liệu
- Reading: `js/data/bank-reading.js`, `bank-vol8.js`, `bank-vol9.js`, `bank-extra.js` (đề sưu tầm).
- Listening: `js/data/bank-listening.js` (`LISTENING_BANK` cả đề, `LISTENING_SECTIONS` từng section).
- Nội dung làm trên máy: `tools/interactive/<id>.json` → `python tools/gen_interactive.py` → `js/data/interactive/` + `bank-interactive.js`. **Sửa ở `tools/interactive`**, sửa thẳng `js/data/interactive` sẽ bị ghi đè. Bản đồ/sơ đồ sạch (không chữ chìm): ảnh ở `img/maps/`, gắn vào nhóm câu bằng `"img"` + `"imgAlt"` (hiện ngay dưới đề bài nhóm; mọi nhóm cần hình có ảnh thì bỏ khung trang PDF).
- Giải thích Reading: `tools/explain/<id>.json` → `python tools/gen_explain.py` (dẫn chứng phải có nguyên văn trong bài).
- Giải thích Listening: transcript `tools/transcripts/` + `tools/explain_listening/` → `gen_explain_listening.py`.
- Từ vựng: `js/data/vocab.js` (bộ IELTS, series `ielts`), `vocab-evu.js` (English Vocabulary in Use, `evu`), `vocab-ows.js` (Oxford Word Skills, `ows`). Mỗi từ `[word, ipa, pos, vi, def, example]`; `def` rỗng thì web dùng nghĩa Việt. Phiên âm 2 bộ sách sinh tự động từ từ điển CMU.
- Dự đoán Reading kỳ hiện tại: `js/data/reading-forecast.js`.
- Cambridge IELTS 21: 12 passage trong `bank-extra.js`, 4 đề Listening + 16 section trong `bank-listening-new.js` (audio `media/listening/cambridge-ielts-21-test-N/`). Bảng Part 1 và lỗi chữ PDF sửa tay bằng `tools/cam21_part1.py` (chạy lại sau khi nhập lại).
- Nhập đề sách Cambridge (`tools/import_new.py`): tự xếp file `Cam21_Test1_...` vào thư mục từng đề, đọc đáp án 2 cột, làm sạch chữ PDF (`cam_clean`: chân trang, chữ dính dòng chấm, bài đọc 2 cột `uncolumn`), đề lỗi thì đẩy chữ đề + audio vào `inbox/nhap-loi/` để Claude dựng tiếp.
- Đề mới tự nhập: `cap-nhat-de.cmd` (máy giáo viên) → `tools/import_new.py` đọc `OneDrive\2. IELTS\DE MOI\{READING,LISTENING}\<tên đề>\`; Reading ghi vào `bank-extra.js`, Listening vào `bank-listening-new.js` + audio chép vào `media/listening/<id>/` (commit lên GitHub để GitHub Actions deploy được). Bài đọc không chắc chắn thì bỏ qua và báo lỗi.

## Tự động mỗi quý (xem `huong-dan-tu-dong.md`)
- Máy giáo viên: `cai-tu-dong.cmd` tạo lịch chạy `cap-nhat-de.cmd /auto` mỗi tối; `deploy.cmd /auto` không dừng hỏi phím.
- GitHub Actions `.github/workflows/deploy.yml`: push lên `firebase-app` là deploy (cần secret `FIREBASE_SERVICE_ACCOUNT`; thiếu thì bỏ qua).
- **Routine đầu quý (Claude)** — khi được gọi để "xử lý inbox đầu quý":
  1. `inbox/forecast/<quý>/`: đọc bảng dự đoán, cập nhật Gói đề quý trong `js/packs.js` / `js/data/*forecast*` / `js/data/writing-real.js` / `reading-forecast.js` (bài đã có thì gắn id, chưa có thì ghi vào danh sách thiếu); xong thì chuyển file sang `inbox/da-xu-ly/`.
  2. `inbox/bao-cao-nhap-de.txt`: bài nhập lỗi → không sửa được từ cloud (file gốc ở máy giáo viên) thì ghi rõ cần gì vào mục Việc còn dở.
  3. Đề mới trong `bank-extra.js` / `bank-listening-new.js` chưa có giải thích → viết `tools/explain/<id>.json` (chạy `gen_explain.py`, phải ĐẠT); Listening chỉ viết khi có transcript.
  4. `node --check` file JS đã sửa, commit + push `firebase-app`. Không có gì mới thì không commit.

## Việc còn dở
- Cam 21: Reading đã có giải thích (12 bài). Listening chưa có: chạy `transcribe.cmd` trên máy giáo viên (nay đọc cả `bank-listening-new.js`, audio ở `media/listening/`), rồi viết `tools/explain_listening/cambridge-ielts-21-test-N.json`. Bản đồ Listening Test 2 câu 15-20 hiện sau khi máy giáo viên chạy `cap-nhat-de.cmd` lần nữa (chép `paper.pdf`).
- Listening `dudoan-02` câu 37–40 (Section 4, Supermarket Layout) chưa có bản chữ: đã gỡ section lẻ `dudoan-02-s4` khỏi web theo yêu cầu giáo viên (12/2026, chặn trong `gen_listening.py`); đề đủ `dudoan-02` cũng đã gỡ (dữ liệu ở `tools/listening_retired.json`, giữ để section lẻ s2, s3 còn lời thoại + giải thích). Cần file `IELTS LISTENING 2023.pdf` trang 11 để dựng lại.
- Transcript forecast-15 section 2–4 rỗng (cần `transcribe.cmd --force forecast-15`).
- 5 bài Reading dự đoán chưa có: The Dunedin study, Dark Chocolate's Health-giving Benefits, IQ Scores, Lawrence Johnston and Hidcote Garden, Neanderthal Technology.
- Focus Reading 21–28/12 (IELTS Advanced Test Vol 7), chưa có 8 bài (đã ghi `missing` trong `reading-forecast.js`, cần file đề đủ câu hỏi + đáp án): A much-travelled vegetable, Ice Skating Through History, Are dreams really meaningful?, Ecotherapy, Book Review: Architecture in the United States, Glass, Facial Expressions (bản Darwin), Marketing and Mind Control. "Our Sense of Smell" = `p2-the-power-of-smell` (đã gắn vào bộ dự đoán).
- Phiên âm cặp từ "a / b" trong `vocab-evu.js`/`vocab-ows.js` chỉ có của từ đầu.
- Reading lỗi ghép nhầm nội dung bài khác (chưa có giải thích, cần file đề gốc để dựng lại): `p2-improving-sensory-perception` (đoạn B là chữ bài đạp xe), `p2-public-art-programs-research-update` (câu 20–23 là câu hỏi bài về sức ý chí), `p1-the-importance-of-icebergs-to-ocean-life` (câu 1–13 là câu hỏi bài Robert FitzRoy). 3 bài chỉ PDF chưa có giải thích: keeping-an-eye-on-shoppers, roller-coaster, elephant-communication.
