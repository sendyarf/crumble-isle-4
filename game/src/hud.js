// The heads-up display and every screen. Plain DOM over the canvas: relay pips, the drift clock, the
// signal meter, score and combo, the next unlock, the hotbar with real block icons, toasts, the
// unlock banner, and the title, pause, win and lose panels.

const $ = (id) => document.getElementById(id);

export function createHud(handlers) {
  const els = {
    relays: $('relayIcons'),
    clock: $('clock'),
    clockBox: $('clockBox'),
    surgeWarn: $('surgeWarn'),
    score: $('score'),
    comboFill: $('comboFill'),
    comboTxt: $('comboTxt'),
    bestTxt: $('bestTxt'),
    signal: $('signal'),
    bars: [...document.querySelectorAll('#bars i')],
    signalTxt: $('signalTxt'),
    prompt: $('prompt'),
    nextUnlock: $('nextUnlock'),
    hotbar: $('hotbar'),
    toasts: $('toasts'),
    banner: $('banner'),
    bannerBig: document.querySelector('#banner .big'),
    bannerSmall: document.querySelector('#banner .small'),
    cross: $('cross'),
    mute: $('muteBtn'),
    flash: $('flash'),
    title: $('titlePoster'),
    pause: $('pauseScreen'),
    win: $('winScreen'),
    lose: $('loseScreen'),
    winBreak: $('winBreak'),
    loseBreak: $('loseBreak'),
  };

  const relayPips = [];
  const slots = [];
  let bannerTimer = 0;
  let last = {};

  // Relay pips: CMD plus four satellites.
  const names = ['CMD', 'SNS', 'ENG', 'RCT', 'MST'];
  for (const name of names) {
    const div = document.createElement('div');
    div.className = 'relay';
    div.innerHTML = `<div class="pip"></div><div class="nm">${name}</div>`;
    els.relays.appendChild(div);
    relayPips.push(div);
  }

  // Hotbar slots with block icons drawn from the generated atlas.
  for (let i = 0; i < 5; i += 1) {
    const div = document.createElement('div');
    div.className = 'slot';
    div.innerHTML = `<span class="nm"></span><canvas width="32" height="32"></canvas><span class="ct"></span><span class="num">${i + 1}</span>`;
    els.hotbar.appendChild(div);
    slots.push({ div, canvas: div.querySelector('canvas'), name: div.querySelector('.nm'), count: div.querySelector('.ct'), icon: null });
  }

  handlers.onPlay && $('playBtn').addEventListener('click', handlers.onPlay);
  handlers.onResume && $('resumeBtn').addEventListener('click', handlers.onResume);
  handlers.onRestart && $('restartPauseBtn').addEventListener('click', handlers.onRestart);
  handlers.onRestart && $('winRestart').addEventListener('click', handlers.onRestart);
  handlers.onRestart && $('loseRestart').addEventListener('click', handlers.onRestart);
  handlers.onTitle && $('titleBtn').addEventListener('click', handlers.onTitle);
  handlers.onTitle && $('winTitle').addEventListener('click', handlers.onTitle);
  handlers.onTitle && $('loseTitle').addEventListener('click', handlers.onTitle);
  handlers.onMute && els.mute.addEventListener('click', handlers.onMute);

  function drawBlockIcon(canvas, layer, atlas) {
    const ctx = canvas.getContext('2d');
    const size = 16;
    const img = ctx.createImageData(size, size);
    const base = layer * size * size * 4;
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const src = base + ((size - 1 - y) * size + x) * 4;
        const dst = (y * size + x) * 4;
        const shade = 0.85 + 0.15 * ((x + y) % 5) / 5;
        img.data[dst] = Math.min(255, atlas.data[src] * shade);
        img.data[dst + 1] = Math.min(255, atlas.data[src + 1] * shade);
        img.data[dst + 2] = Math.min(255, atlas.data[src + 2] * shade);
        img.data[dst + 3] = 255;
      }
    }
    const tmp = document.createElement('canvas');
    tmp.width = size;
    tmp.height = size;
    tmp.getContext('2d').putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(tmp, 0, 0, canvas.width, canvas.height);
    // A thin neon edge so the icon reads on the dark panel.
    ctx.strokeStyle = 'rgba(0,240,255,0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);
  }

  function update(game, atlas) {
    const clock = Math.max(0, Math.ceil(game.timeLeft));
    const clockText = `${Math.floor(clock / 60)}:${String(clock % 60).padStart(2, '0')}`;
    if (last.clock !== clockText) {
      els.clock.textContent = clockText;
      els.clock.classList.toggle('low', clock <= 60);
      last.clock = clockText;
    }
    const status = game.relays.statusList();
    status.forEach((s, i) => {
      const pip = relayPips[i];
      if (!pip) return;
      const online = s.state === 'online' || (i === 0 && s.state === 'online');
      const failing = s.state === 'failing';
      const linked = s.state === 'linked' || failing;
      if (last[`relay${i}`] !== s.state) {
        pip.classList.toggle('online', online && !failing);
        pip.classList.toggle('linked', linked || (online && failing));
        last[`relay${i}`] = s.state;
      }
    });

    const surge = game.drift.status();
    if (surge.kind === 'none') {
      if (last.surge !== 'none') { els.surgeWarn.style.display = 'none'; last.surge = 'none'; }
    } else {
      const text = surge.kind === 'active' ? `DRIFT SURGE — ${Math.ceil(surge.seconds)}s` : `${surge.text} — ${Math.ceil(surge.seconds)}s`;
      if (last.surgeText !== text) { els.surgeWarn.textContent = text; els.surgeWarn.style.display = 'block'; last.surgeText = text; last.surge = surge.kind; }
    }

    const score = Math.round(game.score.state.points);
    if (last.score !== score) { els.score.textContent = String(score); last.score = score; }
    const mult = game.score.multiplier(game);
    const comboWidth = `${Math.round(game.score.comboFraction(game) * 100)}%`;
    if (last.combo !== comboWidth) { els.comboFill.style.width = comboWidth; last.combo = comboWidth; }
    const comboTxt = mul(game.score.state.combo) ? `COMBO x${mult}` : 'NO COMBO';
    if (last.comboTxt !== comboTxt) { els.comboTxt.textContent = comboTxt; last.comboTxt = comboTxt; }
    const bestText = game.bestScore > 0 ? `BEST ${game.bestScore}` : 'BEST —';
    if (last.best !== bestText) { els.bestTxt.textContent = bestText; last.best = bestText; }

    const vaults = game.vaults.state;
    const anyLeft = game.world.vaults.some((v) => !v.collected);
    els.signal.style.display = anyLeft && game.mode === 'play' ? 'block' : 'none';
    if (anyLeft) {
      els.bars.forEach((bar, i) => bar.classList.toggle('on', i < vaults.bars));
      els.bars.forEach((bar, i) => { bar.style.height = `${6 + i * 4}px`; });
      let hint = '';
      if (vaults.bars >= 5) {
        hint = game.vaults.state.nearest?.sealed ? 'SEAL: mine the glowing conduits' : 'MINE THE CACHE CRYSTAL';
      } else {
        hint = `SIGNAL ${vaults.bars}/5 — follow the glow`;
      }
      if (last.hint !== hint) { els.signalTxt.textContent = hint; last.hint = hint; }
    }

    if (last.next !== game.nextUnlockText) { els.nextUnlock.textContent = game.nextUnlockText; last.next = game.nextUnlockText; }

    game.hotbar.forEach((slot, i) => {
      const ui = slots[i];
      const label = slot.item ? game.items[slot.item].name : 'EMPTY';
      if (ui.lastItem !== slot.item) {
        ui.name.textContent = label.toUpperCase().slice(0, 12);
        if (slot.item) {
          const block = game.items[slot.item].block;
          const def = game.blocks[block];
          const layer = game.layerOf(def.tex[1]);
          drawBlockIcon(ui.canvas, layer, atlas);
        } else {
          ui.canvas.getContext('2d').clearRect(0, 0, 32, 32);
        }
        ui.lastItem = slot.item;
      }
      const count = String(slot.count);
      if (ui.lastCount !== count) { ui.count.textContent = count; ui.lastCount = count; }
      ui.div.classList.toggle('sel', i === game.selected);
    });

    const prompt = game.promptText();
    if (last.prompt !== prompt) {
      els.prompt.style.display = prompt ? 'block' : 'none';
      els.prompt.textContent = prompt;
      last.prompt = prompt;
    }
    els.cross.classList.toggle('hot', Boolean(game.player.target));

    if (bannerTimer > 0) {
      bannerTimer -= game.frameDt ?? 0.016;
      if (bannerTimer <= 0) els.banner.style.display = 'none';
    }
    if (game.flashAmount > 0) {
      els.flash.style.opacity = String(game.flashAmount);
    } else if (last.flash !== 0) {
      els.flash.style.opacity = '0';
    }
    last.flash = game.flashAmount;
  }

  function mul(n) {
    return n > 0;
  }

  function setMode(mode) {
    const playing = mode === 'play' || mode === 'pause';
    document.getElementById('hud').style.display = playing ? 'block' : 'none';
    els.title.classList.toggle('show', mode === 'title');
    els.pause.classList.toggle('show', mode === 'pause');
    els.win.classList.toggle('show', mode === 'win');
    els.lose.classList.toggle('show', mode === 'lose');
  }

  function toast(text, sub = '') {
    const div = document.createElement('div');
    div.className = 'toast';
    div.innerHTML = sub ? `${text}<span class="sub">${sub}</span>` : text;
    els.toasts.appendChild(div);
    while (els.toasts.children.length > 4) els.toasts.removeChild(els.toasts.firstChild);
    setTimeout(() => { div.style.opacity = '0'; div.style.transition = 'opacity .4s'; }, 3200);
    setTimeout(() => div.remove(), 3700);
  }

  function banner(big, small, seconds = 2.6) {
    els.bannerBig.textContent = big;
    els.bannerSmall.textContent = small;
    els.banner.style.display = 'block';
    bannerTimer = seconds;
  }

  function showWin(breakdown, total, best) {
    els.winBreak.innerHTML = breakdown.map(([k, v]) => `${k}<span>${v}</span>`).join('<br>')
      + `<br><br>TOTAL<span>${total}</span><br>SESSION BEST<span>${best}</span>`;
  }

  function showLose(info, total, best) {
    els.loseBreak.innerHTML = info.map(([k, v]) => `${k}<span>${v}</span>`).join('<br>')
      + `<br><br>SCORE<span>${total}</span><br>SESSION BEST<span>${best}</span>`;
  }

  function muteLabel(muted) {
    els.mute.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
  }

  return { update, setMode, toast, banner, showWin, showLose, muteLabel, els };
}
