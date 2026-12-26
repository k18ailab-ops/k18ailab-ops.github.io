/* =========================================================
 * 競馬AIラボ（K18）プライバシー配慮型 UTM・イベント計測基盤
 * - 個人を特定する情報（IP / Cookie / 端末指紋 / ユーザーID等）は一切収集しません。
 * - セッション中の流入UTMパラメータを sessionStorage に一時保持し、
 *   以下の5イベントを日次×UTM別で計測します：
 *     1. race_detail_view  : レース詳細表示（r/*.html / race.html / レースカード開く）
 *     2. bet_tab_view      : 買い目タブ表示
 *     3. note_article_click: note記事クリック
 *     4. five_detail_view  : WIN5 / LOTO5 詳細表示
 *     5. bookmark_add      : 保存（ブックマーク）登録
 * - 日次集計の確認方法（ブラウザコンソール / 将来の管理画面）:
 *     window.K18_ANALYTICS.getDailyReport()      // 全日次・UTM別サマリー
 *     window.K18_ANALYTICS.getDailyReport('2026-12-18')
 *     window.K18_ANALYTICS.exportCsv()           // CSV文字列出力
 * - 外部収集エンドポイント連携（任意）:
 *     window.K18_ANALYTICS_ENDPOINT が設定されていれば navigator.sendBeacon で
 *     匿名イベントペイロード（date, event, utm_*, page, race_id）を送信します。
 *     window.gtag が存在すれば GA4 イベントとしても転送します。
 * ========================================================= */
