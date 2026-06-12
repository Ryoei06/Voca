// ---- Storage ----
const STORAGE_KEY = "voca_decks";

function loadDecks() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}
function saveDecks(decks) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(decks));
}

let decks = loadDecks();
let state = { view: "home", deckId: null, reviewQueue: [], reviewIndex: 0, showBack: false };

// ---- Study log / stats ----
const LOG_KEY = "voca_log";
function loadLog() {
  try {
    return JSON.parse(localStorage.getItem(LOG_KEY)) || {};
  } catch {
    return {};
  }
}
function saveLog() {
  localStorage.setItem(LOG_KEY, JSON.stringify(studyLog));
}
let studyLog = loadLog(); // { "YYYY-MM-DD": { count: n, seconds: n } }

let reviewStart = null; // timestamp of current card start

function logReview(seconds) {
  const day = todayStr();
  if (!studyLog[day]) studyLog[day] = { count: 0, seconds: 0 };
  studyLog[day].count += 1;
  studyLog[day].seconds += seconds;
  saveLog();
}

function getStreak() {
  let streak = 0;
  let d = new Date();
  while (true) {
    const key = dateStr(d);
    if (studyLog[key] && studyLog[key].count > 0) {
      streak += 1;
      d.setDate(d.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

function formatSeconds(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  if (m === 0) return `${s}秒`;
  return `${m}分${s}秒`;
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function dateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
const todayStr = () => dateStr(new Date());

// ---- SRS scheduling (simplified SM-2) ----
function schedule(card, grade) {
  // grade: 0=again,1=hard,2=good,3=easy
  if (card.ef === undefined) card.ef = 2.5;
  if (card.interval === undefined) card.interval = 0;
  if (card.reps === undefined) card.reps = 0;

  if (grade === 0) {
    card.reps = 0;
    card.interval = 0; // due again today
    card.ef = Math.max(1.3, card.ef - 0.2);
  } else {
    card.reps += 1;
    if (card.reps === 1) {
      card.interval = grade === 1 ? 1 : grade === 2 ? 1 : 2;
    } else if (card.reps === 2) {
      card.interval = grade === 1 ? 3 : grade === 2 ? 4 : 6;
    } else {
      let factor = card.ef;
      if (grade === 1) factor *= 0.8;
      if (grade === 3) factor *= 1.3;
      card.interval = Math.round(card.interval * factor);
      if (card.interval < 1) card.interval = 1;
    }
    if (grade === 1) card.ef = Math.max(1.3, card.ef - 0.15);
    if (grade === 3) card.ef = card.ef + 0.15;
  }

  const due = new Date();
  due.setDate(due.getDate() + card.interval);
  card.due = dateStr(due);
}

function dueCount(deck) {
  const today = todayStr();
  return deck.cards.filter(c => !c.due || c.due <= today).length;
}

function startReview(deckId) {
  const deck = decks.find(d => d.id === deckId);
  const today = todayStr();
  state.deckId = deckId;
  state.reviewQueue = deck.cards.filter(c => !c.due || c.due <= today);
  state.reviewIndex = 0;
  state.showBack = false;
  state.view = "review";
  reviewStart = Date.now();
}

// ---- Rendering ----
const app = document.getElementById("app");

function render() {
  if (state.view === "home") renderHome();
  else if (state.view === "deckForm") renderDeckForm();
  else if (state.view === "deck") renderDeck();
  else if (state.view === "cardForm") renderCardForm();
  else if (state.view === "review") renderReview();
  else if (state.view === "stats") renderStats();
}

function renderHome() {
  let html = `
    <header>
      <h1>Voca</h1>
      <button class="text-btn record-icon" data-action="open-stats">学習記録</button>
    </header>`;

  if (decks.length === 0) {
    html += `<div class="empty">デッキがありません。<br>右下の + ボタンから作成してください。</div>`;
  } else {
    html += `<div class="deck-list">`;
    for (const deck of decks) {
      const due = dueCount(deck);
      html += `
        <div class="deck-card" data-action="open-deck" data-id="${deck.id}">
          <div>
            <div class="deck-name">${escapeHtml(deck.name)}</div>
            <div class="deck-meta">${deck.cards.length} 枚</div>
          </div>
          <div class="deck-actions">
            <span class="deck-badge ${due === 0 ? "zero" : ""}">${due}</span>
            <div class="menu-wrap">
              <button class="icon-btn" data-action="toggle-menu" data-id="${deck.id}">⚙</button>
              ${state.openMenuId === deck.id ? `
                <div class="dropdown-menu" data-stop>
                  <button data-action="edit-deck" data-id="${deck.id}">デッキを編集</button>
                  <button data-action="rename-deck" data-id="${deck.id}">名前を変更</button>
                  <button class="danger" data-action="delete-deck" data-id="${deck.id}">削除</button>
                </div>` : ""}
            </div>
          </div>
        </div>`;
    }
    html += `</div>`;
  }
  html += `<button class="fab fab-tooltip" data-action="new-deck" data-tooltip="新しいデッキを作成">+</button>`;
  app.innerHTML = html;
}

function renderDeckForm() {
  app.innerHTML = `
    <header>
      <span class="back" data-action="go-home">← 戻る</span>
      <h1>新しいデッキ</h1>
      <span></span>
    </header>
    <div class="form">
      <input id="deck-name" type="text" placeholder="デッキ名" autofocus>
      <button class="primary" data-action="save-deck">作成</button>
    </div>`;
  document.getElementById("deck-name").focus();
}

function renderDeck() {
  const deck = decks.find(d => d.id === state.deckId);
  if (!deck) { state.view = "home"; return render(); }
  const due = dueCount(deck);

  let html = `
    <header>
      <span class="back" data-action="go-home">← 戻る</span>
      <h1>${escapeHtml(deck.name)}</h1>
      <span></span>
    </header>`;

  html += `<div class="form" style="padding-bottom:0">
      <button class="primary" data-action="start-review" ${due === 0 ? "disabled style='opacity:0.5'" : ""}>
        復習を始める (${due})
      </button>
    </div>`;

  if (deck.cards.length === 0) {
    html += `<div class="empty">カードがありません。下のボタンで追加してください。</div>`;
  } else {
    html += `<div class="card-list">`;
    for (const card of deck.cards) {
      html += `
        <div class="card-item">
          <div>
            <div class="front">${escapeHtml(card.front)}</div>
            <div class="back">${escapeHtml(card.back)}</div>
          </div>
          <button class="icon-btn" data-action="delete-card" data-id="${card.id}">🗑</button>
        </div>`;
    }
    html += `</div>`;
  }

  html += `<button class="fab" data-action="new-card">+</button>`;
  app.innerHTML = html;
}

function renderCardForm() {
  app.innerHTML = `
    <header>
      <span class="back" data-action="go-deck">← 戻る</span>
      <h1>カード追加</h1>
      <span></span>
    </header>
    <div class="form">
      <input id="card-front" type="text" placeholder="表（問題）" autofocus>
      <textarea id="card-back" placeholder="裏（答え）"></textarea>
      <button class="primary" data-action="save-card">追加</button>
    </div>`;
  document.getElementById("card-front").focus();
}

function renderReview() {
  const deck = decks.find(d => d.id === state.deckId);
  if (!deck) { state.view = "home"; return render(); }

  if (state.reviewIndex >= state.reviewQueue.length) {
    app.innerHTML = `
      <header>
        <span class="back" data-action="go-home">← 戻る</span>
        <h1>${escapeHtml(deck.name)}</h1>
        <span></span>
      </header>
      <div class="empty">復習完了です！🎉</div>`;
    return;
  }

  const card = state.reviewQueue[state.reviewIndex];
  const progress = `${state.reviewIndex + 1} / ${state.reviewQueue.length}`;

  let html = `
    <header>
      <span class="back" data-action="go-home">← 戻る</span>
      <h1>${escapeHtml(deck.name)}</h1>
      <span></span>
    </header>
    <div class="review-area">
      <div class="progress">${progress}</div>
      <div class="flashcard" data-action="flip">
        <div class="flashcard-content">
          <div>${escapeHtml(card.front)}</div>
          ${state.showBack
            ? `<div class="back-text">${escapeHtml(card.back)}</div>`
            : `<div class="hint">タップして答えを表示</div>`}
        </div>
      </div>`;

  if (state.showBack) {
    html += `
      <div class="grade-buttons">
        <button class="g-again" data-action="grade" data-grade="0">もう一度<small>1分後</small></button>
        <button class="g-hard" data-action="grade" data-grade="1">難しい<small>1-3日</small></button>
        <button class="g-good" data-action="grade" data-grade="2">普通<small>数日</small></button>
        <button class="g-easy" data-action="grade" data-grade="3">簡単<small>長め</small></button>
      </div>`;
  }

  html += `</div>`;
  app.innerHTML = html;
}

function renderStats() {
  let html = `
    <header>
      <span class="back" data-action="go-home">← 戻る</span>
      <h1>学習記録</h1>
      <span></span>
    </header>`;

  const today = studyLog[todayStr()] || { count: 0, seconds: 0 };
  const streak = getStreak();

  // total stats
  let totalCount = 0, totalSeconds = 0;
  for (const day in studyLog) {
    totalCount += studyLog[day].count;
    totalSeconds += studyLog[day].seconds;
  }

  html += `
    <div class="stats-summary">
      <div class="stats-row"><span>今日の学習枚数</span><strong>${today.count} 枚</strong></div>
      <div class="stats-row"><span>今日の学習時間</span><strong>${formatSeconds(today.seconds)}</strong></div>
      <div class="stats-row"><span>継続日数</span><strong>${streak} 日</strong></div>
      <div class="stats-row"><span>総学習枚数</span><strong>${totalCount} 枚</strong></div>
      <div class="stats-row"><span>総学習時間</span><strong>${formatSeconds(totalSeconds)}</strong></div>
    </div>`;

  if (decks.length === 0) {
    html += `<div class="empty">デッキがありません。</div>`;
  } else {
    html += `<div class="deck-stats-list">`;
    for (const deck of decks) {
      const total = deck.cards.length;
      const newCount = deck.cards.filter(c => (c.reps || 0) === 0).length;
      const learning = deck.cards.filter(c => (c.reps || 0) > 0 && (c.interval || 0) < 21).length;
      const mature = deck.cards.filter(c => (c.interval || 0) >= 21).length;

      html += `
        <div class="deck-stat-card">
          <canvas class="pie" data-new="${newCount}" data-learning="${learning}" data-mature="${mature}" width="100" height="100"></canvas>
          <div class="deck-stat-info">
            <div class="deck-stat-name">${escapeHtml(deck.name)}</div>
            <div class="legend">
              <span><i class="dot dot-new"></i>未学習 ${newCount}</span>
              <span><i class="dot dot-learning"></i>学習中 ${learning}</span>
              <span><i class="dot dot-mature"></i>習得済み ${mature}</span>
            </div>
            <div class="deck-stat-total">全 ${total} 枚</div>
          </div>
        </div>`;
    }
    html += `</div>`;
  }

  app.innerHTML = html;

  // draw pie charts
  document.querySelectorAll(".pie").forEach(canvas => {
    const data = [
      { value: Number(canvas.dataset.new), color: "#ced4da" },
      { value: Number(canvas.dataset.learning), color: "#f08c00" },
      { value: Number(canvas.dataset.mature), color: "#2f9e44" },
    ];
    drawPie(canvas, data);
  });
}

function drawPie(canvas, data) {
  const ctx = canvas.getContext("2d");
  const total = data.reduce((s, d) => s + d.value, 0);
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  const r = Math.min(cx, cy) - 2;

  if (total === 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = "#eee";
    ctx.fill();
    return;
  }

  let start = -Math.PI / 2;
  for (const d of data) {
    if (d.value === 0) continue;
    const slice = (d.value / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, start, start + slice);
    ctx.closePath();
    ctx.fillStyle = d.color;
    ctx.fill();
    start += slice;
  }
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// ---- Event handling ----
app.addEventListener("click", (e) => {
  const target = e.target.closest("[data-action]");
  if (!target) {
    if (state.openMenuId !== null && state.view === "home") {
      state.openMenuId = null;
      render();
    }
    return;
  }
  const action = target.dataset.action;

  switch (action) {
    case "new-deck":
      state.view = "deckForm";
      render();
      break;

    case "go-home":
      state.view = "home";
      render();
      break;

    case "open-stats":
      state.view = "stats";
      render();
      break;

    case "save-deck": {
      const name = document.getElementById("deck-name").value.trim();
      if (!name) return;
      const deck = { id: uid(), name, cards: [] };
      decks.push(deck);
      saveDecks(decks);
      state.view = "home";
      render();
      break;
    }

    case "delete-deck": {
      e.stopPropagation();
      const id = target.dataset.id;
      const deck = decks.find(d => d.id === id);
      if (deck && confirm(`「${deck.name}」を削除しますか？`)) {
        decks = decks.filter(d => d.id !== id);
        saveDecks(decks);
        state.openMenuId = null;
        render();
      }
      break;
    }

    case "toggle-menu": {
      e.stopPropagation();
      const id = target.dataset.id;
      state.openMenuId = state.openMenuId === id ? null : id;
      render();
      break;
    }

    case "rename-deck": {
      e.stopPropagation();
      const id = target.dataset.id;
      const deck = decks.find(d => d.id === id);
      const name = prompt("新しいデッキ名", deck.name);
      if (name && name.trim()) {
        deck.name = name.trim();
        saveDecks(decks);
      }
      state.openMenuId = null;
      render();
      break;
    }

    case "open-deck":
      startReview(target.dataset.id);
      render();
      break;

    case "edit-deck": {
      e.stopPropagation();
      state.view = "deck";
      state.deckId = target.dataset.id;
      state.openMenuId = null;
      render();
      break;
    }

    case "go-deck":
      state.view = "deck";
      render();
      break;

    case "new-card":
      state.view = "cardForm";
      render();
      break;

    case "save-card": {
      const front = document.getElementById("card-front").value.trim();
      const back = document.getElementById("card-back").value.trim();
      if (!front || !back) return;
      const deck = decks.find(d => d.id === state.deckId);
      deck.cards.push({ id: uid(), front, back, due: null, ef: 2.5, interval: 0, reps: 0 });
      saveDecks(decks);
      state.view = "deck";
      render();
      break;
    }

    case "delete-card": {
      const id = target.dataset.id;
      const deck = decks.find(d => d.id === state.deckId);
      deck.cards = deck.cards.filter(c => c.id !== id);
      saveDecks(decks);
      render();
      break;
    }

    case "start-review":
      startReview(state.deckId);
      render();
      break;

    case "flip":
      state.showBack = !state.showBack;
      render();
      break;

    case "grade": {
      const grade = Number(target.dataset.grade);
      const card = state.reviewQueue[state.reviewIndex];
      schedule(card, grade);
      saveDecks(decks);
      const now = Date.now();
      logReview((now - reviewStart) / 1000);
      reviewStart = now;
      state.reviewIndex += 1;
      state.showBack = false;
      render();
      break;
    }
  }
});

render();
