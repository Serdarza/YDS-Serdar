// YDS Serdar — ana uygulama
import * as store from './storage.js';
import * as speech from './speech.js';
import { renderQuiz } from './quiz.js';

const APP_VERSION = '1.1.0';
const view = document.getElementById('view');
const PACK_SIZE = 50;
const TOTAL_PACKS = 20;
let WORDS = [];
const byId = new Map();
let IMAGES = new Set();
let keyHandler = null;
let deferredInstall = null;

// ---------- yardımcılar ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fold = (s) => String(s || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
const imgName = (p) => p.split('/').pop().replace(/\.webp$/, '');
const hasImage = (w) => IMAGES.has(imgName(w.image));
const settings = () => store.settings();

function media(w, { showHook = false, hideHook = false, eager = false } = {}) {
  const badge = showHook ? `<div class="hook-badge">💡 ${esc(w.mnemonicHook)}</div>` : '';
  if (hasImage(w)) {
    return `<div class="media">${badge}<img src="${esc(w.image)}" alt="${esc(w.word)} için hafıza görseli: ${esc(w.mnemonicHook)}" width="800" height="450" decoding="async" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'}></div>`;
  }
  return `<div class="media">${rebus(w, { reveal: showHook && !hideHook })}</div>`;
}

const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('tr', { granularity: 'grapheme' }) : null;
const graphemes = (s) => (segmenter ? [...segmenter.segment(s)].length : Array.from(s).length);

/** Görsel yokken: çağrışım nesnesi ➜ anlam, aynı sahnede (rebus kart) */
function rebus(w, { reveal = false } = {}) {
  const r = w.rebus || { hook: w.emoji, meaning: '', scene: '', cue: '' };
  const label = reveal ? `${w.mnemonicHook} çağrışımı: ${r.cue}` : `${w.word} için hafıza sahnesi`;
  const n = graphemes(r.meaning || w.emoji);
  return `<div class="rebus ${reveal ? 'on' : ''} rb-n${Math.min(n, 3)}" role="img" aria-label="${esc(label)}">
    ${r.scene ? `<span class="rb-scene" aria-hidden="true">${r.scene}</span>` : ''}
    <div class="rb-stage" aria-hidden="true">
      <figure class="rb-item rb-hook">
        <div class="rb-disc"><span class="rb-e">${r.hook}</span></div>
        <figcaption>${reveal ? esc(w.mnemonicHook) : '?'}</figcaption>
      </figure>
      <span class="rb-arrow"><i></i><i></i><i></i></span>
      <figure class="rb-item rb-mean">
        <div class="rb-disc"><span class="rb-e">${r.meaning || w.emoji}</span></div>
        <figcaption>${reveal ? esc(r.cue) : '?'}</figcaption>
      </figure>
    </div>
  </div>`;
}
function thumb(w) {
  return `<span class="thumb" style="--accent:${w.accentColor}">${
    hasImage(w) ? `<img src="${esc(w.thumb)}" alt="" width="56" height="56" loading="lazy" decoding="async">` : `<span aria-hidden="true">${w.rebus?.hook || w.emoji}</span>`
  }</span>`;
}

let toastTimer;
function toast(msg, action) {
  const t = document.getElementById('toast');
  t.innerHTML = `<span>${esc(msg)}</span>`;
  if (action) {
    const b = document.createElement('button');
    b.className = 'btn small primary';
    b.textContent = action.label;
    b.addEventListener('click', action.run);
    t.appendChild(b);
  }
  t.hidden = false;
  clearTimeout(toastTimer);
  if (!action) toastTimer = setTimeout(() => (t.hidden = true), 2800);
}

function confirmBox(title, text, okLabel = 'Onayla') {
  return new Promise((resolve) => {
    const m = document.getElementById('modal');
    const ok = document.getElementById('modalOk');
    const cancel = document.getElementById('modalCancel');
    const prev = document.activeElement;
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalText').textContent = text;
    ok.textContent = okLabel;
    m.hidden = false;
    cancel.focus();
    const close = (v) => {
      m.hidden = true;
      ok.removeEventListener('click', yes);
      cancel.removeEventListener('click', no);
      m.removeEventListener('keydown', onKey);
      prev?.focus?.();
      resolve(v);
    };
    const yes = () => close(true);
    const no = () => close(false);
    const onKey = (e) => {
      if (e.key === 'Escape') no();
      if (e.key === 'Tab') {
        e.preventDefault();
        (document.activeElement === ok ? cancel : ok).focus();
      }
    };
    ok.addEventListener('click', yes);
    cancel.addEventListener('click', no);
    m.addEventListener('keydown', onKey);
  });
}

function onKey(fn) {
  keyHandler = fn;
}
document.addEventListener('keydown', (e) => {
  if (!document.getElementById('modal').hidden) return;
  if (e.target.closest('input, select, textarea')) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  keyHandler?.(e);
});

function refreshHeader() {
  document.querySelector('#streakPill b').textContent = store.currentStreak();
  document.querySelector('#xpPill b').textContent = store.getState().stats.xp;
}

