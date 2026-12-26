(function () {
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const ease = 'cubic-bezier(.2,.8,.2,1)';
function shuffle(a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

/* ---------- 01 Button press ---------- */
function r01(s) {
  s.innerHTML = '<button class="btn">Press me</button>';
  const b = $('button', s);
  b.addEventListener('pointerdown', e => {
    const r = b.getBoundingClientRect();
    const k = document.createElement('span');
    k.className = 'ripple';
    k.style.left = (e.clientX - r.left) + 'px';
    k.style.top = (e.clientY - r.top) + 'px';
    b.appendChild(k);
    setTimeout(() => k.remove(), 650);
  });
}

/* ---------- 02 Tab indicator ---------- */
function r02(s) {
  s.innerHTML = '<div class="tabs"><span class="ind"></span><button class="on">Overview</button><button>Usage</button><button>Billing</button></div>';
  const tabs = $('.tabs', s), ind = $('.ind', s), btns = $$('button', tabs);
  const place = b => { ind.style.width = b.offsetWidth + 'px'; ind.style.transform = `translateX(${b.offsetLeft}px)`; };
  btns.forEach(b => b.addEventListener('click', () => { btns.forEach(x => x.classList.toggle('on', x === b)); place(b); }));
  place(btns[0]);
}

/* ---------- 03 Number counter ---------- */
function r03(s) {
  s.innerHTML = '<div class="col"><div class="big">0</div><button class="btn">Count up</button></div>';
  const big = $('.big', s), btn = $('button', s);
  const run = () => {
    const t0 = performance.now();
    const step = now => {
      const p = Math.min((now - t0) / 1200, 1);
      big.textContent = Math.round(1284 * (1 - Math.pow(1 - p, 3))).toLocaleString();
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  btn.addEventListener('click', run);
  run();
}

/* ---------- 04 Expanding cards ---------- */
function r04(s) {
  s.innerHTML = '<div class="ecs">' + ['Starter', 'Pro', 'Business', 'Enterprise'].map((t, i) => `<div class="ec${i === 0 ? ' on' : ''}">${t}</div>`).join('') + '</div>';
  const cards = $$('.ec', s);
  cards.forEach(c => c.addEventListener('click', () => cards.forEach(x => x.classList.toggle('on', x === c))));
}

/* ---------- 05 Magnetic buttons ---------- */
function r05(s) {
  s.innerHTML = '<div class="mz"><button class="btn">Hover me</button></div>';
  const z = $('.mz', s), b = $('button', s);
  z.addEventListener('pointermove', e => {
    const r = b.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) * .3;
    const dy = (e.clientY - (r.top + r.height / 2)) * .3;
    b.style.transition = 'transform .15s ease-out';
    b.style.transform = `translate(${dx}px,${dy}px)`;
  });
  z.addEventListener('pointerleave', () => {
    b.style.transition = `transform .5s ${ease}`;
    b.style.transform = '';
  });
}

/* ---------- 06 Mouse spotlight ---------- */
function r06(s) {
  s.innerHTML = '<div class="spot">Move your pointer across this panel</div>';
  const p = $('.spot', s);
  p.addEventListener('pointermove', e => {
    const r = p.getBoundingClientRect();
    p.style.setProperty('--x', (e.clientX - r.left) + 'px');
    p.style.setProperty('--y', (e.clientY - r.top) + 'px');
  });
}

/* ---------- 07 Icon morphing ---------- */
function r07(s) {
  s.innerHTML = '<button class="mi" aria-label="Toggle menu"><span></span><span></span><span></span></button>';
  const b = $('.mi', s);
  b.addEventListener('click', () => b.classList.toggle('on'));
}

/* ---------- 08 Expanding buttons ---------- */
function r08(s) {
  s.innerHTML = '<div class="row"><button class="xb">+<span class="lbl">New project</span></button><button class="xb">↓<span class="lbl">Export</span></button></div>';
  $$('.xb', s).forEach(b => b.addEventListener('click', () => b.classList.toggle('on')));
}

/* ---------- 09 Slide direction ---------- */
function r09(s) {
  s.innerHTML = '<div class="col"><div class="sl">' + [1, 2, 3, 4].map(n => `<div class="pn">Step ${n}</div>`).join('') + '</div><div class="row"><button class="btn ghost" data-d="-1">← Prev</button><button class="btn" data-d="1">Next →</button></div></div>';
  const pn = $$('.pn', s);
  pn.forEach((p, i) => { p.style.transform = i === 0 ? 'translateX(0)' : 'translateX(100%)'; });
  let idx = 0;
  const show = (n, d) => {
    const cur = pn[idx], nxt = pn[n];
    nxt.style.transition = 'none';
    nxt.style.transform = `translateX(${d * 100}%)`;
    void nxt.offsetWidth;            // commit the start position
    nxt.style.transition = '';
    nxt.style.transform = 'translateX(0)';
    cur.style.transform = `translateX(${-d * 100}%)`;
    idx = n;
  };
  $$('[data-d]', s).forEach(b => b.addEventListener('click', () => {
    const d = +b.dataset.d;
    show((idx + d + pn.length) % pn.length, d);
  }));
}

/* ---------- 10 Animated sorting ---------- */
function r10(s) {
  s.innerHTML = '<div class="col"><div class="bars"></div><div class="row"><button class="btn ghost sm" data-a="shuffle">Shuffle</button><button class="btn sm" data-a="sort">Sort</button></div></div>';
  const box = $('.bars', s);
  const bars = [34, 78, 12, 56, 91, 23, 67, 45].map(v => {
    const b = document.createElement('div');
    b.className = 'bar';
    b.dataset.v = v;
    b.style.height = (v * 1.1) + 'px';
    box.appendChild(b);
    return b;
  });
  let order = bars.slice();
  const place = () => order.forEach((b, k) => { b.style.left = `calc(${k * 12.5}% + 4px)`; });
  place();
  $('[data-a=shuffle]', s).addEventListener('click', () => { order = shuffle(order); place(); });
  $('[data-a=sort]', s).addEventListener('click', () => { order = order.slice().sort((a, b) => a.dataset.v - b.dataset.v); place(); });
}

/* ---------- 11 Drag and drop ---------- */
function r11(s) {
  s.innerHTML = '<div class="dl"></div>';
  const dl = $('.dl', s), H = 48;
  const labels = ['Design', 'Build', 'Review', 'Test', 'Ship'];
  const order = labels.map((t, i) => {
    const d = document.createElement('div');
    d.className = 'di';
    d.innerHTML = '<span class="gr">⋮⋮</span>' + t;
    d.style.top = (i * H) + 'px';
    dl.appendChild(d);
    return d;
  });
  const layout = skip => order.forEach((d, i) => { if (d !== skip) d.style.top = (i * H) + 'px'; });
  let drag = null, sy = 0, st = 0;
  dl.addEventListener('pointerdown', e => {
    const d = e.target.closest('.di');
    if (!d) return;
    drag = d;
    sy = e.clientY;
    st = order.indexOf(d) * H;
    d.classList.add('lift');
    d.setPointerCapture(e.pointerId);
  });
  dl.addEventListener('pointermove', e => {
    if (!drag) return;
    const top = st + (e.clientY - sy);
    drag.style.top = top + 'px';
    const idx = Math.max(0, Math.min(order.length - 1, Math.round(top / H)));
    const cur = order.indexOf(drag);
    if (idx !== cur) {
      order.splice(cur, 1);
      order.splice(idx, 0, drag);
      layout(drag);
    }
  });
  const end = () => {
    if (!drag) return;
    drag.classList.remove('lift');
    drag = null;
    layout(null);
  };
  dl.addEventListener('pointerup', end);
  dl.addEventListener('pointercancel', end);
}

/* ---------- 12 Interruptible animations ---------- */
function r12(s) {
  s.innerHTML = '<div class="col"><div class="track"><div class="sq"></div></div><button class="btn">Move</button></div>';
  const tr = $('.track', s), sq = $('.sq', s), btn = $('button', s);
  let x = 0, target = 0, raf = 0;
  const tick = () => {
    x += (target - x) * .1;             // ease toward the current target from wherever we are
    if (Math.abs(target - x) < .5) { x = target; raf = 0; } else { raf = requestAnimationFrame(tick); }
    sq.style.transform = `translateX(${x}px)`;
  };
  btn.addEventListener('click', () => {
    const max = tr.clientWidth - 44;
    target = target === 0 ? max : 0;   // retarget mid-flight without restarting
    if (!raf) raf = requestAnimationFrame(tick);
  });
}

/* ---------- 13 Animated undo ---------- */
function r13(s) {
  s.innerHTML = '<div class="col"><div class="rows"></div><div class="toast"><span class="tt"></span><button class="btn sm">Undo</button></div></div>';
  const rows = $('.rows', s), toast = $('.toast', s), tt = $('.tt', s), undo = $('.toast button', s);
  let last = null;
  ['Invoice #1042', 'Invoice #1043', 'Invoice #1044'].forEach(n => {
    const r = document.createElement('div');
    r.className = 'rw';
    r.innerHTML = `<span>${n}</span><button class="btn ghost sm">Delete</button>`;
    rows.appendChild(r);
    $('button', r).addEventListener('click', () => {
      r.classList.add('gone');
      last = r;
      tt.textContent = n + ' deleted';
      toast.classList.add('show');
    });
  });
  undo.addEventListener('click', () => {
    if (last) { last.classList.remove('gone'); last = null; }
    toast.classList.remove('show');
  });
}

/* ================= PRINCIPLES ================= */

/* Exaggeration */
function p01(s) {
  s.innerHTML = '<div class="row"><button class="btn ghost" data-k="s">Subtle</button><button class="btn" data-k="e">Exaggerated</button></div>';
  $$('[data-k]', s).forEach(b => b.addEventListener('click', () => {
    if (b.dataset.k === 's') {
      b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.03)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
    } else {
      b.animate([
        { transform: 'scale(1) rotate(0deg)' },
        { transform: 'scale(1.35) rotate(-6deg)' },
        { transform: 'scale(.9) rotate(4deg)' },
        { transform: 'scale(1.05) rotate(-1deg)' },
        { transform: 'scale(1)' }
      ], { duration: 700, easing: 'ease-out' });
    }
  }));
}

/* Origin awareness */
function p02(s) {
  s.style.minHeight = '200px';
  s.innerHTML = '<div class="row" style="gap:28px;align-items:flex-start"><div class="og"><button class="btn sm">From trigger</button><div class="menu" style="transform-origin:top left">Profile<br>Settings<br>Sign out</div></div><div class="og"><button class="btn sm ghost">From centre</button><div class="menu" style="transform-origin:50% 50%">Profile<br>Settings<br>Sign out</div></div></div>';
  const bs = $$('.og > button', s), ms = $$('.menu', s);
  bs.forEach((b, i) => b.addEventListener('click', () => ms[i].classList.toggle('on')));
}

/* Staggering */
function p03(s) {
  s.innerHTML = '<div class="col"><div class="stg">' + ['Design', 'Build', 'Review', 'Test', 'Ship', 'Launch'].map(t => `<div class="si">${t}</div>`).join('') + '</div><button class="btn ghost sm">Replay</button></div>';
  const its = $$('.si', s);
  const play = () => its.forEach((el, i) => el.animate(
    [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }],
    { duration: 400, delay: i * 90, easing: ease, fill: 'both' }
  ));
  $('button', s).addEventListener('click', play);
  play();
}

/* Squash and stretch */
function p04(s) {
  s.style.minHeight = '170px';
  s.innerHTML = '<div class="floor"><div class="ball"></div></div>';
  $('.ball', s).animate([
    { transform: 'translateY(-100px) scale(.9,1.12)', easing: 'ease-in' },
    { transform: 'translateY(0) scale(1.25,.75)', easing: 'ease-out' },
    { transform: 'translateY(-100px) scale(.9,1.12)' }
  ], { duration: 1400, iterations: Infinity });
}

/* Rubber banding */
function p05(s) {
  s.innerHTML = '<div class="rbt"><div class="rbe">← Drag →</div></div>';
  const t = $('.rbt', s), e = $('.rbe', s), MAX = 40;
  let sx = 0, x = 0, dragging = false;
  t.addEventListener('pointerdown', ev => { dragging = true; sx = ev.clientX; t.setPointerCapture(ev.pointerId); });
  t.addEventListener('pointermove', ev => {
    if (!dragging) return;
    const raw = ev.clientX - sx;
    const over = Math.abs(raw) - MAX;
    x = over <= 0 ? raw : Math.sign(raw) * (MAX + over * .35);   // resistance past the edge
    e.style.transform = `translateX(${x}px)`;
  });
  const up = () => {
    if (!dragging) return;
    dragging = false;
    e.animate([{ transform: `translateX(${x}px)` }, { transform: 'translateX(0px)' }], { duration: 650, easing: 'cubic-bezier(.34,1.56,.64,1)' });
    e.style.transform = 'translateX(0px)';
    x = 0;
  };
  t.addEventListener('pointerup', up);
  t.addEventListener('pointercancel', up);
}

/* Doherty threshold */
function p06(s) {
  s.innerHTML = '<div class="col"><div class="row"><button class="btn" data-ms="200">Fast (200 ms)</button><button class="btn ghost" data-ms="1200">Slow (1.2 s)</button></div><div class="status">Ready</div></div>';
  const st = $('.status', s);
  $$('[data-ms]', s).forEach(b => b.addEventListener('click', () => {
    const ms = +b.dataset.ms;
    st.textContent = 'Working…';
    setTimeout(() => { st.textContent = 'Saved in ' + (ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1) + ' s'); }, ms);
  }));
}

/* Anticipation */
function p07(s) {
  s.innerHTML = '<div class="antw"><button class="btn">Launch</button></div>';
  const b = $('button', s);
  b.addEventListener('click', () => {
    if (b.dataset.busy) return;
    b.dataset.busy = '1';
    const a = b.animate([
      { transform: 'translateX(0px)', easing: 'ease-in-out' },
      { transform: 'translateX(-14px)', offset: .25, easing: 'ease-in' },
      { transform: 'translateX(200px)' }
    ], { duration: 700, fill: 'forwards' });
    a.onfinish = () => {
      a.cancel();
      b.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
      delete b.dataset.busy;
    };
  });
}

/* Fitts's law */
function p08(s) {
  s.innerHTML = '<div class="col" style="width:100%">' + [['Small target', 20], ['Large target', 70]].map(([name, w]) =>
    `<div class="fl">${name} (${w} px)</div><div class="fr" data-w="${w}"><span class="pt"></span><span class="tg"></span></div>`
  ).join('') + '</div>';
  const D = 200;
  $$('.fr', s).forEach(row => {
    const w = +row.dataset.w;
    const tg = $('.tg', row), pt = $('.pt', row);
    tg.style.width = w + 'px';
    tg.style.height = w + 'px';
    tg.style.marginTop = (-w / 2) + 'px';
    tg.style.left = (D - w / 2) + 'px';
    const id = Math.log2(D / w + 1);
    const label = row.previousElementSibling;
    label.textContent += ` · ID ${id.toFixed(2)} · model ≈ ${Math.round(200 + 150 * id)} ms`;
    row.addEventListener('click', () => {
      const mt = 200 + 150 * id;
      pt.getAnimations().forEach(a => a.cancel());
      pt.animate([{ transform: 'translateX(0px)' }, { transform: `translateX(${D}px)` }], { duration: mt, easing: 'ease-in-out', fill: 'forwards' });
    });
  });
}

/* Slow in, slow out */
function p09(s) {
  s.innerHTML = '<div class="col" style="width:100%"><div class="lb">linear</div><div class="tr2"><i class="sq2"></i></div><div class="lb">ease-in-out</div><div class="tr2"><i class="sq2"></i></div><button class="btn sm">Play</button></div>';
  const [a, b] = $$('.sq2', s);
  const play = () => {
    [a, b].forEach(el => el.getAnimations().forEach(x => x.cancel()));
    a.animate([{ left: '0px' }, { left: 'calc(100% - 24px)' }], { duration: 1600, easing: 'linear', fill: 'forwards' });
    b.animate([{ left: '0px' }, { left: 'calc(100% - 24px)' }], { duration: 1600, easing: 'ease-in-out', fill: 'forwards' });
  };
  $('button', s).addEventListener('click', play);
  play();
}

/* Hick's law */
function p10(s) {
  s.innerHTML = '<div class="col" style="width:100%"><input type="range" min="2" max="12" value="4" style="width:100%"><div class="hk"></div><div class="pm"></div></div>';
  const inp = $('input', s), hk = $('.hk', s), out = $('.pm', s);
  const draw = () => {
    const n = +inp.value;
    hk.innerHTML = '';
    for (let i = 1; i <= n; i++) {
      const b = document.createElement('button');
      b.className = 'btn ghost sm';
      b.textContent = 'Option ' + i;
      hk.appendChild(b);
      b.animate([{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: i * 50, fill: 'both' });
    }
    out.textContent = `${n} choices → model decision time ≈ ${Math.round(150 * Math.log2(n + 1))} ms`;
  };
  inp.addEventListener('input', draw);
  draw();
}

/* Follow-through */
function p11Arc(s) { return s; }
function p12Follow(s) {
  s.innerHTML = '<div class="col" style="width:100%"><div class="ft"><div class="fb2"></div><div class="fb"></div></div><button class="btn sm">Move</button></div>';
  const main = $('.fb', s), tail = $('.fb2', s), btn = $('button', s);
  let right = false;
  const fwd = [{ transform: 'translateX(0px)' }, { transform: 'translateX(185px)', offset: .7 }, { transform: 'translateX(160px)' }];
  const back = [{ transform: 'translateX(160px)' }, { transform: 'translateX(-10px)', offset: .7 }, { transform: 'translateX(0px)' }];
  btn.addEventListener('click', () => {
    const keys = right ? back : fwd;
    [main, tail].forEach(el => el.getAnimations().forEach(a => a.cancel()));
    main.animate(keys, { duration: 900, easing: 'ease-in-out', fill: 'forwards' });
    tail.animate(keys, { duration: 900, delay: 110, easing: 'ease-in-out', fill: 'forwards' });
    right = !right;
  });
}

/* Arcs */
function p13(s) {
  s.innerHTML = '<div class="col" style="width:100%"><div class="lb">straight</div><div class="tr2 tk"><i class="ball2"></i></div><div class="lb">arc</div><div class="tr2 tk"><i class="ball2"></i></div><button class="btn sm">Throw</button></div>';
  const [straightTrack, arcTrack] = $$('.tk', s);
  const N = 12, APEX = 56;
  const play = () => {
    [straightTrack, arcTrack].forEach(t => $('.ball2', t).getAnimations().forEach(a => a.cancel()));
    const w = straightTrack.clientWidth - 24;
    const straight = [], arc = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = w * t;
      straight.push({ transform: `translate(${x}px,0px)`, offset: t, easing: 'linear' });
      // quadratic curve from (0,0) to (w,0) with the control point lifted, apex = APEX above the track
      arc.push({ transform: `translate(${x}px,${-4 * APEX * t * (1 - t)}px)`, offset: t, easing: 'linear' });
    }
    $('.ball2', straightTrack).animate(straight, { duration: 900, fill: 'forwards' });
    $('.ball2', arcTrack).animate(arc, { duration: 900, fill: 'forwards' });
  };
  $('button', s).addEventListener('click', play);
  play();
}

/* Von Restorff effect */
function p14(s) {
  s.innerHTML = '<div class="col" style="width:100%"><div class="vg"></div><button class="btn ghost sm">Reshuffle</button></div>';
  const g = $('.vg', s);
  const labels = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta'];
  let pulse = null;
  const build = () => {
    if (pulse) pulse.cancel();
    g.innerHTML = '';
    const odd = Math.floor(Math.random() * labels.length);
    labels.forEach((l, i) => {
      const c = document.createElement('div');
      c.className = 'vc' + (i === odd ? ' acc' : '');
      c.textContent = l;
      g.appendChild(c);
      if (i === odd) {
        pulse = c.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 1400, iterations: Infinity, easing: 'ease-in-out' });
      }
    });
  };
  $('button', s).addEventListener('click', build);
  build();
}

