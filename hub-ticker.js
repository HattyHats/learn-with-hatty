/* Learn With Hatty market ticker v10. Educational quotes, not executable trade prices. */
(function (factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (typeof document !== 'undefined') api.startBrowserTicker(document, window);
})(function () {
  'use strict';

  const COINS = Object.freeze([
    {id:'bitcoin',sym:'BTC'}, {id:'ethereum',sym:'ETH'}, {id:'cardano',sym:'ADA'},
    {id:'solana',sym:'SOL'}, {id:'ripple',sym:'XRP'}, {id:'binancecoin',sym:'BNB'},
    {id:'dogecoin',sym:'DOGE'}, {id:'polkadot',sym:'DOT'}, {id:'avalanche-2',sym:'AVAX'},
    {id:'chainlink',sym:'LINK'}
  ]);
  const CACHE_KEY = 'hatty_price_data_v3';
  const LEGACY_KEY = 'hatty_price_data_v2';
  const POLL_MS = 60_000;
  const TIMEOUT_MS = 12_000;
  const FRESH_MS = 5 * 60_000;
  const EXPIRE_MS = 24 * 60 * 60_000;
  const MAX_FAILURE_BACKOFF_MS = 10 * 60_000;
  const AGE_TICK_MS = 30_000;
  const EARLIEST_TIME = Date.UTC(2000,0,1);
  const MAX_TIMER_MS = 2_147_000_000;
  const URL = 'https://api.coingecko.com/api/v3/simple/price?ids=' + COINS.map(c=>c.id).join(',') +
    '&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true';

  function validTime(value, now) {
    return Number.isSafeInteger(value) && value >= EARLIEST_TIME && value <= now;
  }

  function cleanEntry(value, now) {
    if (!value || !Number.isFinite(value.usd) || value.usd < 0 ||
      !validTime(value.receivedAt,now) || now-value.receivedAt >= EXPIRE_MS) return null;
    const sourceAt = validTime(value.sourceAt, value.receivedAt) ? value.sourceAt : null;
    if (sourceAt !== null && now-sourceAt >= EXPIRE_MS) return null;
    return {usd:value.usd,change:Number.isFinite(value.change)?value.change:null,receivedAt:value.receivedAt,sourceAt};
  }

  function quoteFromProvider(value, receivedAt) {
    if (!value || !Number.isFinite(value.usd) || value.usd < 0) return null;
    const sourceMs = Number.isSafeInteger(value.last_updated_at) ? value.last_updated_at*1000 : null;
    // Missing or future publisher time is unknown; never label that value live.
    const sourceAt = validTime(sourceMs,receivedAt) ? sourceMs : null;
    if (sourceAt !== null && receivedAt-sourceAt >= EXPIRE_MS) return null;
    return cleanEntry({usd:value.usd,change:value.usd_24h_change,receivedAt,sourceAt},receivedAt);
  }

  function cleanEntries(values, now) {
    const entries = {};
    for (const coin of COINS) {
      const entry = cleanEntry(values?.[coin.id],now);
      if (entry) entries[coin.id] = entry;
    }
    return entries;
  }

  function safeParse(raw) {
    if (typeof raw !== 'string' || raw.length>60_000) return null;
    try { return JSON.parse(raw); } catch (_) { return null; }
  }

  function readCache(storage, now = Date.now()) {
    try {
      const current = safeParse(storage?.getItem(CACHE_KEY));
      if (current?.version === 3 && current.entries && typeof current.entries === 'object') {
        return cleanEntries(current.entries,now);
      }
      const old = safeParse(storage?.getItem(LEGACY_KEY));
      if (old && validTime(old.at,now) && now-old.at < EXPIRE_MS && old.data && typeof old.data === 'object') {
        const entries = {};
        for (const coin of COINS) {
          const value = quoteFromProvider(old.data[coin.id],old.at);
          const entry = cleanEntry(value,now);
          if (entry) entries[coin.id] = entry;
        }
        return entries;
      }
    } catch (_) { /* Private storage may be disabled. */ }
    return {};
  }

  function preferIncoming(old, next) {
    if (!old) return true;
    // A known newer provider timestamp cannot be overwritten by an older
    // or undated response. A same-time correction can replace the old value.
    if (old.sourceAt !== null && next.sourceAt === null) return false;
    if (old.sourceAt !== null && next.sourceAt !== null && old.sourceAt !== next.sourceAt) {
      return next.sourceAt > old.sourceAt;
    }
    if (old.sourceAt === null && next.sourceAt !== null) return true;
    return next.receivedAt >= old.receivedAt;
  }

  /** Merge only valid returned coins; omitted and malformed coins retain
   * their original price and individual timestamps rather than vanishing. */
  function mergeQuotes(previous, data, now = Date.now()) {
    const entries = cleanEntries(previous,now);
    const refreshed = new Set();
    let validCount=0;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {entries,refreshed,validCount};
    for (const coin of COINS) {
      const next = quoteFromProvider(data[coin.id],now);
      if (!next) continue;
      validCount++;
      if (!preferIncoming(entries[coin.id],next)) continue;
      entries[coin.id] = next;
      refreshed.add(coin.id);
    }
    return {entries,refreshed,validCount};
  }

  function sameEntry(a,b) {
    return Boolean(a && b && a.usd===b.usd && a.change===b.change && a.receivedAt===b.receivedAt && a.sourceAt===b.sourceAt);
  }

  /** Re-read before writing so another tab's already-saved newer coin
   * values are not discarded by this tab's partial response. */
  function saveCache(storage, entries, refreshed, now = Date.now()) {
    const result = cleanEntries(entries,now);
    const recent = new Set(refreshed);
    try {
      const stored = readCache(storage,now);
      for (const coin of COINS) {
        const incoming = stored[coin.id];
        if (incoming && !sameEntry(result[coin.id],incoming) && preferIncoming(result[coin.id],incoming)) {
          result[coin.id] = incoming;
          recent.delete(coin.id);
        }
      }
      storage?.setItem(CACHE_KEY,JSON.stringify({version:3,entries:result}));
    } catch (_) { /* Keep working from memory if storage is denied or full. */ }
    return {entries:result,refreshed:recent};
  }

  function buildRows(entries, refreshed, now = Date.now()) {
    return COINS.map(coin=>{
      const entry = cleanEntry(entries?.[coin.id],now);
      if (!entry) return {...coin,usd:null,change:null,receivedAt:null,sourceAt:null,status:'unavailable'};
      const recent = refreshed.has(coin.id) && now-entry.receivedAt < FRESH_MS &&
        (entry.sourceAt === null || now-entry.sourceAt < FRESH_MS);
      return {...coin,...entry,status:!recent?'stale':entry.sourceAt===null?'time-unknown':'current'};
    });
  }

  function formatPrice(p) {
    if (!Number.isFinite(p)) return '—';
    if(p>=1000)return p.toLocaleString('en-US',{maximumFractionDigits:0});
    if(p>=1)return p.toFixed(2);
    if(p>=.01)return p.toFixed(4);
    return p.toFixed(6);
  }

  function formatTime(ms, now = Date.now()) {
    if (!Number.isFinite(ms)) return '—';
    const date = new Date(ms), today = new Date(now);
    const day = date.toDateString() === today.toDateString() ? {} : {month:'short',day:'numeric'};
    return date.toLocaleString([], {...day,hour:'2-digit',minute:'2-digit'});
  }

  function describeRows(rows, checked) {
    if (!checked && rows.every(row=>row.status==='unavailable')) return 'Checking CoinGecko…';
    const counts = {current:0,stale:0,'time-unknown':0,unavailable:0};
    for (const row of rows) counts[row.status]++;
    if (counts.unavailable===rows.length) return 'CoinGecko quotes unavailable';
    return 'CoinGecko · ' + [
      counts.current ? counts.current+' current' : '',
      counts.stale ? counts.stale+' stale' : '',
      counts['time-unknown'] ? counts['time-unknown']+' time unknown' : '',
      counts.unavailable ? counts.unavailable+' unavailable' : ''
    ].filter(Boolean).join(' · ');
  }

  function retryAfterMs(value, now = Date.now()) {
    if (typeof value !== 'string' || !value.trim()) return 0;
    const seconds = /^\d+$/.test(value.trim()) ? Number(value) : NaN;
    if (Number.isFinite(seconds)) return Math.max(0,seconds*1000);
    const date = Date.parse(value);
    return Number.isFinite(date) ? Math.max(0,date-now) : 0;
  }

  function failureDelay(failures, status, retryMs) {
    const normal = Math.min(MAX_FAILURE_BACKOFF_MS,POLL_MS * (2 ** Math.max(0,Math.min(8,failures)-1)));
    return Math.max(normal,status===429?2*POLL_MS:0,Number.isFinite(retryMs)?retryMs:0);
  }

  function createTickerController(options = {}) {
    const now = options.now || Date.now;
    const fetcher = options.fetchImpl || ((...args)=>globalThis.fetch(...args));
    const render = options.render || (()=>{});
    const storage = options.storage;
    const visibility = options.visibility || {hidden:false};
    const later = options.setTimeout || globalThis.setTimeout.bind(globalThis);
    const cancel = options.clearTimeout || globalThis.clearTimeout.bind(globalThis);
    let entries=readCache(storage,now()), refreshed=new Set();
    let running=false, checked=false, timer=null, ageTimer=null, controller=null, timeout=null;
    let nextAt=0, failures=0, renderKey=null;

    function hidden() { return Boolean(visibility.hidden); }

    function paint() {
      const stamp=now(), rows=buildRows(entries,refreshed,stamp);
      const status=describeRows(rows,checked);
      const key=JSON.stringify([status,rows]);
      if (key===renderKey) return;
      renderKey=key;
      render(rows,status,stamp);
    }

    function schedule() {
      cancel(timer);timer=null;
      if (!running || hidden() || controller) return;
      timer=later(()=>{timer=null;refresh();},Math.max(0,Math.min(MAX_TIMER_MS,nextAt-now())));
    }

    function scheduleAge() {
      cancel(ageTimer);ageTimer=null;
      if (!running || hidden()) return;
      ageTimer=later(()=>{ageTimer=null;paint();scheduleAge();},AGE_TICK_MS);
    }

    function cancelWork() {
      cancel(timer);timer=null;cancel(ageTimer);ageTimer=null;
      cancel(timeout);timeout=null;
      const previous=controller;controller=null;
      previous?.abort(); // Detached first: an old response cannot mutate current data.
    }

    async function refresh() {
      if (!running || hidden() || controller) return false;
      if (now()<nextAt) {schedule();return false;}
      cancel(timer);timer=null;
      const local = new AbortController();
      controller=local;
      // Reserve the full cadence on attempt, so hide/show cannot issue
      // another API request immediately after cancelling an active one.
      nextAt=now()+POLL_MS;
      const localTimeout=later(()=>local.abort(),TIMEOUT_MS);
      timeout=localTimeout;
      let errorStatus=null, retryMs=0;
      try {
        const response=await fetcher(URL,{signal:local.signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
        if (!response.ok) {
          errorStatus=response.status;
          retryMs=retryAfterMs(response.headers?.get?.('Retry-After'),now());
          throw Error('Quote unavailable');
        }
        const data=await response.json();
        if (!running || hidden() || controller!==local) return false;
        if (local.signal.aborted) throw Error('Quote request timed out');
        const stamp=now();
        const merged=mergeQuotes(entries,data,stamp);
        if (!merged.validCount) throw Error('No valid quotes');
        const saved=saveCache(storage,merged.entries,merged.refreshed,stamp);
        entries=saved.entries;refreshed=saved.refreshed;
        failures=0;checked=true;
        paint();
        return true;
      } catch (_) {
        if (!running || hidden() || controller!==local) return false;
        // Preserve every last known usable quote, but do not claim it refreshed.
        failures=Math.min(8,failures+1);checked=true;refreshed=new Set();
        entries=cleanEntries(entries,now());
        paint();
        return false;
      } finally {
        cancel(localTimeout);
        if (controller===local) {
          controller=null;timeout=null;
          const delay=failures?failureDelay(failures,errorStatus,retryMs):POLL_MS;
          nextAt=now()+delay;
          schedule();
        }
      }
    }

    function onVisibility() {
      if (!running) return;
      if (hidden()) {cancelWork();return;}
      paint();scheduleAge();
      if (!controller) { if (now()>=nextAt) refresh(); else schedule(); }
    }

    function start() {
      if (running) return;
      running=true;
      visibility.addEventListener?.('visibilitychange',onVisibility);
      paint();
      if (!hidden()) {scheduleAge();refresh();}
    }

    function stop() {
      if (!running) return;
      running=false;cancelWork();
      visibility.removeEventListener?.('visibilitychange',onVisibility);
    }

    return {start,stop,refresh,getState:()=>({entries:cleanEntries(entries,now()),rows:buildRows(entries,refreshed,now()),nextAt,failures,busy:Boolean(controller)})};
  }

  function startBrowserTicker(doc, win) {
    const bar=doc.getElementById('priceBar'), track=doc.getElementById('priceTrack');
    if (!bar || !track) return null;
    let storage;
    try {storage=win.localStorage;} catch (_) {}
    let first=true;
    function span(className,text) {
      const node=doc.createElement('span');node.className=className;node.textContent=text;return node;
    }
    const controller=createTickerController({visibility:doc,storage,fetchImpl:(...args)=>win.fetch(...args),
      render(rows,summary,now) {
        const height=bar.offsetHeight;
        const status=span('price-item price-source',summary);
        const items=[status];
        for (const quote of rows) {
          const node=span('price-item','');
          node.dataset.quoteStatus=quote.status;
          const change=quote.change===null?'—':(quote.change>=0?'+':'')+quote.change.toFixed(2)+'%';
          const detail = quote.status==='unavailable'?'Unavailable':
            (quote.status==='stale'?'Stale · ':quote.status==='time-unknown'?'Time unknown · received ':'')+
            formatTime(quote.sourceAt??quote.receivedAt,now);
          const freshness=span('price-freshness '+quote.status,detail);
          const title = quote.status==='unavailable'?'No usable quote received in the last 24 hours.':
            'CoinGecko source update: '+(quote.sourceAt===null?'unknown':new Date(quote.sourceAt).toISOString())+
            '; browser received: '+new Date(quote.receivedAt).toISOString()+'; '+quote.status.replace('-',' ');
          freshness.title=title;node.title=title;
          node.append(span('price-symbol',quote.sym),
            span('price-val',quote.usd===null?'—':'$'+formatPrice(quote.usd)),
            span('price-change'+(quote.change===null?'':quote.change>=0?' up':' down'),change),freshness);
          items.push(node);
        }
        const copies=items.map(node=>{const duplicate=node.cloneNode(true);duplicate.setAttribute('aria-hidden','true');return duplicate;});
        track.replaceChildren(...items,...copies);
        bar.style.display='';
        // Existing header offset observer consumes resize. Avoid forcing
        // expensive hero resize on every quote if the strip height is unchanged.
        if(first || height!==bar.offsetHeight){first=false;win.dispatchEvent(new win.Event('resize'));}
      }});
    controller.start();
    win.addEventListener('pagehide',()=>controller.stop());
    // Browser back/forward cache restores the document without executing scripts again.
    win.addEventListener('pageshow',event=>{if(event.persisted)controller.start();});
    return controller;
  }

  return {COINS,CACHE_KEY,LEGACY_KEY,POLL_MS,FRESH_MS,EXPIRE_MS,URL,readCache,mergeQuotes,saveCache,buildRows,
    describeRows,formatPrice,retryAfterMs,failureDelay,createTickerController,startBrowserTicker};
});