(function () {
  'use strict';

  var UTM_SESSION_KEY = 'k18_utm_session_v1';
  var DAILY_STORE_KEY = 'k18_metrics_daily_v1';
  var MAX_DAYS_KEEP = 35;

  function todayJstStr() {
    try {
      var now = new Date(Date.now() + 9 * 60 * 60 * 1000);
      return now.toISOString().slice(0, 10);
    } catch (e) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function readUtmFromUrl() {
    try {
      var sp = new URLSearchParams(window.location.search || '');
      var src = (sp.get('utm_source') || '').trim();
      var med = (sp.get('utm_medium') || '').trim();
      var camp = (sp.get('utm_campaign') || '').trim();
      var cont = (sp.get('utm_content') || '').trim();
      if (src || med || camp || cont) {
        return {
          utm_source: src || 'direct',
          utm_medium: med || 'none',
          utm_campaign: camp || 'none',
          utm_content: cont || ''
        };
      }
    } catch (e) {}
    return null;
  }

  function getSessionUtm() {
    var fromUrl = readUtmFromUrl();
    if (fromUrl) {
      try {
        window.sessionStorage.setItem(UTM_SESSION_KEY, JSON.stringify(fromUrl));
      } catch (e) {}
      return fromUrl;
    }
    try {
      var raw = window.sessionStorage.getItem(UTM_SESSION_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (e) {}
    return { utm_source: 'direct', utm_medium: 'none', utm_campaign: 'none', utm_content: '' };
  }

  function loadDailyStore() {
    try {
      var raw = window.localStorage.getItem(DAILY_STORE_KEY);
      if (raw) {
        var obj = JSON.parse(raw);
        if (obj && typeof obj === 'object') return obj;
      }
    } catch (e) {}
    return {};
  }

  function saveDailyStore(store) {
    try {
      var dates = Object.keys(store).sort();
      while (dates.length > MAX_DAYS_KEEP) {
        delete store[dates.shift()];
      }
      window.localStorage.setItem(DAILY_STORE_KEY, JSON.stringify(store));
    } catch (e) {}
  }

  function recordLocalDaily(payload) {
    var store = loadDailyStore();
    var day = store[payload.date] || { events: {}, by_campaign: {} };
    var ev = payload.event;
    day.events[ev] = (day.events[ev] || 0) + 1;

    var ck = [payload.utm_source || 'direct', payload.utm_medium || 'none', payload.utm_campaign || 'none'].join('|');
    var cEntry = day.by_campaign[ck] || {};
    cEntry[ev] = (cEntry[ev] || 0) + 1;
    day.by_campaign[ck] = cEntry;

    store[payload.date] = day;
    saveDailyStore(store);
  }

  function sendExternal(payload) {
    try {
      if (typeof window.gtag === 'function') {
        window.gtag('event', payload.event, {
          event_category: 'k18_engagement',
          utm_source: payload.utm_source,
          utm_medium: payload.utm_medium,
          utm_campaign: payload.utm_campaign,
          utm_content: payload.utm_content || undefined,
          race_id: payload.race_id || undefined,
          page_path: payload.page
        });
      }
    } catch (e) {}

    try {
      var ep = window.K18_ANALYTICS_ENDPOINT;
      if (ep && typeof ep === 'string' && ep.indexOf('https://') === 0) {
        var body = JSON.stringify(payload);
        if (navigator.sendBeacon) {
          navigator.sendBeacon(ep, new Blob([body], { type: 'application/json' }));
        } else {
          fetch(ep, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }).catch(function () {});
        }
      }
    } catch (e) {}
  }

  var _activeUtm = getSessionUtm();

  function track(eventName, meta) {
    if (!eventName) return;
    var m = (meta && typeof meta === 'object') ? meta : {};
    var payload = {
      date: todayJstStr(),
      event: String(eventName),
      utm_source: _activeUtm.utm_source || 'direct',
      utm_medium: _activeUtm.utm_medium || 'none',
      utm_campaign: _activeUtm.utm_campaign || 'none',
      utm_content: _activeUtm.utm_content || '',
      page: (window.location && window.location.pathname) ? window.location.pathname : '/',
      race_id: m.race_id ? String(m.race_id) : ''
    };
    recordLocalDaily(payload);
    sendExternal(payload);
  }

  function getDailyReport(targetDate) {
    var store = loadDailyStore();
    if (targetDate) return store[targetDate] || { events: {}, by_campaign: {} };
    return store;
  }

  function exportCsv() {
    var store = loadDailyStore();
    var rows = ['date,utm_source,utm_medium,utm_campaign,race_detail_view,bet_tab_view,note_article_click,five_detail_view,bookmark_add'];
    Object.keys(store).sort().forEach(function (dt) {
      var byC = (store[dt] && store[dt].by_campaign) || {};
      Object.keys(byC).sort().forEach(function (ck) {
        var parts = ck.split('|');
        var evs = byC[ck] || {};
        rows.push([
          dt,
          parts[0] || 'direct',
          parts[1] || 'none',
          parts[2] || 'none',
          evs.race_detail_view || 0,
          evs.bet_tab_view || 0,
          evs.note_article_click || 0,
          evs.five_detail_view || 0,
          evs.bookmark_add || 0
        ].join(','));
      });
    });
    return rows.join('\n');
  }

  // ページ表示時の自動イベント計測
  function trackInitialPageView() {
    var path = (window.location && window.location.pathname) ? window.location.pathname : '';
    if (/\/r\/[^/]+\.html$/i.test(path) || /\/race\.html$/i.test(path)) {
      var rid = window.K18_RACE_ID || '';
      if (!rid) {
        try {
          var sp = new URLSearchParams(window.location.search || '');
          rid = sp.get('id') || sp.get('race_id') || '';
        } catch (e) {}
      }
      track('race_detail_view', { race_id: rid });
    } else if (/\/five_detail\.html$/i.test(path)) {
      track('five_detail_view', {});
    }
  }

  // DOMクリック委任による自動イベント計測（既存フロント改修不要で動作）
  document.addEventListener('click', function (ev) {
    var target = ev.target && ev.target.closest ? ev.target : null;
    if (!target) return;

    // 1) note記事クリック
    var aEl = target.closest('a[href]');
    if (aEl) {
      var href = aEl.getAttribute('href') || '';
      if (href.indexOf('note.com') !== -1) {
        track('note_article_click', {});
        return;
      }
      if (href.indexOf('five_detail.html') !== -1) {
        track('five_detail_view', {});
        return;
      }
    }

    // 2) 保存（ブックマーク）登録
    var bmEl = target.closest('[data-bookmark-race], .v2-bm-btn, #v2DrawerBookmarkBtn, .rp-bm-btn');
    if (bmEl) {
      var bmRid = bmEl.getAttribute('data-bookmark-race') || bmEl.getAttribute('data-race-id') || window.K18_RACE_ID || '';
      track('bookmark_add', { race_id: bmRid });
      return;
    }

    // 3) 買い目タブ表示
    var betTab = target.closest('[data-drawer-tab="bets"], [data-rp-tab="bets"], [data-tab="bets"], .v2-hero-cta-bet');
    if (betTab) {
      var betRid = betTab.getAttribute('data-race-id') || window.K18_RACE_ID || '';
      track('bet_tab_view', { race_id: betRid });
      return;
    }

    // 4) WIN5 / LOTO5 タブ表示
    var fiveTab = target.closest('[data-panel-tab="win5"]');
    if (fiveTab) {
      track('five_detail_view', {});
      return;
    }

    // 5) トップページからのレースカード／詳細ドロワー表示
    var raceCard = target.closest('[data-open-race], .v2-race-row[data-race-id], .v2-race-card[data-race-id]');
    if (raceCard) {
      var openRid = raceCard.getAttribute('data-open-race') || raceCard.getAttribute('data-race-id') || '';
      track('race_detail_view', { race_id: openRid });
    }
  }, { passive: true });

  window.K18_TRACK = track;
  window.K18_ANALYTICS = {
    getUtm: function () { return Object.assign({}, _activeUtm); },
    track: track,
    getDailyReport: getDailyReport,
    exportCsv: exportCsv
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', trackInitialPageView, { once: true });
  } else {
    trackInitialPageView();
  }
})();
