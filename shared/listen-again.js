/*
 * Gắn nút "🎧 Nghe lại" vào tiêu đề từng Task, phát đúng track audio của phần đó.
 * Hộp audio chỉ nằm ở đầu thẻ, nên các Task "Listen again..." ở dưới trông như thiếu file nghe.
 * Dùng chung cho các app Tactics for Listening; tự chạy lại mỗi khi app render lại nội dung.
 */
(function () {
  const BTN_CLASS = 'listen-again-btn';

  // Nút nằm trên nền thẻ sáng, nên không dùng lại .audio-btn (chữ trắng cho nền tối)
  const style = document.createElement('style');
  style.textContent = `
    .${BTN_CLASS} {
      margin-left: 10px; vertical-align: middle; cursor: pointer;
      font-family: inherit; font-size: 12px; font-weight: 600; line-height: 1.4; padding: 4px 11px; border-radius: 999px;
      background: var(--primary-soft, #eff6ff); color: var(--primary, #2563eb);
      border: 1px solid var(--primary-border, #bfdbfe); white-space: nowrap;
    }
    .${BTN_CLASS}:hover { background: var(--primary, #2563eb); color: #fff; }
    .${BTN_CLASS}.active { background: var(--primary, #2563eb); color: #fff; border-color: var(--primary, #2563eb); }
  `;
  document.head.appendChild(style);

  function nearestAudioBox(task) {
    const card = task.closest('.card') || document;
    const boxes = Array.from(card.querySelectorAll('.audio-box'));
    if (!boxes.length) return null;
    let pick = boxes[0];
    for (const b of boxes) {
      if (b.compareDocumentPosition(task) & Node.DOCUMENT_POSITION_FOLLOWING) pick = b;
    }
    return pick;
  }

  function trackLabel(box) {
    const el = box.querySelector('.audio-track-badge span');
    return el ? el.textContent.replace(/^🎧\s*/, '').trim() : '';
  }

  function setPlaying(btn, on) {
    btn.textContent = on ? '⏸ Dừng' : '🎧 Nghe lại';
    btn.classList.toggle('active', on);
  }

  function enhance(root) {
    root.querySelectorAll('.task-block').forEach((task) => {
      const title = task.querySelector('.task-title');
      if (!title || title.querySelector('.' + BTN_CLASS)) return;
      const box = nearestAudioBox(task);
      if (!box) return;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = BTN_CLASS;
      const label = trackLabel(box);
      btn.title = 'Phát audio của phần này' + (label ? ' (' + label + ')' : '');
      setPlaying(btn, false);

      const audio = box.querySelector('audio');
      if (audio) {
        btn.addEventListener('click', () => {
          if (audio.paused) {
            document.querySelectorAll('audio').forEach((a) => { if (a !== audio) a.pause(); });
            audio.play();
          } else {
            audio.pause();
          }
        });
        audio.addEventListener('play', () => setPlaying(btn, true));
        audio.addEventListener('pause', () => setPlaying(btn, false));
        audio.addEventListener('ended', () => setPlaying(btn, false));
      } else {
        // Track chưa có MP3 gốc → dùng nút đọc TTS sẵn có của hộp audio
        const tts = box.querySelector('[data-action="tts-play"]');
        if (!tts) return;
        btn.textContent = '🔊 Nghe lại (giọng đọc)';
        btn.addEventListener('click', () => tts.click());
      }
      title.appendChild(btn);
    });
  }

  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; enhance(document); });
  });

  function start() {
    enhance(document);
    observer.observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
