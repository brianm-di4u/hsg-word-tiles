// Player feedback, 2026-11-30 (Bathhouse Letters on a phone):
//  1. the Steam ledger at the bottom was cut off (24 px tall at 390x640): the board now takes the height the other rows
//     leave, measured at run time, less a strip kept for the ledger, and a short ledger is one strip beside All;
//  2. the zoomed-in minimap covered the board: it now moves by its grip strip, and keeps its place between games;
//  3. tapping a placed tile sent it straight back to the rack: a tap now picks it up, to move, swap or take back.

const ready = (t) => t.page.waitForFunction(() => window.__game && window.__game.getState().ready, null, { timeout: 15000 });
const N = 15, CENTER = 112;
const withTips = () => {
  window.__TEST_TIPS__ = true;
  if (!localStorage.getItem('hs-letters-settings-v1')) localStorage.setItem('hs-letters-settings-v1', JSON.stringify({ ai: 'instant', sound: false, tipsSeen: false }));
};
async function start(t, rack) {
  await ready(t);
  await t.game('newGame', { seed: 3 });
  await t.waitIdle(5000);
  if (rack) { const s = await t.state(); s.game.players[0].rack = rack.split(''); await t.game('setState', { game: s.game }); await t.waitIdle(); }
}
async function resize(t, width, height) {
  await t.page.setViewportSize({ width, height });
  for (let k = 0; k < 3; k++) { await t.page.evaluate(() => dispatchEvent(new Event('resize'))); await t.waitFrames(2); }
}
// the ledger, the board and the newest entry, as laid out now
const measure = (t) => t.page.evaluate(() => {
  const q = (s) => document.querySelector(s), r = (s) => q(s).getBoundingClientRect();
  const app = q('#app'), led = r('#ledger'), bw = r('#boardwrap'), all = r('#b-ledger'), li = q('#log li'), lr = li.getBoundingClientRect();
  const hit = (x, y, el) => { const e = document.elementFromPoint(x, y); return !!e && (e === el || el.contains(e)); };
  return {
    ledH: led.height, ledBottom: led.bottom, appBottom: app.getBoundingClientRect().bottom - parseFloat(getComputedStyle(app).paddingBottom) + 0.5,
    boardW: bw.width, boardH: bw.height, compact: q('#ledger').classList.contains('compact'),
    overflowX: app.scrollWidth > app.clientWidth + 1, scrolls: app.scrollHeight > app.clientHeight + 1,
    liInside: lr.height > 0 && lr.top >= led.top - 0.5 && lr.top + 12 <= led.bottom,
    liHit: hit(lr.left + 12, lr.top + Math.min(lr.height, 16) / 2, li),
    allHit: hit(all.left + all.width / 2, all.top + all.height / 2, q('#b-ledger')),
  };
});
const SIZES = [[320, 568], [360, 640], [375, 667], [390, 600], [390, 640], [390, 700], [412, 780], [390, 844]];

