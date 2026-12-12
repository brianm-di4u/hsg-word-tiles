// Short landscape: the website's player held sideways gives the game a frame about 863x256 (also 844x300). The right-hand
// column (top bar, Featured Springs, strip, rack and the action row) was ~300 px tall, so the action row sat 39 px below the
// frame (REPORT "Fix: short-landscape layout (2026-12-11)"). There the actions stand in a column of their own at the right
// edge and the title's menu takes two columns; every control is inside the frame, nothing overlaps, and taller frames are
// unchanged.

const SIZES = [[863, 256], [844, 300], [783, 304], [764, 348]];
const GUARD = 32, BOARD = 24;   // the Android Back-gesture insets (android-edge.test.mjs)

const ready = (t) => t.page.waitForFunction(() => window.__game && window.__game.getState().ready, null, { timeout: 15000 });
async function sizeTo(t, w, h) {
  await t.page.setViewportSize({ width: w, height: h });
  for (let k = 0; k < 3; k++) { await t.page.evaluate(() => dispatchEvent(new Event('resize'))); await t.waitFrames(2); }
}
// every visible control in the front layer (an open dialog, else a screen, else the table), with its box
const controls = (t) => t.page.evaluate(() => {
  const modal = document.querySelector('#modal'), scr = document.querySelector('#screen');
  const root = !modal.hidden && modal.children.length ? modal : !scr.hidden && scr.children.length ? scr : document.querySelector('#app');
  return [...root.querySelectorAll('button, a[href], input, select, [role=button]')]
    .filter((e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !e.closest('[hidden]'); })
    .map((e, i) => {
      const r = e.getBoundingClientRect();
      return { i, name: `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.classList.length ? '.' + [...e.classList].join('.') : ''} "${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 20)}"`,
        l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, link: e.matches('#turnline .bag-btn, #turnline .bag-link'), root: root.id,
        inside: [...root.querySelectorAll('button, a[href], input, select, [role=button]')].filter((o) => o !== e && o.contains(e)).length > 0 };
    });
});
const view = (t) => t.page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
async function checkFront(t, tag, { android = false, min = 40 } = {}) {
  const list = await controls(t), v = await view(t);
  t.expect(list.length >= 3, `${tag}: the controls are there (${list.length})`);
  for (const c of list) {
    t.expect(c.l >= -0.5 && c.t >= -0.5 && c.r <= v.w + 0.5 && c.b <= v.h + 0.5, `${tag}: ${c.name} is inside the ${v.w}x${v.h} frame (${c.l.toFixed(0)},${c.t.toFixed(0)} to ${c.r.toFixed(0)},${c.b.toFixed(0)})`);
    // the bag line is a text link whose tap area is a 44 px ::after (pointer: coarse)
    if (!c.link) t.expect(Math.min(c.w, c.h) >= min - 0.5, `${tag}: ${c.name} is at least ${min} px (${c.w.toFixed(0)}x${c.h.toFixed(0)})`);
    if (android && c.w <= 160 && c.root !== 'modal') t.expect(c.l >= GUARD - 0.5 && v.w - c.r >= GUARD - 0.5, `${tag}: ${c.name} clears the Back strips (${c.l.toFixed(0)}, ${(v.w - c.r).toFixed(0)})`);
  }
  for (const a of list) for (const c of list) {
    if (c.i <= a.i || a.inside || c.inside) continue;
    const x = Math.min(a.r, c.r) - Math.max(a.l, c.l), y = Math.min(a.b, c.b) - Math.max(a.t, c.t);
    t.expect(!(x > 0.5 && y > 0.5), `${tag}: ${a.name} and ${c.name} do not overlap (${x.toFixed(1)}x${y.toFixed(1)})`);
  }
  return list;
}
const scrolls = (t) => t.page.evaluate(() => { const s = (q) => { const e = document.querySelector(q); return e.hidden ? 0 : e.scrollHeight - e.clientHeight; }; return { app: s('#app'), screen: s('#screen') }; });
async function checkTable(t, tag, android) {
  const list = await checkFront(t, tag, { android });
  const g = await t.page.evaluate(() => {
    const r = (q) => { const e = document.querySelector(q); if (!e || getComputedStyle(e).display === 'none') return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: innerWidth - b.right, b: innerHeight - b.bottom, w: b.width, h: b.height }; };
    const tiles = [...document.querySelectorAll('#rack .rtile canvas')].map((e) => e.getBoundingClientRect()).filter((q) => q.width > 0);
    const led = document.getElementById('ledger');
    return { board: r('#boardwrap'), actions: r('#actions'), rack: r('#rackbar'), ledger: r('#ledger'), ledgerCls: led.className, tiles: tiles.length, tile: tiles.length ? Math.min(...tiles.map((q) => q.width)) : 0, tileGap: tiles.length > 1 ? tiles[1].left - tiles[0].right : 0 };
  });
  const s = await scrolls(t);
  t.log(`${tag}: board ${g.board.w.toFixed(0)} px at ${g.board.l.toFixed(0)},${g.board.t.toFixed(0)}; actions ${g.actions.w.toFixed(0)}x${g.actions.h.toFixed(0)} at right ${g.actions.r.toFixed(0)}; rack tiles ${g.tile.toFixed(0)} px; ledger ${g.ledger ? `${g.ledger.h.toFixed(0)} px (${g.ledgerCls})` : 'left out'}`);
  t.expect(s.app <= 1, `${tag}: the table does not scroll (${s.app} px)`);
  t.expect(Math.abs(g.board.w - g.board.h) < 1.5 && g.board.w >= 240, `${tag}: the board is square and playable (${g.board.w.toFixed(0)}x${g.board.h.toFixed(0)})`);
  t.expect(g.board.t >= -0.5 && g.board.b >= -0.5 && g.board.l >= -0.5, `${tag}: the board is inside the frame`);
  if (android) t.expect(g.board.l >= BOARD - 0.5, `${tag}: the board keeps ${BOARD} px from the edge (${g.board.l.toFixed(0)})`);
  t.expect(g.tile >= 44, `${tag}: rack tiles stay big enough to read and drag (${g.tile.toFixed(0)} px)`);
  const acts = list.filter((c) => /\babtn\b/.test(c.name));
  t.expect(acts.length >= 4, `${tag}: the action buttons are on screen (${acts.length})`);
  t.expect(!g.ledger || g.ledger.h >= 44, `${tag}: the ledger is a usable strip or left out (${g.ledger ? g.ledger.h.toFixed(0) : 0} px)`);
  return g;
}

