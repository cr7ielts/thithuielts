// HOMEWORK — trang học sinh (danh sách, làm bài) và trang giáo viên (tạo bài, chấm bài)
import { el, icon, toast, confirmDialog, fmtDateTime, draft, escapeHtml } from "../ui.js";
import { createCat } from "../cat.js";
import { isCorrect, countWords } from "../engine.js";
import { isAdmin } from "../firebase.js";
import { listStudents } from "../store.js";
import { L } from "../i18n.js";
import {
  listAssignments, getAssignment, saveAssignment, deleteAssignment, getKey, parseKey, keyToText,
  uploadFile, getMySubmission, listMyHomework, listSubmissionsFor, countSubmissions, submitHomework, gradeHomework,
  getDraft, listDraftsFor, draftExpired, submitDraftAsTeacher, getKeyFull,
} from "./hwstore.js";
import { docxLines, parseQuiz, parseKeyDoc, quizQuestions, gradeQuiz } from "./quizdoc.js";
import { quizView } from "./quizview.js";
import { memePicker, memeCard } from "./memes.js";
import { speakingFormSection, speakingWorkArea, recordingsList, aiReport, speakingTurns } from "./speaking.js";
import { CRITERIA, overallBand, aiAvailable } from "./speaking-ai.js";
import { bankPicker, findBankItem } from "../bank/bank.js";
import { myClasses, hasClass, listAllClasses, countMembers, listMembers } from "../classes/clstore.js";
import { noClassView, joinPromptCard } from "../classes/views.js";
import { startProctor, onceAudio, clearOnce, integrityFlags, flagChips } from "../proctor.js";
import { integrityRules } from "../bank/bank.js";
import { writingMockFormSection, writingMockWorkArea, writingMockReview, writingBandInputs, writingOf, submitExpiredDraft } from "./writingmock.js";

const TYPES = {
  reading:   { icon: "reading",   color: "var(--c-reading)",   label: "Reading" },
  listening: { icon: "listening", color: "var(--c-listening)", label: "Listening" },
  writing:   { icon: "writing",   color: "var(--c-writing)",   label: "Writing" },
  writingmock: { icon: "writing", color: "var(--c-writing)",   label: L("Writing full test", "Writing full test") },
  speaking:  { icon: "mic",       color: "var(--c-speaking)",  label: "Speaking" },
  upload:    { icon: "upload",    color: "#9a8f7a",            label: L("Nộp file", "File upload") },
  bank:      { icon: "file",      color: "#a47ad8",            label: L("Ngân hàng đề", "Question bank") },
  quiz:      { icon: "cards",     color: "#4f8fd8",            label: L("Bài kiểm tra từ file Word", "Test from a Word file") },
};
const HOUR = 3600 * 1000;

/* ======================= Tiện ích ======================= */
function dueInfo(a) {
  const ms = a.dueAt - Date.now();
  const when = fmtDateTime(a.dueAt).replace(/:\d\d$/, "");
  if (ms < 0) return { state: "overdue", text: L(`Hết hạn ${when}`, `Was due ${when}`) };
  const h = ms / HOUR;
  const rel = h < 1 ? L(`còn ${Math.max(1, Math.round(ms / 60000))} phút`, `${Math.max(1, Math.round(ms / 60000))} min left`)
    : h < 48 ? L(`còn ${Math.round(h)} giờ`, `${Math.round(h)} h left`)
    : L(`còn ${Math.round(h / 24)} ngày`, `${Math.round(h / 24)} days left`);
  return { state: h < 48 ? "soon" : "open", text: `${L("Hạn", "Due")} ${when}, ${rel}` };
}

/** todo | late-ok | missed | submitted | late | graded */
export function statusOf(a, sub) {
  if (sub) {
    if (sub.gradedAt || sub.teacherScore) return "graded";
    return sub.submittedAt && sub.submittedAt > a.dueAt ? "late" : "submitted";
  }
  if (a.dueAt < Date.now()) return a.allowLate ? "late-ok" : "missed";
  return "todo";
}
const STATUS = {
  todo:      { cls: "chip",          label: L("Chưa làm", "To do") },
  "late-ok": { cls: "chip chip-warn", label: L("Quá hạn — vẫn nộp được", "Overdue — still open") },
  missed:    { cls: "chip chip-bad",  label: L("Đã lỡ hạn", "Missed") },
  submitted: { cls: "chip chip-ok",   label: L("Đã nộp", "Submitted") },
  late:      { cls: "chip chip-warn", label: L("Nộp muộn", "Submitted late") },
  graded:    { cls: "chip chip-gold", label: L("Đã chấm", "Marked") },
};