function speakWord(w, slow = false) {
  speech.speak(w.lemma, { lang: settings().accent, rate: settings().rate, slow });
}

const ctx = {
  get words() { return WORDS; },
  byId, media, hasImage, toast, confirm: confirmBox, onKey, refreshHeader, settings,
};

// ---------- yönlendirme ----------
function route() {
  keyHandler = null;
  speech.stop();
  const hash = location.hash.replace(/^#\/?/, '') || 'home';
  const [page, ...rest] = hash.split('/');
  const tab = { home: 'home', cards: 'cards', study: 'cards', quiz: 'quiz', profile: 'profile' }[page] || 'home';
  document.querySelectorAll('.tabbar a').forEach((a) => (a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  view.style.animation = 'none';
  void view.offsetWidth;
  view.style.animation = '';
  if (page === 'cards') renderCardsHub();
  else if (page === 'study') startStudy(rest);
  else if (page === 'quiz') renderQuiz(view, ctx, rest[0]);
  else if (page === 'profile') renderProfile();
  else renderHome();
  refreshHeader();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

// ---------- ana sayfa ----------
const POS_FILTERS = [
  { id: 'all', label: 'Tümü' },
  { id: 'Fiil', label: 'Fiil' },
  { id: 'İsim', label: 'İsim' },
  { id: 'Sıfat', label: 'Sıfat' },
  { id: 'Zarf', label: 'Zarf' },
  { id: 'other', label: 'Kalıp / Diğer' },
  { id: 'fav', label: '⭐ Favoriler' },
];
const poolState = { q: '', filter: 'all' };

function renderHome() {
  const goal = settings().dailyGoal;
  const done = store.todayStats().reviewed;
  const pct = Math.min(1, done / goal);
  const C = 2 * Math.PI * 50;
  const c = store.counts(WORDS);
  const dailyN = store.dailyQueue(WORDS).length;
  const streak = store.currentStreak();
  view.innerHTML = `
    <section class="card hero" aria-label="Günlük hedef">
      <div class="ring">
        <svg width="118" height="118" viewBox="0 0 118 118" aria-hidden="true">
          <defs><linearGradient id="goldGrad" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset="1" stop-color="#e3a92b"/></linearGradient></defs>
          <circle class="track" cx="59" cy="59" r="50" fill="none" stroke-width="11"/>
          <circle class="bar" cx="59" cy="59" r="50" fill="none" stroke-width="11" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-off="${C * (1 - pct)}"/>
        </svg>
        <div class="ring-center"><b>${done}/${goal}</b><small>bugün</small></div>
      </div>
      <div>
        <h1>${done >= goal ? 'Hedef tamam! 🎯' : 'Bugünkü hedefin'}</h1>
        <p>${done >= goal ? 'Harika iş. İstersen biraz daha devam et.' : `${goal - done} kart daha ile günlük hedefini tamamla.`}</p>
        <div class="hero-badges">
          <span class="pill">🔥 <b>${streak}</b> gün seri</span>
          <span class="pill">✨ <b>${store.getState().stats.xp}</b> XP</span>
        </div>
      </div>
    </section>

    <section class="section stats" aria-label="İstatistikler">
      <div class="card stat good"><b>${c.learned}</b><span>Öğrenilen</span></div>
      <div class="card stat warn"><b>${c.due}</b><span>Tekrar Bekleyen</span></div>
      <div class="card stat bad"><b>${c.hard}</b><span>Zorlanılan</span></div>
    </section>

    <section class="section" aria-labelledby="qsH">
      <div class="section-head"><h2 id="qsH">Hızlı başlangıç</h2></div>
      <div class="quick">
        <a class="card main" href="#/study/daily"><span class="qi" aria-hidden="true">📅</span><span><b>Günün Tekrarı</b><br><small>${dailyN ? `${dailyN} kart seni bekliyor` : 'Bugünlük her şey tamam'}</small></span><span class="go" aria-hidden="true">→</span></a>
        <a class="card" href="#/study/new"><span class="qi" aria-hidden="true">🌱</span><b>Yeni Kelimeler</b><small>Sıradaki paketten</small></a>
        <a class="card" href="#/study/hard"><span class="qi" aria-hidden="true">🧗</span><b>Zorlandıklarım</b><small>${c.hard} kelime</small></a>
        <a class="card" href="#/quiz/quick"><span class="qi" aria-hidden="true">⚡</span><b>Hızlı Sınav</b><small>10 soru, anlam</small></a>
        <a class="card" href="#/quiz"><span class="qi" aria-hidden="true">🧩</span><b>YDS Soruları</b><small>Cümle tamamlama</small></a>
      </div>
    </section>

    <section class="section" aria-labelledby="pkH">
      <div class="section-head"><h2 id="pkH">Paketler</h2><small>${WORDS.length}/1000 kelime yüklü</small></div>
      <div class="packs">${packCards()}</div>
    </section>

    <section class="section" aria-labelledby="poolH">
      <div class="section-head"><h2 id="poolH">Kelime havuzu</h2><small id="poolCount"></small></div>
      <div class="search"><span aria-hidden="true">🔎</span><input id="poolSearch" type="search" placeholder="Kelime, anlam veya çağrışım ara…" aria-label="Kelime havuzunda ara" value="${esc(poolState.q)}" autocomplete="off"></div>
      <div class="chips" role="group" aria-label="Tür filtresi">
        ${POS_FILTERS.map((f) => `<button type="button" class="chip" data-f="${f.id}" aria-pressed="${poolState.filter === f.id}">${f.label}</button>`).join('')}
      </div>
      <ul class="wlist" id="wlist"></ul>
      <div class="sentinel" id="sentinel"></div>
    </section>`;

  requestAnimationFrame(() => {
    const bar = view.querySelector('.ring .bar');
    if (bar) bar.style.strokeDashoffset = bar.dataset.off;
  });
  const input = view.querySelector('#poolSearch');
  let t;
  input.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => { poolState.q = input.value; renderPool(); }, 120);
  });
  view.querySelectorAll('[data-f]').forEach((b) =>
    b.addEventListener('click', () => {
      poolState.filter = b.dataset.f;
      view.querySelectorAll('[data-f]').forEach((x) => x.setAttribute('aria-pressed', x === b));
      renderPool();
    }),
  );
  renderPool();
}

function packCards() {
  let html = '';
  for (let p = 1; p <= TOTAL_PACKS; p++) {
    const ws = WORDS.filter((w) => w.pack === p);
    const learned = ws.filter((w) => store.isLearned(store.prog(w.id))).length;
    const from = (p - 1) * PACK_SIZE + 1;
    if (!ws.length) {
      html += `<div class="card pack locked" aria-label="Paket ${p} hazırlanıyor"><div class="ph"><span>Paket ${p}</span><span>⏳</span></div><b>${from}–${p * PACK_SIZE}</b><div class="progress"><i style="width:0"></i></div></div>`;
      continue;
    }
    const pct = Math.round((learned / PACK_SIZE) * 100);
    html += `<a class="card pack" href="#/study/pack/${p}" aria-label="Paket ${p}: ${learned} / ${ws.length} öğrenildi">
      <div class="ph"><span>Paket ${p}</span><span>${learned}/${ws.length}</span></div>
      <b>${esc(ws[0].lemma)} → ${esc(ws.at(-1).lemma)}</b>
      <div class="progress"><i style="width:${pct}%"></i></div></a>`;
  }
  return html;
}

let poolObserver;
function renderPool() {
  const list = view.querySelector('#wlist');
  if (!list) return;
  const q = fold(poolState.q.trim());
  const f = poolState.filter;
  const favs = new Set(store.getState().favorites);
  const items = WORDS.filter((w) => {
    if (f === 'fav' && !favs.has(w.id)) return false;
    if (f === 'other' && /^(Fiil|İsim|Sıfat|Zarf)/.test(w.pos)) return false;
    if (!['all', 'fav', 'other'].includes(f) && !w.pos.startsWith(f)) return false;
    if (!q) return true;
    return (w._s ||= fold(`${w.lemma} ${w.word} ${w.meaning} ${w.mnemonicHook} ${w.synonyms.join(' ')}`)).includes(q);
  });
  view.querySelector('#poolCount').textContent = `${items.length} kelime`;
  list.innerHTML = items.length ? '' : `<li class="empty"><span class="big">🔍</span>${f === 'fav' ? 'Henüz favori eklemedin. Kartlarda ☆ simgesine dokun.' : 'Eşleşen kelime bulunamadı.'}</li>`;
  let shown = 0;
  const CHUNK = 40;
  const more = () => {
    const slice = items.slice(shown, shown + CHUNK);
    list.insertAdjacentHTML('beforeend', slice.map(rowHTML).join(''));
    shown += slice.length;
  };
  more();
  poolObserver?.disconnect();
  poolObserver = new IntersectionObserver((ents) => {
    if (ents.some((e) => e.isIntersecting) && shown < items.length) more();
  }, { rootMargin: '600px' });
  poolObserver.observe(view.querySelector('#sentinel'));
}
function rowHTML(w) {
  const p = store.prog(w.id);
  const box = p ? p.box : -1;
  return `<li><a class="wrow" href="#/study/word/${w.id}">
    ${thumb(w)}
    <span class="wmain"><b lang="en">${esc(w.word)}</b><span>${esc(w.meaning)}</span></span>
    <span class="wside"><span>${w.no}</span><span class="box-dots" aria-label="${box < 0 ? 'yeni' : `kutu ${box}`}">${[1, 2, 3, 4, 5, 6].map((i) => `<i class="${box >= i ? 'on' : ''}"></i>`).join('')}</span></span>
  </a></li>`;
}

// ---------- kart merkezi ----------
function renderCardsHub() {
  const c = store.counts(WORDS);
  const dailyN = store.dailyQueue(WORDS).length;
  const favN = store.getState().favorites.length;
  view.innerHTML = `
    <div class="section-head"><h2>🃏 Kartlar</h2><small>Aktif hatırlama + aralıklı tekrar</small></div>
    <div class="quick">
      <a class="card main" href="#/study/daily"><span class="qi" aria-hidden="true">📅</span><span><b>Günün Tekrarı</b><br><small>${dailyN} kart · önce vadesi gelenler</small></span><span class="go" aria-hidden="true">→</span></a>
      <a class="card" href="#/study/new"><span class="qi" aria-hidden="true">🌱</span><b>Yeni Kelimeler</b><small>${WORDS.length - c.learned} öğrenilmemiş</small></a>
      <a class="card" href="#/study/hard"><span class="qi" aria-hidden="true">🧗</span><b>Zorlandıklarım</b><small>${c.hard} kelime</small></a>
      <a class="card" href="#/study/fav"><span class="qi" aria-hidden="true">⭐</span><b>Favoriler</b><small>${favN} kelime</small></a>
      <a class="card" href="#/study/due"><span class="qi" aria-hidden="true">⏰</span><b>Tekrar Bekleyen</b><small>${c.due} kelime</small></a>
    </div>
    <div class="section"><div class="section-head"><h2>Paket seç</h2></div><div class="packs">${packCards()}</div></div>
    <div class="card guide section">
      <h3>Nasıl çalışır?</h3>
      <ol>
        <li><b>Kelimeye ve görsele bak</b>, anlamını tahmin et, sonra karta dokun.</li>
        <li><b>Anlam ve çağrışım</b> açılır. Tekrar dokunursan örnek cümle ve sınav tüyosu gelir.</li>
        <li>Kendini değerlendir: <b>Tekrar Et</b> (← kaydır), <b>Kararsızım</b>, <b>Biliyorum</b> (→ kaydır).</li>
        <li>Klavye: <b>Boşluk</b> çevir, <b>1 / 2 / 3</b> değerlendir.</li>
      </ol>
    </div>`;
}

// ---------- çalışma oturumu ----------
let session = null;

function startStudy([kind, arg]) {
  let ids = [];
  let title = '';
  if (kind === 'daily') { ids = store.dailyQueue(WORDS); title = 'Günün Tekrarı'; }
  else if (kind === 'new') { ids = store.newWords(WORDS, Math.max(10, settings().dailyGoal)); title = 'Yeni Kelimeler'; }
  else if (kind === 'hard') { ids = store.strugglingWords(WORDS); title = 'Zorlandıklarım'; }
  else if (kind === 'due') { ids = WORDS.filter((w) => store.isDue(store.prog(w.id))).map((w) => w.id); title = 'Tekrar Bekleyen'; }
  else if (kind === 'fav') { ids = store.getState().favorites.filter((id) => byId.has(id)); title = 'Favoriler'; }
  else if (kind === 'pack') {
    const p = +arg;
    const ws = WORDS.filter((w) => w.pack === p);
    // önce vadesi gelen / yeni olanlar, sonra diğerleri
    const now = Date.now();
    const pri = (w) => { const pr = store.prog(w.id); return !pr ? 1 : pr.due <= now ? 0 : 2; };
    ids = ws.slice().sort((a, b) => pri(a) - pri(b) || a.no - b.no).map((w) => w.id);
    title = `Paket ${p}`;
  } else if (kind === 'word') { ids = byId.has(arg) ? [arg] : []; title = 'Kelime kartı'; }
  else if (kind === 'ids') { ids = (arg || '').split(',').filter((id) => byId.has(id)); title = 'Yanlışlarım'; }

  session = { kind, title, queue: ids, i: 0, step: 0, total: ids.length, results: { good: 0, hard: 0, again: 0 }, xp: 0, single: kind === 'word' };
  if (!ids.length) {
    const msg = {
      daily: ['🎉', 'Bugünlük tekrarın bitti!', 'Yeni kelimelere geçebilir ya da sınav çözebilirsin.'],
      hard: ['💪', 'Zorlandığın kelime yok', 'Kartlarda “Tekrar Et” dediğin kelimeler burada toplanır.'],
      fav: ['⭐', 'Favori listen boş', 'Kart üzerindeki ☆ simgesiyle kelime ekleyebilirsin.'],
      due: ['⏰', 'Tekrar bekleyen kelime yok', 'Harika! Planın güncel.'],
      new: ['🏁', 'Tüm kelimeleri gördün', 'Şimdi tekrar ve sınavlarla pekiştir.'],
    }[kind] || ['🤷', 'Kart bulunamadı', ''];
    view.innerHTML = `<div class="card done"><span class="big" aria-hidden="true">${msg[0]}</span><h2>${msg[1]}</h2><p class="muted">${msg[2]}</p>
      <div class="row"><a class="btn primary" href="#/study/new">🌱 Yeni kelimeler</a><a class="btn" href="#/quiz">📝 Sınav</a></div></div>`;
    return;
  }
  renderCard(true);
}

function renderCard(first = false) {
  const s = session;
  if (s.i >= s.queue.length) return renderSessionDone();
  const w = byId.get(s.queue[s.i]);
  if (first || s.step === 0) s.step = settings().showMeaningFirst ? 1 : 0;
  const fav = store.isFav(w.id);
  const p = store.prog(w.id);
  const canGrade = s.step >= 1;
  const sp = speech.supported();
  const highlighted = w.cloze ? esc(w.exampleEn).replace(esc(w.cloze), `<mark>${esc(w.cloze)}</mark>`) : esc(w.exampleEn);

  view.innerHTML = `
    <div class="session-head">
      <a class="icon-btn" href="#/cards" aria-label="Oturumu kapat">✕</a>
      <div class="progress" role="progressbar" aria-label="${esc(s.title)} ilerlemesi" aria-valuemin="0" aria-valuemax="${s.queue.length}" aria-valuenow="${s.i}"><i style="width:${(s.i / s.queue.length) * 100}%"></i></div>
      <small>${s.single ? esc(s.title) : `${s.i + 1}/${s.queue.length}`}</small>
    </div>
    <div class="flash-wrap">
      <article class="flash enter" id="flash" style="--accent:${w.accentColor}" tabindex="0" aria-label="${esc(w.word)} kartı. ${s.step === 0 ? 'Anlamı görmek için dokun veya boşluk tuşuna bas.' : ''}">
        <span class="swipe-hint left" aria-hidden="true">TEKRAR ↺</span>
        <span class="swipe-hint right" aria-hidden="true">BİLİYORUM ✓</span>
        ${media(w, { showHook: s.step >= 1, eager: true })}
        <div class="flash-body">
          <div class="flash-top">
            <span class="pos">${esc(w.pos)}</span>
            <span class="muted" style="font-size:12px">#${w.no} · Paket ${w.pack}${p ? ` · Kutu ${p.box}` : ' · Yeni'}</span>
          </div>
          <h2 class="word" lang="en">${esc(w.word)}</h2>
          <div class="pron"><span lang="en">${esc(w.phonetic)}</span><span class="tr">🇹🇷 ${esc(w.trPronunciation)}</span></div>
          <div class="audio-row">
            <button type="button" class="btn small" data-act="say" ${sp ? '' : 'disabled'} aria-label="Kelimeyi dinle">🔊 Dinle</button>
            <button type="button" class="btn small" data-act="slow" ${sp ? '' : 'disabled'} aria-label="Kelimeyi yavaş dinle">🐢 Yavaş</button>
            <button type="button" class="icon-btn" data-act="fav" aria-pressed="${fav}" aria-label="${fav ? 'Favorilerden çıkar' : 'Favorilere ekle'}" style="margin-left:auto">${fav ? '⭐' : '☆'}</button>
          </div>
          ${s.step === 0 ? `<button type="button" class="reveal" data-act="next">🤔 Anlamını tahmin et, sonra dokun</button>` : ''}
          ${s.step >= 1 ? `
            <div class="step">
              <div class="meaning">${esc(w.meaning)}</div>
              <div class="mnemo"><div class="lbl">💡 Hafıza çağrışımı: ${esc(w.mnemonicHook)}</div><p>${esc(w.mnemonicSentence)}</p></div>
              ${s.step === 1 ? `<button type="button" class="tap-more" data-act="next">📖 Örnek cümle ve sınav tüyosu için dokun</button>` : ''}
            </div>` : ''}
          ${s.step >= 2 ? `
            <div class="detail step">
              <div class="blk"><h3>Örnek cümle <button type="button" class="btn small" data-act="sent" ${sp ? '' : 'disabled'} aria-label="Örnek cümleyi dinle">🔊 Cümleyi dinle</button></h3>
                <p class="en" lang="en">${highlighted}</p><p class="trx">${esc(w.exampleTr)}</p></div>
              ${w.synonyms.length || w.antonyms.length ? `<div class="blk"><h3>Eş / Zıt anlamlılar</h3><div class="tags" lang="en">
                ${w.synonyms.map((x) => `<span class="tag">= ${esc(x)}</span>`).join('')}
                ${w.antonyms.map((x) => `<span class="tag anti">≠ ${esc(x)}</span>`).join('')}</div></div>` : ''}
              <div class="blk"><h3>🎯 Sınav tüyosu</h3><p class="tip">${esc(w.examTip)}</p></div>
              ${w.suffixRule ? `<div><span class="suffix">🧬 ${esc(w.suffixRule)}</span></div>` : ''}
              ${w.pdfExamples.length || w.pdfRelated.length ? `<div class="blk"><h3>📄 Kaynaktan not</h3>${[...w.pdfExamples, ...w.pdfRelated].map((x) => `<p class="pdf-note">• ${esc(x)}</p>`).join('')}</div>` : ''}
            </div>` : ''}
        </div>
      </article>
    </div>
    <div class="grade" role="group" aria-label="Kendini değerlendir">
      <button type="button" class="again" data-grade="again" ${canGrade ? '' : 'disabled'}>Tekrar Et<small>1 · ←</small></button>
      <button type="button" class="hard" data-grade="hard" ${canGrade ? '' : 'disabled'}>Kararsızım<small>2 · 12 sa</small></button>
      <button type="button" class="good" data-grade="good" ${canGrade ? '' : 'disabled'}>Biliyorum<small>3 · →</small></button>
    </div>
    <p class="grade-hint">${canGrade ? 'Sağa kaydır: Biliyorum · Sola kaydır: Tekrar Et' : 'Değerlendirme, anlamı açtıktan sonra aktif olur.'}</p>`;

  const flash = view.querySelector('#flash');
  if (!first) flash.classList.remove('enter');
  view.querySelectorAll('[data-act]').forEach((b) =>
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const a = b.dataset.act;
      if (a === 'say') speakWord(w);
      else if (a === 'slow') speakWord(w, true);
      else if (a === 'sent') speech.speak(w.exampleEn, { lang: settings().accent, rate: settings().rate });
      else if (a === 'fav') {
        const on = store.toggleFav(w.id);
        b.setAttribute('aria-pressed', on);
        b.textContent = on ? '⭐' : '☆';
        b.setAttribute('aria-label', on ? 'Favorilerden çıkar' : 'Favorilere ekle');
        toast(on ? 'Favorilere eklendi ⭐' : 'Favorilerden çıkarıldı');
      } else if (a === 'next') advance();
    }),
  );
  view.querySelectorAll('[data-grade]').forEach((b) => b.addEventListener('click', () => doGrade(b.dataset.grade)));
  attachSwipe(flash);
  onKey((e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      if (e.target.closest('button, a') && e.target !== flash) return;
      e.preventDefault();
      advance();
    } else if (session.step >= 1) {
      if (e.key === '1' || e.key === 'ArrowLeft') doGrade('again');
      else if (e.key === '2') doGrade('hard');
      else if (e.key === '3' || e.key === 'ArrowRight') doGrade('good');
    }
  });
  if (first && settings().autoSpeak) setTimeout(() => speakWord(w), 300);
  if (!first) flash.focus({ preventScroll: true });
}