export const tests = [
  {
    name: 'feedback 2026-11-30: the Steam ledger keeps a visible strip on every phone size, and the board stays square',
    viewports: ['mobile'],
    async run(t) {
      await start(t);
      await t.game('act', 'autoplay', 4);
      await t.waitIdle(8000);
      for (const [w, h] of SIZES) {
        await resize(t, w, h);
        const m = await measure(t);
        const at = `${w}x${h}`;
        t.log(`${at}: ledger ${m.ledH.toFixed(1)} px${m.compact ? ' (strip)' : ''}, board ${m.boardW.toFixed(1)} px`);
        t.expect(m.ledH >= 50, `${at}: the ledger has room (${m.ledH.toFixed(1)} px)`);
        t.expect(m.ledBottom <= m.appBottom, `${at}: the ledger ends on screen (${m.ledBottom.toFixed(1)} <= ${m.appBottom.toFixed(1)})`);
        t.expect(m.liInside && m.liHit, `${at}: the newest play shows and is reachable`);
        t.expect(m.allHit, `${at}: the All button is reachable`);
        t.expect(!m.scrolls, `${at}: nothing needs scrolling`);
        t.expect(!m.overflowX, `${at}: nothing overflows sideways`);
        const floor = h >= 640 ? 250 : 180;   // a short phone's board gives way (to 180 px at the least) before the ledger does
        t.expect(m.boardW >= floor - 1 && Math.abs(m.boardW - m.boardH) < 1.5, `${at}: the board is square and at least ${floor} px (${m.boardW.toFixed(1)}x${m.boardH.toFixed(1)})`);
        if (h <= 700) t.expect(m.compact, `${at}: a short phone's ledger is one strip`);
        if (w === 390 && h === 640) await t.shot('feedback-ledger-390x640');
      }
      // the canvas follows the board's new size (no stretched drawing)
      const cv = await t.page.evaluate(() => { const b = document.querySelector('#board'), r = b.getBoundingClientRect(); return { w: b.width, cssW: r.width, dpr: Math.min(2, devicePixelRatio) }; });
      t.expect(Math.abs(cv.w - Math.round(cv.cssW * cv.dpr)) <= 1, `board canvas matches its box (${cv.w} vs ${cv.cssW} css px)`);
      // landscape phones keep the side column (no reserved strip)
      await resize(t, 780, 360);
      const land = await t.page.evaluate(() => ({ cols: getComputedStyle(document.querySelector('#app')).gridTemplateColumns.split(' ').length, compact: document.querySelector('#ledger').classList.contains('compact'), bh: document.querySelector('#app').style.getPropertyValue('--bh') }));
      t.expect(land.cols === 2 && !land.compact && !land.bh, `landscape: board beside the controls, no strip (${JSON.stringify(land)})`);
    },
  },
  {
    name: 'feedback 2026-11-30: with the newcomer tips on, the ledger still shows',
    viewports: ['mobile'],
    initScript: withTips,
    async run(t) {
      await ready(t);
      await t.game('newGame', { seed: 3 });
      await t.waitIdle(5000);
      t.expect(await t.page.evaluate(() => document.querySelector('#app').classList.contains('coaching')), 'the tips are showing');
      for (const [w, h] of [[320, 568], [390, 640], [390, 844]]) {
        await resize(t, w, h);
        const m = await measure(t);
        t.expect(m.ledH >= 50 && m.ledBottom <= m.appBottom && m.allHit, `${w}x${h} with tips: ledger ${m.ledH.toFixed(1)} px, on screen, All reachable`);
      }
      await t.shot('feedback-ledger-tips-390x844');
    },
  },
  {
    name: 'feedback 2026-11-30: the minimap moves by its grip, keeps its place, and two taps on the grip put it back',
    viewports: ['mobile'],
    async run(t) {
      await start(t);
      await t.game('act', 'zoom', 1.9, 7.88, 7.88);
      await t.waitFrames(3);
      const br = await t.page.$eval('#board', (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; });
      const mm0 = await t.game('act', 'minimap');
      t.expect(mm0.on && mm0.box.grip, 'zoomed in: the minimap shows with a grip');
      t.expect(mm0.box.left <= 12 && mm0.box.bottom >= br.height - 12, `it starts bottom-left (${JSON.stringify(mm0.box)})`);
      const v0 = (await t.state()).view;
      const g = mm0.box.grip, gp = [br.left + (g.left + g.right) / 2, br.top + (g.top + g.bottom) / 2];
      await t.touchDrag(gp, [br.left + br.width - 30, br.top + 20], { steps: 10 });
      await t.waitFrames(2);
      const mm1 = await t.game('act', 'minimap'), s1 = await t.state();
      t.expect(mm1.box.right >= br.width - 12 && mm1.box.top <= 12, `dragged by its grip to the top-right (${JSON.stringify(mm1.box)})`);
      t.expect(s1.view.zoom === v0.zoom && Math.abs(s1.view.cx - v0.cx) < 1e-6 && Math.abs(s1.view.cy - v0.cy) < 1e-6, 'moving the map does not move the view');
      t.equal(s1.staged.length, 0, 'and places nothing');
      t.expect(s1.settings.mini && s1.settings.mini.fx > 0.95 && s1.settings.mini.fy < 0.05, `its place is kept in the settings (${JSON.stringify(s1.settings.mini)})`);
      await t.shot('feedback-minimap-moved');
      // a press on the map itself still moves the view
      await t.tap([br.left + mm1.box.x0 + mm1.box.S * 0.15, br.top + mm1.box.y0 + mm1.box.S * 0.15]);
      await t.waitFrames(2);
      const s2 = await t.state();
      t.expect(s2.view.cx < v0.cx - 1 && s2.view.cy < v0.cy - 1, `a tap on the map pans the view (${v0.cx.toFixed(2)},${v0.cy.toFixed(2)} -> ${s2.view.cx.toFixed(2)},${s2.view.cy.toFixed(2)})`);
      // kept after a reload
      await t.reload();
      await start(t);
      await t.game('act', 'zoom', 1.9, 7.88, 7.88);
      await t.waitFrames(3);
      const mm2 = await t.game('act', 'minimap');
      t.expect(mm2.box.right >= br.width - 12 && mm2.box.top <= 12, 'still top-right after a reload');
      // two quick taps on the grip: back to the corner
      const g2 = mm2.box.grip, gp2 = [br.left + (g2.left + g2.right) / 2, br.top + (g2.top + g2.bottom) / 2];
      await t.tap(gp2); await t.tap(gp2);
      await t.waitFrames(2);
      const mm3 = await t.game('act', 'minimap'), s3 = await t.state();
      t.expect(mm3.box.left <= 12 && mm3.box.bottom >= br.height - 12, 'two taps on the grip put it back bottom-left');
      t.equal(s3.settings.mini, null, 'and forget the moved place');
    },
  },
  {
    name: 'feedback 2026-11-30: a tap picks a placed tile up; tap a square to move it, a tile to swap, it again to take it back',
    viewports: ['mobile'],
    async run(t) {
      await start(t, 'SPRINGE');
      const at = async (i) => t.game('act', 'screen', i);
      const cells = async () => Object.fromEntries((await t.state()).staged.map((x) => [x.i, x.l]));
      for (let k = 0; k < 3; k++) {
        const r = await t.game('act', 'rackTile', 0);
        await t.tap([r[0], r[1]]);
        await t.tap(await at(CENTER - 1 + k));
        await t.waitIdle();
      }
      t.equal(JSON.stringify(await cells()), JSON.stringify({ [CENTER - 1]: 'S', [CENTER]: 'P', [CENTER + 1]: 'R' }), 'S P R placed by taps');
      // pick up the S: it stays on its square, haloed, and the strip says what to do
      await t.tap(await at(CENTER - 1));
      let s = await t.state();
      t.equal(s.boardSel, CENTER - 1, 'a tap picks the S up');
      t.equal(s.staged.length, 3, 'and leaves it on its square');
      t.expect(/Tap a square to move it/.test(await t.page.$eval('#preview', (e) => e.textContent)), 'the strip says how to move it');
      await t.shot('feedback-tile-picked-up');
      // ...and tap an empty square: it moves there
      await t.tap(await at(CENTER + 2));
      await t.waitIdle();
      t.equal(JSON.stringify(await cells()), JSON.stringify({ [CENTER]: 'P', [CENTER + 1]: 'R', [CENTER + 2]: 'S' }), 'a tap on an empty square moves it there');
      s = await t.state();
      t.equal(s.boardSel, null, 'and lets it go');
      t.expect(!!s.preview, 'the moved tiles are checked again');
      // pick up P, tap R: they swap
      await t.tap(await at(CENTER));
      await t.tap(await at(CENTER + 1));
      await t.waitIdle();
      t.equal(JSON.stringify(await cells()), JSON.stringify({ [CENTER]: 'R', [CENTER + 1]: 'P', [CENTER + 2]: 'S' }), 'a tap on another placed tile swaps the two');
      // a tile in hand from the rack takes a placed tile's square; that tile goes back to the rack
      const r0 = await t.game('act', 'rackTile', 0);
      await t.tap([r0[0], r0[1]]);
      await t.tap(await at(CENTER + 1));
      await t.waitIdle();
      s = await t.state();
      t.equal(s.staged.length, 3, 'replacing keeps three tiles down');
      t.equal(s.staged.find((x) => x.i === CENTER + 1).l, r0[2], `the rack tile (${r0[2]}) takes the square`);
      t.expect(s.order.some((k) => s.game.players[0].rack[k] === 'P'), 'the P is back on the rack');
      // Escape lets go of a picked-up tile and recalls nothing
      await t.tap(await at(CENTER));
      t.equal((await t.state()).boardSel, CENTER, 'R picked up');
      await t.page.keyboard.press('Escape');
      s = await t.state();
      t.equal(s.boardSel, null, 'Escape lets it go');
      t.equal(s.staged.length, 3, 'and recalls nothing');
      // a second tap on the same tile takes it back
      await t.tap(await at(CENTER));
      await t.tap(await at(CENTER));
      await t.waitIdle();
      s = await t.state();
      t.equal(s.staged.length, 2, 'a second tap takes it back to the rack');
      t.equal(s.boardSel, null, 'nothing is left picked up');
    },
  },
];