const typeTag = (t) => el("span", { class: "hw-type", style: `--t:${TYPES[t]?.color}` }, icon(TYPES[t]?.icon || "file"), TYPES[t]?.label || t);
const fmtSize = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const toLocalInput = (d) => {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

function uploadErrorText(err) {
  if (err.code === "file-too-big") {
    const [, name, mb] = err.message.split(":");
    return L(`“${name}” lớn hơn ${mb} MB.`, `“${name}” is larger than ${mb} MB.`);
  }
  if (String(err.code || "").startsWith("storage/")) {
    return L("Không tải file lên được. Giáo viên cần bật Firebase Storage (gói Blaze).", "Upload failed. The teacher needs to turn on Firebase Storage (Blaze plan).") + ` (${err.code})`;
  }
  return err.message;
}

function loading() { return el("div", { class: "card muted" }, L("Đang tải…", "Loading…")); }

/* ======================= Tài liệu đề bài ======================= */
function materialsBlock(a, proctor = null, uid = "") {
  const items = [...(a.materials || []), ...(a.links || []).map((l) => ({ ...l, isLink: true }))];
  if (!items.length) return null;
  const box = el("div", { class: "card hw-materials" }, el("h3", {}, L("Tài liệu đề bài", "Test materials")));
  for (const [i, f] of items.entries()) {
    if (f.isLink) {
      box.append(el("a", { class: "hw-file", href: f.url, target: "_blank", rel: "noopener" }, icon("link"), el("span", {}, f.label || f.url), icon("arrow")));
    } else if (f.contentType?.startsWith("image/")) {
      box.append(el("figure", { class: "hw-figure" },
        el("a", { href: f.url, target: "_blank", rel: "noopener" }, el("img", { src: f.url, alt: f.name, loading: "lazy" })),
        el("figcaption", { class: "tiny muted" }, f.name)));
    } else if (f.contentType?.startsWith("audio/")) {
      // đang làm bài (có giám sát): nghe một lần như thi thật
      box.append(proctor ? onceAudio({ src: f.url, label: f.name, key: `hw-${a.id}-${uid}-${i}` })
        : el("div", { class: "hw-audio" }, el("div", { class: "small strong" }, icon("listening"), " ", f.name),
          el("audio", { controls: "", preload: "metadata", src: f.url })));
    } else if (f.contentType === "application/pdf") {
      box.append(el("div", { class: "hw-pdf" },
        el("div", { class: "row", style: "justify-content:space-between" },
          el("span", { class: "small strong" }, icon("file"), " ", f.name),
          el("a", { class: "btn btn-sm", href: f.url, target: "_blank", rel: "noopener" }, L("Mở toàn màn hình", "Open full screen"), icon("arrow"))),
        el("iframe", { src: f.url, title: f.name, loading: "lazy" })));
    } else {
      box.append(el("a", { class: "hw-file", href: f.url, target: "_blank", rel: "noopener" }, icon("file"),
        el("span", {}, f.name), el("span", { class: "tiny muted" }, fmtSize(f.size || 0))));
    }
  }
  return box;
}

function fileList(files) {
  if (!files?.length) return null;
  return el("div", { class: "hw-filelist" }, files.map((f) =>
    f.contentType?.startsWith("image/")
      ? el("a", { class: "hw-thumb", href: f.url, target: "_blank", rel: "noopener", title: f.name }, el("img", { src: f.url, alt: f.name, loading: "lazy" }))
      : f.contentType?.startsWith("audio/")
        ? el("div", { class: "hw-audio sm" }, el("div", { class: "tiny strong" }, f.name), el("audio", { controls: "", preload: "metadata", src: f.url }))
        : el("a", { class: "hw-file", href: f.url, target: "_blank", rel: "noopener" }, icon("file"), el("span", {}, f.name), el("span", { class: "tiny muted" }, fmtSize(f.size || 0)))));
}

/* ======================= HỌC SINH: danh sách ======================= */
export function renderHomework(ctx) {
  if (isAdmin(ctx.user)) return renderTeacherHomework(ctx);
  if (!hasClass()) return noClassView(ctx);   // chưa vào lớp nào thì không có bài tập

  const wrap = el("div", { class: "stack-lg" });
  const cat = createCat({ size: 120, mood: "idle", bubbleSide: "left" });
  wrap.append(el("section", { class: "games-hero" },
    el("div", { style: "flex:1;min-width:240px" },
      el("div", { class: "eyebrow" }, "Homework"),
      el("h1", {}, L("Bài tập về nhà", "Your homework")),
      el("p", { class: "lead mb-0" }, L("Bài tập giáo viên giao, kèm hạn nộp. Nộp xong là giáo viên thấy ngay.", "Assignments from your teacher, with deadlines. Your teacher sees your work as soon as you submit."))),
    el("div", { class: "games-hero-cat" }, cat)));
  const body = loading();
  wrap.append(body);

  Promise.all([listAssignments({ admin: false, classIds: myClasses().map((c) => c.id) }), listMyHomework(ctx.user.uid)]).then(([list, mine]) => {
    body.replaceWith(studentLists(ctx, list, mine));
    const todo = list.filter((a) => ["todo", "late-ok"].includes(statusOf(a, mine.get(a.id))));
    const soon = todo.filter((a) => a.dueAt - Date.now() < 48 * HOUR);
    cat.setMood(soon.length ? "wow" : todo.length ? "idle" : "happy");
    cat.say(soon.length ? L(`${soon.length} bài sắp hết hạn!`, `${soon.length} due very soon!`)
      : todo.length ? L(`Còn ${todo.length} bài cần làm`, `${todo.length} to do`)
      : L("Làm hết bài rồi, giỏi quá!", "All done — great job!"));
  }).catch((err) => body.replaceWith(el("div", { class: "notice notice-error" }, err.message)));

  return wrap;
}

export function studentLists(ctx, list, mine) {
  const groups = { todo: [], done: [], missed: [] };
  for (const a of list) {
    const st = statusOf(a, mine.get(a.id));
    (st === "todo" || st === "late-ok" ? groups.todo : st === "missed" ? groups.missed : groups.done).push(a);
  }
  groups.done.sort((x, y) => y.dueAt - x.dueAt);
  const section = (title, arr, empty) => el("div", { class: "stack" },
    el("div", { class: "section-head" }, el("h2", {}, title), el("span", { class: "chip" }, String(arr.length))),
    arr.length ? el("div", { class: "hw-grid" }, arr.map((a) => hwCard(ctx, a, mine.get(a.id)))) : el("p", { class: "muted small" }, empty));
  return el("div", { class: "stack-lg" },
    section(L("Cần làm", "To do"), groups.todo, L("Không có bài nào cần làm.", "Nothing to do right now.")),
    section(L("Đã nộp", "Submitted"), groups.done, L("Chưa nộp bài nào.", "Nothing submitted yet.")),
    groups.missed.length ? section(L("Đã lỡ hạn", "Missed"), groups.missed, "") : null);
}

export function hwCard(ctx, a, sub) {
  const st = statusOf(a, sub);
  const due = dueInfo(a);
  const cls = myClasses().length > 1 ? myClasses().find((c) => c.id === a.classId) : null;
  return el("button", { class: `hw-card due-${due.state}`, style: `--t:${TYPES[a.type]?.color}`, onclick: () => ctx.go(`homework/${a.id}`) },
    el("div", { class: "row", style: "justify-content:space-between" }, typeTag(a.type), el("span", { class: STATUS[st].cls }, STATUS[st].label)),
    el("h3", {}, a.title),
    cls ? el("div", { class: "tiny muted strong" }, icon("users"), " ", cls.name) : null,
    el("div", { class: "hw-due" }, icon("clock"), due.text),
    sub?.teacherScore ? el("div", { class: "small strong" }, `${L("Điểm", "Mark")}: ${sub.teacherScore}`) : null);
}

/* ======================= HỌC SINH: làm bài ======================= */
export function renderHomeworkDetail(ctx, id) {
  const wrap = el("div", { class: "stack-lg" });
  wrap.append(el("button", { class: "btn btn-ghost btn-sm back", onclick: () => ctx.go("homework") }, icon("back"), "Homework"));
  const body = loading();
  wrap.append(body);

  (async () => {
    const a = await getAssignment(id);
    if (!a) { body.replaceWith(el("div", { class: "notice notice-error" }, L("Không tìm thấy bài tập này.", "Assignment not found."))); return; }
    const teacher = isAdmin(ctx.user);
    let sub = teacher ? null : await getMySubmission(id, ctx.user.uid);
    // Writing full test: hết giờ mà chưa nộp (đã rời trang) -> nộp luôn bản nháp đã lưu trên máy chủ
    let wmDraft = null, wmExpired = false;
    if (!teacher && !sub && a.type === "writingmock") {
      const r = await submitExpiredDraft(ctx, a);
      if (r === "submitted") {
        sub = await getMySubmission(id, ctx.user.uid);
        toast(L("Đã hết giờ — bài của bạn đã được nộp tự động.", "Time was up — your work has been submitted automatically."), "ok", 5000);
      } else if (r === "expired") wmExpired = true;
      else wmDraft = await getDraft(id, ctx.user.uid).catch(() => null);
    }
    const due = dueInfo(a);
    const st = statusOf(a, sub);
    const closed = !teacher && st === "missed";
    // chưa nộp: phải bấm "Bắt đầu làm bài" (toàn màn hình + giám sát) mới thấy đề
    const gated = !teacher && !sub && !closed && !wmExpired && ["reading", "listening", "writing", "writingmock", "speaking", "quiz"].includes(a.type);

    const head = el("section", { class: "card hw-head", style: `--t:${TYPES[a.type]?.color}` },
      el("div", { class: "row wrap", style: "gap:8px" }, typeTag(a.type), teacher ? null : el("span", { class: STATUS[st].cls }, STATUS[st].label),
        ["reading", "listening", "bank", "quiz"].includes(a.type) && a.questionCount ? el("span", { class: "chip" }, L(`${a.questionCount} câu`, `${a.questionCount} questions`)) : null,
        a.type === "speaking" ? el("span", { class: "chip" }, ((n) => L(`${n} câu hỏi`, `${n} question${n === 1 ? "" : "s"}`))(speakingTurns(a).length)) : null),
      el("h1", { style: "margin:8px 0 4px" }, a.title),
      el("div", { class: `hw-due due-${due.state}` }, icon("clock"), due.text, a.allowLate ? el("span", { class: "tiny muted" }, L(", cho phép nộp muộn", ", late work accepted")) : null),
      a.instructions && !gated ? el("div", { class: "hw-instructions" }, a.instructions) : null);

    const parts = [head];
    if (teacher) {
      parts.push(el("div", { class: "notice notice-info row wrap", style: "gap:10px" },
        el("span", { style: "flex:1" }, L("Bạn đang xem bài tập như học sinh sẽ thấy.", "You're previewing this assignment as students see it.")),
        el("button", { class: "btn btn-sm", onclick: () => ctx.go(`homework/edit/${a.id}`) }, icon("writing"), L("Sửa", "Edit")),
        el("button", { class: "btn btn-sm btn-primary", onclick: () => ctx.go(`homework/review/${a.id}`) }, icon("cards"), L("Chấm bài", "Review work"))));
    }
    if (sub && (sub.teacherScore || sub.teacherComment || sub.teacherMeme)) parts.push(feedbackBlock(sub));
    const hist = historyBlock(sub);

    const work = async (proctor) => {
      const out = [];
      if (gated && a.instructions) out.push(el("div", { class: "card hw-instructions" }, a.instructions));
      const retry = canRetry(a, sub, teacher) && !["bank", "speaking"].includes(a.type);   // bank / speaking tự xử lý lần 2
      const mats = retry ? null : materialsBlock(a, proctor, ctx.user.uid);   // lần 2: đề mở sau khi bấm "Làm lần 2"
      if (mats) out.push(mats);
      if (wmExpired) {
        out.push(el("div", { class: "notice notice-info" }, L("Đã hết giờ làm bài. Bài làm đã được lưu — giáo viên sẽ thu bài từ bản lưu này.",
          "Time is up. Your work has been saved — your teacher will collect it from this copy.")));
      } else if (closed) {
        out.push(el("div", { class: "notice notice-error" }, L("Đã hết hạn nộp bài này.", "The deadline for this assignment has passed.")));
      } else if (retry) {
        out.push(retryCard(ctx, a, sub, async (p) => el("div", { class: "stack-lg" }, materialsBlock(a, p, ctx.user.uid) || "",
          await (a.type === "quiz" ? quizWorkArea(ctx, a, null, teacher, p, sub) : answerSheet(ctx, a, null, teacher, p, sub)))));
      } else if (a.type === "reading" || a.type === "listening") {
        out.push(await answerSheet(ctx, a, sub, teacher, proctor));
      } else if (a.type === "speaking") {
        out.push(speakingWorkArea(ctx, a, sub, teacher, proctor));
      } else if (a.type === "bank") {
        out.push(await bankWorkArea(ctx, a, sub, teacher));
      } else if (a.type === "quiz") {
        out.push(await quizWorkArea(ctx, a, sub, teacher, proctor));
      } else if (a.type === "writingmock") {
        out.push(writingMockWorkArea(ctx, a, sub, teacher, proctor, wmDraft));
      } else {
        out.push(workArea(ctx, a, sub, teacher, proctor));
      }
      if (proctor) out.unshift(el("div", { class: "row hw-proctor-bar" }, proctor.badge, el("span", { class: "tiny muted" },
        L("Đang làm bài — rời màn hình hoặc dán chữ đều được ghi lại.", "In progress — leaving the screen or pasting is recorded."))));
      return out;
    };
    if (gated) {
      const gate = startGate(a, wmDraft, async () => {
        // giám sát bắt đầu ngay trong cú bấm (để trình duyệt cho vào toàn màn hình)
        const proctor = startProctor({ key: `hw-${a.id}-${ctx.user.uid}` });
        gate.replaceWith(el("div", { class: "stack-lg" }, ...(await work(proctor))));
      });
      parts.push(gate);
    } else parts.push(...(await work(null)));
    if (hist) parts.push(hist);
    body.replaceWith(el("div", { class: "stack-lg" }, ...parts));
  })().catch((err) => body.replaceWith(el("div", { class: "notice notice-error" }, err.message)));

  return wrap;
}

/* ----- Lịch sử làm bài: các lần nộp trước (history) + lần hiện tại ----- */
function historyBlock(sub, { teacher = false } = {}) {
  const past = sub?.history || [];
  if (!past.length) return null;
  const scoreOf = (x) => x.score ? `${x.score.raw}/${x.score.total}` : x.analysis?.overall != null ? `AI ${Number(x.analysis.overall).toFixed(1)}` : "";
  const row = (x, n, current) => {
    const body = el("div", { class: "stack-sm" });
    if (x.text) body.append(el("div", { class: "hw-essay small" }, x.text), el("div", { class: "tiny muted" }, L(`${countWords(x.text)} từ`, `${countWords(x.text)} words`)));
    if (x.tasks?.length) x.tasks.forEach((t) => body.append(el("div", { class: "strong small" }, t.title || ""), el("div", { class: "hw-essay small" }, t.text || "")));
    if (x.files?.length) body.append(fileList(x.files));
    if (x.answers && !x.text) body.append(el("div", { class: "tiny muted" }, L("Đáp án đã chọn: ", "Answers: ") +
      Object.entries(x.answers).slice(0, 60).map(([k, v]) => `${k}. ${v || "—"}`).join("  ")));
    if (x.note) body.append(el("div", { class: "tiny muted" }, L("Lời nhắn: ", "Note: ") + x.note));
    const meta = [fmtDateTime(x.submittedAt), scoreOf(x), x.durationSec ? fmtMinSec(x.durationSec) : ""].filter(Boolean).join(", ");
    return el("details", { class: "hw-attempt" + (current ? " current" : "") },
      el("summary", {}, el("b", {}, current ? L(`Lần ${n} (hiện tại)`, `Attempt ${n} (current)`) : L(`Lần ${n}`, `Attempt ${n}`)), el("span", { class: "muted small" }, "  " + meta)),
      body.childElementCount ? body : el("div", { class: "tiny muted" }, L("Không có nội dung để hiện lại.", "Nothing to show.")));
  };
  const total = past.length + 1;
  return el("section", { class: "card hw-history stack-sm" },
    el("div", { class: "row", style: "gap:8px" }, icon("history"), el("h3", { class: "mb-0" }, L("Lịch sử làm bài", "Attempt history")),
      el("span", { class: "chip" }, L(`${total} lần nộp`, `${total} submissions`))),
    teacher ? null : el("div", { class: "tiny muted" }, L("Giáo viên chấm lần nộp gần nhất; các lần trước được lưu lại để bạn so sánh.", "Your teacher marks the latest submission; earlier ones are kept so you can compare.")),
    ...past.map((x, i) => row(x, i + 1, false)), row(sub, total, true));
}

/** Màn hình trước khi làm homework: luật làm bài + nút Bắt đầu */
function startGate(a, wmDraft, onStart) {
  const btn = el("button", { class: "btn btn-primary btn-lg" }, icon("check"), wmDraft ? L("Làm tiếp", "Continue") : L("Bắt đầu làm bài", "Start"));
  btn.onclick = () => { btn.disabled = true; onStart(); };
  return el("div", { class: "card stack hw-gate" },
    el("div", { class: "row", style: "gap:10px" }, icon("shield"), el("h2", { class: "mb-0" }, L("Sẵn sàng làm bài?", "Ready to start?"))),
    el("p", { class: "mb-0 muted" }, L("Đề bài chỉ hiện sau khi bấm Bắt đầu. Hãy làm một mạch, như đang thi thật.",
      "The task appears once you press Start. Do it in one go, as if it were the real test.")),
    // đang làm dở (đã bấm Bắt đầu trước đó): đồng hồ vẫn chạy
    wmDraft?.startedAtServer ? (() => {
      const left = Math.max(0, Math.ceil((wmDraft.startedAtServer.getTime() + wmDraft.minutes * 60e3 - Date.now()) / 60e3));
      return el("div", { class: "notice notice-error small" }, L(`Bạn đã bắt đầu lúc ${fmtDateTime(wmDraft.startedAtServer)} — đồng hồ không dừng khi rời trang, còn khoảng ${left} phút. Bấm để làm tiếp.`,
        `You started at ${fmtDateTime(wmDraft.startedAtServer)} — the timer keeps running, about ${left} min left. Press to continue.`));
    })() : null,
    integrityRules(a.type === "writingmock" ? "writing" : a.type,
      a.type === "writingmock" ? el("li", {}, L(`Có ${writingOf(a).minutes} phút cho cả Task 1 và Task 2, đồng hồ chạy liên tục kể cả khi tải lại trang; hết giờ tự nộp.`,
        `You have ${writingOf(a).minutes} minutes for Task 1 and Task 2 together; the timer keeps running even if you reload, and work is submitted when time runs out.`)) : null,
      el("li", {}, a.allowResubmit && ["writing", "speaking", "upload"].includes(a.type)
        ? L("Được nộp lại trước hạn, trước khi giáo viên chấm.", "You can resubmit before the deadline, until your teacher marks it.")
        : a.secondAttempt && RETRY_TYPES.includes(a.type) ? L("Được làm 2 lần: nộp lần 1 xong còn một lần làm lại; giáo viên thấy cả hai lần.", "Two attempts: after submitting you get one more try; your teacher sees both.")
        : L("Chỉ nộp được một lần.", "You can submit only once.")),
      ["reading", "listening", "quiz"].includes(a.type)
        ? el("li", {}, a.keyAfterSubmit ? L("Nộp xong xem ngay điểm, đáp án và giải thích.", "You'll see your score, the answers and explanations as soon as you submit.")
          : L("Điểm và đáp án hiện sau hạn nộp.", "Your score and the answers appear after the deadline.")) : null),
    el("div", {}, btn));
}

function feedbackBlock(sub) {
  return el("div", { class: "card hw-feedback" },
    el("div", { class: "row", style: "gap:10px" }, icon("star"), el("h3", { class: "mb-0" }, L("Giáo viên đã chấm", "Teacher feedback")),
      sub.teacherScore ? el("span", { class: "chip chip-gold" }, sub.teacherScore) : null),
    sub.teacherCriteria && sub.type === "writingmock" ? el("div", { class: "crit-chips" },
      sub.teacherCriteria.t1 != null ? el("span", { class: "chip" }, `Task 1: ${Number(sub.teacherCriteria.t1).toFixed(1)}`) : null,
      sub.teacherCriteria.t2 != null ? el("span", { class: "chip" }, `Task 2: ${Number(sub.teacherCriteria.t2).toFixed(1)}`) : null)
    : sub.teacherCriteria ? el("div", { class: "crit-chips" }, CRITERIA.map((c) =>
      sub.teacherCriteria[c.key] != null ? el("span", { class: "chip" }, `${c.name}: ${Number(sub.teacherCriteria[c.key]).toFixed(1)}`) : null)) : null,
    sub.teacherComment ? el("p", { class: "mb-0", style: "white-space:pre-wrap" }, sub.teacherComment) : null,
    sub.teacherMeme ? el("div", { class: "hw-meme" }, memeCard(sub.teacherMeme, "lg")) : null);
}

/* ----- Reading / Listening: phiếu trả lời, chấm tự động ----- */
/** học sinh đã nộp nhưng chưa được xem đáp án (chưa tới hạn và giáo viên không mở đáp án ngay sau khi nộp) */
const RETRY_TYPES = ["reading", "listening", "quiz", "bank", "speaking"];
/** được làm lần 2: giáo viên bật "Cho làm lần 2", mới nộp 1 lần, chưa chấm, còn hạn (hoặc cho nộp muộn) */
const canRetry = (a, sub, teacher = false) => !teacher && !!a.secondAttempt && RETRY_TYPES.includes(a.type) && !!sub
  && (sub.attempt || 1) < 2 && !sub.gradedAt && !sub.teacherScore && (a.dueAt > new Date() || a.allowLate);
// còn lượt làm lần 2 thì chưa cho xem đáp án (luật Firestore cũng chặn)
const keyHidden = (a, teacher, sub = null) => !teacher && ((!a.keyAfterSubmit && a.dueAt > new Date()) || canRetry(a, sub));

/** đã nộp lần 1, còn lượt làm lần 2: điểm lần 1 (nếu biết) + nút làm lại */
function retryCard(ctx, a, sub, start) {
  const btn = el("button", { class: "btn btn-primary btn-lg" }, icon("refresh"), L("Làm lần 2", "Start attempt 2"));
  const card = el("div", { class: "card stack hw-retry" },
    el("div", { class: "row", style: "gap:10px" }, icon("check"), el("h2", { class: "mb-0" }, L("Đã nộp lần 1", "Attempt 1 submitted"))),
    el("div", { class: "muted small" }, `${L("Nộp lúc", "Submitted")} ${fmtDateTime(sub.submittedAt)}`,
      sub.score ? `, ${L("điểm", "score")} ${sub.score.raw}/${sub.score.total}` : ""),
    el("p", { class: "mb-0" }, L("Giáo viên cho làm lại một lần nữa. Lần 2 bắt đầu với phiếu trống; điểm và đáp án hiện sau khi nộp lần 2. Giáo viên thấy cả hai lần.",
      "Your teacher allows one more attempt. Attempt 2 starts with a blank sheet; the score and answers appear after you submit it. Your teacher sees both attempts.")),
    a.dueAt > new Date() ? el("div", { class: "tiny muted" }, L(`Hạn làm lần 2: ${fmtDateTime(a.dueAt)}. Không làm thì bài lần 1 được giữ nguyên.`,
      `Attempt 2 is due ${fmtDateTime(a.dueAt)}. If you skip it, attempt 1 stands.`)) : null,
    el("div", {}, btn));
  btn.onclick = async () => {
    btn.disabled = true;
    const proctor = startProctor({ key: `hw-${a.id}-${ctx.user.uid}-2` });
    card.replaceWith(el("div", { class: "stack-lg" },
      el("div", { class: "row hw-proctor-bar" }, proctor.badge, el("span", { class: "tiny muted" }, L("Đang làm lần 2 — rời màn hình hoặc dán chữ đều được ghi lại.", "Attempt 2 in progress — leaving the screen or pasting is recorded."))),
      await start(proctor)));
  };
  return card;
}
const firstLine = (sub, first) => sub.firstAttempt ? el("div", { class: "small" },
  L(`Lần 1: ${first}, nộp ${fmtDateTime(sub.firstAttempt.submittedAt)}`, `Attempt 1: ${first}, ${fmtDateTime(sub.firstAttempt.submittedAt)}`)) : null;

/** prev: bài nộp lần 1 (đang làm lần 2) */
async function answerSheet(ctx, a, sub, teacher, proctor = null, prev = null) {
  const n = a.questionCount || 0;
  const card = el("div", { class: "card" });

  // đã nộp nhưng chưa tới hạn: chưa có điểm / đáp án (luật Firestore cũng chặn đọc đáp án tới hạn nộp)
  if (sub && keyHidden(a, teacher, sub)) {
    card.append(el("h2", {}, L("Đã nộp bài", "Submitted")),
      el("p", { class: "mb-0" }, L(`Nộp lúc ${fmtDateTime(sub.submittedAt)}. Điểm và đáp án hiện sau hạn nộp (${fmtDateTime(a.dueAt)}).`,
        `Submitted ${fmtDateTime(sub.submittedAt)}. Your score and the answers appear after the deadline (${fmtDateTime(a.dueAt)}).`)));
    return card;
  }
  if (sub) {
    // Đã nộp: được đọc đáp án để xem kết quả
    let key = [];
    try { key = await getKey(a.id); } catch { /* rules chưa cho đọc */ }
    const rows = [];
    let correct = 0;
    const firstScore = sub.firstAttempt ? `${key.filter((alts, i) => isCorrect(sub.firstAttempt.answers?.[i + 1] ?? "", alts)).length}/${n}` : "";
    for (let i = 1; i <= n; i++) {
      const given = sub.answers?.[i] ?? "";
      const ok = key[i - 1] ? isCorrect(given, key[i - 1]) : false;
      if (ok) correct++;
      rows.push(el("div", { class: "sheet-cell " + (ok ? "ok" : "bad") },
        el("span", { class: "qnum" }, i),
        el("span", { class: "strong" }, given || L("(trống)", "(blank)")),
        ok ? null : el("span", { class: "ans-key tiny" }, key[i - 1]?.join(" / ") || "")));
    }
    card.append(
      el("div", { class: "row wrap", style: "gap:14px;margin-bottom:14px" },
        el("div", { class: "band-ring sm", style: `--pct:${n ? (correct / n) * 100 : 0}%` }, el("div", { class: "val" }, `${correct}/${n}`)),
        el("div", {}, el("h2", { class: "mb-0" }, sub.attempt === 2 ? L("Kết quả lần 2", "Attempt 2 result") : L("Kết quả của bạn", "Your result")),
          el("div", { class: "muted small" }, `${L("Nộp lúc", "Submitted")} ${fmtDateTime(sub.submittedAt)}`), firstLine(sub, firstScore))),
      el("div", { class: "sheet-grid" }, rows));
    return card;
  }

  const answers = {};
  const dk = `hw-${a.id}${prev ? "-2" : ""}`;   // lần 2: nháp riêng, bắt đầu phiếu trống
  const saved = draft.load(ctx.user.uid, dk);
  if (saved?.data) Object.assign(answers, saved.data);
  const inputs = [];
  for (let i = 1; i <= n; i++) {
    const inp = el("input", {
      type: "text", id: `hw-q${i}`, value: answers[i] || "", autocomplete: "off", spellcheck: "false",
      oninput: (e) => { answers[i] = e.target.value; draft.save(ctx.user.uid, dk, answers); },
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); inputs[i]?.focus(); } },
    });
    inputs.push(inp);
  }
  const submitBtn = el("button", { class: "btn btn-primary btn-lg", disabled: teacher ? "" : null }, icon("check"), L("Nộp bài", "Submit answers"));
  submitBtn.onclick = async () => {
    const blank = inputs.filter((x) => !x.value.trim()).length;
    const ok = await confirmDialog({
      title: L("Nộp phiếu trả lời?", "Submit your answers?"),
      body: (blank ? L(`Còn <strong>${blank}</strong> câu bỏ trống. `, `<strong>${blank}</strong> answers are blank. `) : "") +
        (prev ? L("Đây là <strong>lần 2</strong>, lần cuối. Giáo viên thấy cả hai lần.", "This is <strong>attempt 2</strong>, your last. Your teacher sees both attempts.")
          : a.secondAttempt ? L("Nộp xong bạn còn được làm lại <strong>một lần</strong>.", "After submitting you get <strong>one more</strong> attempt.")
          : L("Bài Reading/Listening chỉ nộp được <strong>một lần</strong>.", "Reading/Listening homework can only be submitted <strong>once</strong>.")),
      okText: L("Nộp bài", "Submit"),
    });
    if (!ok) return;
    submitBtn.disabled = true;
    try {
      const clean = {};
      inputs.forEach((x, k) => { clean[k + 1] = x.value.trim(); });
      const rep = proctor?.report() || null;
      await submitHomework(a, ctx.user, { answers: clean, integrity: rep, startedAt: rep?.startedAt, durationSec: rep?.elapsedSec }, prev);
      proctor?.stop();
      clearOnce(`hw-${a.id}-`);
      draft.clear(ctx.user.uid, dk);
      toast(L("Đã nộp bài!", "Submitted!"), "ok");
      ctx.go(`homework/${a.id}`, { t: Date.now() });
    } catch (err) {
      submitBtn.disabled = false;
      toast(L("Không nộp được: ", "Couldn't submit: ") + err.message, "err", 6000);
    }
  };
  card.append(
    el("h2", {}, L("Phiếu trả lời", "Answer sheet")),
    el("p", { class: "muted small" }, L("Xem đề ở trên rồi điền đáp án. Nhấn Enter để sang câu tiếp theo. Bài được lưu nháp tự động.",
      "Read the test above and type your answers. Press Enter to jump to the next question. Your answers are saved as a draft.")),
    el("div", { class: "sheet-grid" }, inputs.map((inp, k) =>
      el("label", { class: "sheet-cell", for: inp.id }, el("span", { class: "qnum" }, k + 1), inp))),
    el("div", { class: "row", style: "margin-top:16px" }, submitBtn));
  return card;
}

