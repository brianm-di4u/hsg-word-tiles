// Android: a touch that starts inside the system Back-gesture strip at either side edge and moves inward is read as Back and
// leaves the game (REPORT 2026-12-10). On Android no button may start inside that strip and the board keeps its squares clear
// of it, and a stray Back while a game is live is caught once: it drops a tile in hand, closes a dialog or sheet, or says how
// to leave, and the next Back leaves.

const GUARD = 32;   // CSS px kept clear for every small control at each side edge (Android's strip is 24 dp by default, ~32 dp at high sensitivity)
const BOARD = 24;   // the board box (its frame puts the squares ~8 px further in)
const SIZES = [[412, 915], [915, 412], [863, 256]];

const ready = (t) => t.page.waitForFunction(() => window.__game && window.__game.getState().ready, null, { timeout: 15000 });
const bg = (t, o) => t.game('backGuard', o);
const settle = (t, ms = 150) => t.page.waitForTimeout(ms);
async function sizeTo(t, w, h) {
  await t.page.setViewportSize({ width: w, height: h });
  for (let k = 0; k < 3; k++) { await t.page.evaluate(() => dispatchEvent(new Event('resize'))); await t.waitFrames(2); }
}
async function start(t, seed = 3) {
  await ready(t);
  await t.game('newGame', { seed });
  await t.waitIdle(8000);
}
// every visible control in `root`, with its distance to each side edge
const controls = (t, root) => t.page.evaluate((root) => [...document.querySelectorAll(`${root} button, ${root} a[href], ${root} input, ${root} select, ${root} [role=button]`)]
  .filter((e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !e.closest('[hidden]'); })
  .map((e) => { const r = e.getBoundingClientRect(); return { name: `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.classList.length ? '.' + [...e.classList].join('.') : ''} "${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 24)}"`, w: r.width, l: r.left, r: innerWidth - r.right }; }), root);
