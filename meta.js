// Titanomachy meta rewards: daily login bonus, prize chests (armour, looks, shards, drachma),
// and rewarded-ad gifts. Loaded after the main game script; it wraps a few of its functions.
// Rewarded ads only show when CrazyGames ads are available (CG.canReward()); without them the
// free parts (daily bonus, victory prizes) still work.
(function () {
  const today = () => new Date().toISOString().slice(0, 10);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const wpick = items => { const t = items.reduce((s, x) => s + x[1], 0); let r = Math.random() * t; for (const x of items) { if ((r -= x[1]) < 0) return x[0]; } return items[items.length - 1][0]; };
  const canAd = () => window.CG && CG.canReward();
  const AD_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" style="vertical-align:-2px;margin-right:4px"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>';

  // ---------- prizes ----------
  const LOOK_KINDS = ['dice', 'frame', 'board', 'title', 'god'];
  function lockedHeroes(p) { return Object.keys(HEROES).filter(k => !STARTER.includes(k) && !((p.heroes || {})[k] || {}).c); }
  // roll one prize onto profile p (not saved). Returns a line for the player.
  function rollPrize(p, rich) {
    p.arm = p.arm || { own: [], eq: {} }; p.unl = p.unl || [];
    const armLeft = ARM_ALL.filter(id => !(p.arm.own || []).includes(id));
    const lookLeft = UNL.filter(u => LOOK_KINDS.includes(u[1]) && u[0] > (p.lv || 1) && !p.unl.includes(u[1] + ':' + u[2]));
    const heroLeft = lockedHeroes(p);
    const kind = wpick([['arm', armLeft.length ? (rich ? 35 : 25) : 0], ['look', lookLeft.length ? 15 : 0], ['shard', heroLeft.length ? 30 : 0], ['dr', 30]]);
    if (kind === 'arm') {
      const w = armLeft.map(id => [id, [6, 3, 1.4, 0.4][ARM_SETS[id.split('.')[0]].r] || 1]);
      const id = wpick(w); p.arm.own.push(id); const a = armOf(id);
      return { icon: 'chest', t: 'Armour', d: `${a.n} (${RAR[a.S.r].n})` };
    }
    if (kind === 'look') { const u = pick(lookLeft); p.unl.push(u[1] + ':' + u[2]); return { icon: 'chest', t: 'New look', d: u[3] }; }
    if (kind === 'shard') { const k = pick(heroLeft), n = rich ? 3 : 2, got = addShards(p, k, n); return { icon: 'chest', t: `${n} hero shards`, d: `${HEROES[k].n}${got ? ' — unlocked!' : ` (${(p.hs || {})[k] || 0}/${SHARDS})`}` }; }
    const dr = (rich ? 120 : 60) + Math.floor(Math.random() * 60); p.dr = (p.dr || 0) + dr; return { icon: 'chest', t: `${dr} drachma`, d: 'For the shop' };
  }
  function givePrize(rich, why) {
    const p = prof(), r = rollPrize(p, rich); saveProf(p); sfx && sfx('win');
    slam('swing', 'chest', `PRIZE: ${r.t.toUpperCase()}`, r.d + (why ? ` · ${why}` : ''));
    return r;
  }

  // ---------- daily counters ----------
  function day(p) { if (!p.gift || p.gift.d !== today()) p.gift = { d: today(), shard: 0, pack: 0, chest: 0 }; return p.gift; }
  const LIMIT = { shard: 1, pack: 1, chest: 3 };

  // ---------- small overlay ----------
  function overlay(html, bind) {
    close();
    const el = document.createElement('div'); el.id = 'metaov'; el.className = 'metaov';
    el.innerHTML = `<div class="metabox" role="dialog" aria-modal="true">${html}</div>`;
    el.addEventListener('click', e => { if (e.target === el) close(); });
    document.body.appendChild(el); bind && bind(el);
    try { translateTree && translateTree(el); } catch (e) {}
  }
  function close() { const o = document.getElementById('metaov'); if (o) o.remove(); }

  // ---------- daily login bonus ----------
  const STREAK = [50, 60, 75, 90, 110, 130, 'chest'];
  function loginCheck() {
    const p = prof(); if (!p.trials || isAdmin()) return;
    const t = today(), L = p.login || { d: '', n: 0 };
    if (L.d === t) return;
    const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    const n = L.d === y ? (L.n % 7) + 1 : 1;
    const days = STREAK.map((v, i) => `<div class="mday ${i + 1 < n ? 'done' : i + 1 === n ? 'now' : ''}"><small>Day ${i + 1}</small><b>${v === 'chest' ? 'Chest' : v}</b></div>`).join('');
    const v = STREAK[n - 1];
    const claim = dbl => {
      const q = prof(); q.login = { d: t, n };
      if (v === 'chest') { const m = dbl ? 2 : 1; q.dr = (q.dr || 0) + 150 * m; saveProf(q); close(); for (let i = 0; i < m; i++) setTimeout(() => givePrize(true, 'day 7 chest'), 300 + i * 2600); }
      else { q.dr = (q.dr || 0) + v * (dbl ? 2 : 1); saveProf(q); close(); toast(`+${v * (dbl ? 2 : 1)} drachma — come back tomorrow`); sfx && sfx('win'); }
      renderLobby();
    };
    overlay(`<h2>Daily gift of the gods</h2><p class="note">Come back every day. Day 7 opens a prize chest.</p><div class="mdays">${days}</div>
      <div class="mrow"><button class="btn pri" id="mclaim">Claim ${v === 'chest' ? 'chest + 150' : v} drachma</button>
      ${canAd() ? `<button class="btn gold" id="mclaim2">${AD_ICON}Claim ×2</button>` : ''}</div>`, el => {
      el.querySelector('#mclaim').onclick = () => claim(false);
      const b = el.querySelector('#mclaim2'); if (b) b.onclick = () => CG.reward(() => claim(true), () => toast('The ad did not finish — no bonus this time'));
    });
  }

  // ---------- gifts panel (home screen) ----------
  function giftsPanel() {
    const p = prof(), g = day(p), ad = canAd();
    const row = (k, t, d) => { const left = LIMIT[k] - g[k]; return `<div class="mgift"><div><b>${t}</b><small>${d}</small></div><button class="btn ${left > 0 ? 'gold' : ''}" data-gift="${k}" ${left > 0 && ad ? '' : 'disabled'}>${AD_ICON}${left > 0 ? (LIMIT[k] > 1 ? `${left} left` : 'Free') : 'Tomorrow'}</button></div>`; };
    overlay(`<h2>Gifts of the gods</h2><p class="note">${ad ? 'Watch a short ad for each gift. They reset every day.' : 'Gifts open when you play on CrazyGames.'}</p>
      ${row('shard', 'Hero shards', '2 shards for a hero you don\'t have yet')}
      ${row('pack', 'Hero pack', 'A random hero card')}
      ${row('chest', 'Prize chest', 'Armour, a new look, shards or drachma')}
      <div class="mrow"><button class="btn" id="mclose">Close</button></div>`, el => {
      el.querySelector('#mclose').onclick = close;
      el.querySelectorAll('[data-gift]').forEach(b => b.onclick = () => {
        const k = b.dataset.gift;
        CG.reward(() => {
          const q = prof(), gg = day(q); if (gg[k] >= LIMIT[k]) return; gg[k]++;
          if (k === 'shard') { const lk = lockedHeroes(q); if (lk.length) { const h = pick(lk), got = addShards(q, h, 2); saveProf(q); slam('swing', 'chest', '+2 HERO SHARDS', `${HEROES[h].n}${got ? ' — unlocked!' : ` (${q.hs[h]}/${SHARDS})`}`); } else { q.dr = (q.dr || 0) + 100; saveProf(q); toast('+100 drachma'); } }
          else if (k === 'pack') { saveProf(q); addPacks(1, 'gift of the gods — open it in Heroes'); }
          else { saveProf(q); givePrize(false, 'gift of the gods'); }
          giftsPanel(); renderLobby();
        }, () => toast('The ad did not finish — no gift this time'));
      });
    });
  }

  // ---------- hooks into the game ----------
  const _renderLobby = renderLobby;
  renderLobby = function () {
    const r = _renderLobby.apply(this, arguments);
    try {
      if (!document.querySelector('#app .home')) close();   // menus only: never cover a game or waiting room
      const menu = document.querySelector('#app .home .hmenu');
      if (menu && !menu.querySelector('.giftbtn')) {
        const p = prof(), g = day(p), left = Object.keys(LIMIT).reduce((s, k) => s + LIMIT[k] - g[k], 0);
        const b = document.createElement('div'); b.className = 'hrow';
        b.innerHTML = `<button class="hbtn sm giftbtn" type="button"><span><b>Gifts of the gods</b><i>${canAd() && left ? left + ' free today' : 'Daily bonus'}</i></span></button>`;
        menu.appendChild(b); b.querySelector('button').onclick = giftsPanel;
        if (!loginCheck.shown) { loginCheck.shown = 1; setTimeout(loginCheck, 600); }
      }
    } catch (e) { console.warn(e); }
    return r;
  };

  ['start', 'openGame'].forEach(n => { const f = window[n]; if (typeof f === 'function') window[n] = function () { close(); return f.apply(this, arguments); }; });
  // a won game also gives a prize chest
  const _awardGame = awardGame;
  awardGame = function () {
    const id = S && S.id, before = (LS.get('st-xpgot', []) || []).includes(id);
    const r = _awardGame.apply(this, arguments);
    try {
      const me = mySeat(), now = (LS.get('st-xpgot', []) || []).includes(id);
      if (!before && now && me >= 0 && !(S.tut) && (S.winner === me || (S.brWin && typeof clanOf === 'function' && clanOf(me) === S.brWin.c)))
        setTimeout(() => givePrize(false, 'victory'), 5200);
    } catch (e) { console.warn(e); }
    return r;
  };

  // victory screen and Underworld: rewarded-ad buttons
  const _drawSheet = drawSheet;
  drawSheet = function () {
    const r = _drawSheet.apply(this, arguments);
    try {
      if (!canAd() || !S) return r;
      const me = mySeat(); if (me < 0) return r;
      const vic = document.querySelector('#scrim .vic');
      if (vic && !vic.querySelector('.metavic') && S.phase === 'over' && !S.tut) {
        const used = (ui.metaAd = ui.metaAd && ui.metaAd.id === S.id ? ui.metaAd : { id: S.id });
        const gain = ui.drGain || 0, box = document.createElement('div'); box.className = 'metavic mrow';
        box.innerHTML = `${gain && !used.dbl ? `<button class="btn gold" data-m="dbl">${AD_ICON}Double drachma (+${gain})</button>` : ''}${!used.chest ? `<button class="btn gold" data-m="chest">${AD_ICON}Open a bonus chest</button>` : ''}`;
        const anchor = vic.querySelector('.xpbox') || vic.querySelector('.vic-list');
        if (box.innerHTML.trim() && anchor) {
          anchor.after(box);
          box.querySelectorAll('[data-m]').forEach(b => b.onclick = () => CG.reward(() => {
            if (b.dataset.m === 'dbl') { used.dbl = 1; const q = prof(); q.dr = (q.dr || 0) + gain; saveProf(q); toast(`+${gain} drachma`); sfx && sfx('win'); }
            else { used.chest = 1; givePrize(false, 'bonus chest'); }
            b.remove();
          }, () => toast('The ad did not finish — no bonus this time')));
        }
      }
      const hb = document.querySelector('#scrim [data-hades]');
      if (hb && !S.online && !hb.parentNode.querySelector('.metauw')) {
        const pl = S.pl[me];
        if (pl && pl.uw && myMove()) {
          const b = document.createElement('button'); b.className = 'btn gold metauw'; b.innerHTML = `${AD_ICON}Watch an ad: return now`;
          b.onclick = () => CG.reward(() => { const need = dg(me).uwx ? 1 : 2; pl.res.ambrosia = (pl.res.ambrosia || 0) + need; act(me, 'hades'); drawSheet(); }, () => toast('The ad did not finish'));
          hb.after(b);
        }
      }
    } catch (e) { console.warn(e); }
    return r;
  };

  // styles
  const st = document.createElement('style');
  st.textContent = `.metaov{position:fixed;inset:0;z-index:9000;background:rgba(5,10,20,.72);display:flex;align-items:center;justify-content:center;padding:16px;animation:mfade .18s ease-out}
  .metabox{width:min(420px,100%);max-height:90vh;overflow:auto;background:linear-gradient(#1a2638,#0f1828);border:2px solid #c9952e;border-radius:16px;padding:18px 16px;color:#f3e9d6;box-shadow:0 20px 60px rgba(0,0,0,.6)}
  .metabox h2{font-family:Cinzel,serif;color:#ffd86a;text-align:center;margin:0 0 6px;font-size:20px;letter-spacing:.04em}
  .metabox .note{text-align:center;color:#bba98e;margin:0 0 12px}
  .mdays{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin:6px 0 14px}
  .mday{border:1px solid #5a4632;border-radius:8px;padding:6px 2px;text-align:center;background:#16202f}.mday small{display:block;font-size:10px;color:#bba98e}.mday b{font-size:12px}
  .mday.done{opacity:.45}.mday.now{border-color:#ffd86a;background:#3a2d12;box-shadow:0 0 12px rgba(255,216,106,.4)}
  .mrow{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:10px}
  .mgift{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px;border:1px solid #5a4632;border-radius:12px;margin:8px 0;background:#16202f}
  .mgift .btn{white-space:nowrap;flex:none}.mgift b{display:block;font-family:Cinzel,serif;color:#ffd86a}.mgift small{color:#bba98e}
  .metaov .btn.gold,.metavic .btn.gold,.metauw.btn.gold{background:linear-gradient(#ffd86a,#c9952e);color:#2a1d0c;border-color:#8a6420}
  @keyframes mfade{from{opacity:0}to{opacity:1}}`;
  document.head.appendChild(st);
})();
// the game drew its first menu before this file loaded: draw it again with the gifts button
try { if (!window.S && typeof S !== 'undefined' && !S) renderLobby(); } catch (e) {}