/* ----- Bài kiểm tra từ file Word: làm trên web, phần trắc nghiệm / điền từ chấm tự động, câu viết giáo viên chấm ----- */
async function quizWorkArea(ctx, a, sub, teacher, proctor = null, prev = null) {
  const card = el("div", { class: "card stack" });
  if (!a.quiz?.items?.length) { card.append(el("div", { class: "notice notice-error" }, L("Bài này chưa có nội dung đề.", "This test has no content."))); return card; }
  const head = el("div", {}, el("h2", { class: "mb-0" }, a.quiz.title),
    ...(a.quiz.subtitle || []).map((x) => el("div", { class: "muted small" }, x)));
  if (sub && keyHidden(a, teacher, sub)) {
    card.append(head, el("div", { class: "notice notice-info" }, L(`Đã nộp lúc ${fmtDateTime(sub.submittedAt)}. Điểm, đáp án và giải thích hiện sau hạn nộp (${fmtDateTime(a.dueAt)}).`,
      `Submitted ${fmtDateTime(sub.submittedAt)}. Your score, the answers and explanations appear after the deadline (${fmtDateTime(a.dueAt)}).`)));
    return card;
  }
  if (sub) {
    let k = { answers: [], why: [], sample: [] };
    try { k = await getKeyFull(a.id); } catch { /* chưa được đọc đáp án */ }
    const g = gradeQuiz(a.quiz, k.answers, sub.answers || {}, isCorrect);
    const qs = quizQuestions(a.quiz);
    const res = { byN: new Map(g.details.map((d) => [d.n, d])), showKey: true,
      why: new Map(qs.map((q, i) => [q.n, k.why?.[i] || ""])), sample: new Map(qs.map((q, i) => [q.n, k.sample?.[i] || ""])) };
    card.append(
      el("div", { class: "row wrap", style: "gap:14px" },
        el("div", { class: "band-ring sm", style: `--pct:${g.auto ? (g.raw / g.auto) * 100 : 0}%` }, el("div", { class: "val" }, `${g.raw}/${g.auto}`)),
        el("div", {}, el("h2", { class: "mb-0" }, L("Kết quả phần chấm tự động", "Auto-marked result")),
          el("div", { class: "muted small" }, `${L("Nộp lúc", "Submitted")} ${fmtDateTime(sub.submittedAt)}`),
          firstLine(sub, sub.firstAttempt ? `${gradeQuiz(a.quiz, k.answers, sub.firstAttempt.answers || {}, isCorrect).raw}/${g.auto}` : ""),
          g.free ? el("div", { class: "small" }, sub.teacherScore ? L(`Điểm giáo viên: ${sub.teacherScore}`, `Teacher's mark: ${sub.teacherScore}`)
            : L(`${g.free} câu viết đang chờ giáo viên chấm.`, `${g.free} written answers are waiting for your teacher.`)) : null)),
      head, quizView(a.quiz, { ...(sub.answers || {}) }, null, res));
    return card;
  }
  const answers = {};
  const dk = `hw-${a.id}${prev ? "-2" : ""}`;
  const saved = draft.load(ctx.user.uid, dk);
  if (saved?.data) Object.assign(answers, saved.data);
  const qs = quizQuestions(a.quiz);
  const counter = el("span", { class: "chip" });
  const paint = () => { counter.textContent = L(`Đã làm ${qs.filter((q) => String(answers[q.n] ?? "").trim()).length}/${qs.length} câu`, `${qs.filter((q) => String(answers[q.n] ?? "").trim()).length}/${qs.length} answered`); };
  paint();
  const view = quizView(a.quiz, answers, () => { paint(); if (!teacher) draft.save(ctx.user.uid, dk, answers); });
  const submitBtn = el("button", { class: "btn btn-primary btn-lg", disabled: teacher ? "" : null }, icon("check"), L("Nộp bài", "Submit"));
  submitBtn.onclick = async () => {
    const blank = qs.filter((q) => !String(answers[q.n] ?? "").trim()).length;
    const ok = await confirmDialog({
      title: L("Nộp bài?", "Submit your test?"),
      body: (blank ? L(`Còn <strong>${blank}</strong> câu bỏ trống. `, `<strong>${blank}</strong> answers are blank. `) : "") +
        (prev ? L("Đây là <strong>lần 2</strong>, lần cuối. Giáo viên thấy cả hai lần.", "This is <strong>attempt 2</strong>, your last. Your teacher sees both attempts.")
          : a.secondAttempt ? L("Nộp xong bạn còn được làm lại <strong>một lần</strong>.", "After submitting you get <strong>one more</strong> attempt.")
          : L("Bài chỉ nộp được <strong>một lần</strong>.", "You can only submit <strong>once</strong>.")),
      okText: L("Nộp bài", "Submit"),
    });
    if (!ok) return;
    submitBtn.disabled = true;
    try {
      const clean = {};
      qs.forEach((q) => { clean[q.n] = String(answers[q.n] ?? "").trim(); });
      const rep = proctor?.report() || null;
      await submitHomework(a, ctx.user, { answers: clean, integrity: rep, startedAt: rep?.startedAt, durationSec: rep?.elapsedSec }, prev);
      proctor?.stop();
      clearOnce(`hw-${a.id}-`);
      draft.clear(ctx.user.uid, dk);
      toast(L("Đã nộp bài!", "Submitted!"), "ok");
      ctx.go(`homework/${a.id}`, { t: Date.now() });
    } catch (err) {
      submitBtn.disabled = false;
      toast(L("Không nộp được: ", "Couldn't submit: ") + err.message, "err", 6000);
    }
  };
  card.append(el("div", { class: "row wrap", style: "gap:10px" }, el("div", { style: "flex:1" }, head), counter),
    el("p", { class: "muted small mb-0" }, L("Bài được lưu nháp tự động trên máy này.", "Your answers are saved as a draft on this device.")),
    view, el("div", { class: "row" }, submitBtn));
  return card;
}

