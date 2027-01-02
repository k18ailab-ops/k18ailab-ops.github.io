(() => {
  'use strict';

  const BASE = window.K18_ASSET_BASE || './';
  const SITE_ORIGIN = 'https://k18ailab-ops.github.io';
  const MEMO_STORAGE_KEY = 'k18_race_memo_v1';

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

  function getRaceId() {
    if (window.K18_RACE_ID) return String(window.K18_RACE_ID).trim();
    const params = new URLSearchParams(window.location.search);
    return (params.get('id') || params.get('race_id') || '').trim();
  }

  function loadMemoStore() {
    try {
      return JSON.parse(localStorage.getItem(MEMO_STORAGE_KEY) || '{}') || {};
    } catch {
      return {};
    }
  }

  function saveRaceMemo(raceId, patch) {
    try {
      const store = loadMemoStore();
      store[raceId] = { ...(store[raceId] || {}), ...patch };
      localStorage.setItem(MEMO_STORAGE_KEY, JSON.stringify(store));
    } catch {
      // ignore storage errors
    }
  }

  function getStaticRaceUrl(data, raceId, absolute) {
    const staticYmds = new Set((data && data.static_race_ymds) || []);
    const r = (data && data.races || []).find((x) => x.race_id === raceId);
    const useStatic = r && staticYmds.has(r.ymd);
    if (absolute) {
      return useStatic
        ? `${SITE_ORIGIN}/r/${encodeURIComponent(raceId)}.html`
        : `${SITE_ORIGIN}/race.html?id=${encodeURIComponent(raceId)}`;
    }
    return useStatic
      ? `${BASE}r/${encodeURIComponent(raceId)}.html`
      : `${BASE}race.html?id=${encodeURIComponent(raceId)}`;
  }

  function setMeta(selector, attr, val) {
    const el = document.querySelector(selector);
    if (el) el.setAttribute(attr, val);
  }

  function updateDynamicMeta(data, race) {
    const p0 = (race.picks || [])[0];
    const honmei = p0 ? `◎${p0.num} ${p0.horse || p0.name || ''}` : '';
    const tm = race.post_time && !(race.course || '').includes(race.post_time) ? `${race.post_time}発走` : '';
    const title = `${race.track} ${race.race_num} ${race.race_name}${honmei ? '｜' + honmei : ''}｜競馬AIラボ`;
    const desc = `${race.date || ''} ${race.track} ${race.race_num} ${race.race_name}（${[tm, race.course].filter(Boolean).join('・')}）の無料AI予想・馬柱・買い目・結果検証。${honmei ? 'AI本命 ' + honmei + '。' : ''}`;
    const canonical = getStaticRaceUrl(data, race.race_id, true);

    document.title = title;
    setMeta('meta[name="description"]', 'content', desc);
    setMeta('link[rel="canonical"]', 'href', canonical);
    setMeta('meta[property="og:title"]', 'content', title);
    setMeta('meta[property="og:description"]', 'content', desc);
    setMeta('meta[property="og:url"]', 'content', canonical);
    setMeta('meta[name="twitter:title"]', 'content', title);
    setMeta('meta[name="twitter:description"]', 'content', desc);
  }

  function parseCourseInfo(race) {
    const raw = String(race.course || '');
    const mSurf = raw.match(/(芝|ダート|ダ)\s*(\d{3,4})m?/);
    const surface = mSurf ? (mSurf[1] === '芝' ? '芝' : 'ダ') : (String(race.category || '').toUpperCase() === 'NAR' ? 'ダ' : '芝');
    const distance = mSurf ? Number(mSurf[2]) : (Number(race.distance) || 1400);
    let turn = '右';
    if (raw.includes('左')) turn = '左';
    else if (raw.includes('直')) turn = '直';
    else if (['東京', '中京', '新潟', '盛岡', '浦和', '船橋', '川崎', '水沢'].includes(race.track)) turn = '左';
    const isOuter = raw.includes('外');
    const mGoing = raw.match(/(良|稍重|稍|重|不良)/);
    const going = mGoing ? mGoing[1] : (race.going || '—');
    return { surface, distance, turn, isOuter, going };
  }

  function estimateRaceForecasts(race) {
    const runners = race.runners || [];
    const probs = runners
      .map((h) => Number(h.pred_win_prob || 0))
      .filter((p) => p > 0)
      .sort((a, b) => b - a);
    const top1 = probs[0] || 0;
    const top2 = probs[1] || 0;
    const gap = top1 - top2;
    const top3Sum = (probs[0] || 0) + (probs[1] || 0) + (probs[2] || 0);

    let chaos = { label: '標準', sub: '中穴警戒', cls: 'is-mid' };
    if (probs.length >= 3) {
      if (top1 >= 0.36 || (top1 >= 0.28 && gap >= 0.14)) {
        chaos = { label: '堅実', sub: '上位信頼', cls: 'is-calm' };
      } else if (top1 <= 0.19 || top3Sum <= 0.48) {
        chaos = { label: '波乱含み', sub: '穴馬注意', cls: 'is-wild' };
      } else {
        chaos = { label: '中波乱', sub: 'ヒモ荒れ', cls: 'is-mid' };
      }
    }

    const paceCount = runners.filter((h) => h.has_pace).length;
    const ratio = runners.length ? paceCount / runners.length : 0;
    let pace = { label: 'ミドル', sub: '平均流れ', cls: 'is-mid' };
    if (runners.length >= 4) {
      if (paceCount >= 4 || ratio >= 0.34) {
        pace = { label: 'ハイ', sub: '差し警戒', cls: 'is-wild' };
      } else if (paceCount <= 1 || ratio <= 0.14) {
        pace = { label: 'スロー', sub: '前残り注意', cls: 'is-calm' };
      }
    }
    return { chaos, pace, paceCount };
  }

  function renderCourseSvg(courseInfo) {
    const isTurf = courseInfo.surface === '芝';
    const isLeft = courseInfo.turn === '左';
    const trackColor = isTurf ? '#16a34a' : '#b45309';
    const trackLight = isTurf ? '#bbf7d0' : '#fde68a';
    const hiColor = '#7c3aed';
    const dirArrow = isLeft ? '↺ 左回り' : (courseInfo.turn === '直' ? '→ 直線' : '↻ 右回り');

    // 左回り・右回りでスタート(S)・ゴール(G)・ハイライト直線を見やすく切替
    const sPos = isLeft ? { x: 162, y: 86 } : { x: 46, y: 86 };
    const gPos = isLeft ? { x: 96, y: 86 } : { x: 112, y: 86 };
    const hiPath = isLeft
      ? 'M 158 86 L 96 86'
      : 'M 50 86 L 112 86';

    return `
      <div class="rp-course-diagram" aria-label="コース図 ${esc(courseInfo.surface)}${esc(courseInfo.distance)}m ${esc(dirArrow)}">
        <svg viewBox="0 0 208 112" width="186" height="100" role="img">
          <rect x="2" y="2" width="204" height="108" rx="10" fill="#f8fafc" stroke="#e2e8f0" />
          <!-- 外側オーバル -->
          <rect x="24" y="18" width="160" height="68" rx="34" fill="none" stroke="${trackLight}" stroke-width="11" />
          <rect x="24" y="18" width="160" height="68" rx="34" fill="none" stroke="${trackColor}" stroke-width="5.5" />
          <!-- 内側サブオーバル -->
          <rect x="40" y="30" width="128" height="44" rx="22" fill="none" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="4 3" />
          <!-- 直線ハイライト -->
          <path d="${hiPath}" stroke="${hiColor}" stroke-width="6.5" stroke-linecap="round" />
          <!-- スタート S -->
          <circle cx="${sPos.x}" cy="${sPos.y}" r="8.5" fill="#111827" />
          <text x="${sPos.x}" y="${sPos.y + 3.5}" text-anchor="middle" fill="#ffffff" font-size="10" font-weight="800">S</text>
          <!-- ゴール G -->
          <circle cx="${gPos.x}" cy="${gPos.y}" r="8.5" fill="#dc2626" />
          <text x="${gPos.x}" y="${gPos.y + 3.5}" text-anchor="middle" fill="#ffffff" font-size="10" font-weight="800">G</text>
          <!-- 中央ラベル -->
          <text x="104" y="49" text-anchor="middle" fill="#0f172a" font-size="12" font-weight="800">${esc(courseInfo.surface)}${esc(courseInfo.distance)}m</text>
          <text x="104" y="64" text-anchor="middle" fill="#475569" font-size="10" font-weight="700">${esc(dirArrow)}${courseInfo.isOuter ? '・外' : ''}</text>
        </svg>
      </div>`;
  }

  function buildTodayTrendHtml(data, race) {
    const sameTrackSettled = (data.races || [])
      .filter((r) => r.ymd === race.ymd && r.track === race.track && r.settled && !r.cancelled)
      .sort((a, b) => (a.race_num_int || 0) - (b.race_num_int || 0));

    if (!sameTrackSettled.length) {
      return `<div class="rp-trend-empty">本日（${esc(race.track)}）の確定レースはまだありません。1R確定後から当日の枠・人気傾向を自動集計します。</div>`;
    }
    let innerWins = 0;
    let outerWins = 0;
    const winChips = sameTrackSettled.map((r) => {
      const top1 = Array.isArray(r.top3) && r.top3.length ? String(typeof r.top3[0] === 'object' ? (r.top3[0].num || '') : r.top3[0]).padStart(2, '0') : '—';
      const n = Number(top1) || 0;
      const fsize = (r.runners || []).length || 12;
      if (n > 0) {
        if (n <= Math.ceil(fsize / 2)) innerWins += 1;
        else outerWins += 1;
      }
      return `<span class="rp-trend-chip"><b>${esc(r.race_num)}</b> 1着 ${esc(top1)}番</span>`;
    }).join('');
    const biasTxt = innerWins > outerWins
      ? `内〜中枠優勢（内${innerWins}勝 vs 外${outerWins}勝）`
      : outerWins > innerWins
        ? `外枠優勢（外${outerWins}勝 vs 内${innerWins}勝）`
        : `内外フラット（内${innerWins}勝 / 外${outerWins}勝）`;
    return `
      <div class="rp-trend-summary"><strong>本日の${esc(race.track)}傾向（確定${sameTrackSettled.length}R）：</strong>${esc(biasTxt)}</div>
      <div class="rp-trend-chips">${winChips}</div>`;
  }

  function buildCourseTrendHtml(data, race, courseInfo) {
    const sameCond = (data.races || []).filter((r) => {
      if (!r.settled || r.cancelled || r.track !== race.track) return false;
      const ci = parseCourseInfo(r);
      return ci.surface === courseInfo.surface && ci.distance === courseInfo.distance;
    });
    const distNote = courseInfo.distance <= 1300
      ? '短距離戦：スタートのダッシュ力と先行ポジションが重要。'
      : courseInfo.distance >= 1800
        ? '中長距離戦：折り合いと終いの持続力・コーナーワークが鍵。'
        : 'マイル〜中距離戦：ペース配分と直線の伸び脚のバランスが問われる条件。';
    if (!sameCond.length) {
      return `<div><strong>${esc(race.track)} ${esc(courseInfo.surface)}${esc(courseInfo.distance)}m 傾向：</strong>${esc(distNote)}（当ラボDBでの同条件確定レースは集計中）</div>`;
    }
    let favWin = 0;
    let aiHonmeiTop3 = 0;
    sameCond.forEach((r) => {
      const top3 = (r.top3 || []).map((x) => String(typeof x === 'object' ? (x.num || '') : x).padStart(2, '0'));
      const honmei = r.picks && r.picks[0] ? String(r.picks[0].num || '').padStart(2, '0') : '';
      if (honmei && top3.includes(honmei)) aiHonmeiTop3 += 1;
      const fav = (r.runners || []).find((h) => Number(h.pop || h.pop_rank) === 1);
      if (fav && top3[0] === String(fav.num || '').padStart(2, '0')) favWin += 1;
    });
    const aiRate = Math.round((aiHonmeiTop3 / sameCond.length) * 100);
    const favRate = Math.round((favWin / sameCond.length) * 100);
    return `
      <div><strong>${esc(race.track)} ${esc(courseInfo.surface)}${esc(courseInfo.distance)}m（当ラボ集計 ${sameCond.length}R）：</strong>${esc(distNote)}</div>
      <div class="rp-trend-chips" style="margin-top:6px;">
        <span class="rp-trend-chip">AI◎ 3着内率 <b>${aiRate}%</b> (${aiHonmeiTop3}/${sameCond.length}R)</span>
        <span class="rp-trend-chip">1番人気 勝率 <b>${favRate}%</b> (${favWin}/${sameCond.length}R)</span>
      </div>`;
  }

  function renderPayoutTable(payouts) {
    if (!payouts || typeof payouts !== 'object') return '';
    const defs = [
      { key: 'tansho', label: '単勝', cls: 'tan' },
      { key: 'fukusho', label: '複勝', cls: 'fuku' },
      { key: 'wakuren', label: '枠連', cls: 'waku' },
      { key: 'umaren', label: '馬連', cls: 'uma' },
      { key: 'wide', label: 'ワイド', cls: 'wide' },
      { key: 'umatan', label: '馬単', cls: 'uma', ordered: true },
      { key: 'sanrenpuku', label: '3連複', cls: 'san' },
      { key: 'sanrentan', label: '3連単', cls: 'san', ordered: true },
    ];
    const rows = [];
    defs.forEach((d) => {
      const mp = payouts[d.key];
      if (!mp || typeof mp !== 'object') return;
      Object.entries(mp).forEach(([cb, yen]) => {
        if (Number(yen) <= 0) return;
        const disp = d.ordered ? cb.replace(/-/g, '→') : cb;
        rows.push(`<tr><td><span class="bt-type ${d.cls}">${d.label}</span></td><td><strong>${esc(disp)}</strong></td><td class="num"><strong>${fmtYen(yen)}</strong></td></tr>`);
      });
    });
    if (!rows.length) return '';
    return `
      <div class="rp-section">
        <h3>公式払戻金（100円あたり）</h3>
        <div class="table-scroll">
          <table class="v2-full-finish-table">
            <thead><tr><th>券種</th><th>組番</th><th class="num">払戻金</th></tr></thead>
            <tbody>${rows.join('')}</tbody>
          </table>
        </div>
      </div>`;
  }

  function renderFullFinish(race) {
    if (!race.settled || race.cancelled) return '';
    const runners = race.runners || [];
    const picksMap = new Map((race.picks || []).map((p) => [String(p.num || '').padStart(2, '0'), p.mark || '']));
    const fpos = race.finish_positions || {};
    const top3 = (race.top3 || []).map((x) => String(typeof x === 'object' ? (x.num || '') : (x || '')).padStart(2, '0'));
    const hasFullPos = Object.keys(fpos).length > 0;

    const rows = runners.map((h) => {
      const num = String(h.num || '').padStart(2, '0');
      let posRaw = fpos[num] || fpos[String(Number(num))] || '';
      if (!posRaw) {
        const idx = top3.indexOf(num);
        if (idx >= 0) posRaw = String(idx + 1);
      }
      const posNum = /^\d+$/.test(String(posRaw)) ? Number(posRaw) : 999;
      const pop = h.pop || h.pop_rank ? Number(h.pop || h.pop_rank) : null;
      const waku = Number(h.waku) || Math.min(8, Math.max(1, Math.ceil((Number(num) || 1) / 2)));
      return {
        num, posRaw, posNum, pop, waku,
        name: h.name || '',
        jockey: h.jockey || '',
        odds: h.odds,
        mark: picksMap.get(num) || h.mark || '',
      };
    });
    rows.sort((a, b) => (a.posNum !== b.posNum ? a.posNum - b.posNum : (a.pop || 99) - (b.pop || 99)));
    if (!rows.length) return '';

    return `
      <div class="rp-section">
        <h3>確定着順・人気（全${rows.length}頭）</h3>
        <div class="table-scroll">
          <table class="v2-full-finish-table">
            <thead><tr><th>着順</th><th>人気</th><th>馬番</th><th>馬名</th><th>AI印</th><th>騎手</th><th class="num">単勝オッズ</th></tr></thead>
            <tbody>
              ${rows.map((x) => {
                const trCls = x.posNum === 1 ? 'is-top1' : x.posNum === 2 ? 'is-top2' : x.posNum === 3 ? 'is-top3' : '';
                const rkCls = x.posNum <= 3 ? `r${x.posNum}` : '';
                const rkTxt = x.posRaw ? `${x.posRaw}着` : (hasFullPos ? '—' : '4着以下');
                const popHtml = x.pop ? `<span class="v2-pop-pill is-p${x.pop <= 3 ? x.pop : 'x'}">${x.pop}人気</span>` : '—';
                const oddsTxt = x.odds && Number(x.odds) < 999 ? `${Number(x.odds).toFixed(1)}倍` : '—';
                return `
                  <tr class="${trCls}">
                    <td><span class="v2-rank-badge ${rkCls}">${esc(rkTxt)}</span></td>
                    <td>${popHtml}</td>
                    <td><span class="v2-waku-chip waku-${x.waku}">${esc(x.num)}</span></td>
                    <td><strong>${esc(x.name)}</strong></td>
                    <td style="font-weight:900;color:#b91c1c;">${esc(x.mark || '—')}</td>
                    <td>${esc(x.jockey)}</td>
                    <td class="num">${esc(oddsTxt)}</td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  function renderHorseTable(race) {
    const runners = race.runners || [];
    if (!runners.length) {
      return '<div class="empty-box" style="padding:20px;">このレースの出馬表データはまだ記録されていません。</div>';
    }
    const picksMap = new Map((race.picks || []).map((p) => [String(p.num || '').padStart(2, '0'), p.mark || '']));
    return `
      <div class="table-scroll">
        <table class="v2-full-finish-table rp-horse-table">
          <thead>
            <tr>
              <th>枠</th>
              <th>番</th>
              <th>AI印</th>
              <th>AI指数</th>
              <th>AI勝率</th>
              <th>馬名 / 性齢 / 斤量 / 騎手</th>
              <th class="num">単勝オッズ</th>
              <th>近走着順</th>
            </tr>
          </thead>
          <tbody>
            ${runners.map((h) => {
              const num = String(h.num || '').padStart(2, '0');
              const waku = Number(h.waku) || Math.min(8, Math.max(1, Math.ceil((Number(num) || 1) / 2)));
              const mk = picksMap.get(num) || h.mark || '';
              const aiScore = h.ai_index ?? h.ai_score;
              const aiIdx = aiScore != null && Number(aiScore) > 0 ? Number(aiScore).toFixed(1) : '—';
              const winPct = h.pred_win_prob != null ? `${(Number(h.pred_win_prob) * 100).toFixed(1)}%` : '—';
              const oddsDisp = h.odds && Number(h.odds) < 999 ? `${Number(h.odds).toFixed(1)}倍` : '—';
              const popVal = h.pop || h.pop_rank;
              const popDisp = popVal && Number(popVal) < 90 ? `${popVal}人気` : '';
              const past = Array.isArray(h.pasts) && h.pasts.length
                ? h.pasts.slice(0, 4).map((pr) => pr.pos || pr.rank || '—').join(' - ')
                : (Array.isArray(h.past_runs) && h.past_runs.length
                  ? h.past_runs.slice(0, 4).map((pr) => pr.rank || '—').join(' - ')
                  : (Array.isArray(h.ranks) && h.ranks.length ? h.ranks.join(' - ') : '—'));
              const meta = [h.sex_age, h.kinryo ? `${h.kinryo}kg` : '', h.jockey, h.horse_weight].filter(Boolean).join(' / ');
              return `
                <tr class="${mk === '◎' ? 'is-top1' : ''}">
                  <td><span class="v2-waku-chip waku-${waku}">${waku}</span></td>
                  <td><strong>${esc(num)}</strong></td>
                  <td style="font-weight:900;color:#b91c1c;font-size:1rem;">${esc(mk || '—')}</td>
                  <td><strong>${esc(aiIdx)}</strong></td>
                  <td><span style="font-weight:700;color:#0f172a;">${esc(winPct)}</span></td>
                  <td>
                    <div style="font-weight:800;color:#111827;">${esc(h.name || '')}</div>
                    <div style="font-size:0.8125rem;color:#475569;">${esc(meta)}</div>
                  </td>
                  <td class="num">
                    <strong>${esc(oddsDisp)}</strong>
                    ${popDisp ? `<div style="font-size:0.75rem;color:#475569;">${esc(popDisp)}</div>` : ''}
                  </td>
                  <td style="font-size:0.8125rem;color:#374151;">${esc(past)}</td>
                </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function formatShortDate(ymd) {
    if (!ymd || ymd.length !== 8) return ymd || '';
    const y = Number(ymd.slice(0, 4));
    const m = Number(ymd.slice(4, 6));
    const d = Number(ymd.slice(6, 8));
    const wd = ['日', '月', '火', '水', '木', '金', '土'][new Date(y, m - 1, d).getDay()];
    return `${m}/${d}(${wd})`;
  }

  function render() {
    const main = document.getElementById('rpMain');
    const data = window.K18_DATA;
    const rid = getRaceId();
    if (!main) return;
    if (!data || !Array.isArray(data.races)) {
      main.innerHTML = '<div class="card empty-box" style="padding:28px;">レースデータの読み込みに失敗しました。<a href="./index.html#races">レース一覧へ戻る</a></div>';
      return;
    }
    const race = data.races.find((r) => r.race_id === rid) || data.races[0];
    if (!race) {
      main.innerHTML = '<div class="card empty-box" style="padding:28px;">指定されたレースが見つかりませんでした。<a href="./index.html#races">レース一覧へ戻る</a></div>';
      return;
    }

    updateDynamicMeta(data, race);

    // 3段ナビデータ（日付・同日の全開催場・同場の全レース）
    const uniqueYmds = Array.from(new Set(data.races.map((r) => r.ymd).filter(Boolean))).sort().slice(-5);
    const sameDayRaces = data.races.filter((r) => r.ymd === race.ymd);
    const sameDayTracks = Array.from(new Set(sameDayRaces.map((r) => r.track)));
    const sameTrack = sameDayRaces
      .filter((r) => r.track === race.track)
      .sort((a, b) => (a.race_num_int || 0) - (b.race_num_int || 0));

    const isJra = String(race.category || '').toUpperCase() === 'JRA';
    const courseInfo = parseCourseInfo(race);
    const forecasts = estimateRaceForecasts(race);
    const savedMemo = loadMemoStore()[race.race_id] || {};
    const shareUrl = getStaticRaceUrl(data, race.race_id, true);
    const p0 = (race.picks || [])[0];
    const honmeiTxt = p0 ? `｜AI本命 ◎${p0.num} ${p0.horse || p0.name || ''}` : '';
    const tmTxt = race.post_time ? `（${race.post_time}発走）` : '';
    const shareText = `【${race.track} ${race.race_num} ${race.race_name}${tmTxt}】${honmeiTxt}\n全レースのAI評価・馬柱・買い目まで無料公開中\n${shareUrl}\n#競馬AIラボ #K18AIラボ #${race.track}競馬`;

    const mc = race.muse_comment;
    const museHtml = mc && (mc.comment || mc.headline)
      ? `<div class="v2-muse-comment-box" style="margin:14px 0;">
           <div class="v2-muse-comment-head"><span>展開・見解コメント（AI × 編集部）</span><span>${esc(mc.tag || '注目解説')}</span></div>
           ${mc.headline ? `<div class="v2-muse-comment-title">${esc(mc.headline)}</div>` : ''}
           ${mc.comment ? `<div style="line-height:1.55;">${esc(mc.comment)}</div>` : ''}
           ${mc.risk ? `<div class="v2-muse-comment-risk">注意点：${esc(mc.risk)}</div>` : ''}
         </div>`
      : '';

    const picksHtml = (race.picks || []).length
      ? `<div class="picks-grid">
           ${race.picks.map((p) => `
             <div class="pick-card ${p.mark === '◎' ? 'honmei' : ''}">
               <div class="pick-card-top">
                 <span class="pick-card-mark mark-${esc(p.mark)}">${esc(p.mark)}</span>
                 <span class="pick-card-num">${esc(p.num)}</span>
                 <span class="pick-card-name">${esc(p.horse || p.name || '')}</span>
               </div>
               <div class="pick-card-note">${esc(p.note || '')}</div>
             </div>`).join('')}
         </div>`
      : '<div class="empty-box" style="padding:14px;">AI印は発走前に自動公開されます。</div>';

    const exps = race.experts || {};
    const expProfiles = (data.ai_experts && data.ai_experts.profiles) || {};
    const expOrder = ['overall', 'steady', 'upset', 'bias'];
    const expCardsHtml = expOrder.map((k) => {
      const e = exps[k];
      if (!e || !e.picks || !e.picks.length) return '';
      const pr = expProfiles[k] || { code: k.toUpperCase(), name: k, short: k, icon_label: k[0], icon_img: '', tagline: '', color: '#072b27' };
      const code = pr.code || pr.short || k.toUpperCase();
      const iconHtml = pr.icon_img
        ? `<img src="${BASE}${esc(pr.icon_img)}" alt="${esc(code)}" width="42" height="42" class="v2-exp-avatar" loading="lazy" />`
        : `<span class="v2-exp-ico" style="background:${esc(pr.color || '#072b27')};">${esc(pr.icon_label || pr.short)}</span>`;
      const pLine = e.picks.slice(0, 4).map((p, idx) => (
        idx === 0
          ? `<span class="v2-exp-pk is-honmei"><b>${esc(p.mark)} ${esc(code)}</b> ${esc(p.num)} ${esc(p.horse)}</span>`
          : `<span class="v2-exp-pk"><b>${esc(p.mark)}</b>${esc(p.num)} ${esc(p.horse)}</span>`
      )).join('');
      return `
        <div class="v2-exp-card" style="border-top-color:${esc(pr.color || '#072b27')};">
          <div class="v2-exp-head">
            ${iconHtml}
            <div class="v2-exp-meta"><strong>${esc(pr.name)}</strong><span>「${esc(pr.tagline || '')}」</span></div>
          </div>
          <div class="v2-exp-picks">${pLine}</div>
        </div>`;
    }).join('');
    const expertsSectionHtml = expCardsHtml
      ? `<div class="rp-section">
           <div class="v2-experts-box-head" style="margin-bottom:10px;">
             <h3 style="margin:0;">AI専門家別の印（総合＋派生3タイプ）</h3>
             ${race.all_experts_agree ? '<span class="v2-agree-badge">全専門家一致</span>' : ''}
           </div>
           <div class="v2-experts-grid">${expCardsHtml}</div>
         </div>`
      : '';

    const betPlan = race.bet_plan || race.bet_plan_fallback || '発走15分前に最新オッズでAI買い目を自動公開します。';
    const settleBanner = race.settled
      ? (race.cancelled
        ? '<div class="rp-result-bar is-skip">開催中止（全額返還）</div>'
        : race.invest > 0
          ? `<div class="rp-result-bar ${race.return > 0 ? 'is-hit' : 'is-miss'}">結果確定：投資 ${fmtYen(race.invest)} → 払戻 <strong>${fmtYen(race.return)}</strong>（収支 ${race.return - race.invest >= 0 ? '+' : ''}${fmtYen(race.return - race.invest)}）</div>`
          : '<div class="rp-result-bar is-skip">結果確定：見送り（投資 ¥0）</div>')
      : '<div class="rp-result-bar is-wait">発走前（直前オッズ反映後に最終EV判定を自動更新）</div>';

    const voteLinksHtml = isJra
      ? '<a href="https://www.ipat.jra.go.jp/" target="_blank" rel="noopener noreferrer" class="v2-vote-pill is-jra">JRA IPAT</a>'
      : '<a href="https://keiba.rakuten.co.jp/" target="_blank" rel="noopener noreferrer" class="v2-vote-pill is-rakuten">楽天競馬</a><a href="https://www.oddspark.com/keiba/" target="_blank" rel="noopener noreferrer" class="v2-vote-pill is-op">オッズパーク</a>';

    main.innerHTML = `
      <nav class="rp-breadcrumb" aria-label="パンくず">
        <a href="${BASE}index.html#top">ポータルTOP</a> &gt;
        <a href="${BASE}index.html#races">レース一覧</a> &gt;
        <span>${esc(race.track)}競馬 ${esc(race.race_num)}</span>
      </nav>

      <!-- SPAIA風 3段開催ナビバー（日付 → 開催場 → 1R〜12R） -->
      <div class="rp-spaia-nav">
        <div class="rp-date-bar" aria-label="開催日切替">
          ${uniqueYmds.map((ym) => {
            const firstOfDay = data.races.find((r) => r.ymd === ym);
            const href = firstOfDay ? getStaticRaceUrl(data, firstOfDay.race_id, false) : '#';
            return `<a href="${href}" class="rp-date-tab ${ym === race.ymd ? 'active' : ''}">${esc(formatShortDate(ym))}</a>`;
          }).join('')}
        </div>
        <div class="rp-track-bar" aria-label="開催場切替">
          ${sameDayTracks.map((tr) => {
            const trFirst = sameDayRaces.filter((r) => r.track === tr).sort((a, b) => (a.race_num_int || 0) - (b.race_num_int || 0))[0];
            const href = trFirst ? getStaticRaceUrl(data, trFirst.race_id, false) : '#';
            return `<a href="${href}" class="rp-track-tab ${tr === race.track ? 'active' : ''}">${esc(tr)}</a>`;
          }).join('')}
        </div>
        <div class="rp-num-bar" aria-label="レース番号切替">
          ${sameTrack.map((sr) => `
            <a href="${getStaticRaceUrl(data, sr.race_id, false)}" class="rp-num-tab ${sr.race_id === race.race_id ? 'active' : ''}">
              ${esc(sr.race_num)}
            </a>`).join('')}
        </div>
      </div>

      <!-- SPAIA風 レース概要ヘッダーカード（左：条件＆メモ / 右：傾向＆荒れ・ペース予想＆コース図） -->
      <section class="rp-spaia-hero">
        <div class="rp-spaia-grid">
          <div class="rp-spaia-left">
            <div class="rp-race-head-row">
              <div class="rp-rnum-badge ${isJra ? 'is-jra' : 'is-nar'}">${esc(race.race_num)}</div>
              <div class="rp-race-title-wrap">
                <div class="rp-title-line">
                  <h1 class="rp-title">${esc(race.race_name)}</h1>
                  <span class="v2-cat-pill ${isJra ? 'is-jra' : 'is-nar'}">${isJra ? 'JRA' : '地方'}</span>
                </div>
                <div class="rp-cond-line">
                  <span class="rp-post-time">${esc(race.post_time ? race.post_time + '発走' : '')}</span>
                  <span class="rp-surf-pill ${courseInfo.surface === '芝' ? 'is-turf' : 'is-dirt'}">${esc(courseInfo.surface)}</span>
                  <strong>${esc(courseInfo.distance)}m</strong>
                  <span class="rp-cond-sub">(${esc(courseInfo.turn)}${courseInfo.isOuter ? '・外' : ''})</span>
                  <span class="rp-cond-sep">｜</span>
                  <span>${(race.runners || []).length}頭立て</span>
                  <span class="rp-cond-sep">｜</span>
                  <span>馬場：${esc(courseInfo.going)}</span>
                </div>
              </div>
            </div>

            <!-- 無料レースタグ＆レースメモバー -->
            <div class="rp-memo-bar">
              <div class="rp-tag-group">
                <span class="rp-memo-lbl">レースタグ</span>
                ${['自信あり', '自信なし', '見送り'].map((tg) => `
                  <button type="button" class="rp-tag-btn ${savedMemo.tag === tg ? 'active' : ''}" data-race-tag="${esc(tg)}">${esc(tg)}</button>
                `).join('')}
              </div>
              <div class="rp-memo-input-wrap">
                <span class="rp-memo-lbl">レースメモ</span>
                <input type="text" id="rpMemoInput" class="rp-memo-input" placeholder="自分用メモを入力（自動保存）" value="${esc(savedMemo.memo || '')}" />
              </div>
            </div>
          </div>

          <div class="rp-spaia-right">
            <div class="rp-right-top">
              <div class="rp-trend-btns">
                <button type="button" class="rp-dark-btn" data-trend-toggle="today">本日の傾向 &gt;</button>
                <button type="button" class="rp-dark-btn" data-trend-toggle="course">コース傾向 &gt;</button>
              </div>
              <div class="rp-mini-preds">
                <div class="rp-mini-pred-card ${forecasts.chaos.cls}">
                  <span class="rp-mini-pred-lbl">荒れ予想</span>
                  <strong>${esc(forecasts.chaos.label)}</strong>
                  <small>${esc(forecasts.chaos.sub)}</small>
                </div>
                <div class="rp-mini-pred-card ${forecasts.pace.cls}">
                  <span class="rp-mini-pred-lbl">ペース予想</span>
                  <strong>${esc(forecasts.pace.label)}</strong>
                  <small>${esc(forecasts.pace.sub)}</small>
                </div>
              </div>
            </div>
            ${renderCourseSvg(courseInfo)}
          </div>
        </div>

        <!-- 傾向展開パネル -->
        <div class="rp-trend-panel" id="rpTrendToday" hidden>${buildTodayTrendHtml(data, race)}</div>
        <div class="rp-trend-panel" id="rpTrendCourse" hidden>${buildCourseTrendHtml(data, race, courseInfo)}</div>

        <div class="rp-hero-foot">
          ${settleBanner}
          <div class="rp-actions">
            <button type="button" class="v2-mini-btn" id="rpShareX">Xで共有</button>
            <button type="button" class="v2-mini-btn" id="rpShareLine">LINE</button>
            <button type="button" class="v2-mini-btn" id="rpCopyUrl">URLコピー</button>
            ${voteLinksHtml}
          </div>
        </div>
      </section>

      ${museHtml}

      <!-- スッキリ4タブバー -->
      <div class="rp-tabs rp-spaia-tabs" role="tablist">
        <button type="button" class="rp-tab active" data-rp-tab="ai">AI予想・専門家</button>
        <button type="button" class="rp-tab" data-rp-tab="shutuba">出馬表・馬柱（${(race.runners || []).length}頭）</button>
        <button type="button" class="rp-tab" data-rp-tab="bet">AI買い目・EV</button>
        <button type="button" class="rp-tab" data-rp-tab="result">結果・払戻${race.settled ? '（確定）' : ''}</button>
      </div>

      <section class="rp-panel active" id="rpPanelAi">
        <div class="rp-section" id="rpAiMatrixSection">
          <div id="rpAiMatrixWrap"></div>
        </div>
        ${expertsSectionHtml}
        <div class="rp-section">
          <h3>AI注目印（◎○▲△）</h3>
          ${picksHtml}
        </div>
      </section>

      <section class="rp-panel" id="rpPanelShutuba" hidden>
        <div class="rp-section">
          <h3>出馬表・AI馬柱（全${(race.runners || []).length}頭）</h3>
          ${renderHorseTable(race)}
        </div>
      </section>

      <section class="rp-panel" id="rpPanelBet" hidden>
        <div class="rp-section">
          <h3>AI推奨買い目・EV判定</h3>
          <div class="bt-skip-msg" style="font-size:0.9375rem;line-height:1.65;">${esc(betPlan)}</div>
          <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <span style="font-size:0.8125rem;color:#475569;">投票サイトへ移動：</span>
            ${voteLinksHtml}
          </div>
        </div>
      </section>

      <section class="rp-panel" id="rpPanelResult" hidden>
        ${race.settled
          ? `${renderFullFinish(race)}${renderPayoutTable(race.payouts)}`
          : '<div class="rp-section"><div class="empty-box" style="padding:20px;">レース確定後に、全頭着順・人気・公式払戻金を自動反映します。</div></div>'}
      </section>

      <div class="rp-back-row">
        <a href="${BASE}index.html#races" class="v2-sub-tool-btn" style="text-decoration:none;">← 今日のレース一覧へ戻る</a>
      </div>
    `;

    // タブ切替
    const panelMap = {
      ai: document.getElementById('rpPanelAi'),
      shutuba: document.getElementById('rpPanelShutuba'),
      bet: document.getElementById('rpPanelBet'),
      result: document.getElementById('rpPanelResult'),
    };
    main.querySelectorAll('.rp-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.rpTab;
        main.querySelectorAll('.rp-tab').forEach((b) => b.classList.toggle('active', b === btn));
        Object.entries(panelMap).forEach(([k, el]) => {
          if (el) el.hidden = k !== target;
        });
      });
    });

    // 本日の傾向 / コース傾向 トグル
    main.querySelectorAll('[data-trend-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.trendToggle;
        const pToday = document.getElementById('rpTrendToday');
        const pCourse = document.getElementById('rpTrendCourse');
        const targetEl = kind === 'today' ? pToday : pCourse;
        const otherEl = kind === 'today' ? pCourse : pToday;
        if (otherEl) otherEl.hidden = true;
        if (targetEl) targetEl.hidden = !targetEl.hidden;
        main.querySelectorAll('[data-trend-toggle]').forEach((b) => {
          const isOpen = b === btn && targetEl && !targetEl.hidden;
          b.classList.toggle('active', Boolean(isOpen));
        });
      });
    });

    // レースタグ（localStorage保存）
    main.querySelectorAll('[data-race-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tg = btn.dataset.raceTag;
        const isActive = btn.classList.contains('active');
        main.querySelectorAll('[data-race-tag]').forEach((b) => b.classList.remove('active'));
        if (!isActive) {
          btn.classList.add('active');
          saveRaceMemo(race.race_id, { tag: tg });
        } else {
          saveRaceMemo(race.race_id, { tag: '' });
        }
      });
    });

    // レースメモ（localStorage自動保存）
    document.getElementById('rpMemoInput')?.addEventListener('input', (e) => {
      saveRaceMemo(race.race_id, { memo: e.target.value });
    });

    // 共有ボタン
    if (window.K18_AI_MATRIX) {
      const rpMWrap = document.getElementById('rpAiMatrixWrap');
      if (rpMWrap) window.K18_AI_MATRIX.mount(rpMWrap, race);
    }
    document.getElementById('rpShareX')?.addEventListener('click', () => {
      window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`, '_blank', 'noopener,noreferrer');
    });
    document.getElementById('rpShareLine')?.addEventListener('click', () => {
      window.open(`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`, '_blank', 'noopener,noreferrer');
    });
    document.getElementById('rpCopyUrl')?.addEventListener('click', (e) => {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl).catch(() => {});
      }
      const btn = e.currentTarget;
      const orig = btn.textContent;
      btn.textContent = 'コピー済';
      setTimeout(() => { btn.textContent = orig; }, 1600);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', render);
  } else {
    render();
  }
})();
