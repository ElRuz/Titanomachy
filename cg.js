// CrazyGames bridge. Loads their SDK only when the game runs on CrazyGames (or with ?useLocalSdk=true for testing),
// so other hosts pay nothing. Every call is safe to make when the SDK is missing: it just does nothing.
// Docs: https://docs.crazygames.com/sdk/intro/
(function () {
  const host = /crazygames|1001juegos/.test(location.hostname + ' ' + document.referrer);
  if (host) document.write('<style>#vcbtn{display:none!important}</style>');   // no unmoderated voice chat on CrazyGames
  const want = host || /[?&]useLocalSdk=true/.test(location.search);
  const CG = window.CG = {
    host,                    // running on CrazyGames: no outside sign-in, progress lives in their account
    on: false,               // SDK ready and usable
    busy: false,             // an ad is on screen
    playing: false,
    lastAd: 0,               // time of the last midgame ad
    afterGame: false,        // a game just finished: the next break may show a midgame ad
    sdk: () => (CG.on && window.CrazyGames && window.CrazyGames.SDK) || null,
    _try(fn) { try { const s = CG.sdk(); if (s) return fn(s); } catch (e) { console.warn('[CG]', e); } },

    loadingStop() { CG._try(s => s.game.loadingStop()); CG._loaded = true; },
    // call on every render: tells CrazyGames when real play is running (not menus, not the victory screen)
    sync(inGame) {
      if (inGame === CG.playing || CG.busy) return;
      CG.playing = inGame;
      CG._try(s => inGame ? s.game.gameplayStart() : s.game.gameplayStop());
    },
    // a game ended: celebrate a win once
    over(id, won) {
      if (CG._over === id) return; CG._over = id; CG.afterGame = true;
      CG.sync(false);
      if (won) CG._try(s => s.game.happytime());
    },

    _mute(on) {
      try {
        const S = typeof SND !== 'undefined' ? SND : null; if (S && S.ctx) on ? S.ctx.suspend() : S.ctx.resume();
        document.querySelectorAll('video,audio').forEach(v => { if (on) { v.dataset.cgm = v.muted ? 1 : 0; v.muted = true; } else if (v.dataset.cgm === '0') v.muted = false; });
      } catch (e) {}
    },
    _ad(kind, done) {
      const s = CG.sdk(); if (!s) { done(false); return; }
      let ended = false; const end = ok => { if (ended) return; ended = true; CG.busy = false; CG._mute(!!CG.siteMute); done(ok); };
      try {
        s.ad.requestAd(kind, {
          adStarted: () => { CG.busy = true; CG._mute(true); },
          adFinished: () => end(true),
          adError: () => end(false),
        });
      } catch (e) { end(false); }
    },
    // midgame ad at a natural break after a finished game, at most every 3 minutes.
    // Returns true when an ad is being shown: `then` runs when it closes.
    gate(then) {
      if (!CG.sdk() || !CG.afterGame || Date.now() - CG.lastAd < 180000) return false;
      CG.afterGame = false; CG.lastAd = Date.now();
      CG._ad('midgame', () => then());
      return true;
    },
    // rewarded ad: `give` runs only if the player watched it to the end
    canReward: () => !!CG.sdk(),
    reward(give, fail) { CG._ad('rewarded', ok => ok ? give() : fail && fail()); },
    // progress: every 'st-' key the game writes is mirrored into the CrazyGames Data module,
    // which follows the player's CrazyGames account across devices (guests: their own browser)
    save(k, v) { if (CG._data && /^st-/.test(k)) CG._try(s => v === undefined ? s.data.removeItem(k) : s.data.setItem(k, JSON.stringify(v))); },
    _hydrate(s) {
      try {
        let n = 0; const keys = [];
        for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^st-/.test(k)) keys.push(k); }
        const mark = s.data.getItem('st-cgsave');
        if (mark) {   // the account has a save: it wins over this browser
          Object.keys(JSON.parse(mark) || {}).forEach(k => { const v = s.data.getItem(k); if (v != null) { localStorage.setItem(k, v); n++; } });
        } else {      // first time: copy this browser's progress into the account
          keys.forEach(k => s.data.setItem(k, localStorage.getItem(k)));
        }
        CG._data = true;
        const all = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^st-/.test(k)) all[k] = 1; }
        s.data.setItem('st-cgsave', JSON.stringify(all));
        return n;
      } catch (e) { console.warn('[CG] data', e); return 0; }
    },
    // CrazyGames account (if the player is logged in there): {username, profilePictureUrl} or null
    async user() { const s = CG.sdk(); if (!s) return null; try { return s.user.isUserAccountAvailable ? await s.user.getUser() : null; } catch (e) { return null; } },
  };
  // videos that start while muted (hero reveals) stay muted
  document.addEventListener('play', e => { if ((CG.siteMute || CG.busy) && e.target && 'muted' in e.target) e.target.muted = true; }, true);
  if (!want) return;
  const tag = document.createElement('script');
  tag.src = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
  tag.onload = async () => {
    try {
      await window.CrazyGames.SDK.init();
      CG.on = window.CrazyGames.SDK.environment === 'crazygames' || window.CrazyGames.SDK.environment === 'local';
      CG._try(s => s.game.loadingStart());
      if (CG._loaded) CG.loadingStop();       // the menu was already up before the SDK finished
      if (CG.playing) { CG.playing = false; }  // resend the current state
      if (CG.on) {   // CrazyGames' own mute switch: keep the game silent while it is on
        const g = CG.sdk().game, apply = st => { CG.siteMute = !!(st && st.muteAudio); if (!CG.busy) CG._mute(CG.siteMute); };
        try { apply(g.settings); g.addSettingsChangeListener && g.addSettingsChangeListener(apply); } catch (e) {}
      }
      if (CG.on && CG.sdk().data) {
        const n = CG._hydrate(CG.sdk());
        const u = await CG.user();
        if (u && u.username) { try { LS.set('st-gname', u.username); LS.set('st-name', u.username); if (typeof ME !== 'undefined') ME.name = u.username; } catch (e) {} }   // CrazyGames asks games to show the player's CrazyGames name
        if ((n || u) && typeof renderLobby === 'function' && typeof S !== 'undefined' && !S) renderLobby();
      }
    } catch (e) { console.warn('[CG] init failed', e); }
  };
  document.head.appendChild(tag);
})();