/* ----- Ngân hàng đề: làm trên giao diện luyện đề, chấm tự động ----- */
async function bankWorkArea(ctx, a, sub, teacher) {
  const found = await findBankItem(a.bank);
  const card = el("div", { class: "card stack" });
  if (!found) {
    card.append(el("div", { class: "notice notice-error" }, L("Không tìm thấy bài này trong ngân hàng đề (có thể đã bị xoá).", "This test is no longer in the question bank.")));
    return card;
  }
  const route = `bank/${a.bank.kind}/${a.bank.id}`;
  card.append(el("div", { class: "row wrap", style: "gap:10px" },
    el("div", { style: "flex:1;min-width:220px" },
      el("div", { class: "eyebrow" }, L("Bài trong ngân hàng đề", "From the question bank")),
      el("h2", { class: "mb-0" }, found.title),
      el("div", { class: "muted small" }, L(`${found.count} câu, chấm tự động`, `${found.count} questions, marked automatically`)))));
  if (sub?.score && canRetry(a, sub, teacher)) {
    card.append(el("div", { class: "row wrap", style: "gap:14px" },
      el("div", { class: "band-ring sm", style: `--pct:${sub.score.total ? (sub.score.raw / sub.score.total) * 100 : 0}%` }, el("div", { class: "val" }, `${sub.score.raw}/${sub.score.total}`)),
      el("div", {}, el("h3", { class: "mb-0" }, L("Đã nộp lần 1", "Attempt 1 submitted")),
        el("div", { class: "muted small" }, `${L("Nộp lúc", "Submitted")} ${fmtDateTime(sub.submittedAt)}`))),
      el("p", { class: "mb-0 small" }, L("Giáo viên cho làm lại một lần nữa. Đáp án hiện sau khi nộp lần 2; giáo viên thấy cả hai lần.",
        "Your teacher allows one more attempt. Answers appear after attempt 2; your teacher sees both.")),
      el("div", {}, el("button", { class: "btn btn-primary btn-lg", onclick: () => ctx.go(`${route}/hw/${a.id}`) }, icon("refresh"), L("Làm lần 2", "Start attempt 2"))));
    return card;
  }
  if (sub?.score) {
    const { raw, total } = sub.score;
    const hide = keyHidden(a, teacher, sub);   // chưa tới hạn: thấy điểm, chưa thấy đáp án
    card.append(
      el("div", { class: "row wrap", style: "gap:14px" },
        el("div", { class: "band-ring sm", style: `--pct:${total ? (raw / total) * 100 : 0}%` }, el("div", { class: "val" }, `${raw}/${total}`)),
        el("div", {}, el("h3", { class: "mb-0" }, sub.attempt === 2 ? L("Kết quả lần 2", "Attempt 2 result") : L("Kết quả của bạn", "Your result")),
          el("div", { class: "muted small" }, `${L("Nộp lúc", "Submitted")} ${fmtDateTime(sub.submittedAt)}`),
          firstLine(sub, sub.firstAttempt?.score ? `${sub.firstAttempt.score.raw}/${sub.firstAttempt.score.total}` : ""))),
      hide ? el("div", { class: "notice notice-info small" }, L(`Đáp án, phần xem lại và luyện lại mở sau hạn nộp (${fmtDateTime(a.dueAt)}).`,
        `Answers, review and practice open after the deadline (${fmtDateTime(a.dueAt)}).`)) : null,
      !hide && sub.details ? el("div", { class: "sheet-grid" }, sub.details.map((d) =>
        el("div", { class: "sheet-cell " + (d.ok ? "ok" : "bad") }, el("span", { class: "qnum" }, d.n),
          el("span", { class: "strong" }, d.given || L("(trống)", "(blank)")), d.ok ? null : el("span", { class: "ans-key tiny" }, d.key)))) : null,
      hide ? null : el("div", { class: "row wrap", style: "gap:8px" },
        sub.details ? el("button", { class: "btn btn-primary", onclick: () => ctx.go(`${route}/review`, { submission: sub }) }, icon("cards"), L("Xem lại & giải thích", "Review & explanations")) : null,
        el("button", { class: "btn", onclick: () => ctx.go(route) }, icon("refresh"), L("Luyện lại (không tính điểm)", "Practise again (not marked)"))));
    return card;
  }
  card.append(
    el("p", { class: "muted small mb-0" }, teacher
      ? L("Học sinh bấm “Làm bài” để làm trên giao diện luyện đề; nộp xong bài được chấm và hiện ở trang Chấm bài.",
          "Students press “Start” to do it in the practice view; it's marked on submit and appears on the Review page.")
      : L("Đề và phiếu trả lời mở trong giao diện luyện đề, có đồng hồ. Nộp xong máy chấm ngay và giáo viên thấy kết quả. Chỉ nộp một lần.",
          "The paper and answer sheet open in the practice view with a timer. It's marked as soon as you submit and your teacher sees the result. One attempt only.")),
    el("div", {}, el("button", { class: "btn btn-primary btn-lg", onclick: () => ctx.go(teacher ? route : `${route}/hw/${a.id}`) },
      icon("check"), teacher ? L("Xem bài (như học sinh)", "Open (as a student sees it)") : L("Làm bài", "Start"))));
  return card;
}

/* ----- Writing / Nộp file ----- */
function workArea(ctx, a, sub, teacher, proctor = null) {
  const card = el("div", { class: "card stack" });
  let files = [...(sub?.files || [])];
  const pending = []; // { file, name, preview }
  const graded = !!(sub?.gradedAt || sub?.teacherScore);
  // mỗi bài một lần nộp, trừ khi giáo viên bật "cho nộp lại trước hạn"
  const locked = teacher || graded || (!!sub && !a.allowResubmit);

  let textArea = null, counter = null;
  if (a.type === "writing") {
    textArea = el("textarea", { id: "hw-text", class: "essay", placeholder: L("Viết bài của bạn ở đây…", "Write your answer here…"), spellcheck: "false", disabled: locked ? "" : null });
    const saved = draft.load(ctx.user.uid, `hw-${a.id}`);
    textArea.value = sub?.text ?? saved?.data?.text ?? "";
    counter = el("span", { class: "chip" });
    const upd = () => { counter.textContent = L(`${countWords(textArea.value)} từ`, `${countWords(textArea.value)} words`); };
    textArea.oninput = () => { upd(); draft.save(ctx.user.uid, `hw-${a.id}`, { text: textArea.value }); };
    upd();
    proctor?.guardText(textArea);   // không cho dán bài viết sẵn
  }

  const note = el("textarea", { id: "hw-note", placeholder: L("Lời nhắn cho giáo viên (không bắt buộc)", "Note to your teacher (optional)"), style: "width:100%;min-height:70px", disabled: locked ? "" : null });
  note.value = sub?.note || "";

  const listBox = el("div", { class: "hw-attach" });
  const paintFiles = () => {
    listBox.innerHTML = "";
    const row = (label, meta, onRemove, extra) => el("div", { class: "hw-attach-row" }, icon("file"), el("span", { class: "strong" }, label),
      el("span", { class: "tiny muted" }, meta), extra, el("div", { class: "spacer" }),
      locked ? null : el("button", { class: "icon-btn", title: L("Bỏ file", "Remove"), onclick: onRemove }, icon("x")));
    files.forEach((f, i) => listBox.append(row(f.name, `${fmtSize(f.size || 0)}, ${L("đã tải lên", "uploaded")}`, () => { files.splice(i, 1); paintFiles(); },
      f.contentType?.startsWith("audio/") ? el("audio", { controls: "", src: f.url, preload: "metadata" }) : null)));
    pending.forEach((p, i) => listBox.append(row(p.name, `${fmtSize(p.file.size)}, ${L("chưa tải lên", "not uploaded yet")}`, () => { pending.splice(i, 1); paintFiles(); },
      p.preview ? el("audio", { controls: "", src: p.preview }) : null)));
    if (!files.length && !pending.length) listBox.append(el("div", { class: "muted small" }, L("Chưa có file nào.", "No files attached.")));
  };
  paintFiles();

  const picker = el("input", { type: "file", multiple: "", id: "hw-files", class: "hidden",
    accept: "image/*,audio/*,video/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt" });
  picker.onchange = () => { for (const f of picker.files) pending.push({ file: f, name: f.name }); picker.value = ""; paintFiles(); };

  const recorder = audioRecorder((blob, secs) => {
    const ext = blob.type.includes("ogg") ? "ogg" : blob.type.includes("mp4") ? "m4a" : "webm";
    const name = `recording-${pending.length + files.length + 1}-${secs}s.${ext}`;
    pending.push({ file: new File([blob], name, { type: blob.type || "audio/webm" }), name, preview: URL.createObjectURL(blob) });
    paintFiles();
  });
  recorder.button.addEventListener("click", () => proctor?.allowBlur(20000), true);   // hộp xin quyền micro

  const progress = el("div", { class: "progress hidden" }, el("span", { style: "width:0%" }));
  const status = el("div", { class: "small muted", "aria-live": "polite" });
  const submitBtn = el("button", { class: "btn btn-primary btn-lg", disabled: locked ? "" : null },
    icon("check"), sub ? L("Nộp lại", "Resubmit") : L("Nộp bài", "Submit"));

  submitBtn.onclick = async () => {
    const text = textArea?.value.trim() ?? null;
    if (a.type === "writing" && !text && !files.length && !pending.length) { toast(L("Bạn chưa viết gì.", "You haven't written anything yet."), "err"); return; }
    if (a.type === "upload" && !files.length && !pending.length) { toast(L("Hãy thêm ít nhất một file hoặc ghi âm.", "Add at least one file or recording."), "err"); return; }
    submitBtn.disabled = true;
    progress.classList.remove("hidden");
    try {
      const total = pending.reduce((s, p) => s + p.file.size, 0) || 1;
      let done = 0;
      while (pending.length) {
        const p = pending[0];
        status.textContent = L(`Đang tải lên ${p.name}…`, `Uploading ${p.name}…`);
        const meta = await uploadFile({ aid: a.id, uid: ctx.user.uid, kind: "submissions", file: p.file, name: p.name,
          onProgress: (f) => { progress.firstChild.style.width = `${Math.round(((done + f * p.file.size) / total) * 100)}%`; } });
        done += p.file.size;
        files.push(meta);
        pending.shift();
        paintFiles();
      }
      status.textContent = L("Đang lưu bài nộp…", "Saving your submission…");
      const rep = proctor?.report() || null;
      await submitHomework(a, ctx.user, { text, files, note: note.value.trim(),
        integrity: rep || sub?.integrity, startedAt: rep?.startedAt || sub?.startedAt, durationSec: rep?.elapsedSec ?? sub?.durationSec });
      proctor?.stop();
      draft.clear(ctx.user.uid, `hw-${a.id}`);
      toast(sub ? L("Đã nộp lại!", "Resubmitted!") : L("Đã nộp bài!", "Submitted!"), "ok");
      ctx.go(`homework/${a.id}`, { t: Date.now() });
    } catch (err) {
      submitBtn.disabled = false;
      status.textContent = "";
      progress.classList.add("hidden");
      toast(uploadErrorText(err), "err", 7000);
    }
  };

  card.append(el("h2", { class: "mb-0" }, a.type === "writing" ? L("Bài làm của bạn", "Your writing") : L("Nộp bài", "Your submission")));
  if (sub) {
    card.append(el("div", { class: "notice notice-info small" },
      `${L("Đã nộp lúc", "Submitted")} ${fmtDateTime(sub.submittedAt)}. ` +
      (graded ? L("Giáo viên đã chấm nên không nộp lại được.", "It has been marked, so it can't be changed.")
        : a.allowResubmit ? L("Bạn vẫn có thể sửa và nộp lại trước hạn.", "You can still edit and resubmit before the deadline.")
        : L("Bài này chỉ nộp một lần.", "This assignment allows one submission only."))));
  }
  if (textArea) card.append(el("div", { class: "row", style: "justify-content:flex-end" }, counter), textArea);
  card.append(
    el("div", { class: "stack-sm" },
      el("div", { class: "row wrap", style: "gap:8px" },
        el("strong", { style: "flex:1" }, a.type === "writing" ? L("File đính kèm (không bắt buộc)", "Attachments (optional)") : L("File & ghi âm", "Files & recordings")),
        locked ? null : el("button", { class: "btn btn-sm", onclick: () => { proctor?.allowBlur(); picker.click(); } }, icon("upload"), L("Chọn file", "Choose files")),
        locked ? null : recorder.button),
      locked ? null : recorder.panel,
      listBox, picker,
      el("div", { class: "tiny muted" }, L("Ảnh, PDF, Word, PowerPoint, audio, video — tối đa 50 MB mỗi file.", "Images, PDF, Word, PowerPoint, audio or video — up to 50 MB each."))),
    note, progress, status,
    el("div", { class: "row" }, submitBtn));
  return card;
}