function advance() {
  if (session.step >= 2) return;
  session.step++;
  const y = window.scrollY;
  renderCard(false);
  window.scrollTo(0, y);
}

function attachSwipe(el) {
  let x0 = null, y0 = 0, dx = 0, moved = false, id = null;
  const hintR = el.querySelector('.swipe-hint.right');
  const hintL = el.querySelector('.swipe-hint.left');
  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, a') || e.button > 0) return;
    x0 = e.clientX; y0 = e.clientY; dx = 0; moved = false; id = e.pointerId;
  });
  el.addEventListener('pointermove', (e) => {
    if (x0 === null || e.pointerId !== id) return;
    dx = e.clientX - x0;
    const dy = e.clientY - y0;
    if (!moved && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
      moved = true;
      el.setPointerCapture(id);
    }
    if (!moved) return;
    if (session.step < 1) dx = dx * 0.15; // anlam açılmadan kaydırma yok, sadece direnç
    el.classList.add('dragging');
    el.style.transform = `translateX(${dx}px) rotate(${dx / 30}deg)`;
    hintR.style.opacity = session.step >= 1 ? Math.max(0, Math.min(1, dx / 90)) : 0;
    hintL.style.opacity = session.step >= 1 ? Math.max(0, Math.min(1, -dx / 90)) : 0;
  });
  const end = (e) => {
    if (x0 === null || (e && e.pointerId !== id)) return;
    const wasMoved = moved;
    x0 = null;
    el.classList.remove('dragging');
    hintR.style.opacity = hintL.style.opacity = 0;
    if (wasMoved && session.step >= 1 && Math.abs(dx) > 90) {
      doGrade(dx > 0 ? 'good' : 'again');
      return;
    }
    el.style.transform = '';
    if (!wasMoved && e && e.type === 'pointerup' && !e.target.closest('button, a')) advance();
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', () => { x0 = null; el.classList.remove('dragging'); el.style.transform = ''; });
}