/* Timing */
function p15(s) {
  s.innerHTML = '<div class="col" style="width:100%"><div class="lb" id="tmlbl">600 ms</div><input type="range" min="100" max="1200" step="50" value="600" style="width:100%"><div class="tr2"><i class="sq2"></i></div><button class="btn sm">Play</button></div>';
  const inp = $('input', s), lbl = $('#tmlbl', s), sq = $('.sq2', s);
  inp.addEventListener('input', () => { lbl.textContent = inp.value + ' ms'; });
  $('button', s).addEventListener('click', () => {
    sq.getAnimations().forEach(a => a.cancel());
    sq.animate([{ left: '0px' }, { left: 'calc(100% - 24px)' }], { duration: +inp.value, easing: 'ease-in-out', fill: 'forwards' });
  });
}

/* Interruptible motion */
function p16(s) {
  s.innerHTML = '<div class="col" style="width:100%"><div class="ipanel">A panel that grows and shrinks. Press the button again while it is moving and it turns around from where it is.</div><button class="btn ghost sm">Toggle</button></div>';
  const pan = $('.ipanel', s);
  $('button', s).addEventListener('click', () => pan.classList.toggle('open'));
}

/* Secondary action */
function p17(s) {
  s.innerHTML = '<div class="col"><button class="btn sm sendb">Send update</button><div class="sec"><span class="bell">🔔</span><span class="badge">0</span></div></div>';
  const send = $('.sendb', s), bell = $('.bell', s), badge = $('.badge', s);
  let count = 0;
  send.addEventListener('click', () => {
    send.animate([{ transform: 'scale(1)' }, { transform: 'scale(.94)' }, { transform: 'scale(1)' }], { duration: 220 });
    bell.animate([
      { transform: 'rotate(0deg)' }, { transform: 'rotate(-18deg)' }, { transform: 'rotate(16deg)' },
      { transform: 'rotate(-10deg)' }, { transform: 'rotate(6deg)' }, { transform: 'rotate(0deg)' }
    ], { duration: 600, easing: 'ease-in-out' });
    count++;
    badge.textContent = count;
    badge.animate([{ transform: 'scale(.6)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 350 });
  });
}

/* Solid drawing */
function p18(s) {
  s.style.minHeight = '170px';
  s.innerHTML = '<div class="scene"><div class="cube"><div class="face f-front"></div><div class="face f-right"></div><div class="face f-back"></div><div class="face f-left"></div><div class="face f-top"></div></div></div>';
  $('.cube', s).animate([
    { transform: 'rotateX(-20deg) rotateY(0deg)' },
    { transform: 'rotateX(-20deg) rotateY(360deg)' }
  ], { duration: 6000, iterations: Infinity });
}

/* Frequency of use */
function p19(s) {
  s.innerHTML = '<div class="col" style="width:100%"><div class="row"><button class="btn sm savb">Save</button><button class="btn sm ghost delb">Delete project</button></div><div class="dlg"><p style="margin:0">Delete this project? This can’t be undone.</p><div class="row"><button class="btn sm ghost cn">Cancel</button><button class="btn sm dang">Delete</button></div></div></div>';
  const save = $('.savb', s), del = $('.delb', s), dlg = $('.dlg', s);
  save.addEventListener('click', () => {
    save.animate([{ transform: 'scale(1)' }, { transform: 'scale(.97)' }, { transform: 'scale(1)' }], { duration: 120 });
    save.textContent = 'Saved ✓';
    setTimeout(() => { save.textContent = 'Save'; }, 900);
  });
  del.addEventListener('click', () => {
    dlg.classList.add('on');
    dlg.animate([{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 280, easing: ease });
  });
  $('.cn', s).addEventListener('click', () => dlg.classList.remove('on'));
  $('.dang', s).addEventListener('click', () => dlg.classList.remove('on'));
}

/* Peak-end rule */
function p20(s) {
  s.innerHTML = '<div class="col"><div class="dots"><i></i><i></i><i></i></div><div class="pm"></div><button class="btn sm">Next</button></div>';
  const dots = $$('.dots i', s), msg = $('.pm', s), btn = $('button', s);
  const msgs = ['Step 1 of 3: name your server', 'Step 2 of 3: pick a region', 'Step 3 of 3: confirm and launch', 'Setup complete'];
  let step = 0;
  const paint = () => {
    dots.forEach((d, i) => d.classList.toggle('on', i < step));
    msg.textContent = msgs[step];
    btn.textContent = step < 3 ? 'Next' : 'Start again';
  };
  const burst = () => {
    for (let i = 0; i < 12; i++) {
      const sp = document.createElement('span');
      sp.style.cssText = 'position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;background:var(--brand);pointer-events:none';
      s.appendChild(sp);
      const ang = (i / 12) * Math.PI * 2;
      const dist = 70 + Math.random() * 30;
      const a = sp.animate([
        { transform: 'translate(0px,0px)', opacity: 1 },
        { transform: `translate(${Math.cos(ang) * dist}px,${Math.sin(ang) * dist}px)`, opacity: 0 }
      ], { duration: 900, easing: ease });
      a.onfinish = () => sp.remove();
    }
  };
  btn.addEventListener('click', () => {
    if (step < 3) {
      step++;
      paint();
      if (step === 3) burst();
    } else {
      step = 0;
      paint();
    }
  });
  paint();
}

/* ================= BUILD ================= */
const interactions = [
  ['01', 'Button press', 'Instant pressed state with a ripple from the touch point.', r01],
  ['02', 'Tab indicator', 'One indicator slides between tabs instead of each tab changing.', r02],
  ['03', 'Number counter', 'Counts up with easing so the final value lands gently.', r03],
  ['04', 'Expanding cards', 'The selected card grows; neighbours shrink to make room.', r04],
  ['05', 'Magnetic buttons', 'The button drifts toward the pointer and springs back on leave.', r05],
  ['06', 'Mouse spotlight', 'A light follows the pointer to reveal the surface.', r06],
  ['07', 'Icon morphing', 'Three bars become an X, showing the state change in place.', r07],
  ['08', 'Expanding buttons', 'Icon-only buttons reveal their label on hover or tap.', r08],
  ['09', 'Slide direction', 'Next slides in from the right, Previous from the left.', r09],
  ['10', 'Animated sorting', 'Items glide to new positions instead of jumping.', r10],
  ['11', 'Drag and drop', 'The dragged item lifts; the others make room as it moves.', r11],
  ['12', 'Interruptible animations', 'Click mid-flight to reverse; the square retargets from where it is.', r12],
  ['13', 'Animated undo', 'Deleted rows collapse and restore in place when you undo.', r13]
];

const principles = [
  ['Exaggeration', 'Push the motion past realistic so the feedback is easy to read.', p01],
  ['Origin awareness', 'Anchor motion at its source: the menu grows from the trigger.', p02],
  ['Staggering', 'Offset each item’s start so the group reads as a sequence.', p03],
  ['Squash and stretch', 'Compress on impact and stretch in motion to suggest weight.', p04],
  ['Rubber banding', 'Past the edge the element resists, then springs back on release.', p05],
  ['Doherty threshold', 'Keep responses under about 400 ms so the interface feels responsive.', p06],
  ['Anticipation', 'A small wind-up before the main move signals what is coming.', p07],
  ['Fitts’s law', 'Bigger and closer targets take less time to reach. Times are a model estimate.', p08],
  ['Slow in, slow out', 'Ease at the start and end; linear motion looks mechanical.', p09],
  ['Hick’s law', 'More options take longer to decide. Timing is an illustrative model.', p10],
  ['Follow-through', 'Parts settle late: overshoot, then a lagging tail after the main move.', p12Follow],
  ['Arcs', 'Natural movement follows curves; straight paths feel robotic.', p13],
  ['Von Restorff effect', 'The one different item is remembered and draws the eye.', p14],
  ['Timing', 'Duration sets the feel: short is snappy, long is deliberate.', p15],
  ['Interruptible motion', 'Motion should respond to new input mid-animation, not wait for it to finish.', p16],
  ['Secondary action', 'Supporting motion (bell, badge) reinforces the main action.', p17],
  ['Solid drawing', 'Consistent light across faces keeps a 3D form believable.', p18],
  ['Frequency of use', 'Frequent actions stay quick and quiet; rare ones can take a moment.', p19],
  ['Peak-end rule', 'People remember the peak and the ending, so make the finish count.', p20]
];

function card(parent, num, title, cap, render) {
  const c = document.createElement('article');
  c.className = 'card';
  c.innerHTML = `<div class="head"><span class="num">${num}</span><span class="title">${title}</span></div><p class="cap">${cap}</p><div class="stage"></div>`;
  parent.appendChild(c);
  render($('.stage', c));
}

interactions.forEach(([num, title, cap, fn]) => card($('#interactions'), num, title, cap, fn));
principles.forEach(([title, cap, fn], i) => card($('#principles'), 'P' + String(i + 1).padStart(2, '0'), title, cap, fn));
})();
