(function () {
  const BM_KEY = 'k18_v2_bookmarks';
  const MY_HORSES_KEY = 'k18_v2_my_horses';
  const MY_LEDGER_KEY = 'k18_v2_my_ledger';

  function loadMyHorses() {
    try {
      const arr = JSON.parse(localStorage.getItem(MY_HORSES_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }
  function saveMyHorses(arr) {
    try { localStorage.setItem(MY_HORSES_KEY, JSON.stringify(arr)); } catch {}
  }
  function loadMyLedger() {
    try {
      const arr = JSON.parse(localStorage.getItem(MY_LEDGER_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }
  function saveMyLedger(arr) {
    try { localStorage.setItem(MY_LEDGER_KEY, JSON.stringify(arr)); } catch {}
  }

  const v2State = {
    filter: 'all',     // 'all' | 'target' | 'main' | 'challenge' | 'hit' | 'bookmark'
    sort: 'asc',       // 'asc' | 'desc' | 'conf'
    dateOffset: 0,     // 最新日から何件分左にずらすか
    mobileTrack: '',   // モバイル時の選択中競馬場
    selectedRaceId: '',
    userPickedFiveTab: false,
    biasYmd: '',
    biasTrack: 'ALL',
    biasSurface: 'all', // 'all' | 'turf' | 'dirt'
    biasDateOffset: 0,
    searchQuery: '',
    aiPeriod: 'week', // 'week' | 'all'
  };

  function isWeekendDate(ymd) {
    let dt;
    if (ymd && /^\d{8}$/.test(ymd)) {
      const y = Number(ymd.slice(0, 4));
      const m = Number(ymd.slice(4, 6)) - 1;
      const d = Number(ymd.slice(6, 8));
      dt = new Date(y, m, d);
    } else {
      dt = new Date();
    }
    const dow = dt.getDay();
    return dow === 0 || dow === 6; // 0=日, 6=土
  }

  function syncFiveModeByDay(ymd, forceSwitch) {
    const weekend = isWeekendDate(ymd);
    const targetMode = weekend ? 'WIN5' : 'LOTO5';

    // ナビ・ボタン表記を曜日優先順に更新（平日: LOTO5先頭 / 土日: WIN5先頭）
    const navBtn = document.querySelector('.v2-nav-tab[data-panel-tab="win5"]');
    if (navBtn) navBtn.textContent = weekend ? '今週のWIN5 / LOTO5' : '今週のLOTO5 / WIN5';
    const outlineBtn = document.querySelector('.v2-win5-outline-btn[data-goto-panel="win5"]');
    if (outlineBtn) outlineBtn.textContent = weekend ? 'WIN5 / LOTO5' : 'LOTO5 / WIN5';
    const heroBtn = document.querySelector('.v2-quick-btn[data-goto-panel="win5"]');
    if (heroBtn) heroBtn.textContent = weekend ? 'WIN5 / LOTO5' : 'LOTO5 / WIN5';
    const promoTitle = document.querySelector('.v2-promo-card[data-goto-panel="win5"] strong');
    if (promoTitle) promoTitle.textContent = weekend ? '今週の WIN5 / LOTO5' : '平日の LOTO5 / WIN5';
    const bnFiveLbl = document.getElementById('v2BnFiveLabel');
    if (bnFiveLbl) bnFiveLbl.textContent = weekend ? 'WIN5' : 'LOTO5';

    if (forceSwitch || !v2State.userPickedFiveTab) {
      const tabBtn = document.querySelector(`.five-tab[data-five-tab="${targetMode}"]`);
      if (tabBtn && !tabBtn.classList.contains('active')) {
        tabBtn.dataset.autoSwitch = '1';
        tabBtn.click();
        delete tabBtn.dataset.autoSwitch;
      }
    }
  }

  // データ側ラベル（例: S（激アツ勝負））を表示用に統一する。判定ロジック・キー構造は変更しない。
  function normalizeRankLabel(label) {
    const s = String(label || '');
    if (s.includes('激アツ')) return '期待値上位';
    if (s.includes('勝負レース') || s.includes('チャレンジ強')) return 'EV基準クリア';
    if (s.includes('チャレンジ枠')) return '条件付き';
    const m = s.match(/^[SAB見予]（(.+)）$/);
    return m ? m[1] : s;
  }

  function extractSkipReasonTag(race) {
    if (!race) return 'EV基準未満';
    const bp = String(race.bet_plan || '');
    if (bp.includes('期待値') || /EV/i.test(bp)) return 'EV基準未満';
    if (bp.includes('先行')) return '先行公開';
    if (bp.includes('混戦')) return '混戦見送り';
    if (bp.includes('オッズ') || bp.includes('妙味')) return 'オッズ妙味なし';
    if (bp.includes('情報') || bp.includes('不足')) return 'データ不足';
    if (race.preliminary) return '先行公開';
    return 'EV基準未満';
  }

  function buildRacePageUrl(race, absolute) {
    const rid = encodeURIComponent(race && race.race_id ? race.race_id : '');
    const data = window.K18_DATA || {};
    const staticYmds = new Set(data.static_race_ymds || []);
    const useStatic = Boolean(race && rid && staticYmds.has(race.ymd));
    if (absolute) {
      if (!rid) return 'https://k18ailab-ops.github.io/';
      return useStatic
        ? `https://k18ailab-ops.github.io/r/${rid}.html`
        : `https://k18ailab-ops.github.io/race.html?id=${rid}`;
    }
    if (!rid) return './race.html';
    return useStatic ? `./r/${rid}.html` : `./race.html?id=${rid}`;
  }

  function buildShareText(race) {
    if (!race) return '競馬AIラボ（K18AIラボ）｜無料AI競馬予想・馬柱・トラックバイアス https://k18ailab-ops.github.io/';
    const p0 = (race.picks || [])[0];
    const honmei = p0 ? `｜AI本命 ◎${p0.num} ${p0.horse || p0.name || ''}` : '';
    const tm = race.post_time ? `（${race.post_time}発走）` : '';
    const pageUrl = buildRacePageUrl(race, true);
    return `【${race.track} ${race.race_num} ${race.race_name}${tm}】${honmei}\n全レースのAI評価・馬柱・見送り理由まで無料公開中\n${pageUrl}\n#競馬AIラボ #K18AIラボ #${race.track}競馬`;
  }

  function shareRace(race, kind, btnEl) {
    const txt = buildShareText(race);
    const url = buildRacePageUrl(race, true);
    if (kind === 'x') {
      window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(txt)}`, '_blank', 'noopener,noreferrer');
    } else if (kind === 'line') {
      window.open(`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(url)}&text=${encodeURIComponent(txt)}`, '_blank', 'noopener,noreferrer');
    } else {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).catch(() => {});
      }
      if (btnEl) {
        const orig = btnEl.textContent;
        btnEl.textContent = 'コピー済';
        setTimeout(() => { btnEl.textContent = orig; }, 1600);
      }
    }
  }

  function smartTruncate(str, maxLen) {
    const s = String(str || '').trim();
    if (s.length <= maxLen) return s;
    let cut = s.slice(0, maxLen);
    // 開き括弧の途中で切れた場合は括弧の手前まで戻す
    cut = cut.replace(/[（(][^）)]*$/, '').trim();
    if (!cut) cut = s.slice(0, maxLen);
    return cut + '…';
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtYen(n) {
    return '¥' + Number(n || 0).toLocaleString('ja-JP');
  }

  function loadBookmarks() {
    try {
      const arr = JSON.parse(localStorage.getItem(BM_KEY) || '[]');
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }

  function saveBookmarks(set) {
    try {
      localStorage.setItem(BM_KEY, JSON.stringify(Array.from(set)));
    } catch {}
  }

  function normalizeGoingLabel(raw) {
    const s = String(raw || '').trim();
    if (!s || s === '-' || s === '−' || s === '－') return '未発表';
    if (s.includes('不良') || s === '不') return '不良';
    if (s.includes('稍重') || s === '稍') return '稍重';
    if (s.includes('重')) return '重';
    if (s.includes('良')) return '良';
    return s;
  }

  function parseCourse(courseStr) {
    const s = String(courseStr || '');
    let type = '';
    let cls = 'is-dirt';
    if (s.includes('障')) {
      type = '障';
      cls = 'is-jump';
    } else if (s.includes('芝')) {
      type = '芝';
      cls = 'is-turf';
    } else if (s.includes('ダ')) {
      type = 'ダ';
      cls = 'is-dirt';
    }
    const distM = s.match(/(\d{3,4})\s*m/i);
    const dist = distM ? `${distM[1]}m` : '';
    const condM = s.match(/(?:馬場|予報)[:：]?\s*([良稍重不\-−－]+)/);
    const cond = normalizeGoingLabel(condM ? condM[1] : '');
    return { type, cls, dist, cond };
  }

  function formatDatePillLabel(ymd, dateStr) {
    const mm = ymd.slice(4, 6).replace(/^0/, '');
    const dd = ymd.slice(6, 8).replace(/^0/, '');
    const mDow = String(dateStr || '').match(/\(([日月火水木金土])\)/);
    const dow = mDow ? mDow[1] : '';
    const cls = dow === '土' ? 'is-sat' : dow === '日' ? 'is-sun' : '';
    return { label: `${mm}/${dd}`, dow, cls };
  }

  function getActiveCategory() {
    const activeBtn = document.querySelector('.v2-cat-tabs .cat-tab.active');
    return activeBtn ? activeBtn.dataset.cat : 'all';
  }

  function getActiveYmd() {
    const sel = document.getElementById('dateSelect');
    return sel ? sel.value : '';
  }

  function getFiveRaceMap(data) {
    const map = new Map();
    const fg = data.five_race_games || {};
    [
      { key: 'win5', type: 'WIN5' },
      { key: 'loto5', type: 'LOTO5' },
    ].forEach(({ key, type }) => {
      const list = fg[key] || [];
      list.forEach((g) => {
        const legs = g.legs || g.races || [];
        legs.forEach((leg, idx) => {
          if (leg && leg.race_id) {
            map.set(leg.race_id, {
              type,
              label: g.label || `${type}`,
              legNo: idx + 1,
              ticketId: g.ticket_id || `${type}_${g.ymd}_${g.track || ''}`,
            });
          }
        });
      });
    });
    return map;
  }

  function getChallengeHitMap(data) {
    const map = new Map();
    (((data.track_challenge || {}).days) || []).forEach((day) => {
      (day.tracks || []).forEach((tr) => {
        (tr.history || []).forEach((h) => {
          if (h && h.race_id) map.set(h.race_id, h);
        });
      });
    });
    return map;
  }

  function confOrder(r) {
    const rk = (r.confidence_rank || {}).rank || '';
    const map = { S: 1, A: 2, B: 3, 予: 4, C: 5, 見: 6 };
    return (map[rk] || 9) * 100 + (r.is_main ? 0 : 20) - (r.race_num_int || 0);
  }

  function parsePostTimestamp(ymd, postTime) {
    if (!ymd || !/^\d{8}$/.test(ymd) || !postTime || !/^\d{1,2}:\d{2}$/.test(postTime)) return null;
    const [hh, mm] = postTime.split(':').map(Number);
    return new Date(Number(ymd.slice(0, 4)), Number(ymd.slice(4, 6)) - 1, Number(ymd.slice(6, 8)), hh, mm, 0).getTime();
  }

  function renderNextRaceBar() {
    const timerEl = document.getElementById('v2HeroCountdown');
    if (!timerEl) return;
    const tsRaw = Number(timerEl.dataset.postTs || 0);
    if (!tsRaw) return;
    const diffSec = Math.max(0, Math.floor((tsRaw - Date.now()) / 1000));
    const hh = Math.floor(diffSec / 3600);
    const mm = Math.floor((diffSec % 3600) / 60);
    const ss = diffSec % 60;
    timerEl.textContent = hh > 0
      ? `発走まで あと${hh}時間${String(mm).padStart(2, '0')}分`
      : `発走まで あと${mm}分${String(ss).padStart(2, '0')}秒`;
  }

  function updateDrawerHeader(rid) {
    const data = window.K18_DATA;
    const titleEl = document.getElementById('v2DrawerTitle');
    const subEl = document.getElementById('v2DrawerSub');
    const prevBtn = document.getElementById('v2DrawerPrev');
    const nextBtn = document.getElementById('v2DrawerNext');
    if (!data || !titleEl) return;
    const race = (data.races || []).find((r) => r.race_id === rid);
    if (!race) return;

    titleEl.textContent = `${race.track} ${race.race_num} ${race.race_name}`;
    subEl.textContent = `${race.date || ''} ${race.post_time ? race.post_time + '発走' : ''}`;

    const openRpBtn = document.getElementById('v2OpenRacePageBtn');
    if (openRpBtn) {
      openRpBtn.href = buildRacePageUrl(race, false);
    }

    // JRAと地方競馬で投票サイトボタンを出し分け（地方レースにJRA IPATが出る違和感を解消）
    const isJra = String(race.category || '').toUpperCase() === 'JRA';
    const toolsEl = document.getElementById('v2DrawerTools');
    if (toolsEl) {
      toolsEl.querySelectorAll('.v2-vote-pill.is-jra').forEach((el) => {
        el.style.display = isJra ? '' : 'none';
      });
      toolsEl.querySelectorAll('.v2-vote-pill.is-rakuten, .v2-vote-pill.is-op').forEach((el) => {
        el.style.display = isJra ? 'none' : '';
      });
    }

    const sameTrack = (data.races || [])
      .filter((r) => r.ymd === race.ymd && r.track === race.track)
      .sort((a, b) => (a.race_num_int || 0) - (b.race_num_int || 0));
    const idx = sameTrack.findIndex((r) => r.race_id === rid);
    if (prevBtn) {
      prevBtn.disabled = idx <= 0;
      prevBtn.dataset.jumpRid = idx > 0 ? sameTrack[idx - 1].race_id : '';
    }
    if (nextBtn) {
      nextBtn.disabled = idx < 0 || idx >= sameTrack.length - 1;
      nextBtn.dataset.jumpRid = idx >= 0 && idx < sameTrack.length - 1 ? sameTrack[idx + 1].race_id : '';
    }

    const rbar = document.getElementById('v2DrawerRnumBar');
    if (rbar) {
      rbar.innerHTML = sameTrack.map((sr) => {
        const act = sr.race_id === rid ? 'active' : '';
        const hit = sr.settled && !sr.cancelled && sr.return > 0 ? 'is-hit' : '';
        return `<button type="button" class="v2-dr-rbtn ${act} ${hit}" data-dr-rid="${esc(sr.race_id)}">${esc(sr.race_num)}</button>`;
      }).join('');
      rbar.querySelectorAll('[data-dr-rid]').forEach((b) => {
        b.addEventListener('click', () => clickRaceById(b.dataset.drRid));
      });
    }
  }

  function injectExpertsBox(rid) {
    const data = window.K18_DATA;
    const card = document.getElementById('raceDetailCard');
    if (!data || !card || !rid) return;
    card.querySelectorAll('.v2-experts-box').forEach((el) => el.remove());
    const race = (data.races || []).find((r) => r.race_id === rid);
    const exps = race && race.experts;
    const profiles = (data.ai_experts && data.ai_experts.profiles) || {};
    if (!exps || !Object.keys(exps).length) return;

    const order = ['overall', 'steady', 'upset', 'bias'];
    const cardsHtml = order.map((k) => {
      const e = exps[k];
      if (!e || !e.picks || !e.picks.length) return '';
      const pr = profiles[k] || { code: k.toUpperCase(), name: k, short: k, icon_label: k[0], icon_img: '', role: '', tagline: '', color: '#072b27' };
      const code = pr.code || pr.short || k.toUpperCase();
      const iconHtml = pr.icon_img
        ? `<img src="./${esc(pr.icon_img)}" alt="${esc(code)}" width="42" height="42" class="v2-exp-avatar" loading="lazy" />`
        : `<span class="v2-exp-ico" style="background:${esc(pr.color || '#072b27')};">${esc(pr.icon_label || pr.short || 'AI')}</span>`;
      const picksLine = e.picks.slice(0, 4).map((p, idx) => (
        idx === 0
          ? `<span class="v2-exp-pk is-honmei"><b>${esc(p.mark)} ${esc(code)}</b> ${esc(p.num)} ${esc(p.horse)}</span>`
          : `<span class="v2-exp-pk"><b>${esc(p.mark)}</b>${esc(p.num)} ${esc(p.horse)}</span>`
      )).join('');
      return `
        <div class="v2-exp-card" style="border-top-color:${esc(pr.color || '#072b27')};">
          <div class="v2-exp-head">
            ${iconHtml}
            <div class="v2-exp-meta">
              <strong>${esc(pr.name)}</strong>
              <span>「${esc(pr.tagline || pr.role || '')}」</span>
            </div>
          </div>
          <div class="v2-exp-picks">${picksLine}</div>
        </div>`;
    }).join('');
    if (!cardsHtml) return;

    const box = document.createElement('div');
    box.className = 'v2-experts-box';
    box.innerHTML = `
      <div class="v2-experts-box-head">
        <strong>AI専門家別の印（総合＋派生3タイプ）</strong>
        ${race.all_experts_agree ? '<span class="v2-agree-badge">全専門家一致</span>' : `<span class="v2-exp-sub-note">馬場補正強度 ${Math.round((race.bias_strength || 0) * 100)}%</span>`}
      </div>
      <div class="v2-experts-grid">${cardsHtml}</div>
    `;
    const museBox = card.querySelector('.v2-muse-comment-box');
    if (museBox && museBox.nextSibling) {
      card.insertBefore(box, museBox.nextSibling);
    } else {
      card.insertBefore(box, card.firstChild);
    }
  }

  function injectMuseCommentBox(rid) {
    const data = window.K18_DATA;
    const card = document.getElementById('raceDetailCard');
    if (!data || !card || !rid) return;
    card.querySelectorAll('.v2-muse-comment-box').forEach((el) => el.remove());
    const race = (data.races || []).find((r) => r.race_id === rid);
    const mc = race && race.muse_comment;
    if (!mc || (!mc.comment && !mc.headline)) return;
    const box = document.createElement('div');
    box.className = 'v2-muse-comment-box';
    box.innerHTML = `
      <div class="v2-muse-comment-head">
        <span>📝 展開・見解コメント（AI × 編集部）</span>
        <span>${esc(mc.tag || '注目解説')}</span>
      </div>
      ${mc.headline ? `<div class="v2-muse-comment-title">${esc(mc.headline)}</div>` : ''}
      ${mc.comment ? `<div style="line-height:1.5;">${esc(mc.comment)}</div>` : ''}
      ${mc.risk ? `<div class="v2-muse-comment-risk">⚠ 注意点：${esc(mc.risk)}</div>` : ''}
    `;
    card.insertBefore(box, card.firstChild);
  }

  function renderMuseNoticesAndColumns() {
    const data = window.K18_DATA;
    if (!data) return;
    // 1) お知らせ帯（site_notices.json が置かれていれば自動上書き）
    const notices = data.muse_notices || [];
    const noticesWrap = document.querySelector('.v2-notices');
    if (noticesWrap && notices.length > 0) {
      noticesWrap.innerHTML = notices.slice(0, 3).map((n) => {
        const linkHtml = n.link_url
          ? `<a href="${esc(n.link_url)}" target="_blank" rel="noopener noreferrer" class="v2-notice-link">${esc(n.link_label || '詳しく見る >')}</a>`
          : n.panel
            ? `<button type="button" class="v2-notice-link" data-goto-panel="${esc(n.panel)}">${esc(n.link_label || '詳しくはこちら >')}</button>`
            : '';
        return `
          <div class="v2-notice-row">
            <span class="v2-notice-pill">${esc(n.tag || 'お知らせ')}</span>
            <span class="v2-notice-txt">${esc(n.text || '')}</span>
            ${linkHtml}
          </div>`;
      }).join('');
      noticesWrap.querySelectorAll('[data-goto-panel]').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelector(`.portal-tab[data-panel-tab="${btn.dataset.gotoPanel}"]`)?.click();
        });
      });
    }

    // 2) 特集コラム帯（featured_columns.json が置かれていれば noteピックアップの上に表示）
    const cols = data.muse_columns || [];
    const noteBox = document.getElementById('v2HomeNoteBox');
    if (!noteBox) return;
    document.getElementById('v2MuseColumnsBox')?.remove();
    if (!cols.length) return;
    const colBox = document.createElement('div');
    colBox.id = 'v2MuseColumnsBox';
    colBox.className = 'v2-note-strip-box v2-muse-col-box';
    colBox.innerHTML = `
      <div class="v2-note-strip-head">
        <strong>✨ 編集部ピックアップ・重賞特集コラム</strong>
        <a href="https://note.com/k18ailab" target="_blank" rel="noopener noreferrer">記事一覧 &gt;</a>
      </div>
      <div class="v2-note-strip-grid">
        ${cols.slice(0, 3).map((c) => `
          <a href="${esc(c.url || 'https://note.com/k18ailab')}" target="_blank" rel="noopener noreferrer" class="v2-note-mini-card">
            <span class="v2-note-mini-meta" style="color:#168265;font-weight:800;">${esc(c.tag || '特集')} ${esc(c.date || '')}</span>
            <span class="v2-note-mini-title">${esc(c.title || '')}</span>
            ${c.summary ? `<span class="v2-note-mini-meta">${esc(smartTruncate(c.summary, 48))}</span>` : ''}
          </a>`).join('')}
      </div>
    `;
    noteBox.parentNode.insertBefore(colBox, noteBox);
  }

  function injectFullFinishTable(rid) {
    const data = window.K18_DATA;
    const card = document.getElementById('raceDetailCard');
    if (!data || !card || !rid) return;
    const race = (data.races || []).find((r) => r.race_id === rid);
    if (!race || !race.settled || race.cancelled) return;

    // すでに挿入済みなら重複防止
    card.querySelectorAll('.v2-full-finish-box').forEach((el) => el.remove());

    const fp = race.finish_positions || {};
    const top3 = race.top3 || [];
    const posMap = new Map();
    Object.entries(fp).forEach(([k, v]) => {
      posMap.set(String(k).padStart(2, '0'), String(v));
    });
    top3.slice(0, 3).forEach((raw, idx) => {
      const n = String(typeof raw === 'object' ? (raw.num || '') : (raw || '')).padStart(2, '0');
      if (n && !posMap.has(n)) posMap.set(n, String(idx + 1));
    });

    const runners = race.runners || [];
    const runnerMap = new Map();
    runners.forEach((h) => {
      runnerMap.set(String(h.num || '').padStart(2, '0'), h);
    });
    const allNums = new Set([...posMap.keys(), ...runnerMap.keys()]);
    if (!allNums.size) return;

    const rows = Array.from(allNums).map((num) => {
      const h = runnerMap.get(num) || resolveRunner(race, num);
      const posRaw = posMap.get(num) || '';
      const posNum = /^\d+$/.test(posRaw) ? Number(posRaw) : 999;
      const pop = Number(h.pop || h.pop_rank || 0);
      const waku = Number(h.waku) || Math.min(8, Math.max(1, Math.ceil((Number(num) || 1) / 2)));
      return {
        num,
        waku,
        name: h.name || h.horse || '—',
        jockey: h.jockey || '',
        pop,
        odds: h.odds,
        mark: h.mark || '',
        posRaw,
        posNum,
      };
    });

    rows.sort((a, b) => a.posNum - b.posNum || (a.pop || 99) - (b.pop || 99) || Number(a.num) - Number(b.num));
    const hasFullPos = rows.filter((x) => x.posNum < 999).length > 3;

    const box = document.createElement('div');
    box.className = 'v2-full-finish-box';
    box.innerHTML = `
      <div class="v2-full-finish-head">
        <strong>🏁 全着順結果 ＆ 人気一覧（全${rows.length}頭）</strong>
        <span>${hasFullPos ? '確定着順（全頭）' : '1〜3着確定 / 4着以下は人気順表示'}</span>
      </div>
      <div class="table-scroll">
        <table class="v2-full-finish-table">
          <thead>
            <tr>
              <th>着順</th>
              <th>人気</th>
              <th>枠/番</th>
              <th>馬名</th>
              <th>AI印</th>
              <th>騎手</th>
              <th class="num">単勝オッズ</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((x) => {
              const trCls = x.posNum === 1 ? 'is-top1' : x.posNum === 2 ? 'is-top2' : x.posNum === 3 ? 'is-top3' : '';
              const rkCls = x.posNum <= 3 ? `r${x.posNum}` : '';
              const rkTxt = x.posRaw ? `${x.posRaw}着` : '4着以下';
              const popHtml = x.pop
                ? `<span class="v2-pop-pill is-p${x.pop <= 3 ? x.pop : 'x'}">${x.pop}人気</span>`
                : '<span style="color:#9ca3af;">—</span>';
              const oddsTxt = x.odds && Number(x.odds) < 999 ? `${Number(x.odds).toFixed(1)}倍` : '—';
              return `
                <tr class="${trCls}">
                  <td><span class="v2-rank-badge ${rkCls}">${esc(rkTxt)}</span></td>
                  <td>${popHtml}</td>
                  <td><span class="v2-waku-chip waku-${x.waku}">${esc(x.num)}</span></td>
                  <td><strong>${esc(x.name)}</strong></td>
                  <td style="font-weight:900;color:#e11d48;">${esc(x.mark || '—')}</td>
                  <td style="color:#4b5563;">${esc(x.jockey)}</td>
                  <td class="num">${esc(oddsTxt)}</td>
                </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
    card.appendChild(box);
  }

  function openDrawer(rid) {
    updateDrawerHeader(rid);
    document.getElementById('v2DrawerOverlay')?.classList.add('is-open');
    document.getElementById('v2Drawer')?.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    setTimeout(() => {
      injectMuseCommentBox(rid);
      injectExpertsBox(rid);
      injectFullFinishTable(rid);
    }, 60);
  }

  function closeDrawer() {
    document.getElementById('v2DrawerOverlay')?.classList.remove('is-open');
    document.getElementById('v2Drawer')?.classList.remove('is-open');
    document.body.style.overflow = '';
  }

  function clickRaceById(rid, opts) {
    v2State.selectedRaceId = rid;
    const data = window.K18_DATA;
    const targetRace = data && (data.races || []).find((r) => r.race_id === rid);
    const sel = document.getElementById('dateSelect');
    if (targetRace && sel && sel.value !== targetRace.ymd) {
      sel.value = targetRace.ymd;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const legacyBtn = document.querySelector(`#dayRaceOverview .ov-row[data-ov-rid="${CSS.escape(rid)}"]`);
    if (legacyBtn) {
      // 既存 app.js の scrollIntoView で背景が飛ばないよう現在位置を保持
      const scrollY = window.scrollY;
      const wasBias = document.getElementById('panel-bias')?.classList.contains('active');
      legacyBtn.click();
      if (wasBias) {
        // 既存 jumpToRace が races タブへ切り替えるのを戻し、結果・バイアス画面上でドロワーだけ開く
        document.querySelectorAll('.portal-panel').forEach((p) => p.classList.remove('active'));
        document.querySelectorAll('.portal-tab').forEach((b) => b.classList.remove('active'));
        document.getElementById('panel-bias')?.classList.add('active');
        document.querySelector('[data-v2-panel="bias"]')?.classList.add('active');
      }
      setTimeout(() => window.scrollTo({ top: scrollY, behavior: 'instant' }), 80);
    }
    openDrawer(rid);
    if (opts && opts.tab === 'prediction') {
      setTimeout(() => {
        document.querySelector('#raceDetailCard .view-tab[data-vtab="prediction"]')?.click();
      }, 70);
    }
    renderVenueGrid();
  }

  function resolveRunner(race, numRaw) {
    const num = String(numRaw || '').padStart(2, '0');
    const runners = race.runners || [];
    const hit = runners.find((h) => String(h.num || '').padStart(2, '0') === num);
    if (hit) return hit;
    const picks = race.picks || [];
    const ph = picks.find((p) => String(p.num || '').padStart(2, '0') === num);
    if (ph) return { num, name: ph.horse || ph.name || '', jockey: '', pop: null };
    return { num, name: '', jockey: '', pop: null };
  }

  function getWatchHonmeiHit(race) {
    if (!race || !race.settled || race.cancelled) return null;
    const picks = race.picks || [];
    const top3 = race.top3 || [];
    if (!picks.length || !top3.length) return null;
    const honmeiNum = String(picks[0].num || '').padStart(2, '0');
    const tNums = top3.slice(0, 3).map((x) => String(typeof x === 'object' ? (x.num || '') : (x || '')).padStart(2, '0'));
    if (tNums[0] && tNums[0] === honmeiNum) return 'win';
    if (tNums.includes(honmeiNum)) return 'in';
    return null;
  }

  function resolveTanshoYen(race, winNumRaw) {
    const tp = race.tansho_payout;
    if (typeof tp === 'number' && Number.isFinite(tp)) return tp;
    if (tp && typeof tp === 'object') {
      const num = String(winNumRaw || '').padStart(2, '0');
      if (tp[num] != null) return Number(tp[num]);
      const vals = Object.values(tp).map(Number).filter(Number.isFinite);
      if (vals.length) return vals[0];
    }
    const pTan = race.payouts && race.payouts.tansho;
    if (pTan && typeof pTan === 'object') {
      const vals = Object.values(pTan).map(Number).filter(Number.isFinite);
      if (vals.length) return vals[0];
    }
    return null;
  }

  function heroPriorityScore(r) {
    const nm = String(r.race_name || '');
    let s = 0;
    if (/G[I1]|JF|ダービー|オークス|有馬|天皇賞|宝塚|ジャパンC|マイルCS|菊花賞|皐月賞|桜花賞|安田記念|スプリンターズ|エリザベス|フェブラリー|高松宮|大阪杯|ヴィクトリア|NHKマイル|ホープフル/i.test(nm)) s += 500;
    else if (/G[I23]|ステークス|カップ|記念|賞|S$/i.test(nm)) s += 200;
    if (r.race_num_int === 11) s += 120;
    if (r.is_main) s += 80;
    if (r.category === 'JRA') s += 40;
    if (r.picks && r.picks.length > 0) s += 160;
    s += (r.race_num_int || 0);
    return s;
  }

  function shiftYmd(ymd, deltaDays) {
    const dt = new Date(Number(ymd.slice(0, 4)), Number(ymd.slice(4, 6)) - 1, Number(ymd.slice(6, 8)));
    dt.setDate(dt.getDate() + deltaDays);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}${m}${d}`;
  }

  function getMondayYmd(ymd) {
    const dt = new Date(Number(ymd.slice(0, 4)), Number(ymd.slice(4, 6)) - 1, Number(ymd.slice(6, 8)));
    const dow = dt.getDay(); // 0=日, 1=月..6=土
    const diffToMon = dow === 0 ? -6 : 1 - dow;
    return shiftYmd(ymd, diffToMon);
  }

  function calcPeriodStats(races, startYmd, endYmd) {
    let cnt = 0, hits = 0, invest = 0, ret = 0;
    let settledTotal = 0, skipCnt = 0, watchWin = 0, watchIn = 0;
    (races || []).forEach((r) => {
      if (!r.settled || r.cancelled) return;
      if (r.ymd < startYmd || r.ymd > endYmd) return;
      settledTotal += 1;
      const inv = Number(r.invest || 0);
      const pay = Number(r.return || 0);
      const wh = getWatchHonmeiHit(r);
      if (wh === 'win') { watchWin += 1; watchIn += 1; }
      else if (wh === 'in') { watchIn += 1; }
      if (inv <= 0) {
        skipCnt += 1;
        return;
      }
      cnt += 1;
      invest += inv;
      ret += pay;
      if (pay > 0) hits += 1;
    });
    const roi = invest > 0 ? (ret / invest) * 100 : null;
    return { cnt, hits, invest, ret, roi, profit: ret - invest, settledTotal, skipCnt, watchWin, watchIn };
  }

  function renderHeroAndFeatured(data, dayRaces, ymd) {
    const heroEl = document.getElementById('v2HeroCard');
    const featEl = document.getElementById('v2FeaturedStrip');
    const bcCur = document.getElementById('v2BreadcrumbCurrent');
    const oddsUpd = document.getElementById('v2OddsUpdated');

    if (oddsUpd && data.generated_at) {
      oddsUpd.textContent = `最終更新：${data.generated_at}`;
    }
    if (bcCur) {
      const disp = ymd ? `${ymd.slice(0, 4)}/${ymd.slice(4, 6)}/${ymd.slice(6, 8)}` : '';
      bcCur.textContent = disp ? `レース一覧 (${disp})` : 'レース一覧';
    }
    if (!heroEl || !featEl) return;

    // 1. ファーストビュー主役統一：未発走の直近レース（NEXT RACE）がある日はヒーローも同一レースを主役にする
    const nowMs = Date.now();
    const upcomingSorted = dayRaces
      .filter((r) => !r.settled && !r.cancelled)
      .map((r) => ({ r, ts: parsePostTimestamp(r.ymd, r.post_time) }))
      .filter((x) => x.ts !== null && x.ts > nowMs - 60000)
      .sort((a, b) => a.ts - b.ts);

    const mainCandidates = [...dayRaces].sort((a, b) => heroPriorityScore(b) - heroPriorityScore(a));
    const heroRace = (upcomingSorted[0] && upcomingSorted[0].r) || mainCandidates[0] || (data.races || [])[0];
    const heroTagLabel = upcomingSorted[0] ? 'NEXT 注目レース' : '本日のメイン';
    if (!heroRace) {
      heroEl.innerHTML = '<div style="padding:16px;">表示できるレースデータがありません。</div>';
      featEl.innerHTML = '';
      return;
    }

    const ci = parseCourse(heroRace.course);
    const sum = data.summary || {};
    const refYmd = ymd && /^\d{8}$/.test(ymd) ? ymd : (heroRace.ymd || '');
    const monYmd = refYmd ? getMondayYmd(refYmd) : '';
    const sunYmd = monYmd ? shiftYmd(monYmd, 6) : '';
    const weekStats = monYmd ? calcPeriodStats(data.races, monYmd, sunYmd) : { cnt: 0, hits: 0, invest: 0, ret: 0, roi: null };
    const weekHitRate = weekStats.cnt > 0 ? (weekStats.hits / weekStats.cnt) * 100 : null;
    const dayStats = refYmd ? calcPeriodStats(data.races, refYmd, refYmd) : { cnt: 0, hits: 0, invest: 0, ret: 0, roi: null };
    const monDisp = monYmd ? `${Number(monYmd.slice(4, 6))}/${Number(monYmd.slice(6, 8))}〜` : '';
    const settled = Boolean(heroRace.settled && !heroRace.cancelled);
    const top3 = heroRace.top3 || [];
    const picks = heroRace.picks || [];

    const rightRowsHtml = settled && top3.length
      ? top3.slice(0, 3).map((t, i) => {
          const numStr = typeof t === 'object' ? (t.num || '') : String(t || '');
          const rInfo = typeof t === 'object' && (t.horse || t.name) ? t : resolveRunner(heroRace, numStr);
          const popTxt = rInfo.pop ? `<span class="v2-pop-pill is-p${rInfo.pop <= 3 ? rInfo.pop : 'x'}">${rInfo.pop}人気</span>` : '';
          return `
            <div class="v2-hero-pick-row">
              <span class="v2-pick-mark">${i + 1}着</span>
              <span class="v2-pick-num">${esc(rInfo.num || numStr || '-')}</span>
              <span class="v2-pick-name">${esc(rInfo.name || rInfo.horse || '—')}</span>
              <span class="v2-pick-jockey">${esc(rInfo.jockey || '')}</span>
              ${popTxt}
            </div>`;
        }).join('')
      : picks.slice(0, 4).map((p) => `
          <div class="v2-hero-pick-row">
            <span class="v2-pick-mark">${esc(p.mark || '◎')}</span>
            <span class="v2-pick-num">${esc(p.num || '-')}</span>
            <span class="v2-pick-name">${esc(p.horse || p.name || '')}</span>
          </div>`).join('') || '<div class="v2-hero-pick-row" style="color:#6b7280;">AI予想データ集計中...</div>';

    const heroPostTs = upcomingSorted[0] ? upcomingSorted[0].ts : null;
    const diffSecInit = heroPostTs ? Math.max(0, Math.floor((heroPostTs - nowMs) / 1000)) : null;
    const countdownInit = diffSecInit !== null
      ? (Math.floor(diffSecInit / 3600) > 0
        ? `発走まで あと${Math.floor(diffSecInit / 3600)}時間${String(Math.floor((diffSecInit % 3600) / 60)).padStart(2, '0')}分`
        : `発走まで あと${Math.floor((diffSecInit % 3600) / 60)}分${String(diffSecInit % 60).padStart(2, '0')}秒`)
      : '';

    // 代表成績を1つに統一（期間・母数をすぐ横に併記し、複数定義の回収率を並列させない）
    const totalInvest = Number(sum.total_invest || 0);
    const totalReturn = Number(sum.total_return || 0);
    const totalRoi = totalInvest > 0 ? (totalReturn / totalInvest) * 100 : null;
    const totalBetRaces = Number(sum.bet_races || sum.settled_races || 0);

    let kpiLabel = '';
    let kpiVal = '—';
    let kpiScope = '';
    let kpiDetail = '';
    if (weekStats.cnt > 0) {
      kpiLabel = 'AI推奨 回収率（今週・月曜リセット）';
      kpiVal = `${weekStats.roi.toFixed(1)}%`;
      kpiScope = `期間：${monDisp} ／ 対象：参戦${weekStats.cnt}R（的中${weekStats.hits}R・見送り${weekStats.skipCnt || 0}R）`;
      kpiDetail = `投資 ${fmtYen(weekStats.invest)} → 払戻 ${fmtYen(weekStats.ret)}${totalRoi !== null ? ` ／ 通算回収率 ${totalRoi.toFixed(1)}%（参戦${totalBetRaces}R）` : ''}`;
    } else if (totalRoi !== null) {
      kpiLabel = 'AI推奨 通算回収率';
      kpiVal = `${totalRoi.toFixed(1)}%`;
      kpiScope = `対象：全期間 参戦${totalBetRaces}R（今週 ${monDisp} は参戦待ち）`;
      kpiDetail = `投資 ${fmtYen(totalInvest)} → 払戻 ${fmtYen(totalReturn)}`;
    } else {
      kpiLabel = 'AI推奨 回収率（今週・月曜リセット）';
      kpiVal = '集計待ち';
      kpiScope = `期間：${monDisp} ／ 確定${weekStats.settledTotal}R`;
      kpiDetail = '期待値基準を満たすレースを自動集計（基準未満は見送り）';
    }

    heroEl.innerHTML = `
      <div class="v2-hero-strip">
        <div class="v2-hero-title-group">
          <span class="v2-cat-pill ${heroRace.category === 'JRA' ? 'is-jra' : 'is-nar'}">${esc(heroTagLabel)}</span>
          ${countdownInit ? `<span class="v2-hero-timer" id="v2HeroCountdown" data-post-ts="${heroPostTs}">${esc(countdownInit)}</span>` : ''}
          <h2>${esc(heroRace.track)} ${esc(heroRace.race_num)} ${esc(heroRace.race_name)}</h2>
        </div>
        <div class="v2-hero-meta">
          <span>${esc(heroRace.date || '')}</span>
          ${ci.type ? `<span class="v2-course-dot ${ci.cls}">${ci.type}</span>` : ''}
          ${ci.dist ? `<span>${esc(ci.dist)}</span>` : ''}
          ${heroRace.post_time ? `<span>発走 ${esc(heroRace.post_time)}</span>` : ''}
        </div>
      </div>
      <div class="v2-hero-body v2-hero-unified">
        <div class="v2-hero-picks-col">
          <div class="v2-hero-picks-head">
            <span>${settled ? '確定結果（1〜3着）' : 'AI注目印（◎○▲△）'}</span>
            <span>${esc(heroRace.track)} ${esc(heroRace.race_num)}</span>
          </div>
          <div class="v2-hero-picks-list">
            ${rightRowsHtml}
          </div>
          <button type="button" class="v2-cta-primary" data-hero-open="${esc(heroRace.race_id)}">${settled ? 'このレースの結果・買い目検証を見る >' : 'このレースの買い目・AI予想を見る >'}</button>
        </div>
        <div class="v2-hero-kpi-single">
          <div class="v2-kpi-single-head">
            <span class="v2-kpi-single-lbl">${esc(kpiLabel)}</span>
            <button type="button" class="v2-kpi-more-link" data-goto-panel="ai">全期間・詳細実績を見る &gt;</button>
          </div>
          <div class="v2-kpi-single-main">
            <span class="v2-kpi-single-val">${esc(kpiVal)}</span>
            <div class="v2-kpi-single-meta">
              <strong>${esc(kpiScope)}</strong>
              <span>${esc(kpiDetail)}</span>
            </div>
          </div>
          <div class="v2-hero-model-note">
            <span>Hybrid AI v3.8（4系統13モデル・8,211R / 135特徴量）</span>
            <span>不的中・見送りを含め全レース公開</span>
          </div>
        </div>
      </div>
    `;

    heroEl.querySelector('[data-hero-open]')?.addEventListener('click', (e) => {
      clickRaceById(e.currentTarget.dataset.heroOpen, { tab: 'prediction' });
    });
    heroEl.querySelectorAll('[data-goto-panel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelector(`.portal-tab[data-panel-tab="${btn.dataset.gotoPanel}"]`)?.click();
      });
    });

    // B. 本日の注目3R（◎・発走時刻・EV/見送り状態を明示。最終判定は発走15分前）
    const featured = mainCandidates.slice(0, 3);
    const featBadge = (r) => {
      if (r.settled && !r.cancelled) {
        if ((r.invest || 0) > 0) return `<span class="v2-feat-badge${(r.return || 0) > 0 ? '' : ' is-skip'}">${(r.return || 0) > 0 ? '確定・的中' : '確定・不的中'}</span>`;
        return `<span class="v2-feat-badge is-skip">見送り（${esc(extractSkipReasonTag(r))}）</span>`;
      }
      if (r.preliminary || r.upcoming) return '<span class="v2-feat-badge is-pre">最終EV判定待ち（発走15分前）</span>';
      const rk = (r.confidence_rank || {}).rank;
      if (rk === '見') return `<span class="v2-feat-badge is-skip">見送り予定（${esc(extractSkipReasonTag(r))}）</span>`;
      return '<span class="v2-feat-badge">EV対象（最終判定前）</span>';
    };
    featEl.innerHTML = `
      <div class="v2-featured-head">
        <strong>本日の注目3R</strong>
        <span>最終買い目・見送り判定は発走15分前の直前オッズで更新</span>
      </div>` + featured.map((r) => {
      const c = parseCourse(r.course);
      const p0 = (r.picks || [])[0];
      const honmei = p0 ? `◎${p0.num} ${p0.horse || p0.name || ''}` : 'AI印 集計中';
      return `
        <button type="button" class="v2-feat-card" data-feat-rid="${esc(r.race_id)}">
          <span class="v2-feat-name">${esc(r.track)} ${esc(r.race_num)} ${esc(r.race_name)}</span>
          <span class="v2-feat-honmei">${esc(honmei)}</span>
          <span class="v2-feat-meta">
            ${c.type ? `<span class="v2-course-dot ${c.cls}">${c.type}</span>` : ''}
            <span>${esc(c.dist || '')}</span>
            <span>${esc(r.post_time || '')}発走</span>
          </span>
          <span class="v2-feat-badges">${featBadge(r)}</span>
        </button>`;
    }).join('');

    featEl.querySelectorAll('[data-feat-rid]').forEach((btn) => {
      btn.addEventListener('click', () => clickRaceById(btn.dataset.featRid));
    });
  }

  function renderDatePills(data) {
    const pillsEl = document.getElementById('v2DatePills');
    const prevBtn = document.getElementById('v2DatePrev');
    const nextBtn = document.getElementById('v2DateNext');
    const sel = document.getElementById('dateSelect');
    if (!pillsEl || !sel) return;

    const cat = getActiveCategory();
    const races = (data.races || []).filter((r) => cat === 'all' || r.category === cat);
    const dateMap = new Map();
    races.forEach((r) => {
      if (!dateMap.has(r.ymd)) dateMap.set(r.ymd, r.date || r.ymd);
    });
    const ymds = Array.from(dateMap.keys()).sort(); // 古い→新しい
    const activeYmd = getActiveYmd();

    const maxVisible = 5;
    const endIdx = Math.max(maxVisible, ymds.length - v2State.dateOffset);
    const startIdx = Math.max(0, endIdx - maxVisible);
    const slice = ymds.slice(startIdx, endIdx);

    if (prevBtn) prevBtn.disabled = startIdx <= 0;
    if (nextBtn) nextBtn.disabled = endIdx >= ymds.length;

    pillsEl.innerHTML = slice.map((ymd) => {
      const info = formatDatePillLabel(ymd, dateMap.get(ymd));
      const act = ymd === activeYmd ? 'active' : '';
      return `
        <button type="button" class="v2-date-pill ${info.cls} ${act}" data-v2-ymd="${esc(ymd)}">
          ${esc(info.label)}<span class="dow">${esc(info.dow)}</span>
        </button>`;
    }).join('');

    pillsEl.querySelectorAll('[data-v2-ymd]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const y = btn.dataset.v2Ymd;
        sel.value = y;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });
  }

  function renderVenueGrid() {
    const data = window.K18_DATA;
    const gridEl = document.getElementById('v2VenueGrid');
    const mobTabsEl = document.getElementById('v2MobileTrackTabs');
    if (!data || !gridEl) return;

    const ymd = getActiveYmd();
    const cat = getActiveCategory();
    const bookmarks = loadBookmarks();
    const myHorses = loadMyHorses();
    const myHorseNames = new Set(myHorses.map((h) => String(h.name || '').trim()).filter(Boolean));
    const fiveMap = getFiveRaceMap(data);
    // 新チャレンジ3本立て（プラス・1万円・5,000円重賞）のレース別マップ
    const newChMap = new Map();
    const ncDays = (data.new_challenge && data.new_challenge.days) || {};
    Object.values(ncDays).forEach((dObj) => {
      ((dObj.plus && dObj.plus.races) || []).forEach((x) => {
        if (x.race_id) newChMap.set(x.race_id, { kind: 'plus', label: 'プラス挑', ...x });
      });
      (dObj.ch10000 || []).forEach((x) => {
        if (x.race_id) newChMap.set(x.race_id, { kind: '10000', label: '1万円挑', hit: (x.return || 0) > 0, stake: x.invest || 0, ...x });
      });
      (dObj.ch5000 || []).forEach((x) => {
        if (x.race_id && x.status !== 'skipped') newChMap.set(x.race_id, { kind: '5000', label: '5,000円重賞挑', hit: (x.return || 0) > 0, stake: x.invest || 0, ...x });
      });
    });

    const dayRaces = (data.races || []).filter(
      (r) => r.ymd === ymd && (cat === 'all' || r.category === cat)
    );

    renderHeroAndFeatured(data, dayRaces, ymd);
    renderDatePills(data);
    syncFiveModeByDay(ymd, false);
    renderNextRaceBar();

    // フィルター適用（＋馬名・騎手・レース名 横断検索）
    const q = (v2State.searchQuery || '').trim().toLowerCase();
    const filtered = dayRaces.filter((r) => {
      if (q) {
        const hayParts = [r.race_name || '', r.track || '', r.race_num || ''];
        (r.picks || []).forEach((p) => { hayParts.push(p.horse || p.name || '', p.note || ''); });
        (r.runners || []).forEach((h) => { hayParts.push(h.name || '', h.jockey || ''); });
        if (!hayParts.join(' ').toLowerCase().includes(q)) return false;
      }
      const ncInfo = newChMap.get(r.race_id);
      const isAiHit = Boolean(r.settled && !r.cancelled && r.return > 0);
      const isChHit = Boolean(r.settled && !r.cancelled && ncInfo && (ncInfo.hit || (ncInfo.return || 0) > 0));
      const isCh = Boolean(ncInfo);
      const cr = (r.confidence_rank || {}).rank || '';
      if (v2State.filter === 'target') return !r.upcoming && cr !== '見';
      if (v2State.filter === 'main') return Boolean(r.is_main || (r.race_num_int || 0) >= 10);
      if (v2State.filter === 'challenge') return isCh;
      if (v2State.filter === 'ai_hit') return isAiHit;
      if (v2State.filter === 'ch_hit') return isChHit;
      if (v2State.filter === 'bookmark') return bookmarks.has(r.race_id);
      return true;
    });

    if (!filtered.length) {
      gridEl.className = 'v2-venue-grid cols-1';
      gridEl.innerHTML = '<div class="card empty-box" style="padding:28px;text-align:center;">条件に一致するレースがありません。絞り込みを解除してください。</div>';
      if (mobTabsEl) mobTabsEl.innerHTML = '';
      return;
    }

    const byTrack = new Map();
    filtered.forEach((r) => {
      if (!byTrack.has(r.track)) byTrack.set(r.track, []);
      byTrack.get(r.track).push(r);
    });

    const tracks = Array.from(byTrack.keys());
    if (!v2State.mobileTrack || !byTrack.has(v2State.mobileTrack)) {
      v2State.mobileTrack = tracks[0];
    }

    // スマホ用競馬場タブ
    if (mobTabsEl) {
      mobTabsEl.innerHTML = tracks.map((tr) => `
        <button type="button" class="v2-filter-btn ${tr === v2State.mobileTrack ? 'active' : ''}" data-mob-track="${esc(tr)}">
          ${esc(tr)} (${byTrack.get(tr).length}R)
        </button>`).join('');
      mobTabsEl.querySelectorAll('[data-mob-track]').forEach((b) => {
        b.addEventListener('click', () => {
          v2State.mobileTrack = b.dataset.mobTrack;
          renderVenueGrid();
        });
      });
    }

    // 4場開催の日は2×2均等グリッドにして、2段目の右側大空白を解消
    gridEl.className = `v2-venue-grid ${tracks.length === 1 ? 'cols-1' : (tracks.length === 2 || tracks.length === 4) ? 'cols-2' : ''}`;

    gridEl.innerHTML = tracks.map((tr) => {
      const list = [...byTrack.get(tr)];
      if (v2State.sort === 'asc') list.sort((a, b) => (a.race_num_int || 0) - (b.race_num_int || 0));
      else if (v2State.sort === 'desc') list.sort((a, b) => (b.race_num_int || 0) - (a.race_num_int || 0));
      else list.sort((a, b) => confOrder(a) - confOrder(b));

      const isJra = list[0]?.category === 'JRA';
      const firstCond = parseCourse(list[0]?.course).cond;
      const mobHide = tr !== v2State.mobileTrack ? 'is-mobile-hidden' : '';

      const renderOneCard = (r) => {
        const c = parseCourse(r.course);
        const rawCr = r.confidence_rank || { rank: '見', label: '見送り', cls: 'skip' };
        // 旧5,000円チャレンジ由来の「(チャレンジ枠)」ラベルは通常AIでは見送り扱いに統一
        const isOldChFrame = String(rawCr.label || '').includes('チャレンジ枠');
        const cr = isOldChFrame ? { rank: '見', label: '見送り', cls: 'skip' } : rawCr;
        const rk = cr.rank || '見';
        const rkCls = rk === 'S' ? 'is-s' : rk === 'A' ? 'is-a' : rk === 'B' ? 'is-b' : rk === '予' ? 'is-pre' : 'is-skip';
        const bmOn = bookmarks.has(r.race_id);
        const ncInfo = newChMap.get(r.race_id);
        const isAiHit = Boolean(r.settled && !r.cancelled && r.return > 0);
        const isChHit = Boolean(r.settled && !r.cancelled && ncInfo && (ncInfo.hit || (ncInfo.return || 0) > 0));
        const isHit = isAiHit || isChHit;
        const isCh = Boolean(ncInfo);
        const fiveInfo = fiveMap.get(r.race_id);
        const runnerCnt = (r.runners || []).length;
        const isSel = r.race_id === v2State.selectedRaceId;

        let row3Html = '<span style="color:#9ca3af;">発走前データ待機中</span>';
        if (r.settled && !r.cancelled && r.top3 && r.top3[0]) {
          const wRaw = r.top3[0];
          const wNum = typeof wRaw === 'object' ? (wRaw.num || '') : String(wRaw || '');
          const wInfo = typeof wRaw === 'object' && (wRaw.horse || wRaw.name) ? wRaw : resolveRunner(r, wNum);
          const tanYen = resolveTanshoYen(r, wNum);
          const tanTxt = tanYen != null ? ` 単${fmtYen(tanYen)}` : '';
          const popTxt = wInfo.pop ? ` (${wInfo.pop}人気)` : '';
          row3Html = `<span class="win-tag">1着</span>${esc(wInfo.num || wNum)} ${esc(wInfo.name || wInfo.horse || '')}${esc(tanTxt)}${esc(popTxt)}`;
        } else if (r.picks && r.picks[0]) {
          const p = r.picks[0];
          row3Html = `<span class="honmei-tag">${esc(p.mark || '◎')}</span>${esc(p.num || '')} ${esc(p.horse || p.name || '')}`;
        }

        const footPills = [];
        // 1) AI推奨買い目の結果（独立表示 ＋ 見送り理由タグ ＋ 観戦用◎的中を分離表示）
        if (r.settled && !r.cancelled) {
          if (isAiHit) {
            footPills.push(`<span class="v2-foot-pill is-ai-hit">AI的中 ${fmtYen(r.return)}</span>`);
          } else if (r.invest > 0) {
            footPills.push('<span class="v2-foot-pill is-ai-miss">AI不的中</span>');
          } else {
            const skipReason = extractSkipReasonTag(r);
            footPills.push('<span class="v2-foot-pill is-ai-skip">AI見送り</span>');
            footPills.push(`<span class="v2-foot-pill is-skip-reason">${esc(skipReason)}</span>`);
            const wHit = getWatchHonmeiHit(r);
            if (wHit === 'win') {
              footPills.push('<span class="v2-foot-pill is-watch-win">観戦◎1着</span>');
            } else if (wHit === 'in') {
              footPills.push('<span class="v2-foot-pill is-watch-in">観戦◎馬券内</span>');
            }
          }
        }
        // 2) 新チャレンジ3本立て（プラス・1万円・5,000円重賞）のバッジ表示
        if (isCh && ncInfo) {
          if (r.settled && !r.cancelled) {
            if (isChHit) {
              footPills.push(`<span class="v2-foot-pill is-ch-hit">${esc(ncInfo.label)}的中 ${fmtYen(ncInfo.return)}</span>`);
            } else if ((ncInfo.stake || 0) > 0) {
              footPills.push(`<span class="v2-foot-pill is-ch-miss">${esc(ncInfo.label)}不的中</span>`);
            }
          } else {
            footPills.push(`<span class="v2-foot-pill is-ch">${esc(ncInfo.label)}対象</span>`);
          }
        }
        if (r.all_experts_agree) {
          footPills.push('<span class="v2-foot-pill is-agree">全専門家一致</span>');
        } else if (r.experts && r.experts.steady && r.experts.upset && r.experts.bias) {
          const sN = r.experts.steady.honmei_num;
          const uN = r.experts.upset.honmei_num;
          const bN = r.experts.bias.honmei_num;
          if (sN || uN || bN) {
            footPills.push(`<span class="v2-foot-pill is-exp-mini"><span class="v2-exp-full">SHIELD ◎${esc(sN)} / SNIPER ◎${esc(uN)} / TERRA ◎${esc(bN)}</span><span class="v2-exp-short">SH ◎${esc(sN)} / SN ◎${esc(uN)} / TR ◎${esc(bN)}</span></span>`);
          }
        }
        if (r.muse_comment && (r.muse_comment.comment || r.muse_comment.headline)) {
          footPills.push('<span class="v2-foot-pill is-muse">見解あり</span>');
        }
        if (r.is_main) footPills.push('<span class="v2-foot-pill is-main">メイン</span>');
        // MY注目馬が出走している場合はゴールドバッジを点灯
        if (myHorseNames.size > 0) {
          const hitNames = [];
          (r.runners || []).forEach((h) => {
            if (myHorseNames.has(String(h.name || '').trim())) hitNames.push(h.name);
          });
          if (!hitNames.length) {
            (r.picks || []).forEach((p) => {
              const nm = String(p.horse || p.name || '').trim();
              if (myHorseNames.has(nm)) hitNames.push(nm);
            });
          }
          if (hitNames.length) {
            footPills.push(`<span class="v2-foot-pill is-myhorse">MY馬:${esc(hitNames[0].slice(0, 6))}</span>`);
          }
        }

        const hotCls = rk === 'S' ? 'is-hot-s' : rk === 'A' ? 'is-hot' : rk === '見' ? 'is-skip' : '';
        const win5Cls = fiveInfo && fiveInfo.type === 'WIN5' ? 'is-win5' : '';
        const circNums = ['①', '②', '③', '④', '⑤'];
        const legCirc = fiveInfo ? (circNums[fiveInfo.legNo - 1] || '') : '';
        // 全カード共通の「予 先行公開」はノイズになるため非表示にし、確定勝負(S/A/B)または見送り確定のみ表示
        const showRankBadge = rk && rk !== '予';
        return `
          <article class="v2-race-card ${hotCls} ${win5Cls} ${isSel ? 'is-selected' : ''} ${isHit ? 'is-hit' : ''}" data-v2-rid="${esc(r.race_id)}">
            <div class="v2-card-main">
              <div class="v2-card-left">
                <div class="v2-rnum-box ${r.settled ? 'is-done' : ''}">${esc(r.race_num)}</div>
                <span class="v2-rtime">${esc(r.post_time || '--:--')}</span>
              </div>
              <div class="v2-card-body">
                <div class="v2-card-row1">
                  <span class="v2-rname" title="${esc(r.race_name)}">${esc(r.race_name)}</span>
                  ${showRankBadge ? `<span class="v2-tag-rank ${rkCls}">${esc(rk)} ${esc(normalizeRankLabel(cr.label || ''))}</span>` : ''}
                </div>
                <div class="v2-card-row2">
                  ${c.type ? `<span class="v2-course-dot ${c.cls}">${c.type}</span>` : ''}
                  ${c.dist ? `<span>${esc(c.dist)}</span>` : ''}
                  ${runnerCnt ? `<span>${runnerCnt}頭</span>` : ''}
                  ${fiveInfo ? `<span class="v2-badge-win5">${fiveInfo.type} ${legCirc}</span>` : ''}
                </div>
                <div class="v2-card-row3">${row3Html}</div>
              </div>
            </div>
            <div class="v2-card-foot">
              <div class="v2-foot-pills">${footPills.join('')}</div>
              <div style="display:flex;align-items:center;gap:6px;">
                <button type="button" class="v2-bm-btn ${bmOn ? 'is-on' : ''}" data-bm-rid="${esc(r.race_id)}" title="後で見る（保存）">${bmOn ? '保存済' : '保存'}</button>
                <span class="v2-foot-arrow">&gt;</span>
              </div>
            </div>
          </article>`;
      };

      // LOTO5対象レースが連続しているブロックを専用ブルー枠でグルッと囲う
      const segments = [];
      let i = 0;
      while (i < list.length) {
        const fi = fiveMap.get(list[i].race_id);
        if (fi && fi.type === 'LOTO5') {
          const group = [];
          const tid = fi.ticketId;
          const label = fi.label;
          while (i < list.length) {
            const fi2 = fiveMap.get(list[i].race_id);
            if (fi2 && fi2.type === 'LOTO5' && fi2.ticketId === tid) {
              group.push(list[i]);
              i += 1;
            } else {
              break;
            }
          }
          segments.push(`
            <div class="v2-loto5-box">
              <div class="v2-loto5-box-head">
                <div class="v2-loto5-box-title">
                  <span class="v2-loto5-pill">LOTO5</span>
                  <span>${esc(label)}</span>
                </div>
                <button type="button" class="v2-loto5-jump" data-loto5-jump="LOTO5">買い目 &gt;</button>
              </div>
              ${group.map(renderOneCard).join('')}
            </div>`);
        } else {
          segments.push(renderOneCard(list[i]));
          i += 1;
        }
      }
      const cardsHtml = segments.join('');

      // 競馬場ごとの当日トラックバイアス1行速報
      const settledInTrack = list.filter((r) => r.settled && !r.cancelled && r.top3 && r.top3.length > 0);
      let biasStripHtml = '<div class="v2-venue-bias-strip"><span class="muted">本日傾向：確定レース待機中</span></div>';
      if (settledInTrack.length > 0) {
        let inC = 0, outC = 0, frC = 0, totC = 0;
        settledInTrack.forEach((sr) => {
          (sr.top3 || []).slice(0, 3).forEach((raw) => {
            const nm = String(typeof raw === 'object' ? (raw.num || '') : (raw || '')).padStart(2, '0');
            const hh = resolveRunner(sr, nm);
            const wk = Number(hh.waku) || Math.min(8, Math.max(1, Math.ceil((Number(nm) || 1) / 2)));
            if (wk <= 3) inC += 1;
            else if (wk >= 6) outC += 1;
            if (isFrontRunner(hh)) frC += 1;
            totC += 1;
          });
        });
        const isProvisional = settledInTrack.length < 5;
        const wTag = inC >= outC + 2 ? (isProvisional ? '内枠傾向' : '内枠有利') : outC >= inC + 2 ? (isProvisional ? '外枠傾向' : '外枠有利') : '枠フラット';
        const pTag = totC > 0 && frC / totC >= 0.58 ? '前残り傾向' : totC > 0 && frC / totC <= 0.40 ? '差し傾向' : '脚質フラット';
        biasStripHtml = `
          <div class="v2-venue-bias-strip">
            <span>本日：${wTag}・${pTag}${isProvisional ? '（暫定）' : ''}</span>
            <span class="muted">確定${settledInTrack.length}R</span>
          </div>`;
      }

      const singleCls = tracks.length === 1 ? 'is-single-venue' : '';
      return `
        <div class="v2-venue-col ${singleCls} ${mobHide}">
          <div class="v2-venue-head">
            <div class="v2-venue-head-top">
              <div class="v2-venue-title">
                <span class="v2-cat-pill ${isJra ? 'is-jra' : 'is-nar'}">${isJra ? 'JRA' : '地方'}</span>
                <span>${esc(tr)}競馬</span>
              </div>
              <div style="display:flex;align-items:center;gap:6px;">
                <span style="font-size:0.74rem;color:#4b5563;font-weight:700;">全${list.length}R</span>
                <button type="button" class="v2-trend-btn" data-trend-track="${esc(tr)}" data-trend-ymd="${esc(ymd)}">本日の傾向 &gt;</button>
              </div>
            </div>
            <div class="v2-venue-sub">
              <span>馬場：${esc(firstCond)}</span>
              <span>開催：${esc(list[0]?.date || '')}</span>
            </div>
            ${biasStripHtml}
          </div>
          <div class="v2-venue-cards-wrap">${cardsHtml}</div>
        </div>`;
    }).join('');

    // カードクリック・ブックマーククリック
    gridEl.querySelectorAll('.v2-race-card[data-v2-rid]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('.v2-bm-btn')) return;
        clickRaceById(card.dataset.v2Rid);
      });
    });

    gridEl.querySelectorAll('[data-loto5-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelector('.portal-tab[data-panel-tab="win5"]')?.click();
        document.querySelector('.five-tab[data-five-tab="LOTO5"]')?.click();
      });
    });

    gridEl.querySelectorAll('.v2-trend-btn[data-trend-track]').forEach((btn) => {
      btn.addEventListener('click', () => {
        v2State.biasYmd = btn.dataset.trendYmd || getActiveYmd();
        v2State.biasTrack = btn.dataset.trendTrack || 'ALL';
        v2State.biasSurface = 'all';
        openBiasPanel();
      });
    });

    gridEl.querySelectorAll('.v2-bm-btn[data-bm-rid]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const rid = btn.dataset.bmRid;
        const set = loadBookmarks();
        if (set.has(rid)) set.delete(rid);
        else set.add(rid);
        saveBookmarks(set);
        renderVenueGrid();
      });
    });
  }

  function isFrontRunner(runner) {
    if (!runner) return false;
    if (runner.has_pace) return true;
    const pasts = runner.pasts || [];
    for (let i = 0; i < Math.min(2, pasts.length); i++) {
      const p = String(pasts[i].passing || '');
      const m = p.match(/^(\d+)/);
      if (m && Number(m[1]) <= 4) return true;
    }
    return false;
  }

  function resolvePayoutFirst(payouts, key) {
    if (!payouts || typeof payouts !== 'object') return null;
    const obj = payouts[key];
    if (typeof obj === 'number' && Number.isFinite(obj)) return obj;
    if (obj && typeof obj === 'object') {
      const vals = Object.values(obj).map(Number).filter(Number.isFinite);
      if (vals.length) return vals[0];
    }
    return null;
  }

  function renderBiasPage() {
    const data = window.K18_DATA;
    const pillsEl = document.getElementById('v2BiasDatePills');
    const prevBtn = document.getElementById('v2BiasDatePrev');
    const nextBtn = document.getElementById('v2BiasDateNext');
    const trackTabsEl = document.getElementById('v2BiasTrackTabs');
    const verdictEl = document.getElementById('v2BiasVerdict');
    const gridEl = document.getElementById('v2BiasGrid');
    const tbodyEl = document.getElementById('v2ResultsTbody');
    const titleEl = document.getElementById('v2ResultsTitle');
    if (!data || !pillsEl || !gridEl || !tbodyEl) return;

    const settledAll = (data.races || []).filter((r) => r.settled && !r.cancelled && r.top3 && r.top3.length > 0);
    const dateMap = new Map();
    settledAll.forEach((r) => {
      if (!dateMap.has(r.ymd)) dateMap.set(r.ymd, r.date || r.ymd);
    });
    const ymds = Array.from(dateMap.keys()).sort();
    if (!ymds.length) {
      gridEl.innerHTML = '<div class="card empty-box" style="grid-column:1/-1;padding:24px;">確定レースデータがまだありません。</div>';
      return;
    }

    if (!v2State.biasYmd || !dateMap.has(v2State.biasYmd)) {
      v2State.biasYmd = ymds[ymds.length - 1];
    }

    const maxVis = 5;
    const endIdx = Math.max(maxVis, ymds.length - v2State.biasDateOffset);
    const startIdx = Math.max(0, endIdx - maxVis);
    const slice = ymds.slice(startIdx, endIdx);
    if (prevBtn) prevBtn.disabled = startIdx <= 0;
    if (nextBtn) nextBtn.disabled = endIdx >= ymds.length;

    pillsEl.innerHTML = slice.map((ymd) => {
      const info = formatDatePillLabel(ymd, dateMap.get(ymd));
      return `
        <button type="button" class="v2-date-pill ${info.cls} ${ymd === v2State.biasYmd ? 'active' : ''}" data-bias-ymd="${esc(ymd)}">
          ${esc(info.label)}<span class="dow">${esc(info.dow)}</span>
        </button>`;
    }).join('');
    pillsEl.querySelectorAll('[data-bias-ymd]').forEach((b) => {
      b.addEventListener('click', () => {
        v2State.biasYmd = b.dataset.biasYmd;
        v2State.biasTrack = 'ALL';
        renderBiasPage();
      });
    });

    const daySettled = settledAll.filter((r) => r.ymd === v2State.biasYmd);
    const tracks = Array.from(new Set(daySettled.map((r) => r.track)));
    if (v2State.biasTrack !== 'ALL' && !tracks.includes(v2State.biasTrack)) {
      v2State.biasTrack = tracks[0] || 'ALL';
    }

    if (trackTabsEl) {
      const btns = [
        `<button type="button" class="v2-bias-track-btn ${v2State.biasTrack === 'ALL' ? 'active' : ''}" data-bias-tr="ALL">全場 (${daySettled.length}R)</button>`,
        ...tracks.map((tr) => {
          const cnt = daySettled.filter((r) => r.track === tr).length;
          return `<button type="button" class="v2-bias-track-btn ${v2State.biasTrack === tr ? 'active' : ''}" data-bias-tr="${esc(tr)}">${esc(tr)} (${cnt}R)</button>`;
        }),
      ];
      trackTabsEl.innerHTML = btns.join('');
      trackTabsEl.querySelectorAll('[data-bias-tr]').forEach((b) => {
        b.addEventListener('click', () => {
          v2State.biasTrack = b.dataset.biasTr;
          renderBiasPage();
        });
      });
    }

    // コース（芝/ダート）フィルタ
    const targetRaces = daySettled
      .filter((r) => v2State.biasTrack === 'ALL' || r.track === v2State.biasTrack)
      .filter((r) => {
        const c = parseCourse(r.course);
        if (v2State.biasSurface === 'turf') return c.type === '芝';
        if (v2State.biasSurface === 'dirt') return c.type === 'ダ';
        return true;
      })
      .sort((a, b) => a.track.localeCompare(b.track) || (a.race_num_int || 0) - (b.race_num_int || 0));

    if (!targetRaces.length) {
      verdictEl.innerHTML = '<div class="v2-bias-verdict-title">該当条件の確定レースがありません</div>';
      gridEl.innerHTML = '';
      tbodyEl.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:24px;color:#6b7280;">条件に一致する確定レースがありません。</td></tr>';
      return;
    }

    // 集計
    const wakuCounts = [0, 0, 0, 0, 0, 0, 0, 0, 0]; // 1..8枠（馬券圏内）
    const wakuWins = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    let innerCnt = 0, midCnt = 0, outerCnt = 0;
    let frontCnt = 0, closeCnt = 0;
    let popTop3 = 0, popMid = 0, popLong = 0;
    let tanSum = 0, tanN = 0, umaSum = 0, umaN = 0, sanSum = 0, sanN = 0;
    const jockeyMap = new Map();

    targetRaces.forEach((r) => {
      const tan = resolveTanshoYen(r, r.top3[0]);
      if (tan != null) { tanSum += tan; tanN += 1; }
      const uma = resolvePayoutFirst(r.payouts, 'umaren');
      if (uma != null) { umaSum += uma; umaN += 1; }
      const san = resolvePayoutFirst(r.payouts, 'sanrenpuku');
      if (san != null) { sanSum += san; sanN += 1; }

      (r.top3 || []).slice(0, 3).forEach((numRaw, pos) => {
        const num = typeof numRaw === 'object' ? (numRaw.num || '') : String(numRaw || '');
        const h = resolveRunner(r, num);
        const w = Number(h.waku) || Math.min(8, Math.max(1, Math.ceil((Number(num) || 1) / 2)));
        wakuCounts[w] += 1;
        if (pos === 0) wakuWins[w] += 1;
        if (w <= 3) innerCnt += 1;
        else if (w <= 5) midCnt += 1;
        else outerCnt += 1;

        if (isFrontRunner(h)) frontCnt += 1;
        else closeCnt += 1;

        const pop = Number(h.pop || h.pop_rank || 0);
        if (pop >= 1 && pop <= 3) popTop3 += 1;
        else if (pop >= 4 && pop <= 6) popMid += 1;
        else if (pop >= 7) popLong += 1;

        const jk = String(h.jockey || '').replace(/^[▲△☆◇★]/, '').trim();
        if (jk) {
          const cur = jockeyMap.get(jk) || { name: jk, w1: 0, w2: 0, w3: 0 };
          if (pos === 0) cur.w1 += 1;
          else if (pos === 1) cur.w2 += 1;
          else cur.w3 += 1;
          jockeyMap.set(jk, cur);
        }
      });
    });

    const totalSlot = Math.max(1, innerCnt + midCnt + outerCnt);
    const inPct = Math.round((innerCnt / totalSlot) * 100);
    const midPct = Math.round((midCnt / totalSlot) * 100);
    const outPct = Math.max(0, 100 - inPct - midPct);

    const paceTotal = Math.max(1, frontCnt + closeCnt);
    const frontPct = Math.round((frontCnt / paceTotal) * 100);
    const closePct = 100 - frontPct;

    const popTotal = Math.max(1, popTop3 + popMid + popLong);
    const p1Pct = Math.round((popTop3 / popTotal) * 100);
    const p2Pct = Math.round((popMid / popTotal) * 100);
    const p3Pct = Math.max(0, 100 - p1Pct - p2Pct);

    const avgTan = tanN ? Math.round(tanSum / tanN) : 0;
    const avgUma = umaN ? Math.round(umaSum / umaN) : 0;
    const avgSan = sanN ? Math.round(sanSum / sanN) : 0;

    // バイアス自動診断タグ（確定5R未満は「暫定」を明記して断定を避ける）
    const isProv = targetRaces.length < 5;
    const provSuffix = isProv ? '（暫定）' : '';
    const wakuTag = (inPct >= outPct + 10 ? (isProv ? '内枠傾向' : '内枠有利') : outPct >= inPct + 10 ? (isProv ? '外枠傾向' : '外枠有利') : '枠順フラット') + provSuffix;
    const paceTag = (frontPct >= 58 ? '前残り・先行傾向' : closePct >= 58 ? '差し・追込傾向' : '脚質フラット') + provSuffix;
    const roughTag = avgSan >= 8000 || p3Pct >= 25 ? '波乱・穴傾向' : avgSan > 0 && avgSan <= 2500 ? '堅め決着' : '標準ペース';

    const labelTrack = v2State.biasTrack === 'ALL' ? '全開催場' : `${v2State.biasTrack}競馬`;
    const labelSurf = v2State.biasSurface === 'turf' ? '（芝）' : v2State.biasSurface === 'dirt' ? '（ダート）' : '';

    verdictEl.innerHTML = `
      <div class="v2-bias-verdict-title">${esc(dateMap.get(v2State.biasYmd) || v2State.biasYmd)} ${esc(labelTrack)}${esc(labelSurf)} トラックバイアス診断（確定 ${targetRaces.length}R${isProv ? '時点の暫定' : ''}）</div>
      <div class="v2-bias-pills">
        <span class="v2-bias-pill is-strong">枠：${wakuTag}</span>
        <span class="v2-bias-pill is-strong">脚質：${paceTag}</span>
        <span class="v2-bias-pill">配当：${roughTag}</span>
      </div>
    `;

    const topJockeys = Array.from(jockeyMap.values())
      .sort((a, b) => b.w1 - a.w1 || (b.w1 + b.w2 + b.w3) - (a.w1 + a.w2 + a.w3))
      .slice(0, 5);

    gridEl.innerHTML = `
      <div class="v2-bias-card">
        <h3>枠順バイアス（3着内シェア）</h3>
        <div class="v2-bar-row">
          <div class="v2-bar-meta"><span>内枠 (1〜3枠)</span><span>${innerCnt}頭 (${inPct}%)</span></div>
          <div class="v2-bar-track"><div class="v2-bar-fill is-inner" style="width:${inPct}%"></div></div>
        </div>
        <div class="v2-bar-row">
          <div class="v2-bar-meta"><span>中枠 (4〜5枠)</span><span>${midCnt}頭 (${midPct}%)</span></div>
          <div class="v2-bar-track"><div class="v2-bar-fill is-mid" style="width:${midPct}%"></div></div>
        </div>
        <div class="v2-bar-row">
          <div class="v2-bar-meta"><span>外枠 (6〜8枠)</span><span>${outerCnt}頭 (${outPct}%)</span></div>
          <div class="v2-bar-track"><div class="v2-bar-fill is-outer" style="width:${outPct}%"></div></div>
        </div>
        <div class="v2-waku-mini-grid">
          ${[1, 2, 3, 4, 5, 6, 7, 8].map((w) => `<div class="v2-waku-mini waku-${w}" title="${w}枠: 1着${wakuWins[w]} / 3着内${wakuCounts[w]}">${w}枠<br>${wakuCounts[w]}</div>`).join('')}
        </div>
      </div>

      <div class="v2-bias-card">
        <h3>脚質・前残り傾向（推定）</h3>
        <div class="v2-bar-row">
          <div class="v2-bar-meta"><span>逃げ・先行系</span><span>${frontCnt}頭 (${frontPct}%)</span></div>
          <div class="v2-bar-track"><div class="v2-bar-fill is-pace" style="width:${frontPct}%"></div></div>
        </div>
        <div class="v2-bar-row">
          <div class="v2-bar-meta"><span>中団・差し追込系</span><span>${closeCnt}頭 (${closePct}%)</span></div>
          <div class="v2-bar-track"><div class="v2-bar-fill is-close" style="width:${closePct}%"></div></div>
        </div>
        <div style="font-size:0.72rem;color:#64748b;margin-top:auto;">※近走通過順（4番手以内）と先行適性フラグから当日馬券内の脚質比率を自動集計</div>
      </div>

      <div class="v2-bias-card">
        <h3>人気・平均配当（荒れ度）</h3>
        <div class="v2-bar-row">
          <div class="v2-bar-meta"><span>1〜3人気</span><span>${popTop3}頭 (${p1Pct}%)</span></div>
          <div class="v2-bar-track"><div class="v2-bar-fill" style="width:${p1Pct}%"></div></div>
        </div>
        <div class="v2-bar-row">
          <div class="v2-bar-meta"><span>4〜6人気</span><span>${popMid}頭 (${p2Pct}%)</span></div>
          <div class="v2-bar-track"><div class="v2-bar-fill is-outer" style="width:${p2Pct}%"></div></div>
        </div>
        <div class="v2-bar-row">
          <div class="v2-bar-meta"><span>7人気以下（穴）</span><span>${popLong}頭 (${p3Pct}%)</span></div>
          <div class="v2-bar-track"><div class="v2-bar-fill is-pace" style="width:${p3Pct}%"></div></div>
        </div>
        <div style="font-size:0.74rem;font-weight:700;color:#1f2937;margin-top:4px;">
          平均：単${avgTan ? fmtYen(avgTan) : '—'} ／ 馬連${avgUma ? fmtYen(avgUma) : '—'} ／ 3複${avgSan ? fmtYen(avgSan) : '—'}
        </div>
      </div>

      <div class="v2-bias-card">
        <h3>本日の好調騎手 TOP5</h3>
        <div>
          ${topJockeys.length
            ? topJockeys.map((j) => `
                <div class="v2-jockey-row">
                  <span class="v2-jockey-name">${esc(j.name)}</span>
                  <span class="v2-jockey-stat">${j.w1}-${j.w2}-${j.w3}（計${j.w1 + j.w2 + j.w3}回）</span>
                </div>`).join('')
            : '<div style="font-size:0.76rem;color:#6b7280;">騎手データなし</div>'}
        </div>
      </div>
    `;

    if (titleEl) {
      titleEl.textContent = `${labelTrack}${labelSurf} 確定レース結果一覧（${targetRaces.length}R）`;
    }

    const fmtCell = (race, pos) => {
      const raw = (race.top3 || [])[pos];
      if (!raw) return '—';
      const num = typeof raw === 'object' ? (raw.num || '') : String(raw || '');
      const h = resolveRunner(race, num);
      const w = Number(h.waku) || Math.min(8, Math.max(1, Math.ceil((Number(num) || 1) / 2)));
      const pop = Number(h.pop || h.pop_rank || 0);
      const popHtml = pop ? `<span class="v2-pop-pill is-p${pop <= 3 ? pop : 'x'}">${pop}人</span>` : '';
      return `
        <span class="v2-res-horse">
          <span class="v2-waku-chip waku-${w}">${esc(h.num || num)}</span>
          <strong>${esc(smartTruncate(h.name || h.horse || '', 7))}</strong>
          ${popHtml}
        </span>`;
    };

    const chHitMap = getChallengeHitMap(data);
    tbodyEl.innerHTML = targetRaces.map((r) => {
      const c = parseCourse(r.course);
      const tan = resolveTanshoYen(r, r.top3[0]);
      const uma = resolvePayoutFirst(r.payouts, 'umaren');
      const san = resolvePayoutFirst(r.payouts, 'sanrenpuku');
      const wHit = r.invest <= 0 ? getWatchHonmeiHit(r) : null;
      const watchBadge = wHit === 'win'
        ? ' <span class="v2-foot-pill is-watch-win">👀観戦◎1着</span>'
        : wHit === 'in'
          ? ' <span class="v2-foot-pill is-watch-in">👀観戦◎複</span>'
          : '';
      const skipReason = r.invest <= 0 ? extractSkipReasonTag(r) : '';
      const skipTagHtml = skipReason ? ` <span class="v2-foot-pill is-skip-reason">${esc(skipReason)}</span>` : '';
      const aiResHtml = r.return > 0
        ? `<span class="v2-foot-pill is-ai-hit">的中 ${fmtYen(r.return)}</span>`
        : r.invest > 0
          ? '<span class="v2-foot-pill is-ai-miss">不的中</span>'
          : `<span class="v2-foot-pill is-ai-skip">見送り</span>${skipTagHtml}${watchBadge}`;
      const chInfo = chHitMap.get(r.race_id);
      const chResHtml = chInfo
        ? chInfo.hit
          ? `<span class="v2-foot-pill is-ch-hit">的中 ${fmtYen(chInfo.return)}</span>`
          : chInfo.stake > 0
            ? '<span class="v2-foot-pill is-ch-miss">不的中</span>'
            : '<span class="v2-foot-pill is-ch">見送り</span>'
        : '<span style="color:#9ca3af;">—</span>';
      return `
        <tr data-res-rid="${esc(r.race_id)}">
          <td><strong>${esc(r.track)} ${esc(r.race_num)}</strong></td>
          <td>${c.type ? `<span class="v2-course-dot ${c.cls}">${c.type}</span> ` : ''}${esc(c.dist || '')}</td>
          <td><div class="v2-res-rname" title="${esc(r.race_name)}">${esc(r.race_name)}</div></td>
          <td>${fmtCell(r, 0)}</td>
          <td>${fmtCell(r, 1)}</td>
          <td>${fmtCell(r, 2)}</td>
          <td class="num">${tan != null ? fmtYen(tan) : '—'}</td>
          <td class="num">${uma != null ? fmtYen(uma) : '—'}</td>
          <td class="num">${san != null ? fmtYen(san) : '—'}</td>
          <td>${aiResHtml}</td>
          <td>${chResHtml}</td>
        </tr>`;
    }).join('');

    tbodyEl.querySelectorAll('tr[data-res-rid]').forEach((tr) => {
      tr.addEventListener('click', () => clickRaceById(tr.dataset.resRid));
    });

    // スマホ幅（<=768px）用：横見切れゼロ＆全文・騎手名表示のカード形式結果一覧
    const mobListEl = document.getElementById('v2ResultsMobileList');
    if (mobListEl) {
      const fmtFullMobCell = (race, pos) => {
        const raw = (race.top3 || [])[pos];
        if (!raw) return '—';
        const num = typeof raw === 'object' ? (raw.num || '') : String(raw || '');
        const h = resolveRunner(race, num);
        const w = Number(h.waku) || Math.min(8, Math.max(1, Math.ceil((Number(num) || 1) / 2)));
        const pop = Number(h.pop || h.pop_rank || 0);
        const popHtml = pop ? `<span class="v2-pop-pill is-p${pop <= 3 ? pop : 'x'}">${pop}人気</span>` : '';
        const jkHtml = h.jockey ? `<span class="v2-res-mcard-jk">${esc(h.jockey)}</span>` : '';
        return `
          <span class="v2-res-mcard-horse">
            <span class="v2-waku-chip waku-${w}">${esc(h.num || num)}</span>
            <strong>${esc(h.name || h.horse || '—')}</strong>
            ${jkHtml}
            ${popHtml}
          </span>`;
      };
      mobListEl.innerHTML = targetRaces.map((r) => {
        const c = parseCourse(r.course);
        const tan = resolveTanshoYen(r, r.top3[0]);
        const uma = resolvePayoutFirst(r.payouts, 'umaren');
        const san = resolvePayoutFirst(r.payouts, 'sanrenpuku');
        const wHit = r.invest <= 0 ? getWatchHonmeiHit(r) : null;
        const watchBadge = wHit === 'win'
          ? '<span class="v2-foot-pill is-watch-win">👀観戦◎1着</span>'
          : wHit === 'in'
            ? '<span class="v2-foot-pill is-watch-in">👀観戦◎複</span>'
            : '';
        const skipReason = r.invest <= 0 ? extractSkipReasonTag(r) : '';
        const skipReasonBadge = skipReason ? `<span class="v2-foot-pill is-skip-reason">${esc(skipReason)}</span>` : '';
        const aiResHtml = r.return > 0
          ? `<span class="v2-foot-pill is-ai-hit">AI的中 ${fmtYen(r.return)}</span>`
          : r.invest > 0
            ? '<span class="v2-foot-pill is-ai-miss">AI不的中</span>'
            : `<span class="v2-foot-pill is-ai-skip">AI見送り</span>${skipReasonBadge}${watchBadge}`;
        const chInfo = chHitMap.get(r.race_id);
        const chResHtml = chInfo
          ? chInfo.hit
            ? `<span class="v2-foot-pill is-ch-hit">🔥挑的中 ${fmtYen(chInfo.return)}</span>`
            : chInfo.stake > 0
              ? '<span class="v2-foot-pill is-ch-miss">🔥挑不的中</span>'
              : '<span class="v2-foot-pill is-ch">🔥挑見送り</span>'
          : '';
        return `
          <article class="v2-res-mcard" data-res-rid="${esc(r.race_id)}">
            <div class="v2-res-mcard-top">
              <div class="v2-res-mcard-title">
                <span>${esc(r.track)} ${esc(r.race_num)}</span>
                ${c.type ? `<span class="v2-course-dot ${c.cls}">${c.type}</span>` : ''}
                <span style="font-size:0.74rem;color:#4b5563;">${esc(c.dist || '')}</span>
              </div>
              <div style="display:flex;align-items:center;gap:4px;">
                <button type="button" class="v2-bm-btn" data-mcard-share-x="${esc(r.race_id)}" title="Xで共有">𝕏</button>
                <button type="button" class="v2-bm-btn" data-mcard-share-url="${esc(r.race_id)}" title="リンクコピー">🔗</button>
              </div>
            </div>
            <div class="v2-res-mcard-rname">${esc(r.race_name)}</div>
            <div class="v2-res-mcard-podium">
              <div class="v2-res-mcard-prow"><span class="v2-rank-badge r1">1着</span>${fmtFullMobCell(r, 0)}</div>
              <div class="v2-res-mcard-prow"><span class="v2-rank-badge r2">2着</span>${fmtFullMobCell(r, 1)}</div>
              <div class="v2-res-mcard-prow"><span class="v2-rank-badge r3">3着</span>${fmtFullMobCell(r, 2)}</div>
            </div>
            <div class="v2-res-mcard-pay">
              <span>単 ${tan != null ? fmtYen(tan) : '—'} ／ 馬連 ${uma != null ? fmtYen(uma) : '—'} ／ 3複 ${san != null ? fmtYen(san) : '—'}</span>
              <div class="v2-res-mcard-badges">${aiResHtml}${chResHtml}</div>
            </div>
          </article>`;
      }).join('');
      mobListEl.querySelectorAll('.v2-res-mcard[data-res-rid]').forEach((card) => {
        card.addEventListener('click', (e) => {
          if (e.target.closest('[data-mcard-share-x],[data-mcard-share-url]')) return;
          clickRaceById(card.dataset.resRid);
        });
      });
      mobListEl.querySelectorAll('[data-mcard-share-x]').forEach((b) => {
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          const rr = (data.races || []).find((x) => x.race_id === b.dataset.mcardShareX);
          shareRace(rr, 'x', b);
        });
      });
      mobListEl.querySelectorAll('[data-mcard-share-url]').forEach((b) => {
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          const rr = (data.races || []).find((x) => x.race_id === b.dataset.mcardShareUrl);
          shareRace(rr, 'copy', b);
        });
      });
    }
  }

  function renderAiWeekKpis() {
    const data = window.K18_DATA;
    const weekBox = document.getElementById('v2AiWeekKpis');
    const allBox = document.getElementById('kpiGrid');
    if (!data || !weekBox || !allBox) return;

    if (v2State.aiPeriod === 'all') {
      weekBox.classList.add('is-hidden');
      allBox.style.display = '';
      return;
    }

    weekBox.classList.remove('is-hidden');
    allBox.style.display = 'none';

    const ymds = (data.races || []).map((r) => r.ymd).filter(Boolean).sort();
    const latestYmd = ymds[ymds.length - 1] || '';
    const monYmd = latestYmd ? getMondayYmd(latestYmd) : '';
    const sunYmd = monYmd ? shiftYmd(monYmd, 6) : '';
    const ws = monYmd ? calcPeriodStats(data.races, monYmd, sunYmd) : { cnt: 0, hits: 0, invest: 0, ret: 0, roi: null, profit: 0 };
    const hitRate = ws.cnt > 0 ? (ws.hits / ws.cnt) * 100 : null;
    const monDisp = monYmd ? `${Number(monYmd.slice(4, 6))}/${Number(monYmd.slice(6, 8))}〜` : '';
    const profTxt = (ws.profit >= 0 ? '+¥' : '-¥') + Math.abs(ws.profit).toLocaleString('ja-JP');

    weekBox.innerHTML = `
      <div class="kpi-box accent">
        <div class="kpi-label">今週の回収率（${esc(monDisp)} 月曜リセット）</div>
        <div class="kpi-val ${ws.roi !== null && ws.roi >= 100 ? 'pos' : 'gold'}">${ws.roi !== null ? ws.roi.toFixed(1) + '%' : '—'}</div>
        <div class="kpi-sub">${ws.cnt > 0 ? `投資 ${fmtYen(ws.invest)} → 払戻 ${fmtYen(ws.ret)}` : '月曜リセット・集計待ち'}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">今週の的中率（参戦レース）</div>
        <div class="kpi-val">${hitRate !== null ? hitRate.toFixed(1) + '%' : '—'}</div>
        <div class="kpi-sub">${ws.cnt > 0 ? `${ws.hits} / ${ws.cnt}R 的中` : '集計待ち'}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">今週の収支（${esc(monDisp)}）</div>
        <div class="kpi-val ${ws.profit >= 0 ? 'pos' : 'neg'}">${ws.cnt > 0 ? profTxt : '¥0'}</div>
        <div class="kpi-sub">毎週月曜0:00に自動リセット</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">AIモデル v3.8（南関東・門別対応）</div>
        <div class="kpi-val" style="color:var(--sp-green);font-size:1.2rem;">8,211R 学習</div>
        <div class="kpi-sub">全期間アーカイブは右上タブから確認可能</div>
      </div>
    `;
  }

  function copySelectedRaceBets() {
    const data = window.K18_DATA;
    const btn = document.getElementById('v2CopyBetsBtn');
    if (!data || !v2State.selectedRaceId) return;
    const r = (data.races || []).find((x) => x.race_id === v2State.selectedRaceId);
    if (!r) return;
    const lines = [`【${r.date || ''} ${r.track} ${r.race_num} ${r.race_name}】`];
    if (r.picks && r.picks.length) {
      lines.push('AI印: ' + r.picks.map((p) => `${p.mark || ''}${p.num} ${p.horse || p.name || ''}`).join(' / '));
    }
    const bp = r.bet_plan || r.bet_plan_fallback || '';
    if (bp) lines.push('AI推奨買い目: ' + bp);
    const cp = r.challenge_pick || {};
    if (cp.text) lines.push('5000円挑戦: ' + cp.text);
    const text = lines.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    if (btn) {
      btn.classList.add('is-done');
      btn.textContent = '✓ コピーしました！';
      setTimeout(() => {
        btn.classList.remove('is-done');
        btn.textContent = '📋 印・買い目をコピー';
      }, 1800);
    }
  }

  function getSelectedFeaturedPicks(data) {
    const ymd = getActiveYmd();
    const nowMs = Date.now();
    const dayRaces = (data.races || []).filter((r) => r.ymd === ymd && !r.cancelled);
    const scoreFn = (r) => confOrder(r) - (r.picks && r.picks.length ? 80 : 0);
    // 発走前（未確定かつ発走時刻前）を最優先
    const upcoming = dayRaces
      .filter((r) => {
        if (r.settled) return false;
        const ts = parsePostTimestamp(r.ymd, r.post_time);
        return ts === null || ts > nowMs - 60000;
      })
      .sort((a, b) => scoreFn(a) - scoreFn(b));
    const finished = dayRaces
      .filter((r) => r.settled || (parsePostTimestamp(r.ymd, r.post_time) !== null && parsePostTimestamp(r.ymd, r.post_time) <= nowMs - 60000))
      .sort((a, b) => scoreFn(a) - scoreFn(b));
    return {
      upcoming: upcoming.slice(0, 5),
      finished: finished.slice(0, 5),
    };
  }

  function renderChallengeStrip() {
    const el = document.getElementById('v2ChallengeStrip');
    const data = window.K18_DATA;
    const nc = data && data.new_challenge;
    if (!el || !nc || !nc.today) return;
    const td = nc.today;
    const pl = td.plus || {};
    const ch10 = td.ch10000 || [];
    const ch5 = td.ch5000 || [];
    const profitSign = (pl.profit || 0) >= 0 ? '+' : '';
    const g1Badge = ch10.length
      ? `<span class="v2-cs-item is-g1"><strong>1万円チャレンジ（G1/Jpn1）：</strong>${esc(ch10[0].label)}（${esc(ch10[0].end_reason)}）</span>`
      : '';
    const g23Active = ch5.filter((x) => x.status !== 'skipped');
    const g23Badge = g23Active.length
      ? `<span class="v2-cs-item is-g23"><strong>5,000円チャレンジ（重賞）：</strong>${esc(g23Active[0].label)}（${esc(g23Active[0].end_reason)}）</span>`
      : ch5.length
        ? `<span class="v2-cs-item"><strong>5,000円チャレンジ：</strong>期待値基準未満のため見送り</span>`
        : '';

    el.innerHTML = `
      <div class="v2-cs-inner">
        <div class="v2-cs-left">
          <span class="v2-cs-pill">本日のチャレンジ</span>
          <span class="v2-cs-item"><strong>プラスチャレンジ（SHIELD）：</strong>${esc(pl.end_reason || '集計中')}｜投資 ${fmtYen(pl.invest || 0)} → 払戻 ${fmtYen(pl.return || 0)}（${profitSign}${fmtYen(pl.profit || 0)}）</span>
          ${g1Badge}
          ${g23Badge}
        </div>
        <div class="v2-cs-right">
          <span class="v2-cs-note">※目標であり利益保証ではありません</span>
          <button type="button" class="v2-cs-btn" data-goto-panel="challenge">詳細を見る &gt;</button>
        </div>
      </div>
    `;
    el.querySelector('[data-goto-panel="challenge"]')?.addEventListener('click', () => {
      document.querySelector('.portal-tab[data-panel-tab="challenge"]')?.click();
    });
  }

  function renderNewChallengeBoard() {
    const el = document.getElementById('v2NewChallengeBoard');
    const data = window.K18_DATA;
    const nc = data && data.new_challenge;
    if (!el || !nc || !nc.today) return;
    const td = nc.today;
    const pl = td.plus || {};
    const wk = nc.week_plus_summary || {};
    const ch10 = td.ch10000 || [];
    const ch5 = td.ch5000 || [];
    const fmtSign = (n) => `${n >= 0 ? '+' : ''}${fmtYen(n)}`;

    const plusRows = (pl.races || []).length
      ? (pl.races || []).map((x) => `
          <div class="v2-nc-race-row" data-nc-rid="${esc(x.race_id)}">
            <div class="v2-nc-race-main">
              <strong>${esc(x.label)}</strong>
              <span class="v2-nc-sub">${esc(x.post_time)}発走｜担当：${esc(x.expert)} ${esc(x.honmei)}</span>
              <span class="v2-nc-tickets">${esc(x.tickets)}</span>
            </div>
            <div class="v2-nc-race-res">
              <span class="v2-nc-badge is-${esc(x.status)}">${esc(x.note)}</span>
              <span class="v2-nc-yen">投資 ${fmtYen(x.stake)} → 払戻 ${fmtYen(x.return)}</span>
            </div>
          </div>`).join('')
      : '<div class="v2-nc-empty">本日は条件を満たすレースがないため見送り（無理に買わないルール）です。</div>';

    const ch10Html = ch10.length
      ? ch10.map((x) => `
          <div class="v2-nc-race-row" data-nc-rid="${esc(x.race_id)}">
            <div class="v2-nc-race-main">
              <strong>${esc(x.label)}</strong>
              <span class="v2-nc-sub">${esc(x.post_time)}発走｜主担当：${esc(x.expert)} ${esc(x.honmei)}</span>
              <span class="v2-nc-tickets">${esc(x.tickets)}</span>
            </div>
            <div class="v2-nc-race-res">
              <span class="v2-nc-badge is-${esc(x.status)}">${esc(x.end_reason)}</span>
              <span class="v2-nc-yen">投資 ${fmtYen(x.invest)} → 払戻 ${fmtYen(x.return)}</span>
            </div>
          </div>`).join('')
      : '<div class="v2-nc-empty">本日の対象G1・地方Jpn1レースはありません。</div>';

    const ch5Html = ch5.length
      ? ch5.map((x) => `
          <div class="v2-nc-race-row" data-nc-rid="${esc(x.race_id)}">
            <div class="v2-nc-race-main">
              <strong>${esc(x.label)}</strong>
              <span class="v2-nc-sub">${esc(x.post_time)}発走｜主担当：${esc(x.expert)} ${esc(x.honmei)}</span>
              <span class="v2-nc-tickets">${esc(x.tickets)}</span>
            </div>
            <div class="v2-nc-race-res">
              <span class="v2-nc-badge is-${esc(x.status)}">${esc(x.end_reason)}</span>
              <span class="v2-nc-yen">投資 ${fmtYen(x.invest)} → 払戻 ${fmtYen(x.return)}</span>
            </div>
          </div>`).join('')
      : '<div class="v2-nc-empty">本日は対象のG2・G3・地方重賞がないため実施なし（期待値条件を満たす重賞開催日のみ実施）。</div>';

    el.innerHTML = `
      <div class="v2-nc-header">
        <div>
          <span class="section-eyebrow">NEW 3-PILLAR CHALLENGE</span>
          <h2>競馬AIラボ 新チャレンジ企画（3本立て）</h2>
        </div>
        <p class="v2-nc-disclaimer">${esc(nc.disclaimer || '目標であり利益保証ではありません。')}</p>
      </div>

      <div class="v2-nc-card is-plus">
        <div class="v2-nc-card-head">
          <div>
            <span class="v2-nc-tag is-plus">毎日メイン｜主担当：SHIELD（堅実型）</span>
            <h3>1. とにかくプラスで終わろうチャレンジ</h3>
            <p class="v2-nc-rule">全開催場から最大5レース・1日総額¥3,000上限（1R ¥600：単勝¥200／複勝¥200／ワイド¥200）。<strong>累計+500円以上になった時点で勝ち逃げ終了</strong>。負けた日も追い上げなし（毎週月曜リセット）。</p>
          </div>
          <div class="v2-nc-kpi-box">
            <div><span>本日状態</span><strong>${esc(pl.end_reason || '—')}</strong></div>
            <div><span>本日収支</span><strong>${fmtSign(pl.profit || 0)}（${fmtYen(pl.invest || 0)}→${fmtYen(pl.return || 0)}）</strong></div>
            <div><span>週間収支（月曜〜）</span><strong>${fmtSign(wk.profit || 0)}（プラス達成 ${wk.cleared_days || 0}/${wk.days || 0}日）</strong></div>
          </div>
        </div>
        <div class="v2-nc-list">${plusRows}</div>
      </div>

      <div class="v2-nc-grid-2">
        <div class="v2-nc-card is-10k">
          <div class="v2-nc-card-head-sm">
            <span class="v2-nc-tag is-10k">G1・地方Jpn1｜主担当：SNIPER（一発型）</span>
            <h3>2. 1万円チャレンジ（¥2,000 → ¥10,000）</h3>
            <p class="v2-nc-rule">JRA G1・地方交流Jpn1の1レースに絞る企画。3連複フォーメーション等で¥2,000分散。外れたら終了・追い上げなし。</p>
          </div>
          <div class="v2-nc-list">${ch10Html}</div>
        </div>

        <div class="v2-nc-card is-5k">
          <div class="v2-nc-card-head-sm">
            <span class="v2-nc-tag is-5k">G2・G3・地方重賞｜主担当：SNIPER（一発型）</span>
            <h3>3. 5,000円チャレンジ（¥1,000 → ¥5,000）</h3>
            <p class="v2-nc-rule">期待値基準（EV 1.00以上）を満たす重賞のみ1レースに絞る企画。基準未達は見送り理由を明示。</p>
          </div>
          <div class="v2-nc-list">${ch5Html}</div>
        </div>
      </div>
    `;

    el.querySelectorAll('[data-nc-rid]').forEach((row) => {
      row.addEventListener('click', () => clickRaceById(row.dataset.ncRid, { tab: 'prediction' }));
    });
  }

  function renderExpertsPerformance() {
    const el = document.getElementById('v2ExpertsPerfWrap');
    const data = window.K18_DATA;
    const ex = data && data.ai_experts;
    if (!el || !ex || !Array.isArray(ex.summary)) return;
    const ag = ex.all_agree_summary || {};
    el.innerHTML = `
      <div class="v2-exp-perf-card">
        <div class="v2-exp-perf-head">
          <div>
            <h3>AI専門家別 成績比較（全4タイプ常時正直公開）</h3>
            <p>都合のよい専門家だけを切り取らず、総合型＋派生3タイプ全員の◎全レース実測成績をそのまま公開しています（確定済み全レース集計・1R ¥100ベタ買い換算。買い目／見送り判定とは別の参考指標です）。</p>
          </div>
          <div class="v2-exp-agree-kpi">
            <span>全専門家一致（${ag.races || 0}R）</span>
            <strong>◎1着率 ${Number(ag.win_rate || 0).toFixed(1)}% ／ ◎複勝率 ${Number(ag.top3_rate || 0).toFixed(1)}%</strong>
          </div>
        </div>
        <div class="table-scroll">
          <table class="v2-full-finish-table">
            <thead>
              <tr>
                <th>専門家</th>
                <th>担当・特徴</th>
                <th class="num">集計R</th>
                <th class="num">◎1着率</th>
                <th class="num">◎複勝率</th>
                <th class="num">単勝回収率</th>
                <th class="num">複勝回収率</th>
              </tr>
            </thead>
            <tbody>
              ${ex.summary.map((s) => `
                <tr>
                  <td style="white-space:nowrap;">
                    ${s.icon_img ? `<img src="./${esc(s.icon_img)}" alt="${esc(s.code || s.short)}" width="30" height="30" class="v2-exp-avatar-sm" loading="lazy" />` : `<span class="v2-exp-ico-sm" style="background:${esc(s.color || '#072b27')};">${esc(s.icon_label || s.short)}</span>`}
                    <strong>${esc(s.name)}</strong>
                  </td>
                  <td style="font-size:0.8125rem;color:#374151;">${esc(s.role)}｜${esc(s.tagline)}</td>
                  <td class="num">${s.races}R</td>
                  <td class="num"><strong>${Number(s.win_rate || 0).toFixed(1)}%</strong></td>
                  <td class="num">${Number(s.top3_rate || 0).toFixed(1)}%</td>
                  <td class="num"><strong>${Number(s.win_roi || 0).toFixed(1)}%</strong></td>
                  <td class="num">${Number(s.place_roi || 0).toFixed(1)}%</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderHomeNoteStrip() {
    const data = window.K18_DATA;
    const grid = document.getElementById('v2HomeNoteGrid');
    const box = document.getElementById('v2HomeNoteBox');
    if (!data || !grid || !box) return;
    const notes = ((data.portal_feed || {}).note_articles || []).slice(0, 3);
    if (!notes.length) {
      box.style.display = 'none';
      return;
    }
    box.style.display = '';
    const sanitizeNoteTitle = (raw) => {
      const s = String(raw || '');
      // トップ画面の代表成績（今週回収率）と別定義の回収率が併存しないよう、本日/通算回収率・通算R表記のみ除去（見出し本文の「回収率100%超え達成！」は保持）
      let cleaned = s
        .replace(/\s*[｜|]\s*[^｜|]*(通算\d+R|通算回収率)[^｜|]*/g, '')
        .replace(/\s*(本日|通算)回収率\s*[\d.]+%(?:\s*[（(][^）)]*[）)])?/g, '')
        .replace(/\s*通算\d+R(?:[・･\s]*[^｜|]*)?/g, '')
        .replace(/[｜|]\s*$/g, '')
        .trim();
      return cleaned || s;
    };
    grid.innerHTML = notes.map((n) => `
      <a href="${esc(n.url || 'https://note.com/k18ailab')}" target="_blank" rel="noopener noreferrer" class="v2-note-mini-card">
        <span class="v2-note-mini-title">${esc(sanitizeNoteTitle(n.title || ''))}</span>
        <span class="v2-note-mini-meta">${esc(n.date || n.published_at || 'note最新記事')}</span>
      </a>`).join('');
  }

  function renderMyPanel() {
    const data = window.K18_DATA;
    if (!data) return;

    // 1) 今日の厳選勝負ボード（発走前優先 ＋ 発走済みは下部別枠）
    const boardEl = document.getElementById('v2PickBoard');
    const doneWrap = document.getElementById('v2PickDoneWrap');
    const { upcoming, finished } = getSelectedFeaturedPicks(data);
    if (boardEl) {
      boardEl.innerHTML = upcoming.length
        ? upcoming.map((r, idx) => {
            const p0 = (r.picks || [])[0];
            const cr = r.confidence_rank || { rank: '予', label: '' };
            const honmeiTxt = p0 ? `◎${p0.num} ${p0.horse || p0.name || ''}` : '発走前データ待機中';
            return `
              <article class="v2-pick-card" data-pick-rid="${esc(r.race_id)}">
                <div class="v2-pick-card-top">
                  <span>発走前 #${idx + 1}｜${esc(r.track)} ${esc(r.race_num)}</span>
                  <span class="v2-tag-rank is-${cr.rank === 'S' ? 's' : cr.rank === 'A' ? 'a' : 'b'}">${esc(cr.rank)}</span>
                </div>
                <div class="v2-pick-card-rname">${esc(r.race_name)}</div>
                <div class="v2-pick-card-honmei">${esc(honmeiTxt)}</div>
                <div style="font-size:0.7rem;color:rgba(255,255,255,0.78);">${esc(r.post_time || '')}発走</div>
              </article>`;
          }).join('')
        : '<div style="grid-column:1/-1;color:#6b7280;font-size:0.84rem;padding:8px 0;">本日の発走前厳選レースは終了しました（下の確定結果をご確認ください）。</div>';
      boardEl.querySelectorAll('[data-pick-rid]').forEach((c) => {
        c.addEventListener('click', () => clickRaceById(c.dataset.pickRid));
      });
    }
    if (doneWrap) {
      doneWrap.innerHTML = finished.length
        ? `
          <div class="v2-pick-done-head">確定済み・発走済みの厳選レース結果</div>
          <div class="v2-pick-done-grid">
            ${finished.map((r) => {
              const wRaw = (r.top3 || [])[0];
              const wNum = typeof wRaw === 'object' ? (wRaw.num || '') : String(wRaw || '');
              const wInfo = wNum ? resolveRunner(r, wNum) : null;
              const resTxt = wInfo ? `1着 ${wInfo.num} ${wInfo.name || wInfo.horse || ''}` : '確定集計中';
              return `
                <article class="v2-pick-card is-done-card" data-pick-done-rid="${esc(r.race_id)}">
                  <div class="v2-pick-card-top">
                    <span>結果｜${esc(r.track)} ${esc(r.race_num)}</span>
                    <span style="font-size:0.68rem;color:#64748b;">${esc(r.post_time || '')}</span>
                  </div>
                  <div class="v2-pick-card-rname">${esc(r.race_name)}</div>
                  <div class="v2-pick-card-honmei">${esc(resTxt)}</div>
                </article>`;
            }).join('')}
          </div>`
        : '';
      doneWrap.querySelectorAll('[data-pick-done-rid]').forEach((c) => {
        c.addEventListener('click', () => clickRaceById(c.dataset.pickDoneRid));
      });
    }

    // 2) MY収支メモ
    const ledger = loadMyLedger();
    const todayYmd = getActiveYmd() || new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const monYmd = getMondayYmd(todayYmd);
    let wkInv = 0, wkRet = 0, allInv = 0, allRet = 0;
    ledger.forEach((item) => {
      const inv = Number(item.invest || 0);
      const ret = Number(item.ret || 0);
      allInv += inv;
      allRet += ret;
      if ((item.ymd || '') >= monYmd) {
        wkInv += inv;
        wkRet += ret;
      }
    });
    const wkProf = wkRet - wkInv;
    const wkRoi = wkInv > 0 ? ((wkRet / wkInv) * 100).toFixed(1) + '%' : '—';
    const allRoi = allInv > 0 ? ((allRet / allInv) * 100).toFixed(1) + '%' : '—';

    const wkBadge = document.getElementById('v2MyWeekBadge');
    if (wkBadge) {
      wkBadge.textContent = `今週 ${wkProf >= 0 ? '+¥' : '-¥'}${Math.abs(wkProf).toLocaleString('ja-JP')}`;
      wkBadge.className = `v2-foot-pill ${wkProf >= 0 ? 'is-ai-hit' : 'is-ch-miss'}`;
    }
    const kpiEl = document.getElementById('v2MyKpis');
    if (kpiEl) {
      kpiEl.innerHTML = `
        <div class="v2-stat-tile"><span class="lbl">今週MY回収率</span><span class="val">${wkRoi}</span><span class="sub">投資 ${fmtYen(wkInv)}</span></div>
        <div class="v2-stat-tile"><span class="lbl">今週MY収支</span><span class="val" style="color:${wkProf >= 0 ? '#16a34a' : '#dc2626'}">${wkProf >= 0 ? '+¥' : '-¥'}${Math.abs(wkProf).toLocaleString('ja-JP')}</span><span class="sub">月曜リセット</span></div>
        <div class="v2-stat-tile"><span class="lbl">通算MY回収率</span><span class="val">${allRoi}</span><span class="sub">${ledger.length}件記録</span></div>
      `;
    }
    const tbEl = document.getElementById('v2MyLedgerTbody');
    if (tbEl) {
      tbEl.innerHTML = ledger.length
        ? ledger.slice().reverse().map((item) => {
            const pf = Number(item.ret || 0) - Number(item.invest || 0);
            return `
              <tr>
                <td>${esc(item.dateDisp || item.ymd || '')}</td>
                <td><strong>${esc(item.race)}</strong>${item.memo ? `<div style="font-size:0.68rem;color:#64748b;">${esc(item.memo)}</div>` : ''}</td>
                <td class="num">${fmtYen(item.invest)}</td>
                <td class="num">${fmtYen(item.ret)}</td>
                <td class="num" style="font-weight:800;color:${pf >= 0 ? '#16a34a' : '#dc2626'}">${pf >= 0 ? '+¥' : '-¥'}${Math.abs(pf).toLocaleString('ja-JP')}</td>
                <td><button type="button" class="v2-mini-btn" data-del-ledger="${esc(item.id)}">削除</button></td>
              </tr>`;
          }).join('')
        : '<tr><td colspan="6" style="text-align:center;color:#6b7280;padding:18px;">まだ記録がありません。上のフォームまたは馬柱ドロワーから記録できます。</td></tr>';
      tbEl.querySelectorAll('[data-del-ledger]').forEach((b) => {
        b.addEventListener('click', () => {
          const next = loadMyLedger().filter((x) => String(x.id) !== b.dataset.delLedger);
          saveMyLedger(next);
          renderMyPanel();
        });
      });
    }

    // 3) MY注目馬リスト
    const horses = loadMyHorses();
    const hCnt = document.getElementById('v2MyHorseCount');
    if (hCnt) hCnt.textContent = `${horses.length}頭登録`;
    const dayRaces = (data.races || []).filter((r) => r.ymd === todayYmd);
    const hListEl = document.getElementById('v2MyHorseList');
    if (hListEl) {
      hListEl.innerHTML = horses.length
        ? horses.map((h) => {
            const matchRace = dayRaces.find((r) =>
              (r.runners || []).some((rn) => String(rn.name || '').trim() === h.name) ||
              (r.picks || []).some((pk) => String(pk.horse || pk.name || '').trim() === h.name)
            );
            return `
              <div class="v2-my-horse-row ${matchRace ? 'is-running' : ''}">
                <div>
                  <strong>⭐ ${esc(h.name)}</strong>
                  ${matchRace ? `<button type="button" class="v2-mini-btn" style="margin-left:6px;" data-myh-rid="${esc(matchRace.race_id)}">本日出走: ${esc(matchRace.track)}${esc(matchRace.race_num)} &gt;</button>` : ''}
                  ${h.note ? `<div style="font-size:0.72rem;color:#64748b;margin-top:2px;">${esc(h.note)}</div>` : ''}
                </div>
                <button type="button" class="v2-mini-btn" data-del-horse="${esc(h.name)}">削除</button>
              </div>`;
          }).join('')
        : '<div style="color:#6b7280;font-size:0.8rem;padding:10px;">まだMY注目馬がありません。登録すると出走日にレース一覧でゴールド点灯します。</div>';
      hListEl.querySelectorAll('[data-myh-rid]').forEach((b) => {
        b.addEventListener('click', () => clickRaceById(b.dataset.myhRid));
      });
      hListEl.querySelectorAll('[data-del-horse]').forEach((b) => {
        b.addEventListener('click', () => {
          saveMyHorses(loadMyHorses().filter((x) => x.name !== b.dataset.delHorse));
          renderMyPanel();
          renderVenueGrid();
        });
      });
    }
  }

  function exportSnsPng() {
    const data = window.K18_DATA;
    if (!data) return;
    const { upcoming, finished } = getSelectedFeaturedPicks(data);
    const picks5 = upcoming.length ? upcoming : finished;
    const ymd = getActiveYmd();
    const dateDisp = (picks5[0] && picks5[0].date) || ymd || '本日';

    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');

    // ダークグリーン背景グラデーション
    const grad = ctx.createLinearGradient(0, 0, 1080, 1350);
    grad.addColorStop(0, '#072b27');
    grad.addColorStop(1, '#0a1618');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1350);

    // ヘッダー帯
    ctx.fillStyle = '#168265';
    ctx.fillRect(0, 0, 1080, 18);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 34px "Noto Sans JP", sans-serif';
    ctx.fillText('競馬AIラボ（K18）｜Hybrid AI v3.8', 64, 96);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px "Noto Sans JP", sans-serif';
    ctx.fillText(`${dateDisp} 厳選注目レース`, 64, 168);

    // 5レースカード描画
    let y = 225;
    picks5.forEach((r, idx) => {
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(56, y, 968, 186);
      ctx.fillStyle = '#168265';
      ctx.fillRect(56, y, 12, 186);

      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 30px "Noto Sans JP", sans-serif';
      ctx.fillText(`#${idx + 1}  ${r.track} ${r.race_num}（${r.post_time || '--:--'}発走）`, 92, y + 52);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 36px "Noto Sans JP", sans-serif';
      ctx.fillText(String(r.race_name || '').slice(0, 22), 92, y + 104);

      const p0 = (r.picks || [])[0];
      const p1 = (r.picks || [])[1];
      const line = p0
        ? `◎${p0.num} ${p0.horse || p0.name || ''}` + (p1 ? `   ○${p1.num} ${p1.horse || p1.name || ''}` : '')
        : '発走15分前に最新オッズでAI予想を自動確定';
      ctx.fillStyle = '#a7f3d0';
      ctx.font = 'bold 30px "Noto Sans JP", sans-serif';
      ctx.fillText(line.slice(0, 34), 92, y + 156);
      y += 206;
    });

    // フッター
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '600 24px "Noto Sans JP", sans-serif';
    ctx.fillText('JRA全10場 × 地方平地全14場（オッズパーク・楽天競馬）｜無料馬柱・トラックバイアス公開中', 64, 1300);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `k18_featured_${ymd || 'today'}.png`;
    a.click();
  }

  function openMyPanel() {
    document.querySelectorAll('.portal-panel').forEach((p) => p.classList.remove('active'));
    document.querySelectorAll('.portal-tab').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.v2-bn-item').forEach((b) => b.classList.remove('active'));
    document.getElementById('panel-my')?.classList.add('active');
    document.querySelector('[data-v2-panel="my"]')?.classList.add('active');
    closeDrawer();
    renderMyPanel();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function openBiasPanel() {
    document.querySelectorAll('.portal-panel').forEach((p) => p.classList.remove('active'));
    document.querySelectorAll('.portal-tab').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.v2-bn-item').forEach((b) => b.classList.remove('active'));
    document.getElementById('panel-bias')?.classList.add('active');
    document.querySelector('[data-v2-panel="bias"]')?.classList.add('active');
    closeDrawer();
    renderBiasPage();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function bindV2Events() {
    document.querySelectorAll('[data-v2-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-v2-filter]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        v2State.filter = btn.dataset.v2Filter;
        renderVenueGrid();
      });
    });

    document.querySelectorAll('[data-v2-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-v2-sort]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        v2State.sort = btn.dataset.v2Sort;
        renderVenueGrid();
      });
    });

    document.getElementById('v2DatePrev')?.addEventListener('click', () => {
      v2State.dateOffset += 1;
      renderDatePills(window.K18_DATA);
    });
    document.getElementById('v2DateNext')?.addEventListener('click', () => {
      v2State.dateOffset = Math.max(0, v2State.dateOffset - 1);
      renderDatePills(window.K18_DATA);
    });

    document.getElementById('v2BmSelectAll')?.addEventListener('click', () => {
      const set = loadBookmarks();
      document.querySelectorAll('#v2VenueGrid .v2-race-card[data-v2-rid]').forEach((c) => {
        set.add(c.dataset.v2Rid);
      });
      saveBookmarks(set);
      renderVenueGrid();
    });

    document.getElementById('v2BmClearAll')?.addEventListener('click', () => {
      saveBookmarks(new Set());
      renderVenueGrid();
    });

    document.getElementById('v2QuickNarBtn')?.addEventListener('click', () => {
      document.querySelector('.portal-tab[data-panel-tab="races"]')?.click();
      document.querySelector('.v2-cat-tabs .cat-tab[data-cat="NAR"]')?.click();
    });

    // 詳細フィルター折りたたみ
    document.getElementById('v2AdvFilterToggle')?.addEventListener('click', (e) => {
      const panel = document.getElementById('v2AdvFilterPanel');
      if (!panel) return;
      const opening = panel.hidden;
      panel.hidden = !opening;
      e.currentTarget.setAttribute('aria-expanded', opening ? 'true' : 'false');
      e.currentTarget.textContent = opening ? '詳細フィルター ▴' : '詳細フィルター ▾';
    });

    // サイト内 30秒ガイドモーダル
    const openGuide = () => {
      const ov = document.getElementById('v2GuideOverlay');
      if (ov) {
        ov.hidden = false;
        document.body.style.overflow = 'hidden';
      }
    };
    const closeGuide = () => {
      const ov = document.getElementById('v2GuideOverlay');
      if (ov) {
        ov.hidden = true;
        document.body.style.overflow = '';
      }
    };
    document.getElementById('v2GuideOpenBtn')?.addEventListener('click', openGuide);
    document.getElementById('v2GuideCloseBtn')?.addEventListener('click', closeGuide);
    document.getElementById('v2GuideOkBtn')?.addEventListener('click', closeGuide);
    document.getElementById('v2GuideOverlay')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'v2GuideOverlay') closeGuide();
    });

    // 下部の「その他の機能」副ボタン連携
    document.querySelectorAll('.v2-sub-tool-btn[data-goto-panel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelector(`.portal-tab[data-panel-tab="${btn.dataset.gotoPanel}"]`)?.click();
      });
    });

    // 右スライドドロワー開閉 & ワイド表示 & 前R/次Rナビ
    document.getElementById('v2DrawerClose')?.addEventListener('click', closeDrawer);
    document.getElementById('v2DrawerOverlay')?.addEventListener('click', closeDrawer);
    document.getElementById('v2DrawerExpand')?.addEventListener('click', (e) => {
      const dr = document.getElementById('v2Drawer');
      if (!dr) return;
      const isWide = dr.classList.toggle('is-wide');
      e.currentTarget.textContent = isWide ? '🗗 通常幅に戻す' : '⛶ ワイド表示';
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeDrawer();
    });
    document.getElementById('v2DrawerPrev')?.addEventListener('click', (e) => {
      const rid = e.currentTarget.dataset.jumpRid;
      if (rid) clickRaceById(rid);
    });
    document.getElementById('v2DrawerNext')?.addEventListener('click', (e) => {
      const rid = e.currentTarget.dataset.jumpRid;
      if (rid) clickRaceById(rid);
    });

    // モバイル下部ナビ「直前」：次に発走する未確定レースを開く
    document.getElementById('v2BnNext')?.addEventListener('click', () => {
      const data = window.K18_DATA;
      const races = (data && data.races) || [];
      const nowMs = Date.now();
      const next = races
        .filter((r) => !r.settled && !r.cancelled)
        .map((r) => ({ r, ts: parsePostTimestamp(r.ymd, r.post_time) }))
        .filter((x) => x.ts !== null && x.ts > nowMs - 60000)
        .sort((a, b) => a.ts - b.ts)[0];
      document.querySelector('.portal-tab[data-panel-tab="races"]')?.click();
      if (next && next.r) clickRaceById(next.r.race_id, { tab: 'prediction' });
    });

    // スマホ下部固定ボトムナビ連携
    document.querySelectorAll('.v2-bn-item[data-bn-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.bnTab;
        document.querySelector(`.portal-tab[data-panel-tab="${t}"]`)?.click();
        document.querySelectorAll('.v2-bn-item').forEach((b) => b.classList.toggle('active', b.dataset.bnTab === t));
        closeDrawer();
      });
    });
    document.querySelectorAll('.portal-tab[data-panel-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.panelTab;
        document.querySelectorAll('.v2-bn-item').forEach((b) => b.classList.toggle('active', b.dataset.bnTab === t));
        closeDrawer();
      });
    });

    document.getElementById('v2SearchInput')?.addEventListener('input', (e) => {
      v2State.searchQuery = e.target.value || '';
      renderVenueGrid();
    });

    document.getElementById('v2CopyBetsBtn')?.addEventListener('click', copySelectedRaceBets);
    document.getElementById('v2ShareXBtn')?.addEventListener('click', (e) => {
      const r = (window.K18_DATA?.races || []).find((x) => x.race_id === v2State.selectedRaceId);
      shareRace(r, 'x', e.currentTarget);
    });
    document.getElementById('v2ShareLineBtn')?.addEventListener('click', (e) => {
      const r = (window.K18_DATA?.races || []).find((x) => x.race_id === v2State.selectedRaceId);
      shareRace(r, 'line', e.currentTarget);
    });
    document.getElementById('v2ShareUrlBtn')?.addEventListener('click', (e) => {
      const r = (window.K18_DATA?.races || []).find((x) => x.race_id === v2State.selectedRaceId);
      shareRace(r, 'copy', e.currentTarget);
    });

    document.querySelectorAll('[data-ai-period]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-ai-period]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        v2State.aiPeriod = btn.dataset.aiPeriod;
        renderAiWeekKpis();
      });
    });

    document.getElementById('v2BiasDatePrev')?.addEventListener('click', () => {
      v2State.biasDateOffset += 1;
      renderBiasPage();
    });
    document.getElementById('v2BiasDateNext')?.addEventListener('click', () => {
      v2State.biasDateOffset = Math.max(0, v2State.biasDateOffset - 1);
      renderBiasPage();
    });
    document.querySelectorAll('[data-bias-surface]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-bias-surface]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        v2State.biasSurface = btn.dataset.biasSurface;
        renderBiasPage();
      });
    });
    document.querySelector('[data-v2-panel="bias"]')?.addEventListener('click', () => {
      openBiasPanel();
    });
    document.querySelector('[data-v2-panel="my"]')?.addEventListener('click', () => {
      openMyPanel();
    });
    document.querySelectorAll('.portal-tab[data-panel-tab], [data-goto-panel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('panel-bias')?.classList.remove('active');
        document.getElementById('panel-my')?.classList.remove('active');
        document.querySelector('[data-v2-panel="bias"]')?.classList.remove('active');
        document.querySelector('[data-v2-panel="my"]')?.classList.remove('active');
      });
    });

    // SNSシェア画像書き出し
    document.getElementById('v2ExportSnsPngBtn')?.addEventListener('click', exportSnsPng);

    // MY収支フォーム送信
    document.getElementById('v2MyLedgerForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const race = document.getElementById('v2MyRaceInput')?.value.trim();
      const invest = Number(document.getElementById('v2MyInvestInput')?.value || 0);
      const ret = Number(document.getElementById('v2MyReturnInput')?.value || 0);
      const memo = document.getElementById('v2MyMemoInput')?.value.trim() || '';
      if (!race) return;
      const now = new Date();
      const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
      const list = loadMyLedger();
      list.push({ id: Date.now(), ymd, dateDisp: `${now.getMonth() + 1}/${now.getDate()}`, race, invest, ret, memo });
      saveMyLedger(list);
      e.target.reset();
      const retEl = document.getElementById('v2MyReturnInput');
      if (retEl) retEl.value = '0';
      renderMyPanel();
    });

    // MY注目馬フォーム送信
    document.getElementById('v2MyHorseForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('v2MyHorseNameInput')?.value.trim();
      const note = document.getElementById('v2MyHorseNoteInput')?.value.trim() || '';
      if (!name) return;
      const list = loadMyHorses().filter((x) => x.name !== name);
      list.unshift({ name, note });
      saveMyHorses(list);
      e.target.reset();
      renderMyPanel();
      renderVenueGrid();
    });

    // ドロワー内クイックボタン（MY収支へ入力 / ◎をMY馬登録）
    document.getElementById('v2QuickLogBetBtn')?.addEventListener('click', () => {
      const r = (window.K18_DATA?.races || []).find((x) => x.race_id === v2State.selectedRaceId);
      openMyPanel();
      if (r) {
        const inp = document.getElementById('v2MyRaceInput');
        if (inp) { inp.value = `${r.track} ${r.race_num} ${r.race_name}`; inp.focus(); }
      }
    });
    document.getElementById('v2QuickAddHonmeiBtn')?.addEventListener('click', (e) => {
      const r = (window.K18_DATA?.races || []).find((x) => x.race_id === v2State.selectedRaceId);
      const p0 = r && (r.picks || [])[0];
      if (!p0) return;
      const name = String(p0.horse || p0.name || '').trim();
      if (!name) return;
      const list = loadMyHorses().filter((x) => x.name !== name);
      list.unshift({ name, note: `${r.track}${r.race_num} AI本命◎` });
      saveMyHorses(list);
      renderVenueGrid();
      const btn = e.currentTarget;
      btn.textContent = `✓ ${name.slice(0, 6)} 登録済`;
      setTimeout(() => { btn.textContent = '⭐ ◎をMY馬登録'; }, 1800);
    });

    document.getElementById('v2LegendToggle')?.addEventListener('click', () => {
      const body = document.getElementById('v2LegendBody');
      const icon = document.getElementById('v2LegendToggleIcon');
      if (!body || !icon) return;
      const closed = body.classList.toggle('is-closed');
      icon.textContent = closed ? '+' : '−';
    });

    // 既存 app.js の dateSelect / cat-tab 変更をフック
    document.getElementById('dateSelect')?.addEventListener('change', () => {
      v2State.userPickedFiveTab = false;
      setTimeout(renderVenueGrid, 0);
    });
    document.querySelectorAll('.five-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.autoSwitch !== '1') {
          v2State.userPickedFiveTab = true;
        }
      });
    });
    document.querySelectorAll('.v2-cat-tabs .cat-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        v2State.dateOffset = 0;
        setTimeout(renderVenueGrid, 20);
      });
    });

    // 既存 app.js が #raceDetailCard をタブ切替などで再描画したときも全着順テーブルを維持
    const detailCard = document.getElementById('raceDetailCard');
    if (detailCard && window.MutationObserver) {
      let injLock = false;
      new MutationObserver(() => {
        if (injLock || !v2State.selectedRaceId) return;
        if (!detailCard.querySelector('.v2-full-finish-box') || !detailCard.querySelector('.v2-muse-comment-box') || !detailCard.querySelector('.v2-experts-box')) {
          injLock = true;
          injectMuseCommentBox(v2State.selectedRaceId);
          injectExpertsBox(v2State.selectedRaceId);
          injectFullFinishTable(v2State.selectedRaceId);
          setTimeout(() => { injLock = false; }, 50);
        }
      }).observe(detailCard, { childList: true });
    }

    // 既存 app.js が #dayRaceOverview を再描画したとき（自動リロード等）にも追従
    const legacyOv = document.getElementById('dayRaceOverview');
    if (legacyOv && window.MutationObserver) {
      new MutationObserver(() => renderVenueGrid()).observe(legacyOv, { childList: true });
    }
  }

  // 静的HTML側の文言統一（index.htmlがビルドで上書きされる環境でも表示を揃えるための保険）
  function applyStaticTextUpdates() {
    const repl = [
      ['S 激アツ', 'S 期待値上位'],
      ['A 勝負', 'A EV基準クリア'],
      ['B 注目', 'B 注目（条件付き）'],
      ['見 見送り', '見 見送り（EV基準未満等）'],
      ['AI勝負ランク', 'AI評価ランク'],
      ['厳選勝負ボード', '厳選EVボード'],
      ['勝負レース絞り込み', 'EV対象レース絞り込み'],
      ['期待値（EV）基準を満たす勝負レースのみ', '期待値（EV）基準を満たすレースのみ'],
      ['JRA全10場 × 地方平地全14場（オッズパーク・楽天競馬）｜Hybrid AI v3.8', '馬柱：JRA全10場 × 地方平地全14場｜AI判定は対象レースのみ｜Hybrid AI v3.8'],
    ];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => {
        const tag = n.parentElement && n.parentElement.tagName;
        return (tag === 'SCRIPT' || tag === 'STYLE') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      },
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach((n) => {
      let v = n.nodeValue;
      if (v.trim() === '勝負レース') { n.nodeValue = v.replace('勝負レース', 'EV対象レース'); return; }
      repl.forEach(([a, b]) => { if (v.includes(a)) v = v.split(a).join(b); });
      if (v !== n.nodeValue) n.nodeValue = v;
    });
    // ブランドをh1化（ヒーローのレース名はh2）
    const brandStrong = document.querySelector('.v2-brand-text strong');
    if (brandStrong && !document.querySelector('.v2-brand-title')) {
      const h1 = document.createElement('h1');
      h1.className = 'v2-brand-title';
      h1.innerHTML = brandStrong.innerHTML;
      brandStrong.replaceWith(h1);
    }
    // モバイル下部ナビに「直前」を追加（静的HTMLに無い場合のみ）
    const bn = document.querySelector('.v2-bottom-nav');
    if (bn && !document.getElementById('v2BnNext')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'v2-bn-item';
      btn.id = 'v2BnNext';
      btn.setAttribute('aria-label', '次に発走するレースを開く');
      btn.innerHTML = '<span class="v2-bn-label">直前</span>';
      const radarBtn = bn.querySelector('[data-bn-tab="radar"]');
      if (radarBtn) bn.insertBefore(btn, radarBtn); else bn.appendChild(btn);
    }
    // ローディング表示（ヒーロー描画前）
    const hero = document.getElementById('v2HeroCard');
    if (hero && !hero.textContent.trim()) {
      hero.innerHTML = '<div class="v2-loading-box" role="status">AIデータを読み込み中です。次発走レース・本日の注目3R・代表成績（通算／今週）を表示します。</div>';
    }
  }

  function boot() {
    applyStaticTextUpdates();
    bindV2Events();
    // 初期ハッシュがない場合のみ「レース一覧」タブを表示（#top指定時はまとめ・記事を尊重）
    if (!location.hash) {
      document.querySelector('.portal-tab[data-panel-tab="races"]')?.click();
    }
    const timer = setInterval(() => {
      const sel = document.getElementById('dateSelect');
      if (window.K18_DATA && sel && sel.options.length > 0) {
        clearInterval(timer);
        renderVenueGrid();
        renderChallengeStrip();
        renderNewChallengeBoard();
        renderExpertsPerformance();
        renderHomeNoteStrip();
        renderMuseNoticesAndColumns();
        renderBiasPage();
        renderAiWeekKpis();
        // 初回描画時のレイアウト安定化（app.js初期化との競合による1カラム化を防止）
        requestAnimationFrame(() => renderVenueGrid());
        setTimeout(() => renderVenueGrid(), 300);
        // 1秒ごとにカウントダウンバーを更新
        setInterval(renderNextRaceBar, 1000);
      }
    }, 80);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