let grading = false;
function doGrade(result) {
  const s = session;
  if (!s || s.step < 1 || grading) return;
  grading = true;
  const id = s.queue[s.i];
  const xp = store.grade(id, result);
  s.results[result]++;
  s.xp += xp;
  if (result === 'again' && !s.single) {
    // aynı oturumda tekrar: 3 kart sonra yeniden göster
    s.queue.splice(Math.min(s.i + 4, s.queue.length), 0, id);
  }
  const flash = view.querySelector('#flash');
  flash?.classList.add(result === 'again' ? 'out-left' : 'out-right');
  refreshHeader();
  setTimeout(() => {
    grading = false;
    s.i++;
    s.step = 0;
    renderCard(true);
  }, 260);
}

function renderSessionDone() {
  const s = session;
  const r = s.results;
  const n = r.good + r.hard + r.again;
  view.innerHTML = `
    <div class="card done">
      <span class="big" aria-hidden="true">🏁</span>
      <h2>${esc(s.title)} tamamlandı!</h2>
      <p class="muted">${n} değerlendirme · <b style="color:var(--gold)">✨ ${s.xp} XP</b></p>
      <div class="res-stats">
        <div class="card stat good"><b>${r.good}</b><span>Biliyorum</span></div>
        <div class="card stat warn"><b>${r.hard}</b><span>Kararsızım</span></div>
        <div class="card stat bad"><b>${r.again}</b><span>Tekrar Et</span></div>
      </div>
      <div class="row">
        <a class="btn primary" href="#/quiz/quick">⚡ Hızlı sınav</a>
        <a class="btn" href="#/study/new">🌱 Yeni kelimeler</a>
        <a class="btn ghost" href="#/home">Ana sayfa</a>
      </div>
    </div>`;
  session = null;
}