export const tests = [
  {
    name: 'short-03 narrow landscape keeps actions below the rack and above the bottom edge',
    viewports: ['mobile'],
    initScript: () => { window.__TEST_TIPS__ = true; },
    async run(t) {
      await ready(t);
      await t.game('backGuard', { android: true });
      await t.game('newGame', { seed: 41, seats: [{ kind: 'human', name: 'You' }, { kind: 'ai', persona: 'julian' }] });
      await t.game('act', 'autoplay', 12);
      await t.waitIdle(8000);
      for (const text of ['1', '1.3']) {
        await t.page.evaluate(scale => document.documentElement.style.setProperty('--ts', scale), text);
        for (const [width, height] of [[587, 275], [619, 275], [660, 360], [720, 360]]) {
          await sizeTo(t, width, height);
          await t.waitIdle(5000);
          const tag = `${width}x${height} text ${text}`;
          const metrics = await t.page.evaluate(() => {
            const box = q => document.querySelector(q).getBoundingClientRect();
            return {
              actions: [...document.querySelectorAll('#actions .abtn')].map(b => b.getBoundingClientRect().toJSON()),
              rack: box('#rackbar').bottom, board: box('#boardwrap').width,
              ledger: box('#ledger').height,
            };
          });
          t.expect(metrics.board >= 240, tag + ': space for the board');
          t.expect(metrics.ledger === 0 || metrics.ledger >= 44, tag + ': usable ledger or menu access');
          t.expect(metrics.actions.length === 5 && metrics.actions.every(r => r.top >= metrics.rack - .5 &&
            r.left >= 31.5 && r.right <= width - 31.5 && r.bottom <= height + .5 && r.height >= 44), tag + ': actions fit');
          t.expect((await scrolls(t)).app <= 1, tag + ': no table scroll');
          if (width === 587) await t.shot('narrow-' + text);
        }
      }
    },
  },
  {
    name: 'short-01 the title, the table and its dialogs fit the sideways player frame',
    viewports: ['mobile'],
    async run(t) {
      await ready(t);
      for (const android of [false, true]) {
        await t.game('backGuard', { android });
        const A = android ? ' android' : '';
        await t.game('scene', 'title');
        for (const [w, h] of SIZES) {
          await sizeTo(t, w, h);
          await t.waitIdle(3000);
          await checkFront(t, `${w}x${h}${A} title`, { android: false });
          t.expect((await scrolls(t)).screen <= 1, `${w}x${h}${A} title: the menu does not scroll`);
          if (!android) await t.shot(`short-title-${w}x${h}`);
        }
        await sizeTo(t, 390, 844);
        await t.game('newGame', { seed: 3 });
        await t.waitIdle(8000);
        for (const [w, h] of SIZES) {
          await sizeTo(t, w, h);
          await t.waitIdle(5000);
          const tag = `${w}x${h}${A}`;
          await checkTable(t, `${tag} game`, android);
          if (!android) await t.shot(`short-game-${w}x${h}`);
          // a word on the board: Recall takes Shuffle's place and Play shows the points
          const m = await t.game('act', 'moves', 1);
          await t.game('act', 'stage', m[0].tiles);
          await t.waitIdle(3000);
          await checkTable(t, `${tag} staged`, android);
          t.expect(/\+\d+/.test(await t.page.evaluate(() => document.querySelector('#actions .abtn.play').textContent)), `${tag} staged: Play shows the points`);
          if (!android) await t.shot(`short-staged-${w}x${h}`);
          await t.game('act', 'recall');
          // the Featured Springs drawer scrolls inside the frame
          await t.page.click('#springs .springs-bar');
          await t.waitIdle(2000);
          const d = await t.page.evaluate(() => { const e = document.querySelector('.springs-drawer'); const r = e.getBoundingClientRect(); return { b: r.bottom, scroll: e.scrollHeight - e.clientHeight }; });
          t.expect(d.b <= h + 0.5, `${tag}: the Featured Springs drawer ends inside the frame (${d.b.toFixed(0)})`);
          await t.page.click('#springs .springs-bar');
          await t.waitIdle(2000);
          for (const dlg of ['pause', 'swap', 'blank']) {
            await t.game('act', 'open', dlg);
            await t.waitIdle(3000);
            await checkFront(t, `${tag} ${dlg}`, { android });
            if (!android) await t.shot(`short-${dlg}-${w}x${h}`);
            await t.game('act', 'close');
            await t.waitIdle(3000);
          }
        }
        // the title with Continue (a game in progress) has one more button
        await t.game('scene', 'title');
        for (const [w, h] of SIZES) {
          await sizeTo(t, w, h);
          await t.waitIdle(3000);
          const list = await checkFront(t, `${w}x${h}${A} title with Continue`);
          t.expect(list.some((c) => /Continue/.test(c.name)), `${w}x${h}${A}: Continue is offered`);
          t.expect((await scrolls(t)).screen <= 1, `${w}x${h}${A} title with Continue: the menu does not scroll`);
        }
      }
      await t.game('backGuard', { android: false });
    },
  },
  {
    name: 'short-02 130% text and the newcomer tips still fit; taller frames keep their layout',
    viewports: ['mobile'],
    initScript: () => { window.__TEST_TIPS__ = true; },
    async run(t) {
      await ready(t);
      await t.game('newGame', { seed: 3 });
      await t.waitIdle(8000);
      for (const [w, h] of SIZES) {
        await sizeTo(t, w, h);
        await t.waitIdle(5000);
        t.expect(await t.page.evaluate(() => document.getElementById('app').classList.contains('coaching')), `${w}x${h}: a tip is showing`);
        await checkTable(t, `${w}x${h} tips`, false);
        await t.shot(`short-tips-${w}x${h}`);
      }
      await t.page.evaluate(() => document.documentElement.style.setProperty('--ts', '1.3'));
      for (const [w, h] of SIZES) {
        await sizeTo(t, w, h);
        await t.waitIdle(5000);
        await checkTable(t, `${w}x${h} text 130%`, false);
        await t.shot(`short-text130-${w}x${h}`);
      }
      await t.page.evaluate(() => document.documentElement.style.setProperty('--ts', '1'));
      // the ordinary sideways phone keeps the action row under the rack and the full ledger
      await sizeTo(t, 915, 412);
      await t.waitIdle(5000);
      const g = await t.page.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); const led = document.getElementById('ledger'); return { rack: r('#rackbar').bottom, act: r('#actions').top, aw: r('#actions').width, cls: led.className }; });
      t.expect(g.act > g.rack && g.aw > 300, `915x412: the action row is under the rack, as before (rack ends ${g.rack.toFixed(0)}, actions start ${g.act.toFixed(0)}, ${g.aw.toFixed(0)} px wide)`);
      t.expect(!/compact|squeezed/.test(g.cls), `915x412: the ledger is the full panel (${g.cls || 'no class'})`);
    },
  },
];