/** Nút ghi âm dùng MediaRecorder. onDone(blob, seconds) */
function audioRecorder(onDone) {
  let rec = null, stream = null, chunks = [], t0 = 0, iv = null;
  const clock = el("span", { class: "rec-clock" }, "00:00");
  const panel = el("div", { class: "rec-panel hidden" }, el("span", { class: "rec-dot" }), el("span", { class: "strong" }, L("Đang ghi âm", "Recording")), clock);
  const button = el("button", { class: "btn btn-sm" }, icon("mic"), L("Ghi âm", "Record audio"));
  const stop = () => { if (rec && rec.state !== "inactive") rec.stop(); };
  button.onclick = async () => {
    if (rec && rec.state === "recording") { stop(); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      toast(L("Không truy cập được micro. Hãy cho phép micro trong trình duyệt.", "Can't use the microphone. Allow microphone access in your browser."), "err", 6000);
      return;
    }
    chunks = [];
    rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      clearInterval(iv);
      stream.getTracks().forEach((t) => t.stop());
      panel.classList.add("hidden");
      button.innerHTML = "";
      button.append(icon("mic"), L("Ghi âm", "Record audio"));
      button.classList.remove("btn-danger");
      const secs = Math.round((Date.now() - t0) / 1000);
      if (chunks.length) onDone(new Blob(chunks, { type: rec.mimeType || "audio/webm" }), secs);
    };
    rec.start();
    t0 = Date.now();
    panel.classList.remove("hidden");
    button.innerHTML = "";
    button.append(icon("x"), L("Dừng ghi", "Stop"));
    button.classList.add("btn-danger");
    iv = setInterval(() => {
      const s = Math.round((Date.now() - t0) / 1000);
      clock.textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
      if (s >= 600) stop(); // tối đa 10 phút mỗi lần ghi
    }, 250);
  };
  return { button, panel };
}

/* ======================= GIÁO VIÊN: danh sách ======================= */
function renderTeacherHomework(ctx) {
  const wrap = el("div", { class: "stack-lg" });
  wrap.append(el("section", { class: "games-hero" },
    el("div", { style: "flex:1;min-width:240px" },
      el("div", { class: "eyebrow" }, L("Giáo viên", "Teacher")),
      el("h1", {}, L("Giao bài tập", "Homework")),
      el("p", { class: "lead" }, aiAvailable()
        ? L("Tạo bài Reading/Listening có đáp án chấm tự động, Writing, Speaking ghi âm có AI phân tích, bài lấy từ Ngân hàng đề, hoặc bài nộp file — kèm hạn nộp.",
          "Set auto-marked Reading/Listening, Writing, recorded Speaking with AI analysis, or file-upload homework — each with a deadline.")
        : L("Tạo bài Reading/Listening có đáp án chấm tự động, Writing, Speaking ghi âm trên web, bài lấy từ Ngân hàng đề (passage Reading, đề hoặc section Listening), hoặc bài nộp file — kèm hạn nộp.",
          "Set auto-marked Reading/Listening, Writing, recorded Speaking, a test from the Question bank (Reading passage, Listening test or section), or file-upload homework — each with a deadline.")),
      el("button", { class: "btn btn-primary btn-lg", onclick: () => ctx.go("homework/new") }, icon("upload"), L("Tạo bài tập mới", "New assignment"))),
    el("div", { class: "games-hero-cat" }, createCat({ size: 120, mood: "think", bubbleSide: "left", say: L("Hôm nay giao bài gì đây?", "What's today's homework?") }))));
  const body = loading();
  wrap.append(body);

  Promise.all([listAssignments({ admin: true }), countSubmissions(), listAllClasses(), countMembers()]).then(([list, counts, classes, sizes]) => {
    if (!classes.length) {
      body.replaceWith(el("div", { class: "notice notice-info row wrap", style: "gap:10px" },
        el("span", { style: "flex:1" }, L("Bài tập giờ được giao theo lớp. Hãy tạo lớp trước, rồi gửi mã lớp cho học sinh.",
          "Homework is now set per class. Create a class first, then share its code with students.")),
        el("button", { class: "btn btn-primary btn-sm", onclick: () => ctx.go("classes") }, icon("users"), L("Đến Lớp học", "Go to Classes"))));
      return;
    }
    const names = new Map(classes.map((c) => [c.id, c.name]));
    let pick = "all";
    const out = el("div");
    const filters = el("div", { class: "tabs" });
    const paint = () => {
      filters.innerHTML = "";
      const opts = [["all", L("Tất cả lớp", "All classes")], ...classes.filter((c) => !c.archived).map((c) => [c.id, c.name])];
      if (list.some((a) => !a.classId)) opts.push(["none", L("Chưa có lớp", "No class")]);
      for (const [v, t] of opts) filters.append(el("button", { class: "chip-btn" + (pick === v ? " on" : ""), onclick: () => { pick = v; paint(); } }, t));
      const shown = list.filter((a) => pick === "all" || (pick === "none" ? !a.classId : a.classId === pick));
      out.replaceChildren(shown.length ? teacherTable(ctx, shown, counts, (a) => sizes.get(a.classId) || 0, pick === "all" ? names : null)
        : el("div", { class: "card muted" }, L("Chưa có bài tập nào. Bấm “Tạo bài tập mới” để bắt đầu.", "No assignments yet. Tap “New assignment” to start.")));
    };
    paint();
    body.replaceWith(el("div", { class: "stack" }, filters, out));
  }).catch((err) => body.replaceWith(el("div", { class: "notice notice-error" }, err.message)));

  return wrap;
}

/** Bảng bài tập cho giáo viên. sizeOf(a): sĩ số lớp của bài · names: Map id lớp -> tên (null thì ẩn cột Lớp) */
/** Hỏi rồi xoá bài tập; có ô chọn xoá luôn bài học sinh đã nộp. Trả true nếu đã xoá */
async function confirmDeleteAssignment(a, submitted = 0) {
  const ok = await confirmDialog({ title: L("Xoá bài tập?", "Delete this assignment?"),
    body: L(`<p>Bài tập “${escapeHtml(a.title || "")}” và đáp án sẽ bị xoá, học sinh không còn thấy bài này.</p>`, `<p>“${escapeHtml(a.title || "")}” and its key will be deleted; students will no longer see it.</p>`) +
      (submitted ? `<label class="check"><input type="checkbox" id="hw-del-subs"> ${L(`Xoá luôn ${submitted} bài học sinh đã nộp (không khôi phục được)`, `Also delete ${submitted} student submissions (cannot be undone)`)}</label>` : ""),
    okText: L("Xoá", "Delete"), danger: true });
  if (!ok) return false;
  // hộp thoại đã đóng: đọc ô chọn trước khi nó bị gỡ khỏi trang
  const withSubmissions = !!lastDelChoice;
  try { await deleteAssignment(a.id, { withSubmissions }); toast(L("Đã xoá bài tập", "Assignment deleted"), "ok"); return true; }
  catch (err) { toast(err.message || String(err), "err"); return false; }
}
let lastDelChoice = false;
document.addEventListener("change", (e) => { if (e.target?.id === "hw-del-subs") lastDelChoice = e.target.checked; });

export function teacherTable(ctx, list, counts, sizeOf, names = null) {
  const table = el("table");
  table.append(el("thead", {}, el("tr", {},
    el("th", {}, L("Bài tập", "Assignment")), names ? el("th", {}, L("Lớp", "Class")) : null,
    el("th", {}, L("Loại", "Type")), el("th", {}, L("Hạn nộp", "Due")),
    el("th", {}, L("Đã nộp", "Submitted")), el("th", {}, L("Đã chấm", "Marked")), el("th", {}, ""))));
  const tbody = el("tbody");
  for (const a of list) {
    const n = counts.get(a.id) || 0;
    const size = sizeOf(a);
    tbody.append(el("tr", {},
      el("td", {}, el("div", { class: "strong" }, a.title),
        a.published ? null : el("span", { class: "chip chip-warn tiny" }, L("Bản nháp — học sinh chưa thấy", "Draft — hidden from students"))),
      names ? el("td", { class: "small" }, names.get(a.classId) || el("span", { class: "chip chip-warn tiny" }, L("Chưa có lớp", "No class"))) : null,
      el("td", {}, typeTag(a.type)),
      el("td", { class: dueInfo(a).state === "overdue" ? "dim" : "" }, fmtDateTime(a.dueAt).replace(/:\d\d$/, "")),
      el("td", {}, `${n}${size ? ` / ${size}` : ""}`),
      el("td", {}, markedCell(a, n, counts.graded?.get(a.id) || 0)),
      el("td", { class: "nowrap" },
        el("button", { class: "btn btn-sm btn-primary", onclick: () => ctx.go(`homework/review/${a.id}`) }, L("Chấm bài", "Review")),
        " ",
        el("button", { class: "btn btn-sm", onclick: () => ctx.go(`homework/edit/${a.id}`) }, L("Sửa", "Edit")),
        " ",
        el("button", { class: "btn btn-sm btn-ghost", title: L("Xem như học sinh", "Preview as student"), onclick: () => ctx.go(`homework/${a.id}`) }, icon("eye")),
        el("button", { class: "btn btn-sm btn-ghost hw-del", title: L("Xoá bài tập", "Delete assignment"), "aria-label": L("Xoá bài tập", "Delete assignment"),
          onclick: async (e) => { lastDelChoice = false; if (await confirmDeleteAssignment(a, n)) e.target.closest("tr")?.remove(); } }, icon("trash")))));
  }
  table.append(tbody);
  return el("div", { class: "card card-flush" }, el("div", { class: "table-wrap", style: "border:0" }, table));
}

/**
 * Ô "Đã chấm": Reading / Listening / Ngân hàng đề chấm tự động; Writing / Speaking / nộp file
 * cho biết còn bao nhiêu bài chờ giáo viên chấm.
 */
function markedCell(a, submitted, graded) {
  if (["reading", "listening", "bank"].includes(a.type)) {
    return el("span", { class: "chip", title: L("Chấm tự động khi học sinh nộp", "Marked automatically on submission") }, icon("bolt"), L("Tự động", "Auto"));
  }
  if (!submitted) return el("span", { class: "dim" }, "—");
  if (graded >= submitted) return el("span", { class: "chip chip-ok" }, icon("check"), L(`Xong ${graded}/${submitted}`, `Done ${graded}/${submitted}`));
  const left = submitted - graded;
  return el("span", { class: "chip chip-warn", title: L(`Đã chấm ${graded}/${submitted}`, `${graded}/${submitted} marked`) },
    icon("clock"), L(`Còn ${left} chưa chấm`, `${left} to mark`));
}

