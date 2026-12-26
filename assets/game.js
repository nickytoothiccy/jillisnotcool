(() => {
  'use strict';
  const canvas = document.querySelector('#game');
  const c = canvas.getContext('2d');
  const button = document.querySelector('#mute');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const css = getComputedStyle(document.documentElement);
  const display = css.getPropertyValue('--display');
  const mono = css.getPropertyValue('--mono');
  const ink = '#f2efe9', accent = '#ff4d00', black = '#0a0a0b';
  const FLAP_IMPULSE = -295, GRAVITY = 930, SPEED = 150, SPACING = 300;
  const flavors = [
    'Blue Razz Cotton Candy', 'Mango Dragonfruit Iced', 'Strawberry Kiwi Birthday Cake',
    'Cucumber Mint (Hydrogenated)', 'Peach Rings', 'Cinnamon Toast Crunch Milk',
    'Watermelon Jolly Rancher But Make It Juul', 'Unsweetened Oat Milk (Mom Flavor)'
  ];
  const colors = ['#ba84ff', '#ffb531', '#66dbff', '#ff77a6', '#54e9b3'];
  const random = Math.random;
  function read(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, value); } catch { /* Private browsing */ }
  }

  // Audio is initialized only by a gesture.
  let audio, noise, master;
  let muted = read('jinc-muted') === 'true';
  function unlock() {
    if (muted || !window.AudioContext) return;
    if (!audio) {
      audio = new AudioContext();
      master = audio.createGain();
      master.connect(audio.destination);
      noise = audio.createBuffer(1, Math.ceil(audio.sampleRate * .1), audio.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = random() * 2 - 1;
    }
    if (audio.state === 'suspended' && navigator.userActivation?.isActive) audio.resume();
  }
  function sound(type, hz, duration, delay = 0) {
    if (!audio || muted) return;
    const t = audio.currentTime + delay;
    const gain = audio.createGain();
    const source = type === 'noise' ? audio.createBufferSource() : audio.createOscillator();
    if (type === 'noise') source.buffer = noise;
    else {
      source.type = type;
      source.frequency.value = hz;
    }
    if (type === 'sine') source.connect(gain);
    else {
      const filter = audio.createBiquadFilter();
      filter.type = type === 'noise' ? 'bandpass' : 'lowpass';
      filter.frequency.value = type === 'noise' ? 900 : 550;
      source.connect(filter).connect(gain);
    }
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(type === 'noise' ? .2 : .11, t + .007);
    gain.gain.exponentialRampToValueAtTime(.0001, t + duration);
    gain.connect(master);
    source.start(t);
    source.stop(t + duration);
  }

  // World units scale together on short screens.
  let w, h, floor, gap, x, y, vy = 0, sky, mist, titleFont, smallFont, hudFont;
  let state = 'ready', score = 0, best = Number(read('jinc-best')) || 0;
  let flavor, scoreText, result, elapsed = 0, drift = 0, shake = 0, flash = false;
  const pairs = [];
  const particles = Array.from({length: 64}, () => ({life: 0, x: 0, y: 0, r: 0, vx: 0, vy: 0}));
  let cursor = 0;
  function chooseFlavor() {
    flavor = 'NOW VAPING: ' + flavors[Math.floor(random() * flavors.length)];
  }
  function resize() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const scale = Math.min(1, width / 360, height / 590);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    c.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    const oldX = x, oldFloor = floor;
    w = width / scale;
    h = height / scale;
    floor = h - Math.max(60 / scale, h * .09);
    gap = Math.min(175, floor * .34);
    x = Math.min(w * .26, 340);
    y = oldFloor ? y * floor / oldFloor : floor * .55;
    for (const pair of pairs) {
      pair.x += x - oldX;
      pair.y *= floor / oldFloor;
    }
    while (pairs.length < Math.ceil(w / SPACING) + 3) {
      const last = pairs[pairs.length - 1];
      const pair = {x: 0, y: 0, color: '', passed: false};
      place(pair, last);
      pairs.push(pair);
    }
    sky = c.createLinearGradient(0, 0, 0, floor);
    sky.addColorStop(0, '#180f38');
    sky.addColorStop(.42, '#673584');
    sky.addColorStop(.76, '#dc5965');
    sky.addColorStop(1, '#ff872d');
    mist = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    mist.addColorStop(0, '#fceaff35');
    mist.addColorStop(.74, '#ffd8fe20');
    mist.addColorStop(1, '#ffeaff00');
    titleFont = '900 ' + Math.min(w * .166, floor * .14, 126) + 'px ' + display;
    smallFont = 'bold ' + Math.min(17, w / 24) + 'px ' + mono;
    hudFont = '900 58px ' + display;
  }
  function place(pair, last) {
    pair.x = last ? last.x + SPACING : x + Math.min(410, w * .8);
    const center = last ? last.y : floor * .5;
    const low = Math.max(gap / 2 + 65, center - 135);
    const high = Math.min(floor - gap / 2 - 65, center + 135);
    pair.y = low + random() * (high - low);
    pair.color = colors[Math.floor(random() * colors.length)];
    pair.passed = false;
  }
  function start() {
    if (state === 'dead') chooseFlavor();
    state = 'playing';
    score = shake = 0;
    flash = false;
    scoreText = '0';
    y = floor * .55;
    for (let i = 0; i < pairs.length; i++) place(pairs[i], pairs[i - 1]);
    for (const p of particles) p.life = 0;
  }
  function die() {
    state = 'dead';
    result = 'PUFFS: ' + score + '   BEST: ' + best;
    flash = true;
    shake = .19;
    sound('sawtooth', 140, .25);
  }
  function flap() {
    if (navigator.userActivation?.isActive) unlock();
    if (state !== 'playing') start();
    vy = FLAP_IMPULSE;
    for (let i = 0; i < 5; i++) {
      const p = particles[cursor++ % particles.length];
      p.x = x - 29;
      p.y = y + 13;
      p.r = 9 + random() * 11;
      p.vx = -45 - random() * 90;
      p.vy = 20 + random() * 60;
      p.life = .6;
    }
    sound('noise', 0, .09);
  }
  function update(dt) {
    elapsed += dt;
    if (!motion.matches) drift += dt;
    shake = Math.max(0, shake - dt);
    if (state !== 'playing') return;
    y += vy * dt + .5 * GRAVITY * dt * dt;
    vy += GRAVITY * dt;
    if (y < 8 || y > floor - 8) return die();
    for (let i = 0; i < pairs.length; i++) {
      const b = pairs[i];
      b.x -= SPEED * dt;
      if (Math.abs(b.x - x) < 54 && Math.abs(b.y - y) + 8 > gap / 2) return die();
      if (!b.passed && b.x + 36 < x - 24) {
        b.passed = true;
        scoreText = String(++score);
        if (score > best) write('jinc-best', best = score);
        sound('sine', 660, .075);
        sound('sine', 880, .08, .055);
      }
      if (b.x < -40) {
        const last = pairs[pairs.length - 1];
        pairs.copyWithin(0, 1);
        place(b, last);
        pairs[pairs.length - 1] = b;
        i--;
      }
    }
  }

  // Drawing primitives and scenery
  function box(left, top, width, height, radius, color) {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(left, top, width, height, radius);
    c.fill();
  }
  function dot(cx, cy, radius, color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(cx, cy, radius, 0, Math.PI * 2);
    c.fill();
  }
  function label(value, top, font, color, max = w * .91) {
    c.font = font;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = color;
    c.fillText(value, w / 2, top, max);
  }
  function background() {
    c.fillStyle = sky;
    c.fillRect(-10, -10, w + 20, h + 20);
    for (let i = 1; i < w / 8; i++) {
      const sx = (i * 137.59 % 101) * w / 101;
      const sy = (i * i * 17 % 113) * floor / 190;
      c.fillStyle = '#ffefff88';
      c.fillRect(sx, sy, 2, 2);
      if (i % 8 === 0) {
        c.fillRect(sx - 3, sy, 8, 1);
        c.fillRect(sx, sy - 3, 1, 8);
      }
    }
    const sun = Math.min(w * .16, floor * .17);
    c.save();
    c.translate(w * .76, floor * .86);
    dot(0, 0, sun, '#ffb968');
    c.clip();
    for (let i = 0; i < 8; i++) {
      c.fillStyle = '#f07359';
      c.fillRect(-sun, sun * (i * .14 - .1), sun * 2, 2 + i);
    }
    c.restore();
    for (let i = 0; i < 3; i++) {
      c.save();
      c.translate(w * (1.4 - ((i * .68 + drift * (.007 + i * .003)) % 1.8)), floor * (.22 + i * .23));
      c.scale(Math.max(115, w * .19), floor * .12);
      c.fillStyle = mist;
      for (let j = 0; j < 4; j++) {
        c.fillRect(-1, -1, 2, 2);
        c.translate(.48, j % 2 ? .29 : -.22);
      }
      c.restore();
    }
    for (let layer = 0; layer < 2; layer++) {
      const offset = drift * (5 + layer * 6);
      for (let i = Math.floor(offset / 42) - 1; i * 42 < w + offset + 10; i++) {
        const left = i * 42 - offset;
        const top = floor * (.91 + layer * .05 - .12 * Math.abs(Math.sin(i * 73 + layer * 15)));
        c.fillStyle = layer ? '#231733' : '#512346';
        c.fillRect(left, top, 43, floor - top);
        c.fillRect(left + 8, top - 8, 22, 9);
        if (i % 4 === 0) c.fillRect(left + 14, top - 30, 2, 30);
        c.fillStyle = '#ffab7255';
        for (let j = 0; j < 6; j++) {
          if ((i + j) % 3) c.fillRect(left + 7 + j % 3 * 11, top + 9 + (j % 2) * 13, 5, 6);
        }
      }
    }
  }
  function ground() {
    c.fillStyle = black;
    c.fillRect(-10, floor, w + 20, h - floor + 10);
    c.fillStyle = accent;
    c.fillRect(-10, floor, w + 20, 4);
    for (let i = -120 - drift * 17 % 110; i < w + 10; i += 110) {
      box(i, floor, 12, 18, 6, accent);
      box(i + 17, floor, 7, 10, 4, accent);
      box(i + 72, floor, 9, 13, 5, accent);
    }
  }
  function bottle(b, direction) {
    c.save();
    c.translate(b.x, b.y + direction * gap / 2);
    c.scale(1, direction);
    box(-24, 0, 48, 32, 6, '#1c122c');
    box(-21, 3, 42, 19, 4, '#44304c');
    for (let i = -17; i <= 17; i += 6) box(i, 5, 2, 14, 1, '#ffffff42');
    box(-22, 23, 44, 5, 2, b.color);
    box(-37, 28, 74, h, 21, '#22132e');
    box(-34, 31, 68, h, 18, b.color);
    box(20, 38, 12, h, 6, '#28084933');
    box(-29, 42, 7, h, 4, '#ffffff57');
    box(-34, 64, 68, 75, 3, '#241632cc');
    box(-34, 68, 68, 2, 1, b.color);
    dot(0, 99, 14, b.color);
    c.fillStyle = ink;
    c.beginPath();
    c.moveTo(0, 89);
    c.bezierCurveTo(-21, 114, 21, 114, 0, 89);
    c.fill();
    box(-18, 121, 36, 3, 1, '#ffffff88');
    box(-11, 127, 22, 2, 1, '#ffffff55');
    c.restore();
  }
  function pen(cx, cy, angle, size) {
    c.save();
    c.translate(cx, cy);
    c.rotate(angle);
    c.scale(size, size);
    box(-33, -6, 20, 12, 5, black);
    box(-30, -4, 12, 3, 1, '#665674');
    box(-22, -10, 54, 20, 7, black);
    box(-20, -8, 49, 16, 5, ink);
    box(-19, 3, 47, 4, 2, '#c6b6cc');
    box(-20, -8, 11, 16, 4, '#a380ed');
    box(-18, -6, 7, 4, 2, '#e1dcff');
    box(-10, -9, 3, 18, 1, black);
    box(-3, -4, 15, 8, 4, black);
    box(0, -2, 8, 4, 2, accent);
    c.shadowColor = accent;
    c.shadowBlur = 12;
    dot(23, 0, 3.5, accent);
    dot(23, 0, 1.5, '#ffef99');
    c.restore();
  }
  function vapor(dt) {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (p.life <= 0) continue;
      p.x += dt * p.vx;
      p.y += dt * p.vy;
      c.globalAlpha = p.life * .45;
      dot(p.x, p.y, p.r * p.life / .6, '#def6ff');
      p.life -= dt;
    }
    c.globalAlpha = 1;
  }
  function overlay() {
    const ready = state === 'ready';
    const center = w / 2;
    if (ready) {
      label('JILL IS', floor * .195, titleFont, ink);
      label('NOT COOL*', floor * .195 + Math.min(w * .166, floor * .14, 126), titleFont, ink);
      pen(center, floor * .585 + (motion.matches ? 0 : 6 * Math.sin(elapsed * 3)), -.19, 2);
    } else {
      c.fillStyle = '#100820bf';
      c.fillRect(-10, -10, w + 20, floor + 10);
      label('DRY HIT!', floor * .33, titleFont, accent);
      label(result, floor * .55, smallFont, ink);
    }
    const width = Math.min(w * .94, 620);
    box(center - width / 2, floor * .458 - 17, width, 34, 8, '#1c102dbb');
    label(flavor, floor * .458, smallFont, ink, width - 18);
    const size = Math.min(272, w * .78);
    const top = floor * .735;
    box(center - size / 2, top - 24, size, 54, 27, black);
    box(center - size / 2, top - 28, size, 52, 26, accent);
    if (!motion.matches) c.globalAlpha = .78 + .22 * Math.cos(elapsed * 5);
    label(ready ? 'TAP / SPACE TO RIP' : 'TAP TO RE-DRIP', top - 1, smallFont, black, size - 24);
    c.globalAlpha = 1;
  }
  let previous;
  function frame(now) {
    const dt = Math.min(.04, (now - (previous ?? now)) / 1000);
    previous = now;
    update(dt);
    c.save();
    if (!motion.matches && shake > 0) c.translate(Math.sin(now) * shake * 30, Math.cos(now * .7) * shake * 30);
    background();
    if (state !== 'ready') {
      for (let i = 0; i < pairs.length; i++) {
        if (pairs[i].x > w + 40) break;
        bottle(pairs[i], 1);
        bottle(pairs[i], -1);
      }
      vapor(dt);
      pen(x, y, Math.max(-.436, Math.min(.436, vy / 650)), 1);
    }
    ground();
    if (state === 'playing') {
      c.shadowColor = black;
      c.shadowBlur = 7;
      label(scoreText, 41, hudFont, ink);
      label('PUFFS', 81, smallFont, ink);
    } else overlay();
    c.restore();
    if (flash) {
      c.fillStyle = '#ff4d0099';
      c.fillRect(0, 0, w, h);
      flash = false;
    }
    requestAnimationFrame(frame);
  }

  // Input and public test interface
  function syncMute() {
    button.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
    button.setAttribute('aria-pressed', String(!muted));
    if (master) master.gain.value = muted ? 0 : 1;
  }
  button.addEventListener('click', () => {
    muted = !muted;
    write('jinc-muted', muted);
    unlock();
    syncMute();
  });
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    flap();
  });
  window.addEventListener('keydown', event => {
    if (event.code !== 'Space' && event.code !== 'ArrowUp') return;
    event.preventDefault();
    if (!event.repeat) flap();
  });
  window.addEventListener('resize', resize);
  window.__game = Object.assign(() => ({state, score, best, muted}), {flap});
  chooseFlavor();
  syncMute();
  resize();
  requestAnimationFrame(frame);
})();