function checkControls(t, list, tag) {
  for (const c of list) {
    const min = c.w <= 160 ? GUARD : 12;   // a wide button (a menu row, the Featured Springs bar) only has to keep off the very edge
    t.expect(c.l >= min - 0.5 && c.r >= min - 0.5, `${tag}: ${c.name} clears both side strips (left ${c.l.toFixed(0)}, right ${c.r.toFixed(0)}, min ${min})`);
    t.expect(c.l >= -0.5 && c.r >= -0.5, `${tag}: ${c.name} is on screen`);
  }
}
const overflow = (t) => t.page.evaluate(() => { const de = document.documentElement, app = document.querySelector('#app'), scr = document.querySelector('#screen'); return Math.max(de.scrollWidth - innerWidth, app.hidden ? 0 : app.scrollWidth - app.clientWidth, scr.hidden ? 0 : scr.scrollWidth - scr.clientWidth); });
const scrollY = (t) => t.page.evaluate(() => { const app = document.querySelector('#app'); return Math.max(0, app.scrollHeight - app.clientHeight); });
// a press on the preview strip, which takes no taps: a user activation, which the guard needs before it may add a history entry
async function tapStrip(t) {
  const p = await t.page.evaluate(() => { const r = document.getElementById('preview').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await t.page.mouse.click(p.x, p.y);
  await settle(t);
}
// a press on a sheet's heading (title, Help, results), which takes no taps
async function tapHeading(t) {
  const p = await t.page.evaluate(() => { const e = document.querySelector('#screen h1, #screen h2'); const r = e.getBoundingClientRect(); return { x: r.left + Math.min(20, r.width / 2), y: r.top + r.height / 2 }; });
  await t.page.mouse.click(p.x, p.y);
  await settle(t);
}
const toastText = (t) => t.page.evaluate(() => document.getElementById('toast').textContent);
const waitToastGone = (t) => t.page.waitForFunction(() => !document.getElementById('toast').classList.contains('on'), null, { timeout: 8000 });

export const tests = [
  {
    name: 'android-01 controls and the board stay out of the Back-gesture strips',
    viewports: ['mobile'],
    async run(t) {
      await ready(t);
      await bg(t, { android: true });
      for (const [w, h] of SIZES) {
        await sizeTo(t, w, h);
        const tag = `${w}x${h} title`;
        const list = await controls(t, '#screen');
        t.expect(list.length >= 3, `${tag}: the menu is there (${list.length} controls)`);
        checkControls(t, list, tag);
        t.expect(await overflow(t) <= 1, `${tag}: nothing overflows sideways`);
        if (w === 412) await t.shot('android-title-412x915');
      }
      await sizeTo(t, 390, 844);
      await t.game('newGame', { seed: 3 });
      await t.waitIdle(8000);
      const tall = {};
      for (const [w, h] of SIZES) {
        await sizeTo(t, w, h);
        await t.waitIdle(5000);
        const tag = `${w}x${h} game`;
        checkControls(t, await controls(t, '#app'), tag);
        const g = await t.page.evaluate(async () => {
          const r = document.getElementById('boardwrap').getBoundingClientRect();
          const tiles = [...document.querySelectorAll('#rack .rtile')].map((e) => e.getBoundingClientRect()).filter((q) => q.width > 0);
          const c0 = await window.__game.act('screen', 0), c14 = await window.__game.act('screen', 14);
          return { bl: r.left, br: innerWidth - r.right, bw: r.width, bh: r.height, tiles: tiles.length, tl: Math.min(...tiles.map((q) => q.left)), tr: Math.min(...tiles.map((q) => innerWidth - q.right)), c0: c0[0], c14: innerWidth - c14[0] };
        });
        t.log(`${tag}: board ${g.bw.toFixed(0)} px at left ${g.bl.toFixed(0)} / right ${g.br.toFixed(0)}; rack ends ${g.tl.toFixed(0)} / ${g.tr.toFixed(0)}; corner squares' centres ${g.c0.toFixed(0)} / ${g.c14.toFixed(0)}`);
        t.expect(g.bl >= BOARD - 0.5 && g.br >= BOARD - 0.5, `${tag}: the board keeps ${BOARD} px from both edges (${g.bl.toFixed(0)}, ${g.br.toFixed(0)})`);
        t.expect(Math.abs(g.bw - g.bh) < 1.5 && g.bw >= 240, `${tag}: the board is square and playable (${g.bw.toFixed(0)}x${g.bh.toFixed(0)})`);
        t.expect(g.tiles === 7 && g.tl >= GUARD - 0.5 && g.tr >= GUARD - 0.5, `${tag}: all 7 rack tiles clear the strips (${g.tl.toFixed(0)}, ${g.tr.toFixed(0)})`);
        t.expect(await overflow(t) <= 1, `${tag}: nothing overflows sideways`);
        tall[`${w}x${h}`] = await scrollY(t);
        await t.game('act', 'open', 'pause');
        await t.waitIdle(3000);
        checkControls(t, await controls(t, '#modal'), `${w}x${h} menu`);
        await t.game('act', 'close');
        await t.waitIdle(3000);
        await t.shot(`android-game-${w}x${h}`);
      }
      // off Android the phone layout is as it was (the board 6 px from the edges), and the insets add no height: a page that
      // scrolls on Android (the 863x256 site player already does, by the height of the action row) scrolls as much without it
      await bg(t, { android: false });
      for (const [w, h] of SIZES) {
        await sizeTo(t, w, h);
        await t.waitIdle(5000);
        const off = await scrollY(t), on = tall[`${w}x${h}`];
        t.log(`${w}x${h}: the game scrolls ${on}px on Android, ${off}px without`);
        t.expect(on <= off + 1, `${w}x${h}: the insets add no vertical overflow (${on} vs ${off})`);
      }
      await sizeTo(t, 412, 915);
      const off = await t.page.evaluate(() => document.getElementById('boardwrap').getBoundingClientRect().left);
      t.expect(Math.abs(off - 6) < 1, `without Android the board keeps its place (left ${off.toFixed(1)})`);
    },
  },
  {
    name: 'android-02 one stray Back is caught while a game is live',
    viewports: ['mobile'],
    async run(t) {
      // put a page before the game so a Back that is not caught has somewhere to go
      const url = t.page.url();
      await t.page.goto('about:blank');
      await t.page.goto(url, { waitUntil: 'load' });
      await start(t);

      t.expect(!(await bg(t)).armed, 'off Android the guard never arms');
      await tapStrip(t);
      let g = await bg(t);
      t.expect(!g.armed && !g.onEntry, 'off Android a press adds no history entry');

      await bg(t, { android: true });
      t.expect(!(await bg(t)).armed, 'not armed before a press');
      await tapStrip(t);
      g = await bg(t);
      t.expect(g.armed && g.onEntry && g.arms === 1 && g.live, `a press in a live game arms the guard ${JSON.stringify(g)}`);
      const before = await t.state();

      // a Back while a tile is in hand drops it back on the rack
      const [x, y] = await t.game('act', 'rackTile', 0);
      await t.page.mouse.move(x, y);
      await t.page.mouse.down();
      await t.page.mouse.move(x, y - 30, { steps: 5 });
      await t.page.mouse.move(x, y - 60, { steps: 5 });
      t.expect(!!(await t.state()).drag, 'a tile is in hand');
      await t.page.evaluate(() => history.back());
      await settle(t, 300);
      g = await bg(t);
      let s = await t.state();
      t.expect(g.caught === 1 && !g.armed, `the first Back is caught ${JSON.stringify(g)}`);
      t.equal(s.scene, 'game', 'still in the game after the first Back');
      t.expect(!s.drag && s.staged.length === 0 && s.order.length === 7, `the tile went back to the rack (staged ${s.staged.length}, rack ${s.order.length})`);
      t.equal([s.game.move, s.game.players.map((p) => p.score), s.game.players[0].rack.join('')], [before.game.move, before.game.players.map((p) => p.score), before.game.players[0].rack.join('')], 'the game is untouched');
      t.expect(/again to leave/.test(await toastText(t)), 'a notice says how to leave');
      await t.shot('android-back-caught', { wait: false });
      await t.page.mouse.up();   // the finger lifts: a press, so the guard is armed again
      await settle(t);
      t.expect((await bg(t)).armed, 'the next press re-arms the guard');

      // Back closes an open dialog before anything else, with no notice
      await waitToastGone(t);
      await t.page.click('#b-menu');
      await t.waitIdle(3000);
      t.equal((await t.state()).dialog, 'pause', 'the menu is open');
      await t.page.evaluate(() => history.back());
      await settle(t, 300);
      s = await t.state();
      t.equal([s.dialog, s.scene], [null, 'game'], 'Back closed the menu and stayed in the game');
      t.expect(!/again to leave/.test(await toastText(t)), 'no notice when Back closed a dialog');
      t.equal((await bg(t)).caught, 2, 'counted as a caught Back');

      // a sheet opened from the game: Back returns to the board
      await t.game('scene', 'help');
      await tapHeading(t);
      t.expect((await bg(t)).armed, 'a press on the Help sheet arms the guard (the game is still in progress)');
      await t.page.evaluate(() => history.back());
      await settle(t, 300);
      t.equal((await t.state()).scene, 'game', 'Back on Help went back to the game');

      // unarmed, Back leaves as usual
      t.expect(!(await bg(t)).armed, 'not armed again until the next press');
      await t.page.evaluate(() => { setTimeout(() => history.back(), 0); });   // the page goes away under the call, so let it return first
      await t.page.waitForURL('about:blank', { timeout: 5000 });
      t.equal(t.page.url(), 'about:blank', 'the next Back leaves the page');
    },
  },
  {
    name: 'android-03 the guard steps aside on the title screen and when the game ends',
    viewports: ['mobile'],
    async run(t) {
      await ready(t);
      await bg(t, { android: true });
      const len0 = await t.page.evaluate(() => history.length);
      await tapHeading(t);
      let g = await bg(t);
      t.expect(!g.armed && !g.live, `a press on the title screen does not arm ${JSON.stringify(g)}`);
      t.equal(await t.page.evaluate(() => history.length), len0, 'no history entry on the title screen');

      await t.game('newGame', { seed: 3 });
      await t.waitIdle(8000);
      await tapStrip(t);
      t.expect((await bg(t)).armed, 'armed in a live game');
      await t.game('scene', 'title');
      await settle(t, 300);
      g = await bg(t);
      t.expect(!g.armed && !g.onEntry && !g.live, `the title screen disarms and steps off the entry ${JSON.stringify(g)}`);
      t.equal(g.caught, 0, 'stepping off is not counted as a caught Back');
      t.equal((await t.state()).scene, 'title', 'still on the title screen');

      await t.game('newGame', { seed: 21 });
      await t.waitIdle(8000);
      await tapStrip(t);
      t.expect((await bg(t)).armed, 'armed in the next game');
      const r = await t.game('act', 'autoplay', 999);
      t.expect(r.over, 'the game ended');
      await t.page.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 8000 });
      await settle(t, 300);
      g = await bg(t);
      t.expect(!g.armed && !g.onEntry && !g.live, `the end of the game disarms ${JSON.stringify(g)}`);
      t.equal(g.caught, 0, 'no Back was caught');
      await tapHeading(t);
      t.expect(!(await bg(t)).armed, 'a press on the results does not arm');
      await bg(t, { android: false });
    },
  },
];
