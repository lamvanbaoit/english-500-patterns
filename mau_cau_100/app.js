(function () {
  const DATA = (window.PATTERNS || []).slice().sort((a, b) => a.id - b.id);
  const $ = (id) => document.getElementById(id);
  const content = $("content");

  if (!DATA.length) {
    content.innerHTML = `<div class="doc"><h2>Chưa có dữ liệu</h2><p>Hãy chạy: <code>python3 build.py</code> trong thư mục <code>mau_cau_98</code>.</p></div>`;
    return;
  }

  // ---------- Helpers ----------
  const norm = (s) =>
    String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d");
  const esc = (s) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const VI_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

  DATA.forEach((p) => (p.search = norm(p.title + " " + p.md)));

  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 1800);
  }

  // ---------- Text-to-speech (MP3 tự nhiên + fallback Web Speech) ----------
  let curAudio = null;
  const cleanEnText = (text) =>
    String(text)
      .replace(/\[|\]/g, "")
      .replace(/\s*\/\s*/g, ", ")
      .replace(/\+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const getMp3 = (text) =>
    $("voiceAccent")?.value === "en-US" ? window.AUDIO_MAP?.[cleanEnText(text)] || null : null;

  function setVoiceStatus(isMp3) {
    const el = $("voiceStatus");
    if (!el) return;
    el.textContent = isMp3 ? "🎧 Giọng thật (MP3)" : "🤖 Giọng máy";
    el.classList.toggle("mp3", Boolean(isMp3));
  }

  function stopSpeak() {
    if (curAudio) {
      curAudio.pause();
      curAudio.onended = null;
      curAudio.onerror = null;
      curAudio = null;
    }
    if ("speechSynthesis" in window) speechSynthesis.cancel();
  }

  function speak(text, onend) {
    const clean = cleanEnText(text);
    if (!clean) return;
    stopSpeak();
    const lang = $("voiceAccent").value;
    const rate = parseFloat($("voiceRate").value) || 1;
    const mp3 = lang === "en-US" && window.AUDIO_MAP?.[clean];
    if (mp3) {
      setVoiceStatus(true);
      const a = new Audio("audio/" + mp3);
      a.playbackRate = rate;
      curAudio = a;
      const t0 = Date.now();
      let fired = false;
      const finish = () => {
        if (!fired) {
          fired = true;
          if (curAudio === a) curAudio = null;
          if (onend) onend(Date.now() - t0);
        }
      };
      a.onended = finish;
      a.onerror = () => {
        if (curAudio === a) curAudio = null;
        speakSynth(clean, lang, rate, onend);
      };
      a.play().catch(() => {
        if (curAudio === a) curAudio = null;
        speakSynth(clean, lang, rate, onend);
      });
      return;
    }
    speakSynth(clean, lang, rate, onend);
  }

  function speakSynth(clean, lang, rate, onend) {
    setVoiceStatus(false);
    if (!("speechSynthesis" in window)) return toast("Trình duyệt không hỗ trợ đọc.");
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = lang;
    u.rate = rate;
    const voices = speechSynthesis.getVoices();
    const v =
      voices.find((x) => x.lang === lang && /Samantha|Daniel|Google|Natural/.test(x.name)) ||
      voices.find((x) => x.lang === lang);
    if (v) u.voice = v;
    if (onend) {
      let fired = false;
      const t0 = Date.now();
      const finish = () => { if (!fired) { fired = true; onend(Date.now() - t0); } };
      u.onend = finish;
      u.onerror = finish;
      // Phòng khi trình duyệt không bắn sự kiện onend
      setTimeout(finish, 1500 + clean.split(" ").length * 600);
    }
    speechSynthesis.speak(u);
  }

  const plainEn = (en) => {
    const tmp = document.createElement("div");
    tmp.innerHTML = inline(en);
    const s = tmp.querySelector("strong");
    return (s || tmp).textContent.trim();
  };
  const todayStr = (offset = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  // ---------- Mini Markdown renderer ----------
  function inline(s) {
    s = esc(s);
    const codes = [];
    s = s.replace(/`([^`]+)`/g, (_, c) => {
      codes.push(c);
      return `\u0000${codes.length - 1}\u0000`;
    });
    s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/~~(.+?)~~/g, "<del>$1</del>");
    s = s.replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, "$1<em>$2</em>");
    s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
    return s;
  }

  const isTopItem = (l, ordered) => (ordered ? /^\d+\.\s/.test(l) : /^[-*]\s/.test(l));
  const isSubItem = (l) => /^\s+(?:[-*]|\d+\.)\s/.test(l);

  function renderDrillItem(raw) {
    const idx = raw.indexOf("→");
    if (idx === -1) return inline(raw);
    const vi = raw.slice(0, idx).trim();
    const en = raw.slice(idx + 1).trim();
    return `<span class="q">${inline(vi)}</span> → <span class="answer" title="Bấm để hiện đáp án">${inline(en)}</span><button class="speak-btn" title="Nghe">🔊</button>`;
  }

  function parseList(lines, i, drill) {
    const ordered = /^\d+\./.test(lines[i]);
    const start = ordered ? parseInt(lines[i], 10) : 1;
    const items = [];
    while (i < lines.length) {
      const l = lines[i];
      if (!l.trim()) {
        let j = i + 1;
        while (j < lines.length && !lines[j].trim()) j++;
        if (j < lines.length && (isTopItem(lines[j], ordered) || isSubItem(lines[j]))) {
          i = j;
          continue;
        }
        break;
      }
      let m;
      if (isTopItem(l, ordered)) {
        m = l.match(/^(?:\d+\.|[-*])\s+(.*)$/);
        items.push({ h: m[1], subs: [] });
        i++;
        continue;
      }
      if (isSubItem(l) && items.length) {
        m = l.match(/^\s+(?:[-*]|\d+\.)\s+(.*)$/);
        items[items.length - 1].subs.push(m[1]);
        i++;
        continue;
      }
      if (/^\s+\S/.test(l) && items.length) {
        const last = items[items.length - 1];
        if (last.subs.length) last.subs[last.subs.length - 1] += " " + l.trim();
        else last.h += " " + l.trim();
        i++;
        continue;
      }
      break;
    }
    const tag = ordered ? "ol" : "ul";
    let html = `<${tag}${ordered && start !== 1 ? ` start="${start}"` : ""}>`;
    items.forEach((it) => {
      html += "<li>" + (drill ? renderDrillItem(it.h) : inline(it.h));
      if (it.subs.length) html += "<ul>" + it.subs.map((s) => `<li>${inline(s)}</li>`).join("") + "</ul>";
      html += "</li>";
    });
    html += `</${tag}>`;
    if (drill) html = `<div class="drill-section">${html}</div>`;
    return { html, i };
  }

  function splitRow(line) {
    return line
      .trim()
      .replace(/\\\|/g, "\u0001")
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => c.replace(/\u0001/g, "|").trim());
  }

  function renderMarkdown(src) {
    const lines = src.replace(/\r/g, "").split("\n");
    let html = "";
    let i = 0;
    let inDrill = false;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        i++;
        continue;
      }
      let m;
      if ((m = line.match(/^(#{1,4})\s+(.*)$/))) {
        const n = m[1].length;
        if (n <= 2) inDrill = /Bảng nhẩm/.test(m[2]);
        html += `<h${n}>${inline(m[2])}</h${n}>`;
        i++;
        continue;
      }
      if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
        html += "<hr>";
        i++;
        continue;
      }
      if (/^\s*>/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) {
          buf.push(lines[i].replace(/^\s*>\s?/, "").trim());
          i++;
        }
        html += `<blockquote>${buf.filter(Boolean).map(inline).join("<br>")}</blockquote>`;
        continue;
      }
      if (/^\s*\|/.test(line)) {
        const rows = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) {
          rows.push(lines[i]);
          i++;
        }
        let t = "<table>";
        rows.forEach((r, idx) => {
          if (/^\s*\|?\s*:?-{2,}/.test(r)) return;
          const cells = splitRow(r);
          const tag = idx === 0 ? "th" : "td";
          t += "<tr>" + cells.map((c) => `<${tag}>${inline(c).replace(/&lt;br&gt;/g, "<br>")}</${tag}>`).join("") + "</tr>";
        });
        html += t + "</table>";
        continue;
      }
      if (/^\d+\.\s/.test(line) || /^[-*]\s/.test(line)) {
        const r = parseList(lines, i, inDrill);
        html += r.html;
        i = r.i;
        continue;
      }
      const buf = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,4}\s|\s*>|\s*\||\d+\.\s|[-*]\s|\s*-{3,}\s*$)/.test(lines[i])
      ) {
        buf.push(lines[i].trim());
        i++;
      }
      if (buf.length) html += `<p>${buf.map(inline).join("<br>")}</p>`;
      else i++;
    }
    return html;
  }

  // ---------- State ----------
  const LS_DONE = "mau_cau_98_done";
  const LS_CUR = "mau_cau_98_current";
  const LS_GROUP = "mau_cau_group";
  const LS_SRS = "mau_cau_srs"; // { "pid|vi": { box, due, last } } — ôn ngắt quãng
  const NEW_PER_DAY = 10;
  const INTERVALS = [0, 1, 2, 4, 8, 16]; // số ngày tới lần ôn tiếp theo, theo "hộp"
  const getGroup = (id) => {
    if (id <= 8) return "1";
    if (id <= 20) return "2";
    if (id <= 33) return "3";
    if (id <= 39) return "4";
    if (id <= 61) return "5";
    if (id <= 77) return "6";
    if (id <= 98) return "7";
    if (id <= 120) return "8";
    if (id <= 160) return "9";
    if (id <= 195) return "10";
    if (id <= 230) return "11";
    if (id <= 265) return "12";
    if (id <= 300) return "13";
    if (id <= 370) return "14";
    if (id <= 435) return "15";
    return "16";
  };
  const matchGroup = (id, g) => {
    if (g === "all") return true;
    if (g === "s1") return id <= 120;
    if (g === "s2") return id >= 121 && id <= 300;
    if (g === "s3") return id >= 301;
    return getGroup(id) === g;
  };

  const state = {
    mode: "read",
    filter: "all",
    group: localStorage.getItem(LS_GROUP) || "all",
    query: "",
    current: DATA[0].id,
    done: new Set(JSON.parse(localStorage.getItem(LS_DONE) || "[]")),
    theme: localStorage.getItem("mau_cau_98_theme") || "light",
    flash: { deck: [], idx: 0, revealed: false, scope: "due" },
    srs: lsGet(LS_SRS, {}),
  };
  const hashId = parseInt(location.hash.replace("#", ""), 10);
  const savedId = parseInt(localStorage.getItem(LS_CUR), 10);
  if (DATA.some((p) => p.id === hashId)) state.current = hashId;
  else if (DATA.some((p) => p.id === savedId)) state.current = savedId;

  const getPat = (id) => DATA.find((p) => p.id === id);
  const saveDone = () => localStorage.setItem(LS_DONE, JSON.stringify([...state.done]));
  const groupPats = () => DATA.filter((p) => matchGroup(p.id, state.group));
  const groupLabel = () => {
    const sel = $("groupFilter");
    return sel && sel.selectedOptions[0] ? sel.selectedOptions[0].textContent.trim() : "Tất cả";
  };

  function filtered() {
    const q = norm(state.query.trim());
    return DATA.filter((p) => {
      if (!matchGroup(p.id, state.group)) return false;
      if (state.filter === "done" && !state.done.has(p.id)) return false;
      if (state.filter === "todo" && state.done.has(p.id)) return false;
      if (!q) return true;
      return String(p.id) === q || p.search.includes(q);
    });
  }

  // ---------- Sidebar ----------
  function renderList() {
    const list = filtered();
    const inGroup = groupPats();
    $("countBadge").textContent = state.group === "all" ? `${DATA.length} mẫu` : `${inGroup.length}/${DATA.length} mẫu`;
    const doneCount = inGroup.filter((p) => state.done.has(p.id)).length;
    const totalCount = inGroup.length || 1;
    $("progressText").textContent =
      state.group === "all"
        ? `${doneCount}/${DATA.length} đã thuộc`
        : `${doneCount}/${inGroup.length} nhóm này`;
    $("progressFill").style.width = `${(doneCount / totalCount) * 100}%`;

    if (!list.length) {
      $("list").innerHTML = `<div class="empty">Không tìm thấy mẫu câu phù hợp.</div>`;
      return;
    }
    $("list").innerHTML = list
      .map(
        (p) => `<button class="item ${p.id === state.current ? "active" : ""}" data-id="${p.id}" title="${esc(p.title)}">
          <span class="num">${p.id}</span>
          <span class="t">${esc(p.title)}</span>
          <span class="ok">${state.done.has(p.id) ? "✅" : ""}</span>
        </button>`
      )
      .join("");
    const act = $("list").querySelector(".item.active");
    if (act) act.scrollIntoView({ block: "nearest" });
  }

  // ---------- Read / Drill view ----------
  function renderDoc() {
    const p = getPat(state.current);
    location.hash = String(p.id);
    localStorage.setItem(LS_CUR, p.id);

    const hint =
      state.mode === "drill"
        ? `<div class="drill-hint">🙈 <strong>Chế độ tự nhẩm:</strong> đáp án tiếng Anh ở <em>Bảng nhẩm phản xạ</em> đã bị che. Nhìn tiếng Việt → nói to câu tiếng Anh trong 3 giây → bấm vào phần mờ để kiểm tra.</div>`
        : "";
    content.innerHTML = `<div class="doc ${state.mode === "drill" ? "drill-mode" : ""}">${hint}${renderMarkdown(p.md)}</div>`;
    content.scrollTop = 0;

    // Bold English => click to speak
    content.querySelectorAll(".doc strong").forEach((el) => {
      const txt = el.textContent;
      if (/[a-z]/i.test(txt) && !VI_RE.test(txt)) {
        el.classList.add("say");
        el.title = getMp3(txt) ? "🎧 Nghe giọng thật (MP3)" : "🤖 Nghe giọng máy";
      }
    });

    // Drill answers
    let patHasMp3 = false;
    content.querySelectorAll(".drill-section li").forEach((li) => {
      const ans = li.querySelector(".answer");
      const btn = li.querySelector(".speak-btn");
      if (ans) ans.addEventListener("click", (e) => {
        e.stopPropagation();
        ans.classList.toggle("revealed");
      });
      if (btn && ans) {
        const s = ans.querySelector("strong");
        const txt = (s || ans).textContent;
        const isMp3 = Boolean(getMp3(txt));
        if (isMp3) patHasMp3 = true;
        btn.textContent = isMp3 ? "🎧" : "🤖";
        btn.title = isMp3 ? "Nghe giọng thật (MP3)" : "Nghe giọng máy (trình duyệt)";
        btn.addEventListener("click", () => speak(txt));
      }
    });
    setVoiceStatus(patHasMp3);

    const doneBtn = $("doneBtn");
    const isDone = state.done.has(p.id);
    doneBtn.textContent = isDone ? "✅ Đã thuộc" : "⚪ Đánh dấu đã thuộc";
    doneBtn.classList.toggle("on", isDone);
  }

  content.addEventListener("click", (e) => {
    const s = e.target.closest("strong.say");
    if (s && !e.target.closest(".answer:not(.revealed)")) speak(s.textContent);
  });

  // ---------- Flashcard view (ôn ngắt quãng) ----------
  const cardKey = (c) => `${c.pid}|${c.vi}`;
  const saveSrs = () => lsSet(LS_SRS, state.srs);

  function allCards(pats) {
    const out = [];
    pats.forEach((p) => p.drills.forEach((d) => out.push({ ...d, pid: p.id, title: p.title })));
    return out;
  }
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Thẻ đến hạn ôn + thẻ mới còn được học hôm nay (tối đa NEW_PER_DAY)
  function dueInfo() {
    const today = todayStr();
    const cards = allCards(DATA);
    const due = cards.filter((c) => {
      const s = state.srs[cardKey(c)];
      return s && s.due <= today;
    });
    const newToday = Object.values(state.srs).filter((s) => s.first === today).length;
    const fresh = cards.filter((c) => !state.srs[cardKey(c)]).slice(0, Math.max(0, NEW_PER_DAY - newToday));
    return { due, fresh };
  }

  function buildDeck() {
    const f = state.flash;
    let deck;
    if (f.scope === "due") {
      const { due, fresh } = dueInfo();
      deck = [...shuffle(due), ...fresh];
    } else {
      let pats = DATA;
      if (f.scope === "group") pats = groupPats();
      if (f.scope === "todo") pats = groupPats().filter((p) => !state.done.has(p.id));
      if (f.scope === "current") pats = [getPat(state.current)];
      deck = shuffle(allCards(pats));
    }
    Object.assign(f, { deck, idx: 0, revealed: false, rated: 0 });
  }

  const RATES = [
    { label: "😓 Khó", next: () => "gặp lại ngay" },
    { label: "🙂 Ổn", next: (b) => `${INTERVALS[Math.max(1, b)]} ngày` },
    { label: "✅ Đã nhớ", next: (b) => `${INTERVALS[Math.min(INTERVALS.length - 1, Math.max(2, b + 1))]} ngày` },
  ];

  function rate(level) {
    const f = state.flash;
    const c = f.deck[f.idx];
    if (!c || !f.revealed) return;
    const k = cardKey(c);
    const today = todayStr();
    const s = state.srs[k] || { box: 0, first: today };
    if (level === 0) s.box = 0;
    else if (level === 1) s.box = Math.max(1, s.box);
    else s.box = Math.min(INTERVALS.length - 1, Math.max(2, s.box + 1));
    s.due = todayStr(INTERVALS[s.box]);
    s.last = today;
    state.srs[k] = s;
    saveSrs();
    const log = lsGet("mau_cau_daylog", {});
    log[today] = (log[today] || 0) + 1;
    lsSet("mau_cau_daylog", log);
    if (level === 0) f.deck.splice(Math.min(f.idx + 4, f.deck.length), 0, c); // gặp lại sau vài thẻ
    f.rated++;
    moveFlash(1);
  }

  function renderFlash() {
    const f = state.flash;
    const { due, fresh } = dueInfo();
    const solid = Object.values(state.srs).filter((s) => s.box >= 3).length;
    const head = `
      <div class="flash-head">
        <div>
          <select id="flashScope">
            <option value="due" ${f.scope === "due" ? "selected" : ""}>📅 Cần ôn hôm nay (${due.length} ôn + ${fresh.length} mới)</option>
            <option value="group" ${f.scope === "group" ? "selected" : ""}>📂 Nhóm đang chọn (${groupPats().length} mẫu)</option>
            <option value="all" ${f.scope === "all" ? "selected" : ""}>Tất cả ${DATA.length} mẫu (ngẫu nhiên)</option>
            <option value="todo" ${f.scope === "todo" ? "selected" : ""}>Chỉ mẫu chưa thuộc (trong nhóm)</option>
            <option value="current" ${f.scope === "current" ? "selected" : ""}>Chỉ mẫu #${state.current}</option>
          </select>
          <span class="muted-sm">${f.deck.length && f.idx < f.deck.length ? `Thẻ ${f.idx + 1} / ${f.deck.length}` : ""} · 🧠 Nhớ chắc: ${solid} thẻ</span>
        </div>
        <button class="btn" id="shuffleBtn">🔀 Xáo lại</button>
      </div>`;

    const finished = f.scope === "due" && f.idx >= f.deck.length;
    if (!f.deck.length || finished) {
      const msg = f.deck.length
        ? `🎉 Xong phần ôn hôm nay! Bạn đã chấm ${f.rated} thẻ.<br><span class="muted-sm">Mai quay lại, thẻ đến hạn sẽ tự xuất hiện.</span>`
        : f.scope === "due"
        ? `🎉 Hôm nay không còn thẻ cần ôn.<br><span class="muted-sm">Muốn luyện thêm thì chọn "Tất cả" ở trên.</span>`
        : "Không có thẻ nào trong phạm vi này 🎉";
      content.innerHTML = `<div class="flash">${head}<div class="card"><div class="vi">${msg}</div>
        ${f.scope === "due" ? `<div class="card-actions"><button class="btn" id="fMore">⚡ Luyện thêm ngẫu nhiên</button></div>` : ""}</div></div>`;
      bindFlashHead();
      $("fMore")?.addEventListener("click", () => {
        f.scope = "all";
        buildDeck();
        renderFlash();
      });
      return;
    }
    if (f.idx >= f.deck.length) f.idx = 0;
    if (f.idx < 0) f.idx = f.deck.length - 1;
    const c = f.deck[f.idx];
    const s = state.srs[cardKey(c)];
    const box = s ? s.box : 0;
    const badge = s ? `<span class="box-badge">Hộp ${s.box}/5</span>` : `<span class="box-badge new">🆕 Thẻ mới</span>`;

    content.innerHTML = `
      <div class="flash">
        ${head}
        <div class="card">
          <div class="src">Mẫu #${c.pid}: <code>${esc(c.title)}</code> ${badge}</div>
          <div class="vi">${inline(c.vi)}</div>
          ${f.revealed ? `<div class="en">${inline(c.en)}</div>` : ""}
          ${f.revealed ? "" : `<div class="rec-hint">🗣️ Nói to câu tiếng Anh trước (bấm 🎙️ để ghi âm), rồi mới lật thẻ.</div>`}
          <div class="card-actions">
            ${recButtons()}
            ${
              f.revealed
                ? `<button class="btn" id="fSpeak">🔊 Nghe mẫu</button>
                   <button class="btn" id="fOpen">📖 Xem mẫu #${c.pid}</button>`
                : `<button class="btn btn-primary" id="fReveal">👁️ Lật đáp án & Nghe</button>`
            }
          </div>
          ${
            f.revealed
              ? `<div class="rate-row">${RATES.map(
                  (r, i) => `<button class="btn rate rate-${i}" data-rate="${i}">${r.label}<small>${r.next(box)} · phím ${i + 1}</small></button>`
                ).join("")}</div>`
              : ""
          }
        </div>
        <div class="kbd">Phím tắt: <b>Space</b> lật thẻ / chấm "Ổn" · <b>1 2 3</b> chấm Khó / Ổn / Đã nhớ · <b>←</b> <b>→</b> đổi thẻ · <b>R</b> nghe mẫu · <b>M</b> ghi âm · <b>P</b> nghe giọng tôi</div>
      </div>`;

    bindFlashHead();
    $("fReveal")?.addEventListener("click", () => {
      f.revealed = true;
      renderFlash();
      speak(plainEn(c.en));
    });
    $("fSpeak")?.addEventListener("click", () => speak(plainEn(c.en)));
    $("fRec")?.addEventListener("click", () => window.Recorder?.toggle());
    $("fMine")?.addEventListener("click", () => window.Recorder?.play());
    $("fOpen")?.addEventListener("click", () => {
      state.current = c.pid;
      setMode("read");
    });
    content.querySelectorAll("[data-rate]").forEach((b) => b.addEventListener("click", () => rate(Number(b.dataset.rate))));
  }

  function bindFlashHead() {
    $("flashScope")?.addEventListener("change", (e) => {
      state.flash.scope = e.target.value;
      buildDeck();
      renderFlash();
    });
    $("shuffleBtn")?.addEventListener("click", () => {
      buildDeck();
      renderFlash();
      toast("Đã xáo bộ thẻ!");
    });
  }

  function moveFlash(step) {
    state.flash.idx += step;
    state.flash.revealed = false;
    window.Recorder?.clear(); // bản ghi chỉ thuộc về thẻ hiện tại
    renderFlash();
  }

  // ---------- Ghi âm trong flashcard ----------
  function recButtons() {
    const r = window.Recorder?.state;
    if (!r) return "";
    const main =
      r.status === "recording"
        ? `<button class="btn rec-on" id="fRec">⏹ Dừng ghi (${r.seconds}s)</button>`
        : `<button class="btn" id="fRec">🎙️ ${r.status === "ready" ? "Ghi lại" : "Ghi âm"}</button>`;
    const mine = r.status === "ready" ? `<button class="btn" id="fMine">▶ Nghe giọng tôi</button>` : "";
    return main + mine;
  }
  window.addEventListener("recorder:change", () => {
    if (state.mode === "flash" && state.flash.deck.length) renderFlash();
    if (state.mode === "combo") renderCombo();
  });

  // ---------- Shadowing: nghe 1 câu → khoảng lặng để nói theo ----------
  const shadow = { playing: false, idx: 0, reps: 1, rep: 0, timer: null, run: 0 };
  const shadowList = () => getPat(state.current).drills.map((d) => ({ en: plainEn(d.en), vi: d.vi }));

  function renderShadow() {
    const p = getPat(state.current);
    location.hash = String(p.id);
    localStorage.setItem(LS_CUR, p.id);
    const list = shadowList();
    if (shadow.idx >= list.length) shadow.idx = 0;
    content.innerHTML = `
      <div class="shadow">
        <div class="shadow-head">
          <div>
            <h2>🎧 Shadowing — Mẫu #${p.id}: <code>${esc(p.title)}</code></h2>
            <p class="muted-sm">Nghe 1 câu → trong khoảng lặng, nói to theo đúng nhịp. Chỉnh giọng và tốc độ ở góc trên. Bấm vào câu để bắt đầu từ câu đó.</p>
          </div>
          <div class="shadow-ctrl">
            <select id="shReps" title="Số lần lặp mỗi câu">
              ${[1, 2, 3].map((n) => `<option value="${n}" ${shadow.reps === n ? "selected" : ""}>Mỗi câu ${n} lần</option>`).join("")}
            </select>
            <button class="btn btn-primary" id="shPlay">${shadow.playing ? "⏸ Dừng" : "▶ Bắt đầu"}</button>
          </div>
        </div>
        <div class="shadow-status" id="shStatus">Sẵn sàng · ${list.length} câu · phím <b>Space</b> để bắt đầu / dừng</div>
        <ol class="shadow-list">
          ${list.map((s, i) => `<li data-i="${i}" class="${i === shadow.idx ? "cur" : ""}"><div class="sh-en">${esc(s.en)}</div><div class="sh-vi">${inline(s.vi)}</div></li>`).join("")}
        </ol>
      </div>`;
    $("shPlay").addEventListener("click", toggleShadow);
    $("shReps").addEventListener("change", (e) => (shadow.reps = Number(e.target.value)));
    content.querySelectorAll(".shadow-list li").forEach((li) =>
      li.addEventListener("click", () => {
        const wasPlaying = shadow.playing;
        stopShadow();
        shadow.idx = Number(li.dataset.i);
        shadow.rep = 0;
        if (wasPlaying) startShadow();
        else {
          highlightShadow();
          speak(list[shadow.idx].en);
        }
      })
    );
    updateDoneBtn(p);
  }

  function highlightShadow() {
    content.querySelectorAll(".shadow-list li").forEach((li) => {
      const on = Number(li.dataset.i) === shadow.idx;
      li.classList.toggle("cur", on);
      if (on) li.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  }
  function setShadowStatus(html, phase) {
    const el = $("shStatus");
    if (!el) return;
    el.innerHTML = html;
    el.dataset.phase = phase || "";
  }

  function startShadow() {
    shadow.playing = true;
    shadow.run++;
    $("shPlay") && ($("shPlay").textContent = "⏸ Dừng");
    shadowStep(shadow.run);
  }
  function stopShadow() {
    shadow.playing = false;
    shadow.run++;
    clearTimeout(shadow.timer);
    stopSpeak();
    if ($("shPlay")) $("shPlay").textContent = "▶ Bắt đầu";
    setShadowStatus("⏸ Đã dừng · bấm ▶ hoặc phím <b>Space</b> để tiếp tục", "");
  }
  function toggleShadow() {
    shadow.playing ? stopShadow() : startShadow();
  }

  function shadowStep(run) {
    if (!shadow.playing || run !== shadow.run) return;
    const list = shadowList();
    if (shadow.idx >= list.length) {
      stopShadow();
      shadow.idx = 0;
      highlightShadow();
      setShadowStatus("🎉 Xong cả mẫu này! Bấm <b>Tiếp →</b> để sang mẫu sau.", "done");
      return;
    }
    highlightShadow();
    const n = `${shadow.idx + 1}/${list.length}${shadow.reps > 1 ? ` · lần ${shadow.rep + 1}/${shadow.reps}` : ""}`;
    setShadowStatus(`🔊 Nghe câu ${n}…`, "listen");
    speak(list[shadow.idx].en, (ms) => {
      if (!shadow.playing || run !== shadow.run) return;
      setShadowStatus(`🗣️ Đến lượt bạn — nói to theo! <span class="muted-sm">(câu ${n})</span>`, "you");
      shadow.timer = setTimeout(() => {
        shadow.rep++;
        if (shadow.rep >= shadow.reps) {
          shadow.rep = 0;
          shadow.idx++;
        }
        shadowStep(run);
      }, Math.max(1800, ms * 1.4));
    });
  }

  // ---------- Kiểm tra tuần: 10 câu Việt → Anh ----------
  const quiz = { items: [], idx: 0, results: [], source: "" };
  const QUIZ_N = 10;
  const CONTRACTIONS = [
    [/\bcan't\b/g, "can not"], [/\bcannot\b/g, "can not"], [/\bwon't\b/g, "will not"],
    [/n't\b/g, " not"], [/'m\b/g, " am"], [/'re\b/g, " are"], [/'s\b/g, " is"],
    [/'ll\b/g, " will"], [/'ve\b/g, " have"], [/'d\b/g, " would"],
  ];
  function words(s) {
    let t = norm(s).replace(/[’‘`]/g, "'");
    CONTRACTIONS.forEach(([re, rep]) => (t = t.replace(re, rep)));
    return t.replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).filter(Boolean);
  }
  function grade(input, answer) {
    const ans = words(answer);
    const bag = {};
    words(input).forEach((w) => (bag[w] = (bag[w] || 0) + 1));
    const missing = [];
    ans.forEach((w) => (bag[w] ? bag[w]-- : missing.push(w)));
    const score = ans.length ? (ans.length - missing.length) / ans.length : 0;
    return { score, missing };
  }

  function buildQuiz() {
    const weekAgo = todayStr(-7);
    const basePats = state.group === "all" ? DATA : groupPats();
    const cards = allCards(basePats);
    const seen = new Set();
    const pick = (arr) => arr.filter((c) => !seen.has(cardKey(c)) && seen.add(cardKey(c)));
    const scopeNote = state.group === "all" ? "" : ` [${groupLabel()}]`;
    let pool = pick(cards.filter((c) => (state.srs[cardKey(c)]?.last || "") >= weekAgo));
    quiz.source = "từ thẻ bạn ôn 7 ngày qua" + scopeNote;
    if (pool.length < QUIZ_N) {
      pool = pool.concat(pick(cards.filter((c) => state.done.has(c.pid))));
      if (pool.length >= QUIZ_N) quiz.source = "từ thẻ đã ôn + mẫu đã thuộc" + scopeNote;
    }
    if (pool.length < QUIZ_N) {
      pool = pool.concat(shuffle(pick(cards.slice())).slice(0, QUIZ_N - pool.length));
      quiz.source = (state.group === "all" ? "có thêm câu ngẫu nhiên (chưa ôn đủ 10 thẻ)" : "ngẫu nhiên trong nhóm đang chọn") + scopeNote;
    }
    quiz.items = shuffle(pool).slice(0, Math.min(QUIZ_N, pool.length));
    quiz.idx = 0;
    quiz.results = [];
    quiz.saved = false;
  }

  function renderQuiz() {
    if (quiz.idx >= quiz.items.length) return renderQuizSummary();
    const c = quiz.items[quiz.idx];
    const r = quiz.results[quiz.idx];
    const verdict = !r
      ? ""
      : r.ok === 1
      ? `<div class="verdict ok">✅ Chính xác!</div>`
      : r.ok === 0.5
      ? `<div class="verdict mid">🟡 Gần đúng (${Math.round(r.score * 100)}%)</div>`
      : r.ok === 0
      ? `<div class="verdict bad">❌ Chưa đúng${r.input ? ` (${Math.round(r.score * 100)}%)` : ""}</div>`
      : `<div class="verdict">🗣️ So câu bạn vừa nói với đáp án, rồi tự chấm:</div>`;
    const missing = r && r.missing && r.missing.length && r.ok !== 1 ? `<div class="muted-sm">Thiếu / sai từ: <b>${esc(r.missing.join(", "))}</b></div>` : "";
    const actions = !r
      ? `<button class="btn btn-primary" id="qCheck">Kiểm tra (Enter)</button>`
      : r.ok == null
      ? `<button class="btn" data-self="1">✅ Tôi nói đúng</button><button class="btn" data-self="0">❌ Chưa đúng</button>`
      : `<button class="btn" id="qSpeak">🔊 Nghe đáp án</button><button class="btn btn-primary" id="qNext">${quiz.idx + 1 < quiz.items.length ? "Câu tiếp →" : "Xem kết quả"} (Enter)</button>`;

    content.innerHTML = `
      <div class="flash">
        <div class="flash-head">
          <div><b>📝 Kiểm tra tuần</b> <span class="muted-sm">· Câu ${quiz.idx + 1}/${quiz.items.length} · ${quiz.source}</span></div>
          <button class="btn" id="qNew">🔄 Bài mới</button>
        </div>
        <div class="card">
          <div class="src">Mẫu #${c.pid}: <code>${esc(c.title)}</code></div>
          <div class="vi">${inline(c.vi)}</div>
          <input id="qInput" class="quiz-input" placeholder="Gõ câu tiếng Anh… (hoặc để trống, nói to rồi bấm Kiểm tra)" value="${esc(r?.input || "")}" ${r ? "disabled" : ""} autocomplete="off" spellcheck="false" />
          ${verdict}
          ${r ? `<div class="en">${inline(c.en)}</div>${missing}` : ""}
          <div class="card-actions">${actions}</div>
        </div>
        <div class="kbd">Không cần đúng từng chữ: đúng ≥ 85% số từ là đạt. Viết tắt (I'm = I am) được tính như nhau.</div>
      </div>`;

    const input = $("qInput");
    if (!r) {
      input.focus();
      input.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        e.stopPropagation(); // không để Enter này nhảy luôn sang câu tiếp
        checkQuiz();
      });
    }
    $("qCheck")?.addEventListener("click", checkQuiz);
    $("qNext")?.addEventListener("click", () => {
      quiz.idx++;
      renderQuiz();
    });
    $("qSpeak")?.addEventListener("click", () => speak(plainEn(c.en)));
    $("qNew").addEventListener("click", () => {
      buildQuiz();
      renderQuiz();
    });
    content.querySelectorAll("[data-self]").forEach((b) =>
      b.addEventListener("click", () => {
        r.ok = Number(b.dataset.self);
        renderQuiz();
      })
    );
  }

  function checkQuiz() {
    const c = quiz.items[quiz.idx];
    const input = $("qInput").value.trim();
    const answer = plainEn(c.en);
    if (!input) {
      quiz.results[quiz.idx] = { input: "", ok: null };
    } else {
      const { score, missing } = grade(input, answer);
      quiz.results[quiz.idx] = { input, score, missing, ok: score >= 0.85 ? 1 : score >= 0.6 ? 0.5 : 0 };
    }
    renderQuiz();
    speak(answer);
  }

  function renderQuizSummary() {
    const total = quiz.items.length;
    const score = quiz.results.reduce((a, r) => a + (r?.ok || 0), 0);
    if (!quiz.saved) {
      const log = lsGet("hub:quizLog", []);
      log.push({ date: todayStr(), score, total });
      lsSet("hub:quizLog", log.slice(-30));
      quiz.saved = true;
    }
    const wrong = quiz.items.map((c, i) => ({ c, r: quiz.results[i] })).filter((x) => (x.r?.ok || 0) < 1);
    const mood = score >= 8 ? "🎉 Tuyệt vời!" : score >= 5 ? "👍 Khá tốt!" : "💪 Cứ từ từ, tuần sau sẽ tốt hơn!";
    content.innerHTML = `
      <div class="flash">
        <div class="card">
          <div class="vi">${mood}</div>
          <div class="quiz-score">${score % 1 ? score.toFixed(1) : score} / ${total}</div>
          ${
            wrong.length
              ? `<div class="quiz-wrong"><b>Câu cần ôn lại:</b><ul>${wrong
                  .map((x) => `<li>${inline(x.c.vi)} → <span class="say-en" data-en="${esc(plainEn(x.c.en))}">${inline(x.c.en)} 🔊</span></li>`)
                  .join("")}</ul></div>`
              : ""
          }
          <div class="card-actions"><button class="btn btn-primary" id="qNew">🔄 Làm bài mới</button></div>
        </div>
      </div>`;
    $("qNew").addEventListener("click", () => {
      buildQuiz();
      quiz.saved = false;
      renderQuiz();
    });
    content.querySelectorAll(".say-en").forEach((el) => el.addEventListener("click", () => speak(el.dataset.en)));
  }

  // ---------- Combo 3-step speaking view ----------
  const COMBO_TOPICS = [
    { name: "💼 Công việc & Làm việc từ xa", q: "Do you prefer working from home or at the office? Why?" },
    { name: "✈️ Du lịch & Khám phá", q: "Where would you like to travel next, and what do you want to do there?" },
    { name: "🏃 Sức khỏe & Thói quen", q: "What do you usually do to stay healthy and manage stress?" },
    { name: "🍜 Ăn uống & Quán xá", q: "Do you prefer cooking at home or eating out with friends?" },
    { name: "🤖 Công nghệ & AI", q: "How has technology or AI changed your daily work and study?" },
    { name: "📚 Học tiếng Anh", q: "What is the hardest part of learning English for you, and how do you practice?" },
    { name: "💰 Quản lý tài chính", q: "Are you a saver or a spender? What are you saving up for?" },
    { name: "🌴 Cuối tuần lý tưởng", q: "How do you usually spend your weekends to recharge?" },
    { name: "🛍️ Mua sắm Online vs Trực tiếp", q: "Do you prefer shopping online or in physical stores?" },
    { name: "🚗 Giao thông & Di chuyển", q: "What is traffic like in your city, and how do you commute?" },
    { name: "🎬 Phim ảnh & Âm nhạc", q: "What kind of movies or music are you into lately?" },
    { name: "👨‍👩‍👧 Gia đình & Bạn bè", q: "How do you stay in touch with close friends and family?" },
    { name: "⏰ Quản lý thời gian", q: "Are you a morning person or a night owl? How do you plan your day?" },
    { name: "🌦️ Thời tiết & Mùa yêu thích", q: "What kind of weather do you enjoy most, and why?" },
    { name: "📱 Mạng xã hội", q: "What are the pros and cons of social media in your opinion?" },
    { name: "🎯 Mục tiêu năm nay", q: "What is one skill or goal you want to achieve this year?" },
  ];

  const combo = { topicIdx: 0, pats: [], timerId: null, secs: 30, running: false, pool: "s1" };
  const randOf = (arr) => arr[Math.floor(Math.random() * arr.length)];

  function stopComboTimer() {
    if (combo.timerId) clearInterval(combo.timerId);
    combo.timerId = null;
    combo.running = false;
  }

  function pickComboStep(stepIdx) {
    if (combo.pool === "all") {
      const pools = [
        DATA.filter((p) => (p.id >= 40 && p.id <= 61) || (p.id >= 121 && p.id <= 300)),
        DATA.filter((p) => (p.id >= 99 && p.id <= 120) || (p.id >= 436 && p.id <= 500)),
        DATA.filter((p) => (p.id >= 62 && p.id <= 77) || (p.id >= 301 && p.id <= 435)),
      ];
      return randOf(pools[stepIdx]);
    }
    const pools = [
      DATA.filter((p) => p.id >= 40 && p.id <= 61),  // Nhóm 5: Quan điểm & Cảm xúc
      DATA.filter((p) => p.id >= 99 && p.id <= 120), // Nhóm 8: Lý do, Ví dụ & So sánh
      DATA.filter((p) => p.id >= 62 && p.id <= 77),  // Nhóm 6: Thời gian, Trải nghiệm & Kế hoạch
    ];
    return randOf(pools[stepIdx]);
  }

  function buildCombo(newTopic = true) {
    stopComboTimer();
    combo.secs = 30;
    if (newTopic) combo.topicIdx = Math.floor(Math.random() * COMBO_TOPICS.length);
    combo.pats = [pickComboStep(0), pickComboStep(1), pickComboStep(2)];
  }

  function renderCombo() {
    if (combo.pats.length !== 3) buildCombo(true);
    const t = COMBO_TOPICS[combo.topicIdx];
    const labels = [
      "Bước 1 · Nêu quan điểm / Cảm xúc",
      "Bước 2 · Giải thích lý do / Ví dụ / So sánh",
      "Bước 3 · Mở rộng trải nghiệm / Kế hoạch",
    ];
    const stepsHtml = combo.pats
      .map((p, idx) => {
        const d = p.drills[0];
        const exEn = d ? plainEn(d.en) : p.title;
        return `
          <div class="combo-step">
            <div class="combo-step-head">
              <b>${labels[idx]}</b>
              <div>
                <button class="btn" data-reroll="${idx}" title="Đổi mẫu khác">🎲 Đổi mẫu</button>
                <button class="btn" data-open="${p.id}" title="Xem chi tiết mẫu">📖 #${p.id}</button>
              </div>
            </div>
            <div class="combo-pat"><code>${esc(p.title)}</code></div>
            ${d ? `<div class="combo-ex"><span>VD: ${inline(d.en)}</span><button class="speak-btn" data-say="${esc(exEn)}" title="Nghe ví dụ">🔊</button></div>` : ""}
          </div>`;
      })
      .join("");

    content.innerHTML = `
      <div class="flash">
        <div class="flash-head">
          <div>
            <select id="comboPool">
              <option value="s1" ${combo.pool === "s1" ? "selected" : ""}>⭐ Mẫu Chặng 1 (Cốt lõi 1–120)</option>
              <option value="all" ${combo.pool === "all" ? "selected" : ""}>🚀 Toàn bộ 500 mẫu (Mở rộng)</option>
            </select>
          </div>
          <div style="display:flex;gap:6px;align-items:center">
            <span class="combo-timer" id="comboTimer">⏱️ ${combo.secs}s</span>
            <button class="btn" id="comboTimerBtn">${combo.running ? "⏸️ Dừng" : "▶️ Đếm 30s"}</button>
            <button class="btn btn-primary" id="comboSpin">🎲 Đổi chủ đề + 3 mẫu</button>
          </div>
        </div>
        <div class="card">
          <div class="src">Chủ đề luyện nói liền mạch (ghép 3 câu thành đoạn 30 giây)</div>
          <div class="combo-topic">${t.name}</div>
          <div class="combo-q">💬 ${esc(t.q)} <button class="speak-btn" data-say="${esc(t.q)}" title="Nghe câu hỏi">🔊</button></div>
          <div class="combo-steps">${stepsHtml}</div>
          <div class="card-actions">${recButtons()}</div>
        </div>
        <div class="kbd">Mẹo: Bấm <b>🎙️ Ghi âm</b> hoặc <b>▶️ Đếm 30s</b> rồi nói nối liền cả 3 mẫu trên theo chủ đề, đừng dừng lại sửa ngữ pháp!</div>
      </div>`;

    $("comboPool").addEventListener("change", (e) => {
      combo.pool = e.target.value;
      buildCombo(false);
      renderCombo();
    });
    $("comboSpin").addEventListener("click", () => {
      buildCombo(true);
      renderCombo();
    });
    $("comboTimerBtn").addEventListener("click", () => {
      if (combo.running) {
        stopComboTimer();
        renderCombo();
        return;
      }
      if (combo.secs <= 0) combo.secs = 30;
      combo.running = true;
      renderCombo();
      combo.timerId = setInterval(() => {
        combo.secs--;
        const el = $("comboTimer");
        if (el) el.textContent = `⏱️ ${combo.secs}s`;
        if (combo.secs <= 0) {
          stopComboTimer();
          toast("⏰ Hết 30 giây! Làm tốt lắm 🎉");
          renderCombo();
        }
      }, 1000);
    });
    content.querySelectorAll("[data-reroll]").forEach((b) =>
      b.addEventListener("click", () => {
        const i = Number(b.dataset.reroll);
        combo.pats[i] = pickComboStep(i);
        renderCombo();
      })
    );
    content.querySelectorAll("[data-open]").forEach((b) =>
      b.addEventListener("click", () => {
        selectPattern(Number(b.dataset.open));
        setMode("read");
      })
    );
    content.querySelectorAll("[data-say]").forEach((b) =>
      b.addEventListener("click", () => speak(b.dataset.say))
    );
    $("fRec")?.addEventListener("click", () => window.Recorder?.toggle());
    $("fMine")?.addEventListener("click", () => window.Recorder?.play());
  }

  // ---------- Mode & navigation ----------
  const PER_PATTERN = ["read", "drill", "shadow"];

  function updateDoneBtn(p) {
    const isDone = state.done.has(p.id);
    $("doneBtn").textContent = isDone ? "✅ Đã thuộc" : "⚪ Đánh dấu đã thuộc";
    $("doneBtn").classList.toggle("on", isDone);
  }

  function renderCurrent() {
    if (state.mode === "shadow") renderShadow();
    else renderDoc();
  }

  function selectPattern(id) {
    if (shadow.playing) stopShadow();
    shadow.idx = 0;
    shadow.rep = 0;
    state.current = id;
  }

  function setMode(mode) {
    if (state.mode === "shadow" && mode !== "shadow") stopShadow();
    if (state.mode === "combo" && mode !== "combo") stopComboTimer();
    state.mode = mode;
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.mode === mode));
    const show = PER_PATTERN.includes(mode) ? "" : "none";
    $("prevBtn").style.display = $("nextBtn").style.display = $("doneBtn").style.display = show;
    if (mode === "flash") {
      buildDeck();
      renderFlash();
    } else if (mode === "quiz") {
      if (!quiz.items.length || quiz.idx >= quiz.items.length) {
        buildQuiz();
        quiz.saved = false;
      }
      renderQuiz();
    } else if (mode === "combo") {
      renderCombo();
    } else renderCurrent();
    renderList();
  }

  function go(step) {
    const list = filtered().length ? filtered() : DATA;
    let idx = list.findIndex((p) => p.id === state.current);
    idx = idx === -1 ? 0 : (idx + step + list.length) % list.length;
    selectPattern(list[idx].id);
    renderCurrent();
    renderList();
  }

  // ---------- Events ----------
  $("list").addEventListener("click", (e) => {
    const b = e.target.closest(".item");
    if (!b) return;
    selectPattern(Number(b.dataset.id));
    $("sidebar").classList.remove("open");
    if (!PER_PATTERN.includes(state.mode)) setMode("read");
    else {
      renderCurrent();
      renderList();
    }
  });

  $("search").addEventListener("input", (e) => {
    state.query = e.target.value;
    renderList();
  });

  $("groupFilter")?.addEventListener("change", (e) => {
    state.group = e.target.value;
    localStorage.setItem(LS_GROUP, state.group);
    renderList();
    if (state.mode === "flash" && (state.flash.scope === "group" || state.flash.scope === "todo")) {
      buildDeck();
      renderFlash();
    } else if (state.mode === "quiz") {
      buildQuiz();
      renderQuiz();
    }
  });

  document.querySelectorAll(".chip").forEach((c) =>
    c.addEventListener("click", () => {
      state.filter = c.dataset.filter;
      document.querySelectorAll(".chip").forEach((x) => x.classList.toggle("active", x === c));
      renderList();
    })
  );

  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => setMode(t.dataset.mode)));
  $("prevBtn").addEventListener("click", () => go(-1));
  $("nextBtn").addEventListener("click", () => go(1));
  $("menuBtn").addEventListener("click", () => $("sidebar").classList.toggle("open"));

  $("doneBtn").addEventListener("click", () => {
    const id = state.current;
    if (state.done.has(id)) state.done.delete(id);
    else {
      state.done.add(id);
      toast(`Đã đánh dấu thuộc mẫu #${id} ✅`);
    }
    saveDone();
    if (state.mode === "shadow") updateDoneBtn(getPat(id));
    else renderDoc();
    renderList();
  });

  function applyTheme() {
    document.documentElement.toggleAttribute("data-theme", state.theme === "dark");
    if (state.theme === "dark") document.documentElement.setAttribute("data-theme", "dark");
    $("themeBtn").textContent = state.theme === "dark" ? "☀️" : "🌙";
  }
  $("themeBtn").addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    localStorage.setItem("mau_cau_98_theme", state.theme);
    applyTheme();
  });

  window.addEventListener("keydown", (e) => {
    if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
    const k = e.key.toLowerCase();
    if (state.mode === "flash") {
      const f = state.flash;
      if (e.code === "Space") {
        e.preventDefault();
        if (!f.revealed) $("fReveal")?.click();
        else rate(1);
      } else if (f.revealed && ["1", "2", "3"].includes(e.key)) rate(Number(e.key) - 1);
      else if (e.key === "ArrowRight") moveFlash(1);
      else if (e.key === "ArrowLeft") moveFlash(-1);
      else if (k === "r" && f.revealed && f.deck[f.idx]) speak(plainEn(f.deck[f.idx].en));
      else if (k === "m") window.Recorder?.toggle();
      else if (k === "p") window.Recorder?.play();
      return;
    }
    if (state.mode === "quiz") {
      if (e.key === "Enter") $("qNext")?.click();
      return;
    }
    if (state.mode === "shadow" && e.code === "Space") {
      e.preventDefault();
      toggleShadow();
      return;
    }
    if (e.key === "ArrowRight") go(1);
    else if (e.key === "ArrowLeft") go(-1);
  });

  $("voiceAccent")?.addEventListener("change", () => {
    if (PER_PATTERN.includes(state.mode)) renderCurrent();
    else setVoiceStatus($("voiceAccent").value === "en-US");
  });

  // ---------- Init ----------
  if ($("groupFilter")) $("groupFilter").value = state.group;
  applyTheme();
  setMode("read");
})();