// ---------- profil ----------
function renderProfile() {
  const st = settings();
  const c = store.counts(WORDS);
  const sp = speech.supported();
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  view.innerHTML = `
    <div class="section-head"><h2>👤 Profil</h2><small>v${APP_VERSION}</small></div>
    <section class="stats" aria-label="Özet">
      <div class="card stat"><b>🔥 ${store.currentStreak()}</b><span>Gün seri</span></div>
      <div class="card stat"><b>✨ ${store.getState().stats.xp}</b><span>Toplam XP</span></div>
      <div class="card stat good"><b>${c.learned}</b><span>Öğrenilen</span></div>
    </section>

    <section class="section" aria-labelledby="setH">
      <div class="section-head"><h2 id="setH">Ayarlar</h2></div>
      <div class="card">
        <div class="setting"><div class="st"><b id="goalL">Günlük hedef</b><small>Günde kaç kart çalışmak istiyorsun?</small></div>
          <select class="input" id="goal" aria-labelledby="goalL" style="width:96px">${[10, 20, 30, 50, 100].map((g) => `<option ${g === st.dailyGoal ? 'selected' : ''}>${g}</option>`).join('')}</select></div>
        <div class="setting"><div class="st"><b id="smL">Anlamı baştan göster</b><small>Kapalıyken önce tahmin edersin (önerilen)</small></div>
          <label class="switch"><input type="checkbox" id="showMeaningFirst" aria-labelledby="smL" ${st.showMeaningFirst ? 'checked' : ''}><span></span></label></div>
        <div class="setting"><div class="st"><b id="acL">Aksan</b><small>${sp ? 'Seslendirme dili' : 'Bu cihazda ses desteği bulunamadı'}</small></div>
          <div class="seg" role="group" aria-labelledby="acL">
            <button type="button" data-accent="en-US" aria-pressed="${st.accent === 'en-US'}">🇺🇸 ABD</button>
            <button type="button" data-accent="en-GB" aria-pressed="${st.accent === 'en-GB'}">🇬🇧 İngiliz</button></div></div>
        <div class="setting"><div class="st"><b id="rtL">Konuşma hızı</b><small>Yavaş düğmesi her zaman daha yavaş okur</small></div>
          <div class="seg" role="group" aria-labelledby="rtL">${[0.75, 0.9, 1].map((r) => `<button type="button" data-rate="${r}" aria-pressed="${st.rate === r}">${r.toFixed(r === 1 ? 1 : 2)}</button>`).join('')}</div></div>
        <div class="setting"><div class="st"><b id="asL">Otomatik okuma</b><small>Kart değişince kelimeyi seslendir</small></div>
          <label class="switch"><input type="checkbox" id="autoSpeak" aria-labelledby="asL" ${st.autoSpeak ? 'checked' : ''} ${sp ? '' : 'disabled'}><span></span></label></div>
        <div class="setting"><div class="st"><b>Sesi dene</b><small>“accelerate”</small></div>
          <button type="button" class="btn small" id="testVoice" ${sp ? '' : 'disabled'}>🔊 Dinle</button></div>
      </div>
    </section>

    <section class="section" aria-labelledby="dataH">
      <div class="section-head"><h2 id="dataH">Verilerim</h2><small>Cihazında saklanır</small></div>
      <div class="card guide">
        <p class="muted" style="margin-top:0">İlerlemen bu tarayıcıda tutulur. Telefon değiştirirken yedeğini al.</p>
        <div class="btn-row">
          <button type="button" class="btn" id="exportBtn">⬇️ Dışa aktar (JSON)</button>
          <label class="btn" for="importFile" tabindex="0" id="importLbl">⬆️ İçe aktar</label>
          <input type="file" id="importFile" accept="application/json,.json" class="sr-only" tabindex="-1">
          <button type="button" class="btn danger" id="resetBtn">🗑️ İlerlemeyi sıfırla</button>
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="instH">
      <div class="section-head"><h2 id="instH">📲 Ana ekrana ekle</h2><small>${standalone ? 'Uygulama olarak açık ✅' : 'İnternetsiz de çalışır'}</small></div>
      ${deferredInstall ? '<button type="button" class="btn primary block" id="installBtn" style="margin-bottom:10px">📲 Uygulamayı yükle</button>' : ''}
      <div class="card guide" ${isIOS ? 'style="order:2"' : ''}>
        <h3>🤖 Android (Chrome)</h3>
        <ol>
          <li>Siteyi <b>Chrome</b> ile aç.</li>
          <li>Sağ üstteki <b>⋮</b> menüsüne dokun.</li>
          <li><b>“Ana ekrana ekle”</b> ya da <b>“Uygulamayı yükle”</b> seç.</li>
          <li>Ana ekranda çıkan <b>YDS Serdar</b> simgesiyle aç.</li>
        </ol>
      </div>
      <div class="card guide" style="margin-top:10px">
        <h3>🍎 iPhone / iPad (Safari)</h3>
        <ol>
          <li>Siteyi <b>Safari</b> ile aç.</li>
          <li>Alttaki <b>Paylaş</b> düğmesine (kare ve ok) dokun.</li>
          <li>Listeyi kaydırıp <b>“Ana Ekrana Ekle”</b> seç, sonra <b>Ekle</b> de.</li>
          <li>Simgeden açınca tam ekran uygulama gibi çalışır.</li>
        </ol>
      </div>
    </section>

    <section class="section card guide">
      <h3>ℹ️ Hakkında</h3>
      <p class="muted" style="margin:0">YDS Serdar, YDS'de en çok çıkan 1000 kelimeyi görsel çağrışım, aralıklı tekrar (Leitner: 0-1-3-7-14-30-60 gün) ve YDS tarzı sorularla öğretir. Yüklü kelime: <b>${WORDS.length}</b> · Görsel: <b>${IMAGES.size}</b>.</p>
    </section>`;

  view.querySelector('#goal').addEventListener('change', (e) => { store.setSetting('dailyGoal', +e.target.value); toast('Günlük hedef güncellendi'); });
  view.querySelector('#showMeaningFirst').addEventListener('change', (e) => store.setSetting('showMeaningFirst', e.target.checked));
  view.querySelector('#autoSpeak').addEventListener('change', (e) => store.setSetting('autoSpeak', e.target.checked));
  view.querySelectorAll('[data-accent]').forEach((b) => b.addEventListener('click', () => { store.setSetting('accent', b.dataset.accent); renderProfile(); }));
  view.querySelectorAll('[data-rate]').forEach((b) => b.addEventListener('click', () => { store.setSetting('rate', +b.dataset.rate); renderProfile(); }));
  view.querySelector('#testVoice').addEventListener('click', () => speech.speak('accelerate', { lang: settings().accent, rate: settings().rate }));
  view.querySelector('#exportBtn').addEventListener('click', () => {
    const blob = new Blob([store.exportJSON()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `yds-serdar-yedek-${store.dayKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Yedek indirildi ⬇️');
  });
  const file = view.querySelector('#importFile');
  view.querySelector('#importLbl').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
  file.addEventListener('change', async () => {
    const f = file.files[0];
    if (!f) return;
    try {
      const text = await f.text();
      if (!(await confirmBox('Yedeği içe aktar', 'Mevcut ilerlemenin yerine bu yedek yüklenecek. Devam edilsin mi?', 'İçe aktar'))) return;
      store.importJSON(text);
      toast('Yedek yüklendi ✅');
      renderProfile();
      refreshHeader();
    } catch (err) {
      toast('İçe aktarılamadı: ' + err.message);
    } finally {
      file.value = '';
    }
  });
  view.querySelector('#resetBtn').addEventListener('click', async () => {
    if (await confirmBox('İlerlemeyi sıfırla', 'Tüm kelime ilerlemen, serin, XP ve favorilerin silinecek. Bu işlem geri alınamaz.', 'Evet, sıfırla')) {
      store.resetAll();
      toast('İlerleme sıfırlandı');
      renderProfile();
      refreshHeader();
    }
  });
  view.querySelector('#installBtn')?.addEventListener('click', async () => {
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null;
    renderProfile();
  });
}

// ---------- PWA ----------
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
});

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const showUpdate = (w) =>
      toast('Güncelleme var, yenile', { label: 'Yenile', run: () => w.postMessage({ type: 'SKIP_WAITING' }) });
    if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdate(nw);
      });
    });
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return;
    reloaded = true;
    location.reload();
  });
}

// ---------- başlat ----------
async function init() {
  try {
    const res = await fetch('data/words.json');
    WORDS = await res.json();
    WORDS.forEach((w) => byId.set(w.id, w));
  } catch {
    view.innerHTML = `<div class="empty"><span class="big">📡</span>Kelimeler yüklenemedi. İnternet bağlantını kontrol edip sayfayı yenile.</div>`;
    return;
  }
  try {
    const res = await fetch('assets/images/manifest.json');
    if (res.ok) IMAGES = new Set((await res.json()).images || []);
  } catch {
    IMAGES = new Set();
  }
  store.onChange(refreshHeader);
  route();
  registerSW();
}
init();