/* ======================= GIÁO VIÊN: tạo / sửa ======================= */
export function renderHomeworkForm(ctx, id) {
  const wrap = el("div", { class: "stack-lg hw-form" });
  wrap.append(el("button", { class: "btn btn-ghost btn-sm back", onclick: () => ctx.go("homework") }, icon("back"), "Homework"));
  if (!isAdmin(ctx.user)) { wrap.append(el("div", { class: "notice notice-error" }, L("Chỉ giáo viên mới tạo được bài tập.", "Only teachers can create assignments."))); return wrap; }
  const body = loading();
  wrap.append(body);

  (async () => {
    const a = id ? await getAssignment(id) : null;
    const keyFull = id ? await getKeyFull(id) : { answers: [], why: [], sample: [] };
    const key = keyFull.answers;
    const classes = (await listAllClasses()).filter((c) => !c.archived || c.id === a?.classId);
    const classField = classPicker(classes, a, ctx.data?.classId);
    const materials = [...(a?.materials || [])];
    const pending = [];
    const links = [...(a?.links || [])];
    const defDue = a?.dueAt || (() => { const d = new Date(Date.now() + 7 * 24 * HOUR); d.setHours(23, 59, 0, 0); return d; })();

    const title = el("input", { type: "text", id: "hw-title", value: a?.title || "", placeholder: L("Ví dụ: Reading — Cambridge 18 Test 1", "e.g. Reading — Cambridge 18 Test 1"), style: "width:100%" });
    const type = el("select", { id: "hw-type-sel", class: "pick" },
      Object.entries(TYPES).map(([k, t]) => el("option", { value: k, selected: (a?.type || "reading") === k ? "" : null }, t.label)));
    const due = el("input", { type: "datetime-local", id: "hw-due", value: toLocalInput(defDue) });
    const allowLate = el("input", { type: "checkbox", id: "hw-late", checked: a ? (a.allowLate ? "" : null) : "" });
    // mặc định mỗi bài một lần nộp; Writing / Speaking / nộp file có thể cho nộp lại trước hạn
    const allowResubmit = el("input", { type: "checkbox", id: "hw-resubmit", checked: a?.allowResubmit ? "" : null });
    // bài chấm tự động: cho làm lần 2 (second attempt), giáo viên thấy cả hai lần
    const secondAttempt = el("input", { type: "checkbox", id: "hw-second", checked: a?.secondAttempt ? "" : null });
    // đáp án + giải thích: mặc định mở sau hạn nộp; hoặc mở ngay khi học sinh nộp xong
    const keyWhen = el("select", { id: "hw-keywhen", class: "pick" },
      el("option", { value: "due", selected: a?.keyAfterSubmit ? null : "" }, L("Sau hạn nộp", "After the deadline")),
      el("option", { value: "submit", selected: a?.keyAfterSubmit ? "" : null }, L("Ngay sau khi học sinh nộp bài", "As soon as the student submits")));
    const keyWhenField = el("div", { class: "row wrap", style: "gap:8px;align-items:center" },
      el("label", { class: "field-label mb-0", for: "hw-keywhen" }, L("Học sinh xem đáp án & giải thích:", "Students see answers and explanations:")), keyWhen);
    const published = el("input", { type: "checkbox", id: "hw-pub", checked: a ? (a.published ? "" : null) : "" });
    const instructions = el("textarea", { id: "hw-instr", style: "width:100%;min-height:110px",
      placeholder: L("Hướng dẫn cho học sinh. Với Writing, dán đề bài vào đây.", "Instructions for students. For Writing, paste the task prompt here.") });
    instructions.value = a?.instructions || "";
    const keyBox = el("textarea", { id: "hw-key", class: "mono", style: "width:100%;min-height:220px",
      placeholder: "1. TRUE\n2. B\n3. hartley / the hartley\n4. 8.30\n…" });
    // bài từ file Word: đề + giải thích lấy từ file; ô đáp án ghi số câu thật, câu viết tự do là "*"
    const qz = { quiz: a?.quiz || null, extra: { why: keyFull.why || [], sample: keyFull.sample || [] } };
    const quizKeyText = (answers) => quizQuestions(qz.quiz).map((q, i) => `${q.n}. ${(answers[i] || []).join(" / ")}`).join("\n");
    keyBox.value = a?.type === "quiz" && qz.quiz ? quizKeyText(key) : keyToText(key);
    const keyCount = el("span", { class: "chip" });
    const updCount = () => { keyCount.textContent = L(`${parseKey(keyBox.value).length} câu`, `${parseKey(keyBox.value).length} questions`); };
    keyBox.oninput = updCount; updCount();
    const keyField = el("div", { class: "stack-sm" },
      el("div", { class: "row" }, el("label", { class: "field-label mb-0", for: "hw-key", style: "flex:1" }, L("Đáp án", "Answer key")), keyCount),
      keyBox,
      el("div", { class: "tiny muted" }, L("Mỗi dòng một câu, theo thứ tự. Nhiều đáp án đúng thì ngăn bằng dấu /. Không phân biệt hoa thường. Học sinh chỉ thấy đáp án sau khi nộp.",
        "One answer per line, in order. Separate accepted alternatives with /. Not case-sensitive. Students only see the key after submitting.")));
    const quizStatus = el("div", { class: "small" });
    const paintQuiz = () => {
      if (!qz.quiz) { quizStatus.replaceChildren(el("span", { class: "muted" }, L("Chưa có file đề.", "No test file yet."))); return; }
      const qs = quizQuestions(qz.quiz);
      const kinds = {};
      qs.forEach((q) => { kinds[q.kind] = (kinds[q.kind] || 0) + 1; });
      const NAME = { mcq: L("trắc nghiệm", "multiple choice"), choice: "True/False/NG", bank: L("chọn từ", "word list"), text: L("điền", "fill-in"), free: L("viết (GV chấm)", "written (teacher-marked)") };
      const missing = parseKey(keyBox.value).filter((alts) => !alts.length).length;
      quizStatus.replaceChildren(
        el("div", {}, el("strong", {}, qz.quiz.title), ", ", L(`${qs.length} câu`, `${qs.length} questions`), " (",
          Object.entries(kinds).map(([k, v]) => `${v} ${NAME[k] || k}`).join(", "), ")"),
        el("div", { class: "tiny muted" }, L("Kiểm tra lại ô Đáp án bên dưới trước khi lưu. Dòng có * là câu viết, giáo viên chấm tay. Bấm Xem trước để xem bài như học sinh.",
          "Check the answer key below before saving. Lines marked * are written answers you mark yourself.")),
        missing ? el("div", { class: "notice notice-error small" }, L(`${missing} câu chưa có đáp án.`, `${missing} questions have no answer.`)) : "");
    };
    const readDoc = (kind) => {
      const inp = el("input", { type: "file", accept: ".docx", class: "hidden" });
      inp.onchange = async () => {
        const f = inp.files[0]; inp.value = "";
        if (!f) return;
        try {
          const lines = await docxLines(f);
          if (kind === "test") {
            const qzNew = parseQuiz(lines);
            if (!quizQuestions(qzNew).length) throw new Error(L("Không tìm thấy câu hỏi đánh số (1. 2. 3. …) trong file.", "No numbered questions found in this file."));
            qz.quiz = qzNew;
            qz.extra = { why: [], sample: [] };
            // file đề có kèm đáp án ở cuối (ANSWER KEY) thì đọc luôn
            const ki = lines.findIndex((l) => /ANSWER KEY|ĐÁP ÁN/i.test(l));
            const k = parseKeyDoc(ki >= 0 ? lines.slice(ki) : [], qz.quiz);
            keyBox.value = quizKeyText(k.answers); qz.extra = { why: k.why, sample: k.sample };
            if (!title.value.trim()) title.value = qz.quiz.title;
            toast(L(`Đã đọc ${quizQuestions(qz.quiz).length} câu hỏi`, `Read ${quizQuestions(qz.quiz).length} questions`), "ok");
          } else {
            if (!qz.quiz) throw new Error(L("Hãy chọn file đề trước.", "Choose the test file first."));
            const k = parseKeyDoc(lines, qz.quiz);
            if (!k.found) throw new Error(L("Không đọc được đáp án: file cần có bảng hoặc dòng dạng “1 | đáp án | giải thích”.", "No answers found: use a table or lines like “1 | answer | explanation”."));
            keyBox.value = quizKeyText(k.answers); qz.extra = { why: k.why, sample: k.sample };
            toast(L(`Đã đọc đáp án ${k.found}/${k.total} câu`, `Read answers for ${k.found}/${k.total} questions`), k.found === k.total ? "ok" : "err");
          }
          updCount(); paintQuiz();
        } catch (err) { toast(err.message, "err", 7000); }
      };
      return inp;
    };
    const testPick = readDoc("test"), keyPick = readDoc("key");
    const previewBox = el("div", { class: "hidden" });
    const quizField = el("div", { class: "stack-sm hw-quizfield" },
      el("strong", {}, L("Đề và đáp án từ file Word", "Test and answers from Word files")),
      el("div", { class: "tiny muted" }, L("File đề: đánh số câu 1. 2. 3., chia PART, phương án A. B. C. D., chỗ trống ____. File đáp án: bảng Câu | Đáp án | Giải thích. Web tự dựng bài làm, chấm tự động phần trắc nghiệm / điền; câu viết giáo viên chấm.",
        "Test file: numbered questions, PART headings, A–D options, ____ gaps. Key file: a table Question | Answer | Explanation.")),
      el("div", { class: "row wrap", style: "gap:8px" },
        el("button", { class: "btn btn-sm", onclick: () => testPick.click() }, icon("upload"), L("Chọn file đề (.docx)", "Choose test file (.docx)")),
        el("button", { class: "btn btn-sm", onclick: () => keyPick.click() }, icon("upload"), L("Chọn file đáp án (.docx)", "Choose answer file (.docx)")),
        el("button", { class: "btn btn-sm btn-ghost", onclick: () => {
          if (!qz.quiz) return;
          const open = previewBox.classList.toggle("hidden") === false;
          previewBox.replaceChildren(...(open ? [quizView(qz.quiz, {}, null)] : []));
        } }, icon("search"), L("Xem trước", "Preview"))),
      testPick, keyPick, quizStatus, previewBox);
    keyBox.addEventListener("input", paintQuiz);
    paintQuiz();
    const speakingField = speakingFormSection(a);
    const writingField = writingMockFormSection(a);
    // Ngân hàng đề: sửa bài có sẵn hoặc mở từ nút "Giao làm bài tập" trong ngân hàng đề
    const bankInit = a?.bank || ctx.data?.bank || null;
    if (!a && ctx.data?.bank) type.value = "bank";
    const bankField = bankPicker(bankInit, (ref) => {
      if (!title.value.trim() || title.dataset.auto === "1") { title.value = ref.title; title.dataset.auto = "1"; }
    });
    title.addEventListener("input", () => { title.dataset.auto = "0"; });
    const syncType = () => {
      keyField.classList.toggle("hidden", !["reading", "listening", "quiz"].includes(type.value));
      quizField.classList.toggle("hidden", type.value !== "quiz");
      keyWhenField.classList.toggle("hidden", !["reading", "listening", "quiz", "bank"].includes(type.value));
      secondAttempt.closest?.("label")?.classList.toggle("hidden", !RETRY_TYPES.includes(type.value));
      speakingField.classList.toggle("hidden", type.value !== "speaking");
      writingField.classList.toggle("hidden", type.value !== "writingmock");
      bankField.classList.toggle("hidden", type.value !== "bank");
    };
    type.onchange = syncType; syncType();

    // Tài liệu đề
    const matList = el("div", { class: "hw-attach" });
    const paintMats = () => {
      matList.innerHTML = "";
      materials.forEach((f, i) => matList.append(el("div", { class: "hw-attach-row" }, icon("file"), el("span", { class: "strong" }, f.name),
        el("span", { class: "tiny muted" }, fmtSize(f.size || 0)), el("div", { class: "spacer" }),
        el("button", { class: "icon-btn", title: L("Bỏ", "Remove"), onclick: () => { materials.splice(i, 1); paintMats(); } }, icon("x")))));
      pending.forEach((f, i) => matList.append(el("div", { class: "hw-attach-row" }, icon("upload"), el("span", { class: "strong" }, f.name),
        el("span", { class: "tiny muted" }, `${fmtSize(f.size)}, ${L("tải lên khi lưu", "uploads on save")}`), el("div", { class: "spacer" }),
        el("button", { class: "icon-btn", onclick: () => { pending.splice(i, 1); paintMats(); } }, icon("x")))));
      links.forEach((l, i) => matList.append(el("div", { class: "hw-attach-row" }, icon("link"), el("span", { class: "strong" }, l.label || l.url),
        el("span", { class: "tiny muted" }, l.url.slice(0, 40)), el("div", { class: "spacer" }),
        el("button", { class: "icon-btn", onclick: () => { links.splice(i, 1); paintMats(); } }, icon("x")))));
      if (!materials.length && !pending.length && !links.length) matList.append(el("div", { class: "muted small" }, L("Chưa có tài liệu.", "No materials yet.")));
    };
    paintMats();
    const picker = el("input", { type: "file", multiple: "", class: "hidden", accept: "application/pdf,image/*,audio/*,video/*,.doc,.docx" });
    picker.onchange = () => { pending.push(...picker.files); picker.value = ""; paintMats(); };
    const linkUrl = el("input", { type: "text", id: "hw-link", placeholder: "https://drive.google.com/…", style: "flex:2;min-width:200px" });
    const linkLabel = el("input", { type: "text", id: "hw-link-label", placeholder: L("Tên hiển thị", "Label"), style: "flex:1;min-width:120px" });
    const addLink = () => {
      const url = linkUrl.value.trim();
      if (!/^https?:\/\//i.test(url)) { toast(L("Link phải bắt đầu bằng http:// hoặc https://", "Links must start with http:// or https://"), "err"); return; }
      links.push({ url, label: linkLabel.value.trim() });
      linkUrl.value = ""; linkLabel.value = "";
      paintMats();
    };

    const progress = el("div", { class: "progress hidden" }, el("span", { style: "width:0%" }));
    const status = el("div", { class: "small muted", "aria-live": "polite" });
    const saveBtn = el("button", { class: "btn btn-primary btn-lg" }, icon("check"), id ? L("Lưu thay đổi", "Save changes") : L("Tạo bài tập", "Create assignment"));

    saveBtn.onclick = async () => {
      const t = type.value;
      const answers = ["reading", "listening", "quiz"].includes(t) ? parseKey(keyBox.value) : null;
      if (t === "quiz") {
        if (!qz.quiz) { toast(L("Hãy chọn file đề (.docx).", "Choose the test file (.docx)."), "err"); return; }
        const nq = quizQuestions(qz.quiz).length;
        if (answers.length !== nq) { toast(L(`Đề có ${nq} câu nhưng ô Đáp án có ${answers.length} dòng.`, `The test has ${nq} questions but the key has ${answers.length} lines.`), "err", 7000); keyBox.focus(); return; }
      }
      if (!title.value.trim()) { toast(L("Hãy đặt tên bài tập.", "Give the assignment a title."), "err"); title.focus(); return; }
      const dueDate = new Date(due.value);
      if (Number.isNaN(dueDate.getTime())) { toast(L("Hạn nộp chưa hợp lệ.", "The deadline isn't valid."), "err"); return; }
      if (answers && !answers.length) { toast(L("Bài Reading/Listening cần có đáp án.", "Reading/Listening homework needs an answer key."), "err"); keyBox.focus(); return; }
      const classIds = classField.read();
      if (!classIds.length) { toast(L("Chọn ít nhất một lớp để giao bài.", "Pick at least one class."), "err"); return; }
      let speaking = null, bank = null, writing = null;
      if (t === "writingmock") {
        try { writing = writingField.read(); } catch (err) { toast(err.message, "err"); return; }
      }
      if (t === "bank") {
        bank = bankField.read();
        if (!bank) { toast(L("Hãy chọn một bài trong ngân hàng đề.", "Pick a test from the question bank."), "err"); return; }
      }
      if (t === "speaking") {
        try { speaking = speakingField.read(); } catch (err) { toast(err.message, "err"); return; }
      }
      saveBtn.disabled = true;
      try {
        // Cần id trước khi upload file → tạo bản ghi trước nếu là bài mới
        let aid = id;
        const data = { title: title.value.trim(), type: t, instructions: instructions.value.trim(), dueAt: dueDate,
          allowLate: allowLate.checked, published: published.checked, materials, links, speaking, bank, writing, classId: classIds[0],
          quiz: t === "quiz" ? qz.quiz : null, keyExtra: t === "quiz" ? qz.extra : null,
          allowResubmit: ["writing", "speaking", "upload"].includes(t) && allowResubmit.checked,
          secondAttempt: RETRY_TYPES.includes(t) && secondAttempt.checked,
          keyAfterSubmit: ["reading", "listening", "quiz", "bank"].includes(t) && keyWhen.value === "submit" };
        if (!aid) aid = await saveAssignment(null, { ...data, published: false }, answers, ctx.user);
        // Writing full test: tải hình Task 1 lên (cần id bài tập trước)
        if (writing && writingField.pendingImage()) {
          status.textContent = L("Đang tải hình Task 1…", "Uploading the Task 1 image…");
          writing.task1.image = await uploadFile({ aid, kind: "materials", file: writingField.pendingImage() });
          data.writing = writing;
        }
        if (pending.length) {
          progress.classList.remove("hidden");
          const total = pending.reduce((s, f) => s + f.size, 0) || 1;
          let done = 0;
          while (pending.length) {
            const f = pending[0];
            status.textContent = L(`Đang tải lên ${f.name}…`, `Uploading ${f.name}…`);
            const meta = await uploadFile({ aid, kind: "materials", file: f,
              onProgress: (p) => { progress.firstChild.style.width = `${Math.round(((done + p * f.size) / total) * 100)}%`; } });
            done += f.size;
            materials.push(meta);
            pending.shift();
            paintMats();
          }
        }
        status.textContent = L("Đang lưu…", "Saving…");
        await saveAssignment(aid, { ...data, materials }, answers, ctx.user);
        // giao cho nhiều lớp: mỗi lớp một bản riêng (như Google Classroom), dùng chung file đề
        for (const cid of classIds.slice(1)) {
          status.textContent = L("Đang giao cho lớp khác…", "Posting to other classes…");
          await saveAssignment(null, { ...data, materials, classId: cid }, answers, ctx.user);
        }
        toast(id ? L("Đã lưu bài tập", "Assignment saved")
          : classIds.length > 1 ? L(`Đã giao bài cho ${classIds.length} lớp`, `Posted to ${classIds.length} classes`)
          : L("Đã tạo bài tập", "Assignment created"), "ok");
        ctx.go(ctx.data?.classId ? `class/${ctx.data.classId}` : "homework");
      } catch (err) {
        saveBtn.disabled = false;
        status.textContent = "";
        toast(uploadErrorText(err), "err", 7000);
      }
    };

    const delBtn = id ? el("button", { class: "btn btn-danger", onclick: async () => {
      lastDelChoice = false;
      const n = (await listSubmissionsFor(id).catch(() => [])).length;
      if (await confirmDeleteAssignment({ ...a, id }, n)) ctx.go("homework");
    } }, icon("trash"), L("Xoá bài tập", "Delete")) : null;

    body.replaceWith(el("div", { class: "card stack" },
      el("h1", { class: "mb-0" }, id ? L("Sửa bài tập", "Edit assignment") : L("Bài tập mới", "New assignment")),
      el("div", {}, el("label", { class: "field-label", for: "hw-title" }, L("Tên bài tập", "Title")), title),
      classField,
      el("div", { class: "grid grid-2" },
        el("div", {}, el("label", { class: "field-label", for: "hw-type-sel" }, L("Loại bài", "Type")), type),
        el("div", {}, el("label", { class: "field-label", for: "hw-due" }, L("Hạn nộp", "Deadline")), due)),
      el("div", { class: "row wrap", style: "gap:18px" },
        el("label", { class: "check" }, allowLate, L("Cho phép nộp muộn (đánh dấu “muộn”)", "Accept late work (marked “late”)")),
        el("label", { class: "check", id: "hw-second-wrap", title: L("Reading, Listening, Speaking, ngân hàng đề, bài kiểm tra từ file Word", "Reading, Listening, Speaking, question bank, Word-file test") }, secondAttempt,
          L("Cho làm lần 2 (second attempt)", "Allow a second attempt")),
        el("label", { class: "check", title: L("Chỉ áp dụng cho Writing, Speaking, nộp file", "Writing, Speaking and file upload only") }, allowResubmit,
          L("Cho nộp lại trước hạn (Writing, Speaking, nộp file)", "Allow resubmitting before the deadline (Writing, Speaking, upload)")),
        el("label", { class: "check" }, published, L("Hiện cho học sinh", "Visible to students"))),
      keyWhenField,
      el("div", {}, el("label", { class: "field-label", for: "hw-instr" }, L("Hướng dẫn / đề bài", "Instructions / prompt")), instructions),
      el("div", { class: "stack-sm" },
        el("div", { class: "row wrap", style: "gap:8px" },
          el("strong", { style: "flex:1" }, L("Tài liệu đề (PDF, ảnh, audio Listening)", "Test materials (PDF, images, Listening audio)")),
          el("button", { class: "btn btn-sm", onclick: () => picker.click() }, icon("upload"), L("Chọn file", "Choose files"))),
        matList, picker,
        el("div", { class: "row wrap", style: "gap:8px" }, linkUrl, linkLabel,
          el("button", { class: "btn btn-sm", onclick: addLink }, icon("link"), L("Thêm link", "Add link"))),
        el("div", { class: "tiny muted" }, L("File tối đa 50 MB. Audio rất dài hoặc video có thể dán link Google Drive / YouTube.", "Files up to 50 MB each. For very long audio or video, add a Google Drive / YouTube link."))),
      quizField, keyField, speakingField, writingField, bankField, progress, status,
      el("div", { class: "row wrap", style: "gap:10px" }, saveBtn, el("div", { class: "spacer" }), delBtn)));
  })().catch((err) => body.replaceWith(el("div", { class: "notice notice-error" }, err.message)));

  return wrap;
}

/**
 * Chọn lớp cho bài tập. Bài mới: tick nhiều lớp (mỗi lớp một bản). Sửa bài: chuyển sang một lớp khác.
 * read() -> [classId…]
 */
function classPicker(classes, a, preset) {
  const box = el("div", { class: "stack-sm" }, el("span", { class: "field-label mb-0" }, L("Giao cho lớp", "Assign to")));
  if (!classes.length) {
    box.append(el("div", { class: "notice notice-warn small" },
      L("Chưa có lớp nào. Vào mục Lớp học để tạo lớp trước.", "No classes yet. Create one under Classes first.")));
    box.read = () => [];
    return box;
  }
  if (a) {
    const sel = el("select", { class: "pick", id: "hw-class" },
      a.classId ? null : el("option", { value: "" }, L("— Chưa có lớp —", "— No class —")),
      classes.map((c) => el("option", { value: c.id, selected: c.id === a.classId ? "" : null }, c.name)));
    box.append(sel);
    box.read = () => (sel.value ? [sel.value] : []);
    return box;
  }
  const only = classes.length === 1 ? classes[0].id : null;
  const checks = classes.map((c) => ({ id: c.id,
    input: el("input", { type: "checkbox", checked: c.id === preset || c.id === only ? "" : null }), name: c.name, section: c.section }));
  box.append(el("div", { class: "row wrap", style: "gap:8px 18px" },
    checks.map((x) => el("label", { class: "check" }, x.input, x.name, x.section ? el("span", { class: "tiny muted" }, `, ${x.section}`) : null))));
  if (classes.length > 1) box.append(el("div", { class: "tiny muted" },
    L("Chọn nhiều lớp thì mỗi lớp nhận một bản riêng, chấm riêng.", "Each class you tick gets its own copy, marked separately.")));
  box.read = () => checks.filter((x) => x.input.checked).map((x) => x.id);
  return box;
}

/* ======================= GIÁO VIÊN: chấm bài ======================= */
export function renderHomeworkReview(ctx, id) {
  const wrap = el("div", { class: "stack-lg" });
  wrap.append(el("button", { class: "btn btn-ghost btn-sm back", onclick: () => ctx.go("homework") }, icon("back"), "Homework"));
  if (!isAdmin(ctx.user)) { wrap.append(el("div", { class: "notice notice-error" }, L("Chỉ giáo viên mới xem được trang này.", "Only teachers can see this page."))); return wrap; }
  const body = loading();
  wrap.append(body);

  (async () => {
    const a = await getAssignment(id);
    if (!a) throw new Error(L("Không tìm thấy bài tập.", "Assignment not found."));
    let [subs, students, key] = await Promise.all([listSubmissionsFor(id),
      (a.classId ? listMembers(a.classId) : listStudents()).catch(() => []),
      ["reading", "listening", "quiz"].includes(a.type) ? getKey(id) : Promise.resolve([])]);
    // Writing full test: bản nháp hết giờ mà học sinh chưa nộp -> thu thành bài nộp; còn giờ -> "đang làm"
    const working = new Map();
    if (a.type === "writingmock") {
      const drafts = await listDraftsFor(id).catch(() => []);
      const has = new Set(subs.map((s) => s.uid));
      let collected = 0;
      for (const d of drafts) {
        if (has.has(d.uid)) continue;
        if (draftExpired(d)) { try { await submitDraftAsTeacher(a, d); collected++; } catch (err) { console.warn(err); } }
        else working.set(d.uid, d);
      }
      if (collected) {
        subs = await listSubmissionsFor(id);
        toast(L(`Đã thu ${collected} bài hết giờ mà học sinh chưa bấm nộp`, `Collected ${collected} timed-out paper(s)`), "ok", 5000);
      }
    }
    const byUid = new Map(subs.map((s) => [s.uid, s]));
    const autoScore = (s) => {
      if (!key.length || !s.answers) return null;
      if (a.type === "quiz") return gradeQuiz(a.quiz, key, s.answers, isCorrect).raw;
      let c = 0;
      key.forEach((alts, i) => { if (isCorrect(s.answers[i + 1] ?? "", alts)) c++; });
      return c;
    };

    const rows = [
      ...subs.map((s) => ({ uid: s.uid, name: s.name, email: s.email, sub: s })),
      ...students.filter((st) => !byUid.has(st.uid)).map((st) => ({ uid: st.uid, name: st.name, email: st.email, sub: null })),
    ];
    const late = subs.filter((s) => s.submittedAt > a.dueAt).length;
    const scores = a.type === "bank" ? subs.map((s) => s.score?.raw).filter((x) => x != null) : subs.map(autoScore).filter((x) => x != null);
    const scoreTotal = a.type === "bank" ? (a.questionCount || subs.find((s) => s.score)?.score.total || 0)
      : a.type === "quiz" ? key.filter((x) => x[0] !== "*").length : key.length;
    const avg = scores.length ? (scores.reduce((p, c) => p + c, 0) / scores.length).toFixed(1) : null;

    // Sắp xếp: mặc định ai nộp trước đứng trước; học sinh chưa nộp luôn ở cuối (theo tên)
    const SORTS = {
      early:  { label: L("Nộp sớm trước", "Earliest first"), cmp: (x, y) => x.sub.submittedAt - y.sub.submittedAt },
      late:   { label: L("Nộp mới nhất trước", "Latest first"), cmp: (x, y) => y.sub.submittedAt - x.sub.submittedAt },
      marking:{ label: L("Chưa chấm trước", "Unmarked first"),
        cmp: (x, y) => (!!(x.sub.gradedAt || x.sub.teacherScore) - !!(y.sub.gradedAt || y.sub.teacherScore)) || (x.sub.submittedAt - y.sub.submittedAt) },
      name:   { label: L("Tên A–Z", "Name A–Z"), cmp: (x, y) => byName(x, y) },
    };
    const byName = (x, y) => String(x.name || "").localeCompare(String(y.name || ""), "vi");
    let sortBy = "early";
    try { sortBy = SORTS[localStorage.getItem("ielts:hwSort")] ? localStorage.getItem("ielts:hwSort") : "early"; } catch { /* riêng tư */ }
    const list = el("div", { class: "stack" });
    const sortBar = el("div", { class: "row wrap", style: "gap:8px" });
    const paintList = () => {
      sortBar.replaceChildren(el("span", { class: "small muted strong" }, L("Sắp xếp:", "Sort:")),
        ...Object.entries(SORTS).map(([k, o]) => el("button", { class: "chip-btn" + (k === sortBy ? " on" : ""), onclick: () => {
          sortBy = k; try { localStorage.setItem("ielts:hwSort", k); } catch { /* riêng tư */ } paintList();
        } }, o.label)));
      const done = rows.filter((r) => r.sub).sort((x, y) => SORTS[sortBy].cmp(x, y) || byName(x, y));
      const none = rows.filter((r) => !r.sub).sort(byName);
      list.replaceChildren(...[...done, ...none].map((r) => reviewRow(ctx, a, r, key, autoScore, working.get(r.uid))));
    };
    paintList();

    body.replaceWith(el("div", { class: "stack-lg" },
      el("section", { class: "card hw-head", style: `--t:${TYPES[a.type]?.color}` },
        el("div", { class: "row wrap", style: "gap:8px" }, typeTag(a.type), a.published ? null : el("span", { class: "chip chip-warn" }, L("Bản nháp", "Draft"))),
        el("h1", { style: "margin:8px 0 4px" }, a.title),
        el("div", { class: "hw-due" }, icon("clock"), dueInfo(a).text),
        el("div", { class: "grid grid-4", style: "margin-top:14px" },
          stat(L("Đã nộp", "Submitted"), `${subs.length}${students.length ? ` / ${students.length}` : ""}`),
          stat(L("Nộp muộn", "Late"), String(late)),
          stat(L("Đã chấm", "Marked"), String(subs.filter((s) => s.gradedAt || s.teacherScore).length)),
          stat(avg != null ? L("Điểm TB", "Average") : L("Chưa nộp", "Not submitted"),
            avg != null ? `${avg}/${scoreTotal}` : String(Math.max(0, students.length - subs.length))))),
      rows.some((r) => r.sub) ? sortBar : null,
      list));
  })().catch((err) => body.replaceWith(el("div", { class: "notice notice-error" }, err.message)));

  return wrap;
}

const stat = (k, v) => el("div", { class: "stat" }, el("div", { class: "k" }, k), el("div", { class: "v" }, v));
const fmtMinSec = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

function reviewRow(ctx, a, r, key, autoScore, working = null) {
  const s = r.sub;
  const who = el("div", {}, el("div", { class: "strong" }, r.name || "—"), el("div", { class: "tiny muted" }, r.email || ""));
  if (!s) {
    return el("div", { class: "hw-review-row missing" }, who, el("div", { class: "spacer" }),
      working ? el("span", { class: "chip chip-warn" }, icon("clock"), L(`Đang làm, bắt đầu ${fmtDateTime(working.startedAtServer)}`, `In progress, started ${fmtDateTime(working.startedAtServer)}`)) : null,
      el("span", { class: a.dueAt < Date.now() ? "chip chip-bad" : "chip" }, a.dueAt < Date.now() ? L("Không nộp", "Not submitted") : L("Chưa nộp", "Not yet")));
  }
  const isLate = s.submittedAt > a.dueAt;
  const auto = a.type === "bank" ? (s.score?.raw ?? null) : autoScore(s);
  const autoTotal = a.type === "bank" ? (s.score?.total ?? 0) : a.type === "quiz" ? key.filter((x) => x[0] !== "*").length : key.length;
  // cờ giám sát + làm / viết nhanh bất thường
  const BANK_MIN = { reading: 20, listening: 40, section: 15 };
  const flags = integrityFlags(s, {
    raw: auto, total: autoTotal,
    expectedSec: a.type === "bank" ? (BANK_MIN[a.bank?.kind] || 0) * 60 : a.type === "reading" ? autoTotal * 90 : a.type === "listening" ? autoTotal * 45 : a.type === "quiz" ? (a.questionCount || 0) * 20 : 0,
    words: s.text ? countWords(s.text) : 0,
  });
  const details = el("div", { class: "hw-review-body hidden" });

  if (a.type === "quiz" && a.quiz) {
    const g = gradeQuiz(a.quiz, key, s.answers || {}, isCorrect);
    details.append(el("div", { class: "sheet-grid" }, g.details.filter((d) => d.kind !== "free").map((d) =>
      el("div", { class: "sheet-cell " + (d.ok ? "ok" : "bad") }, el("span", { class: "qnum" }, d.n),
        el("span", { class: "strong" }, d.given || "—"), d.ok ? null : el("span", { class: "ans-key tiny" }, d.key)))));
    const free = g.details.filter((d) => d.kind === "free");
    if (free.length) {
      const items = new Map(a.quiz.items.filter((x) => x.t === "q").map((x) => [x.n, x]));
      details.append(el("div", { class: "stack-sm" }, el("strong", {}, L(`Câu viết (${free.length}) — giáo viên chấm`, `Written answers (${free.length}) — marked by you`)),
        free.map((d) => el("div", { class: "hw-essay", style: "padding:10px 12px" },
          el("div", { class: "tiny muted" }, `${d.n}. ${items.get(d.n)?.text || ""}`),
          el("div", {}, d.given || el("span", { class: "muted" }, L("(bỏ trống)", "(blank)")))))));
    }
  }
  if (a.type === "reading" || a.type === "listening") {
    details.append(el("div", { class: "sheet-grid" }, key.map((alts, i) => {
      const given = s.answers?.[i + 1] ?? "";
      const ok = isCorrect(given, alts);
      return el("div", { class: "sheet-cell " + (ok ? "ok" : "bad") }, el("span", { class: "qnum" }, i + 1),
        el("span", { class: "strong" }, given || "—"), ok ? null : el("span", { class: "ans-key tiny" }, alts.join(" / ")));
    })));
  }
  if (a.type === "writingmock" && s.tasks) details.append(writingMockReview(a, s));
  else if (s.text) {
    details.append(el("div", { class: "row", style: "justify-content:flex-end" }, el("span", { class: "chip" }, L(`${countWords(s.text)} từ`, `${countWords(s.text)} words`))),
      el("div", { class: "hw-essay" }, s.text));
  }
  if (a.type === "bank" && s.details) {
    details.append(el("div", { class: "sheet-grid" }, s.details.map((d) =>
      el("div", { class: "sheet-cell " + (d.ok ? "ok" : "bad") }, el("span", { class: "qnum" }, d.n),
        el("span", { class: "strong" }, d.given || "—"), d.ok ? null : el("span", { class: "ans-key tiny" }, d.key)))),
      el("div", {}, el("button", { class: "btn btn-sm", onclick: () => ctx.go(`bank/${a.bank.kind}/${a.bank.id}/review`, { submission: s }) },
        icon("cards"), L("Xem lại bài này kèm giải thích", "Open this attempt with explanations"))));
  }
  if (a.type === "speaking") {
    if (s.analysis) details.append(aiReport(s.analysis, { forTeacher: true }));
    else if (s.analysisError) details.append(el("div", { class: "notice notice-error small" },
      L("AI chưa phân tích được bài này — hãy nghe và chấm thủ công. ", "The AI couldn't analyse this one — listen and mark it yourself. "), el("span", { class: "tiny" }, `(${s.analysisError})`)));
    details.append(recordingsList(s, null, s.analysis));
    if (s.firstAttempt?.turns) details.append(el("details", { class: "hw-first" },
      el("summary", {}, L(`Bài lần 1, nộp ${fmtDateTime(s.firstAttempt.submittedAt)}`, `Attempt 1, ${fmtDateTime(s.firstAttempt.submittedAt)}`)),
      s.firstAttempt.analysis ? aiReport(s.firstAttempt.analysis, { forTeacher: true }) : "",
      recordingsList(s.firstAttempt, null, s.firstAttempt.analysis)));
  } else {
    const fl = fileList(s.files);
    if (fl) details.append(fl);
  }
  if (s.note) details.append(el("div", { class: "notice notice-info small" }, el("strong", {}, L("Lời nhắn: ", "Note: ")), s.note));
  const hist = historyBlock(s, { teacher: true });
  if (hist) details.append(hist);

  const aiBand = s.analysis?.overall != null ? s.analysis.overall.toFixed(1) : null;
  const scoreIn = el("input", { type: "text", id: `score-${s.id}`,
    value: s.teacherScore || (auto != null ? `${auto}/${autoTotal}` : aiBand ? `Band ${aiBand}` : ""),
    placeholder: ["writing", "writingmock", "speaking"].includes(a.type) ? L("vd. Band 6.5", "e.g. Band 6.5") : L("vd. 8/10", "e.g. 8/10"), style: "width:150px" });
  const comment = el("textarea", { id: `comment-${s.id}`, placeholder: L("Nhận xét cho học sinh…", "Feedback for the student…"), style: "width:100%;min-height:80px" });
  comment.value = s.teacherComment || "";
  // Speaking: giáo viên chấm band từng tiêu chí, band tổng tự tính theo quy tắc IELTS
  let critBox = null, readCriteria = () => null;
  if (a.type === "writingmock") {
    // band từng task, band tổng tự tính (Task 2 gấp đôi)
    const wb = writingBandInputs(s, (ov) => { if (ov != null) scoreIn.value = `Band ${ov.toFixed(1)}`; });
    critBox = wb.box; readCriteria = wb.read;
  }
  if (a.type === "speaking") {
    const bands = [];
    for (let b = 9; b >= 0; b -= 0.5) bands.push(b);
    const start = s.teacherCriteria || (s.analysis ? Object.fromEntries(CRITERIA.map((c) => [c.key, s.analysis.criteria?.[c.key]?.band ?? null])) : {});
    const sels = CRITERIA.map((c) => el("select", { class: "pick", id: `crit-${c.key}-${s.id}`, "aria-label": c.name },
      el("option", { value: "" }, "—"),
      bands.map((b) => el("option", { value: b, selected: start[c.key] === b ? "" : null }, b.toFixed(1)))));
    readCriteria = () => {
      const vals = sels.map((x) => (x.value === "" ? null : Number(x.value)));
      return vals.every((v) => v === null) ? null : Object.fromEntries(CRITERIA.map((c, i) => [c.key, vals[i]]));
    };
    const syncOverall = () => {
      const crit = readCriteria();
      const ov = crit ? overallBand(CRITERIA.map((c) => crit[c.key])) : null;
      if (ov != null) scoreIn.value = `Band ${ov.toFixed(1)}`;
    };
    sels.forEach((x) => { x.onchange = syncOverall; });
    critBox = el("div", { class: "crit-inputs" }, CRITERIA.map((c, i) =>
      el("label", { class: "crit-input", for: sels[i].id }, el("span", { class: "tiny strong" }, c.name), sels[i])));
  }
  const meme = memePicker({ initial: s.teacherMeme || null, getContext: () => ({ score: scoreIn.value, late: isLate }) });
  scoreIn.addEventListener("input", () => meme.refresh());
  const saveBtn = el("button", { class: "btn btn-teal btn-sm" }, icon("check"), L("Lưu điểm", "Save mark"));
  const markChip = el("span", { class: s.gradedAt || s.teacherScore ? "chip chip-gold" : "chip chip-warn" },
    s.teacherScore || (s.gradedAt ? L("Đã chấm", "Marked") : L("Chờ chấm", "To mark")));
  saveBtn.onclick = async () => {
    saveBtn.disabled = true;
    try {
      const criteria = readCriteria();
      await gradeHomework(s.id, { score: scoreIn.value.trim(), comment: comment.value.trim(), graderEmail: ctx.user.email || "", criteria, meme: meme.value() });
      s.teacherMeme = meme.value();
      s.teacherCriteria = criteria;
      s.teacherScore = scoreIn.value.trim(); s.gradedAt = new Date();
      markChip.className = "chip chip-gold"; markChip.textContent = s.teacherScore || L("Đã chấm", "Marked");
      toast(L("Đã lưu điểm", "Mark saved"), "ok");
    } catch (err) { toast(err.message, "err"); } finally { saveBtn.disabled = false; }
  };
  details.append(el("div", { class: "hw-grade" },
    critBox,
    el("label", { class: "field-label mb-0", for: scoreIn.id }, ["speaking", "writingmock"].includes(a.type) ? L("Band tổng", "Overall band") : L("Điểm", "Mark")), scoreIn, comment, meme.node, el("div", {}, saveBtn)));

  const toggle = el("button", { class: "btn btn-sm", onclick: () => {
    const open = details.classList.toggle("hidden") === false;
    toggle.textContent = open ? L("Thu gọn", "Hide") : L("Xem bài", "Open");
  } }, L("Xem bài", "Open"));

  return el("div", { class: "hw-review-row" + (isLate ? " late" : "") },
    el("div", { class: "row wrap", style: "gap:12px;width:100%" },
      who, el("div", { class: "spacer" }),
      el("span", { class: "small muted" }, fmtDateTime(s.submittedAt)),
      isLate ? el("span", { class: "chip chip-warn" }, L("muộn", "late")) : null,
      s.autoSubmitted && a.type === "writingmock" ? el("span", { class: "chip chip-warn", title: s.fromDraft ? L("Học sinh rời trang trước khi hết giờ; bài thu từ bản lưu tự động", "Collected from the autosaved copy") : "" },
        s.fromDraft ? L("tự nộp khi hết giờ (bản lưu)", "auto-submitted (saved copy)") : L("tự nộp khi hết giờ", "auto-submitted")) : null,
      s.firstAttempt && a.type === "speaking" ? el("span", { class: "chip" }, L("Lần 2", "2nd attempt"),
        s.firstAttempt.analysis?.overall != null ? L(`, lần 1 AI ${s.firstAttempt.analysis.overall.toFixed(1)}`, `, 1st AI ${s.firstAttempt.analysis.overall.toFixed(1)}`) : "") : null,
      s.firstAttempt && a.type !== "speaking" ? el("span", { class: "chip", title: L(`Lần 1 nộp ${fmtDateTime(s.firstAttempt.submittedAt)}`, `Attempt 1 at ${fmtDateTime(s.firstAttempt.submittedAt)}`) },
        L("Lần 1: ", "1st: "), a.type === "bank" ? (s.firstAttempt.score ? `${s.firstAttempt.score.raw}/${s.firstAttempt.score.total}` : "—") : `${autoScore({ answers: s.firstAttempt.answers }) ?? "—"}/${autoTotal}`) : null,
      auto != null ? el("span", { class: "chip" }, s.attempt === 2 ? L("Lần 2: ", "2nd: ") : "", `${auto}/${autoTotal}`) : null,
      canRetry(a, s) ? el("span", { class: "chip chip-warn" }, L("còn lượt lần 2", "2nd attempt open")) : null,
      aiBand ? el("span", { class: "chip chip-ai", title: L("Band AI ước lượng", "AI-estimated band") }, `AI ${aiBand}`) : null,
      a.type === "speaking" && s.analysisError ? el("span", { class: "chip chip-bad" }, L("AI lỗi", "AI failed")) : null,
      s.files?.length ? el("span", { class: "chip" }, icon(a.type === "speaking" ? "mic" : "file"), String(s.files.length)) : null,
      s.durationSec ? el("span", { class: "chip", title: L("Thời gian làm", "Time taken") }, icon("clock"), fmtMinSec(s.durationSec)) : null,
      markChip, toggle),
    flags.length ? el("div", { class: "row wrap", style: "gap:6px;width:100%" }, flagChips(flags)) : null,
    details);
}

/* ======================= Widget trang chủ ======================= */
export function homeworkWidget(ctx) {
  const box = el("div", { class: "hw-widget" });
  if (isAdmin(ctx.user)) return box; // giáo viên xem ở tab Homework
  if (!hasClass()) { box.append(joinPromptCard(ctx)); return box; }
  Promise.all([listAssignments({ admin: false, classIds: myClasses().map((c) => c.id) }), listMyHomework(ctx.user.uid)]).then(([list, mine]) => {
    const todo = list.filter((a) => ["todo", "late-ok"].includes(statusOf(a, mine.get(a.id)))).slice(0, 3);
    if (!todo.length) return;
    box.append(el("div", { class: "section-head" },
      el("h2", {}, L("Bài tập sắp đến hạn", "Homework due")),
      el("button", { class: "btn btn-ghost btn-sm", onclick: () => ctx.go("homework") }, L("Tất cả", "See all"), icon("arrow"))),
      el("div", { class: "hw-grid" }, todo.map((a) => hwCard(ctx, a, null))));
  }).catch(() => { /* chưa có bài tập hoặc chưa cấu hình */ });
  return box;
}

