import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { reelPlayerHtml } from '../src/reelPlayerHtml.ts';

function playerPage(layout = 'fill', width = 375, height = 812) {
  const html = reelPlayerHtml('abcdefghijk', 12.5, 18.5, 'https://test.example', layout);
  const nodes = { stage: { style: {} }, player: { style: {} }, ...(layout === 'blur' ? { 'background-player': { style: {} } } : {}) };
  const players = {};
  const messages = [];
  let tick;
  const context = vm.createContext({
    document: { getElementById: id => nodes[id] },
    window: { innerWidth: width, innerHeight: height, addEventListener() {}, ReactNativeWebView: { postMessage: message => messages.push(JSON.parse(message)) } },
    setInterval: callback => { tick = callback; },
    YT: { Player: function (id, options) {
      const p = { options, state: 2, time: 12.5, plays: 0, pauses: 0, loads: 0, muted: false,
        playVideo() { this.plays++; this.state = 1; },
        pauseVideo() { this.pauses++; this.state = 2; },
        cueVideoById(segment) { this.time = segment.startSeconds; },
        loadVideoById(segment) { this.loads++; this.time = segment.startSeconds; this.plays++; this.state = 1; },
        getPlayerState() { return this.state; }, getCurrentTime() { return this.time; },
        seekTo(time) { this.time = time; }, mute() { this.muted = true; },
      }; players[id] = p; return p;
    } },
  });
  vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], context);
  context.onYouTubeIframeAPIReady();
  return { context, nodes, players, messages, tick: () => tick(), ready(id = 'player') { players[id].options.events.onReady({ target: players[id] }); } };
}

test('cover video fills a 9:16 stage with its top header outside the viewport', () => {
  for (const [width, height] of [[375, 812], [360, 640], [812, 375]]) {
    const { nodes } = playerPage('fill', width, height);
    const frame = nodes.player.style;
    const w = parseFloat(nodes.stage.style.width), h = parseFloat(nodes.stage.style.height);
    assert.ok(w <= width && h <= height);
    assert.ok(Math.abs(w / h - 9 / 16) < 1e-10);
    assert.equal(parseFloat(nodes.stage.style.left), (width - w) / 2);
    assert.equal(parseFloat(nodes.stage.style.top), (height - h) / 2);
    const sourceWidth = parseFloat(frame.width), sourceHeight = parseFloat(frame.height);
    assert.ok(Math.abs(sourceWidth / sourceHeight - 16 / 9) < 1e-10);
    assert.ok(Math.abs(sourceHeight - h - 64) < 1e-10);
    assert.equal(parseFloat(frame.left), (w - sourceWidth) / 2);
    assert.ok(Math.abs(parseFloat(frame.top) + 64) < 1e-10);
    assert.ok(Math.abs(parseFloat(frame.top) + sourceHeight - h) < 1e-10);
  }
});

test('ready player starts immediately when activated, loops only its clip and pauses when swiped away', () => {
  const page = playerPage();
  page.context.window.setPlayback(true);
  page.ready();
  const p = page.players.player;
  assert.equal(p.plays, 1);
  assert.equal(p.loads, 1);
  assert.equal(p.options.playerVars.controls, 0);
  assert.equal(page.messages[0].type, 'ready');
  p.time = 18.6; page.tick();
  assert.equal(p.loads, 2);
  assert.equal(p.time, 12.5);
  assert.equal(page.messages.at(-1).type, 'time');
  assert.equal(page.messages.at(-1).seconds, 12.5);
  page.context.window.setPlayback(false);
  assert.equal(p.state, 2);
  p.options.events.onStateChange({ data: 1 });
  assert.equal(p.state, 2);
});

test('blur keeps the foreground uncut and its muted background follows play, seek and pause', () => {
  const page = playerPage('blur');
  page.ready(); page.context.window.setPlayback(true); page.ready('background-player');
  const p = page.players.player, bg = page.players['background-player'];
  assert.equal(bg.muted, true);
  assert.ok(bg.plays > 0);
  assert.equal(parseFloat(page.nodes.player.style.width), 375);
  assert.ok(parseFloat(page.nodes['background-player'].style.height) >= parseFloat(page.nodes.stage.style.height));
  p.time = 16; page.tick(); assert.equal(bg.time, 16);
  page.context.window.setPlayback(false); assert.equal(bg.state, 2);
});

test('blocked autoplay retries muted, while an inactive preloaded player never starts', () => {
  const page = playerPage(); page.ready();
  const p = page.players.player;
  assert.equal(p.plays, 0);
  page.context.window.setPlayback(true);
  p.options.events.onAutoplayBlocked();
  assert.equal(p.muted, true); assert.equal(p.plays, 2);
});
