'use strict';
import { CLASSES, NPCS, QUESTS, RARITY, ATTRS, MATERIALS, RECIPES, SLOT_LABELS, ZONES } from './data.js';
import { $, el, ico, clamp, fmtTime, SFX, TAU } from './core.js';
import { WORLD_SIZE, WORLD_HALF, VILLAGE, RUINS, ARENA } from './world3d.js';
import { drawNpcPortrait } from './models3d.js';

export function createUI(api) {
  const {
    G, getWorld, getQuestTarget, xpNeed, itemStats, itemDisplayName, itemLines, upgradeCost, upgradeItem,
    craftRecipe, canCraft, price, sellP, addItem, recalc, spendAttr, upgradeSkill, skillDesc,
    questAvailable, questProg, refreshShop, saveGame, toTitle, startAudio, applyQuality, MAX_UPG, INV_MAX,
  } = api;
  const $hud = $('#hud'), $panel = $('#panel'), $dialog = $('#dialog');
  let sel = null, invTab = 'bag', shopTab = 'craft', dlg = null, typeTimer = null, lastPanel = null, slots = null, forgeList = [];
  const cache = {};
  const setT = (k, node, v) => { if (node && cache[k] !== v) { cache[k] = v; node.textContent = v; } };
  const setW = (k, node, v) => { if (!node) return; const s = (clamp(v, 0, 1) * 100).toFixed(1) + '%'; if (cache[k] !== s) { cache[k] = s; node.style.width = s; } };

  const hp = $('.bar.hp'), mp = $('.bar.mp'), stBar = $('.bar.st'), xp = $('.bar.xp'), xpTxt = $('#xptxt'), skillsEl = $('#skills');

  function buildSkills() {
    const c = CLASSES[G.p.cls]; skillsEl.innerHTML = '';
    const defs = [
      { id: 'atk', k: 'J', ic: c.icon, name: 'Tấn công' },
      { id: 'q', k: 'Q', ic: c.skills.q.icon, name: c.skills.q.name, mp: c.skills.q.mp, cd: c.skills.q.cd },
      { id: 'e', k: 'E', ic: c.skills.e.icon, name: c.skills.e.name, mp: c.skills.e.mp, cd: c.skills.e.cd },
      { id: 'r', k: 'R', ic: c.skills.r.icon, name: c.skills.r.name, mp: c.skills.r.mp, cd: c.skills.r.cd, ult: true },
      { id: 'roll', k: 'SHF', ic: 'dash', name: 'Lăn né (Shift)', cd: 0.8 },
      { id: 'jump', k: 'SPC', ic: 'jump', name: 'Nhảy (Space)', cd: 0.2 },
      { id: 'hp', k: '1', ic: 'potion-hp', name: 'Bình máu' },
      { id: 'mp', k: '2', ic: 'potion-mp', name: 'Bình mana' },
    ];
    slots = {};
    defs.forEach((d) => {
      const s = el('div', 'slot' + (d.ult ? ' ult' : ''), `<span class="k">${d.k}</span>${d.id === 'q' || d.id === 'e' || d.id === 'r' ? '<span class="lv"></span>' : ''}${ico(d.ic)}<div class="cd"></div><span class="n"></span>`);
      s.title = `${d.name}` + (d.mp ? ` — ${d.mp} mana` : '');
      s.onclick = () => { startAudio(); if (G.state === 'play') api.triggerSlot(d.id); };
      skillsEl.appendChild(s);
      slots[d.id] = { s, cd: $('.cd', s), n: $('.n', s), lv: $('.lv', s), def: d };
    });
    $('#portrait').innerHTML = ico(c.icon);
    Object.keys(cache).forEach((k) => delete cache[k]);
  }

  function update() {
    const p = G.p;
    $('#hurt').style.opacity = G.flash > 0 ? Math.min(1, G.flash * 3) : 0;
    if (G.flash > 0) G.flash -= 1 / 60;
    if (!p || !['play', 'dialog', 'panel', 'dead'].includes(G.state)) return;

    setW('hp', $('i', hp), p.hp / p.s.maxhp); setT('hpt', $('span', hp), `${Math.ceil(p.hp)} / ${p.s.maxhp}`);
    setW('mp', $('i', mp), p.mp / p.s.maxmp); setT('mpt', $('span', mp), `${Math.floor(p.mp)} / ${p.s.maxmp}`);
    setW('st', $('i', stBar), p.stam / p.maxStam);
    setW('xp', $('i', xp), p.xp / xpNeed(p.lvl)); setT('xpt', xpTxt, `${p.xp} / ${xpNeed(p.lvl)}`);
    setT('lvl', $('#lvl'), p.lvl); setT('gold', $('#gold span'), p.gold);
    $('#attr-badge').classList.toggle('hidden', !(p.attrPts > 0 || p.sp > 0));
    const skDot = $('#sk-dot'); if (skDot) skDot.classList.toggle('hidden', !(p.sp > 0));
    $('#campfire-pill').classList.toggle('hidden', !p.nearFire);

    if (slots) {
      for (const id of ['atk', 'q', 'e', 'r', 'roll', 'jump']) {
        const sl = slots[id], d = sl.def; let f = 0, txt = '';
        if (id === 'atk') f = Math.max(0, p.cd.atk) / 0.45;
        else if (id === 'jump') f = p.grounded ? 0 : 0.8;
        else {
          const cdv = Math.max(0, p.cd[id]);
          const maxCd = (id === 'q' || id === 'e' || id === 'r') ? api.skillCooldown(id) : d.cd;
          f = cdv / Math.max(0.1, maxCd); txt = cdv > 0 ? cdv.toFixed(cdv < 10 ? 1 : 0) : '';
        }
        sl.cd.style.height = clamp(f, 0, 1) * 100 + '%';
        setT('ct' + id, sl.n, txt);
        if (sl.lv && p.skLv) setT('lv' + id, sl.lv, `C${p.skLv[id] || 1}`);
        if (d.mp) sl.s.classList.toggle('nomp', p.mp < d.mp);
      }
      setT('nhp', slots.hp.n, p.potions.hp); setT('nmp', slots.mp.n, p.potions.mp);
      slots.hp.s.style.opacity = p.potions.hp ? 1 : 0.4;
      slots.mp.s.style.opacity = p.potions.mp ? 1 : 0.4;
    }

    const bb = $('#bossbar');
    if (G.bossActive && G.boss && !G.boss.dead) {
      bb.classList.remove('hidden');
      $('i', bb).style.width = clamp(G.boss.hp / G.boss.maxhp, 0, 1) * 100 + '%';
      bb.querySelectorAll('.phase-pips i').forEach((pip, idx) => pip.classList.toggle('on', idx < G.boss.phase));
      setT('bsub', $('.bsub', bb), `Cấp 16 · Giai đoạn ${G.boss.phase} / 3 · ${Math.ceil(G.boss.hp)} / ${Math.ceil(G.boss.maxhp)}`);
    } else bb.classList.add('hidden');

    const pr = $('#prompt');
    if (G.state === 'play' && G.interact) {
      pr.classList.remove('hidden');
      const html = `<kbd>F</kbd><span>${G.interact.label}</span>`;
      if (cache.pr !== html) { cache.pr = html; pr.innerHTML = html; }
    } else pr.classList.add('hidden');

    minimap();
  }

  function minimap() {
    const world = getWorld(); if (!world || !G.p) return;
    const m = $('#mini'), g = m.getContext('2d'), w = m.width, h = m.height, p = G.p;
    g.clearRect(0, 0, w, h); g.fillStyle = '#080a12'; g.fillRect(0, 0, w, h);
    const scale = 2.4, mr = world.mapRes;
    const px = ((p.x + WORLD_HALF) / WORLD_SIZE) * mr, pz = ((p.z + WORLD_HALF) / WORLD_SIZE) * mr;
    g.imageSmoothingEnabled = false;
    g.drawImage(world.miniFog, 0, 0, mr, mr, w / 2 - px * scale, h / 2 - pz * scale, mr * scale, mr * scale);
    const toMini = (x, z) => [w / 2 + (((x + WORLD_HALF) / WORLD_SIZE) * mr - px) * scale, h / 2 + (((z + WORLD_HALF) / WORLD_SIZE) * mr - pz) * scale];
    const dot = (x, z, c, r) => { const [mx, my] = toMini(x, z); if (mx < 4 || mx > w - 4 || my < 4 || my > h - 4) return; g.fillStyle = c; g.beginPath(); g.arc(mx, my, r, 0, TAU); g.fill(); };
    for (const n of G.npcs) dot(n.x, n.z, '#ffd23a', 3);
    for (const e of G.enemies) if (!e.dead && Math.hypot(e.x - p.x, e.z - p.z) < 34) dot(e.x, e.z, e.type === 'boss' ? '#ff3a2a' : '#ff7a6a', e.type === 'boss' ? 4.5 : 2.1);
    for (const c of world.chests) if (!c.open) dot(c.x, c.z, '#6ad0ff', 2.2);
    const tgt = getQuestTarget();
    if (tgt) {
      let [tx, ty] = toMini(tgt.x, tgt.z);
      const dx = tx - w / 2, dy = ty - h / 2, dist = Math.hypot(dx, dy);
      if (dist > w / 2 - 10) { tx = w / 2 + (dx / dist) * (w / 2 - 10); ty = h / 2 + (dy / dist) * (h / 2 - 10); }
      g.strokeStyle = tgt.color; g.lineWidth = 2; g.beginPath(); g.arc(tx, ty, 5 + Math.sin(G.t * 6) * 1.4, 0, TAU); g.stroke();
    }
    g.save(); g.translate(w / 2, h / 2); g.rotate(-p.yaw + Math.PI);
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -6); g.lineTo(4.5, 5); g.lineTo(0, 2.5); g.lineTo(-4.5, 5); g.closePath(); g.fill();
    g.restore();
  }

  function toast(msg, type = 'info') {
    const t = el('div', 'toast ' + type, msg);
    const box = $('#toasts'); box.appendChild(t);
    while (box.children.length > 5) box.firstChild.remove();
    setTimeout(() => t.remove(), 4000);
  }
  function banner(text, color) { const b = $('#banner'); b.textContent = text; b.style.color = color || '#fff'; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }
  function zone(zId) {
    const z = ZONES[zId] || ZONES[0];
    $('#zone-pill').textContent = `${z.name} · ${z.lvl}`;
    const b = $('#zonebanner'); b.innerHTML = `${z.name}<span>${z.lvl}</span>`;
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  }

  function dialog(npcId, name, lines, choices) {
    dlg = { name, lines, choices: choices || [], i: 0, full: '', pos: 0, typing: false };
    G.state = 'dialog'; $dialog.classList.remove('hidden');
    drawNpcPortrait($('#dport'), npcId); $('.dname', $dialog).textContent = name;
    showLine(); SFX.play('ui');
  }
  function showLine() {
    const l = dlg.lines[dlg.i]; dlg.full = l; dlg.pos = 0; dlg.typing = true;
    $('.dchoices', $dialog).innerHTML = ''; $('.dhint', $dialog).style.display = '';
    clearInterval(typeTimer);
    const txt = $('.dtext', $dialog), hasTag = /<[^>]+>/.test(l); txt.innerHTML = '';
    typeTimer = setInterval(() => {
      dlg.pos += 2; if (hasTag) dlg.pos = 9999; else txt.textContent = l.slice(0, dlg.pos);
      if (dlg.pos % 6 === 0) SFX.play('blip');
      if (dlg.pos >= l.length) { clearInterval(typeTimer); dlg.typing = false; txt.innerHTML = l; atEnd(); }
    }, 18);
  }
  function atEnd() {
    if (dlg.i < dlg.lines.length - 1) return;
    $('.dhint', $dialog).style.display = 'none';
    const box = $('.dchoices', $dialog); box.innerHTML = '';
    const ch = dlg.choices.length ? dlg.choices : [{ label: 'Đóng' }];
    ch.forEach((c, i) => {
      const b = el('button', '', `${c.icon ? ico(c.icon, 'sm') : ''}<span>${i + 1}. ${c.label}</span>`);
      b.onclick = () => choose(c); box.appendChild(b);
    });
  }
  function dialogAdvance() {
    if (!dlg) return;
    if (dlg.typing) { clearInterval(typeTimer); dlg.typing = false; $('.dtext', $dialog).innerHTML = dlg.full; atEnd(); return; }
    if (dlg.i < dlg.lines.length - 1) { dlg.i++; showLine(); SFX.play('ui'); }
  }
  function dialogKey(n) { if (!dlg || dlg.typing || dlg.i < dlg.lines.length - 1) return; const ch = dlg.choices.length ? dlg.choices : [{ label: 'Đóng' }]; if (ch[n]) choose(ch[n]); }
  function choose(c) { closeDialog(); SFX.play('ui'); if (c.fn) c.fn(); }
  function closeDialog() { clearInterval(typeTimer); dlg = null; $dialog.classList.add('hidden'); if (G.state === 'dialog') G.state = 'play'; }

  function openPanel(kind) {
    if (!['play', 'panel', 'title'].includes(G.state)) return;
    if (kind === 'skills') { invTab = 'skills'; kind = 'inv'; }
    if (G.state !== 'title') G.state = 'panel';
    lastPanel = kind; $panel.classList.remove('hidden'); SFX.play('ui'); render();
  }
  function closePanel() { $panel.classList.add('hidden'); lastPanel = null; if (G.state === 'panel') { G.state = 'play'; saveGame(); } }
  function togglePanel(kind) {
    if (kind === 'skills') {
      if (G.state === 'panel' && lastPanel === 'inv' && invTab === 'skills') return closePanel();
      invTab = 'skills';
      if (G.state === 'play') return openPanel('inv');
      lastPanel = 'inv'; return render();
    }
    if (G.state === 'panel' && lastPanel === kind) closePanel();
    else if (G.state === 'play') openPanel(kind);
    else if (G.state === 'panel') { lastPanel = kind; render(); }
  }
  function render() {
    if (!lastPanel) return;
    ({ inv: renderInv, quest: renderQuest, shop: renderShop, map: renderMap, pause: renderPause, help: renderHelp })[lastPanel]();
  }
  const winHead = (iconId, t) => `<h2><span class="ht">${ico(iconId)}<span>${t}</span></span><button class="close" data-close="1" aria-label="Đóng">${ico('close', 'sm')}</button></h2>`;
  function bindClose() { const b = $panel.querySelector('[data-close]'); if (b) b.onclick = closePanel; }

  function itemBox(it, cls = '', extra = '') {
    if (!it) return `<div class="it ${cls}" ${extra} style="opacity:.42"></div>`;
    const u = it.upg ? `<span class="upg">+${it.upg}</span>` : '';
    return `<div class="it ${cls}" ${extra} style="border-color:${RARITY[it.rar].c};color:${RARITY[it.rar].c};box-shadow:inset 0 0 14px ${RARITY[it.rar].c}28">${ico(it.icon)}${u}</div>`;
  }
  function detail(it, cmp) {
    if (!it) return '<div style="color:var(--dim)">Chọn một vật phẩm để xem chi tiết &amp; so sánh chỉ số.</div>';
    const keys = [['atk', 'Công'], ['def', 'Thủ'], ['hp', 'Máu'], ['mp', 'Mana'], ['crit', 'Bạo kích %'], ['spd', 'Tốc chạy'], ['aspd', 'Tốc đánh %']];
    const st = itemStats(it);
    let h = `<div class="nm" style="color:${RARITY[it.rar].c}">${ico(it.icon, 'sm')}<span>${itemDisplayName(it)}</span></div>`;
    h += `<div class="rr" style="color:${RARITY[it.rar].c}">${RARITY[it.rar].n} · ${SLOT_LABELS[it.slot]} · Cấp ${it.ilvl}</div>`;
    h += itemLines(it).map((l) => `<div class="ln">${l}</div>`).join('');
    if (it.burn) h += '<div class="ln">🔥 Hiệu ứng: Thiêu đốt mục tiêu</div>';
    if (cmp !== undefined) {
      const cst = cmp ? itemStats(cmp) : null;
      h += '<hr style="border:0;border-top:1px solid #26293d;margin:9px 0"><div style="font-size:11px;color:var(--dim);margin-bottom:2px">So với đang mặc:</div>';
      let any = false;
      keys.forEach(([k, n]) => {
        const sc = (k === 'crit' || k === 'aspd') ? 100 : 1;
        const d = ((st[k] || 0) - (cst ? cst[k] || 0 : 0)) * sc;
        if (Math.abs(d) > 0.01) { any = true; h += `<div class="${d > 0 ? 'ln' : 'neg'}">${d > 0 ? '▲' : '▼'} ${n} ${d > 0 ? '+' : ''}${+d.toFixed(1)}</div>`; }
      });
      if (!any) h += '<div style="color:var(--dim)">Tương đương trang bị hiện tại.</div>';
    }
    return h;
  }

  function renderInv() {
    const p = G.p, s = p.s, world = getWorld();
    const tabs = `<div class="tabs">
      <button data-it="bag" class="${invTab === 'bag' ? 'on' : ''}">${ico('bag', 'sm')}Túi đồ &amp; Trang bị</button>
      <button data-it="mats" class="${invTab === 'mats' ? 'on' : ''}">${ico('m-core', 'sm')}Nguyên liệu (${Object.values(p.mats || {}).reduce((a, b) => a + b, 0)})</button>
      <button data-it="skills" class="${invTab === 'skills' ? 'on' : ''}">${ico('tree', 'sm')}Cây Kỹ Năng${p.sp ? ` (+${p.sp})` : ''}</button>
      <button data-it="attr" class="${invTab === 'attr' ? 'on' : ''}">${ico('hero', 'sm')}Tiềm năng${p.attrPts ? ` (+${p.attrPts})` : ''}</button>
      <button data-it="stats" class="${invTab === 'stats' ? 'on' : ''}">${ico('stats', 'sm')}Thống kê</button>
    </div>`;
    let body = '';
    if (invTab === 'bag') {
      const eq = ['weapon', 'armor', 'charm'].map((k) => `<div class="eqslot">${itemBox(p.eq[k], sel && sel.src === 'eq' && sel.k === k ? 'sel' : '', `data-eq="${k}"`)}<span>${SLOT_LABELS[k]}</span></div>`).join('');
      let grid = ''; for (let i = 0; i < INV_MAX; i++) grid += itemBox(p.inv[i], sel && sel.src === 'inv' && sel.i === i ? 'sel' : '', `data-i="${i}"`);
      let it = null, cmp, btns = '';
      if (sel && sel.src === 'inv') { it = p.inv[sel.i]; if (it) { cmp = p.eq[it.slot]; btns = `<button data-a="equip">Trang bị</button><button data-a="sell">Bán (${sellP(it)} vàng)</button>`; } }
      if (sel && sel.src === 'eq') { it = p.eq[sel.k]; if (it) btns = `<button data-a="unequip">Tháo ra</button>`; }
      body = `<div class="invg">
        <div class="col"><h3>Trang bị</h3><div class="eqs">${eq}</div><h3>Chỉ số nhân vật</h3><div class="stats">
          <div class="sr"><span>Nghề nghiệp</span><b>${CLASSES[p.cls].name}</b></div>
          <div class="sr"><span>Cấp độ</span><b>${p.lvl}</b></div>
          <div class="sr"><span>Sinh lực</span><b>${s.maxhp}</b></div>
          <div class="sr"><span>Mana</span><b>${s.maxmp}</b></div>
          <div class="sr"><span>Thể lực</span><b>${p.maxStam}</b></div>
          <div class="sr"><span>Công</span><b>${s.atk}</b></div>
          <div class="sr"><span>Thủ</span><b>${s.def}</b></div>
          <div class="sr"><span>Bạo kích</span><b>${(s.crit * 100).toFixed(1)}%</b></div>
          <div class="sr"><span>Tốc chạy</span><b>${s.spd.toFixed(1)}</b></div>
          <div class="sr"><span>Tốc đánh</span><b>+${Math.round(s.aspd * 100)}%</b></div>
          <div class="sr"><span>Vàng</span><b>${p.gold}</b></div></div></div>
        <div class="col"><h3>Túi đồ (${p.inv.length}/${INV_MAX})</h3><div class="grid">${grid}</div></div>
        <div class="col"><h3>Chi tiết</h3><div class="detail">${detail(it, cmp)}<div class="btns">${btns}</div></div></div></div>`;
    } else if (invTab === 'mats') {
      body = `<div style="margin-bottom:10px;font-size:12.5px;color:var(--dim)">Đem nguyên liệu tới <b>Thợ Rèn Borin</b> (tab <b>Chế tạo</b>) để rèn vũ khí, giáp &amp; <b>Thần Binh Tro Tàn</b>!</div>
        <div class="mat-grid">${Object.entries(MATERIALS).map(([id, m]) => `
          <div class="mat-card" style="border-color:${RARITY[m.rar].c}44">
            <div class="mc-ic" style="color:${m.color};border-color:${RARITY[m.rar].c}88">${ico(m.icon)}</div>
            <div><div class="mc-nm" style="color:${RARITY[m.rar].c}">${m.name}</div><div class="mc-src">${m.src}</div></div>
            <div class="mc-n">${(p.mats && p.mats[id]) || 0}</div>
          </div>`).join('')}</div>`;
    } else if (invTab === 'skills') {
      const c = CLASSES[p.cls];
      body = `<div style="margin-bottom:12px;color:var(--gold);font-weight:700">Điểm kỹ năng còn lại: <span style="font-size:21px;color:#86f59e">${p.sp || 0}</span> <span style="font-size:12px;font-weight:500;color:var(--dim)">(+1 khi lên cấp &amp; khi hoàn thành nhiệm vụ lớn)</span></div>
        <div class="sk-grid">${['passive', 'q', 'e', 'r'].map((k) => {
          const sk = c.skills[k], lv = (p.skLv && p.skLv[k]) || 1, maxed = lv >= sk.max;
          const pips = Array.from({ length: sk.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
          const lbl = k === 'passive' ? 'Nội tại' : `Phím ${k.toUpperCase()}${k === 'r' ? ' · Tối thượng' : ''}`;
          return `<div class="sk-card ${maxed ? 'max' : ''}">
            <div class="sk-head"><div class="sk-ic">${ico(sk.icon)}</div><div><div class="sk-key">${lbl}</div><div class="sk-name">${sk.name}</div><div class="sk-pips">${pips}</div></div></div>
            <div class="sk-desc">${sk.desc}</div>
            <div class="sk-cur">Cấp ${lv}: ${skillDesc(p.cls, k, lv)}</div>
            ${maxed ? '<div class="sk-nxt">Đã đạt cấp tối đa!</div>' : `<div class="sk-nxt">Cấp ${lv + 1}: ${skillDesc(p.cls, k, lv + 1)}</div>`}
            <button data-sk="${k}" ${maxed || !(p.sp > 0) ? 'disabled' : ''}>${maxed ? 'Tối đa' : `${ico('plus', 'sm')}Nâng lên cấp ${lv + 1}`}</button>
          </div>`;
        }).join('')}</div>`;
    } else if (invTab === 'attr') {
      body = `<div style="margin-bottom:12px;color:var(--gold);font-weight:700">Điểm tiềm năng còn lại: <span style="font-size:21px;color:#86f59e">${p.attrPts || 0}</span> <span style="font-size:12px;font-weight:500;color:var(--dim)">(+3 mỗi khi lên cấp)</span></div>
        <div class="attr-grid">${ATTRS.map((a) => `<div class="attr-card"><div><div class="an">${a.name}</div><div class="ad">${a.desc}</div></div><div style="display:flex;align-items:center;gap:10px"><div class="av">${p.attr[a.id] || 0}</div><button data-attr="${a.id}" ${p.attrPts > 0 ? '' : 'disabled'}>${ico('plus', 'sm')}</button></div></div>`).join('')}</div>`;
    } else {
      const doneQ = Object.values(p.quests).filter((q) => q.state === 'done').length;
      const openC = world ? world.chests.filter((c) => c.open).length : 0;
      const totalC = world ? world.chests.length : 0;
      const cards = [
        ['Thời gian chơi', fmtTime(G.time)], ['Quái đã tiêu diệt', p.kills],
        ['Đòn bạo kích', G.stats.crits], ['Sát thương cao nhất', G.stats.maxHit],
        ['Tổng vàng kiếm được', G.stats.goldEarned], ['Trang bị đã rèn', G.stats.crafted || 0],
        ['Lần cường hóa', G.stats.upgrades], ['Thùng gỗ đã phá', G.stats.crates || 0],
        ['Rương đã mở', `${openC} / ${totalC}`], ['Nhiệm vụ hoàn thành', `${doneQ} / ${Object.keys(QUESTS).length}`],
        ['Lãnh Chúa Tro', G.flags.bossDead ? 'Đã hạ gục' : 'Chưa hạ gục'], ['Số lần gục ngã', G.stats.deaths],
      ];
      body = `<div class="stat-grid">${cards.map(([l, v]) => `<div class="stat-box"><div class="sl">${l}</div><div class="sv">${v}</div></div>`).join('')}</div>`;
    }
    $panel.innerHTML = `<div class="win">${winHead('hero', 'Nhân Vật, Kỹ Năng &amp; Hành Trang')}${tabs}${body}</div>`;
    bindClose();
    $panel.querySelectorAll('[data-it]').forEach((b) => (b.onclick = () => { invTab = b.dataset.it; SFX.play('ui'); renderInv(); }));
    $panel.querySelectorAll('[data-i]').forEach((n) => (n.onclick = () => { sel = { src: 'inv', i: +n.dataset.i }; SFX.play('ui'); renderInv(); }));
    $panel.querySelectorAll('[data-eq]').forEach((n) => (n.onclick = () => { sel = { src: 'eq', k: n.dataset.eq }; SFX.play('ui'); renderInv(); }));
    $panel.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => invAction(b.dataset.a)));
    $panel.querySelectorAll('[data-attr]').forEach((b) => (b.onclick = () => { spendAttr(b.dataset.attr); renderInv(); }));
    $panel.querySelectorAll('[data-sk]').forEach((b) => (b.onclick = () => { upgradeSkill(b.dataset.sk); renderInv(); }));
  }

  function invAction(a) {
    const p = G.p;
    if (a === 'equip' && sel.src === 'inv') {
      const it = p.inv[sel.i], old = p.eq[it.slot]; p.eq[it.slot] = it; p.inv.splice(sel.i, 1); if (old) p.inv.push(old);
      sel = { src: 'eq', k: it.slot }; recalc(p); api.syncWeapon(); SFX.play('item');
    } else if (a === 'unequip') {
      const it = p.eq[sel.k]; if (it && addItem(it)) { p.eq[sel.k] = null; recalc(p); api.syncWeapon(); sel = { src: 'inv', i: p.inv.length - 1 }; SFX.play('ui'); }
      else toast('Túi đồ đã đầy!', 'warn');
    } else if (a === 'sell' && sel.src === 'inv') {
      p.gold += sellP(p.inv[sel.i]); p.inv.splice(sel.i, 1); sel = null; SFX.play('coin');
    }
    render();
  }

  function renderQuest() {
    const p = G.p; let h = '';
    const order = { ready: 0, active: 1, done: 3 };
    Object.keys(p.quests).sort((a, b) => order[p.quests[a].state] - order[p.quests[b].state]).forEach((id) => {
      const q = QUESTS[id], st = p.quests[id], pr = questProg(id);
      const stt = { active: 'Đang làm', ready: 'Chờ trả', done: 'Hoàn thành' }[st.state];
      const pinned = G.pinnedQuest === id;
      const rw = [`+${q.reward.xp} KN`, `+${q.reward.gold} vàng`];
      if (q.reward.sp) rw.push(`+${q.reward.sp} Điểm KN`);
      if (q.reward.mats) Object.entries(q.reward.mats).forEach(([mk, n]) => rw.push(`+${n} ${MATERIALS[mk].name}`));
      h += `<div class="q ${st.state} ${pinned ? 'pinned' : ''}">
        <h4><span>${q.name}</span><span class="qtags"><span class="qt ${q.kind === 'main' ? 'main' : ''}">${q.kind === 'main' ? 'Chính tuyến' : q.kind === 'bounty' ? 'Săn thưởng' : 'Nhiệm vụ phụ'}</span><span class="st">${stt}</span></span></h4>
        <div style="font-size:12.5px;color:#d6d0e2">${q.hint}</div>
        <ul>${q.obj.map((o, i) => `<li class="${pr[i] >= o.n ? 'ok' : ''}">${o.label}: ${Math.min(pr[i], o.n)}/${o.n}</li>`).join('')}</ul>
        <div class="qfoot"><span>Thưởng: ${rw.join(' · ')}</span>${st.state !== 'done' ? `<button class="act" data-pin="${id}">${ico('pin', 'sm')}${pinned ? 'Đang theo dõi' : 'Theo dõi'}</button>` : ''}</div>
      </div>`;
    });
    if (!Object.keys(p.quests).length) h = '<div style="color:var(--dim)">Chưa có nhiệm vụ. Hãy nói chuyện với Trưởng Làng Aldric, Mira, Borin hoặc Rowan!</div>';
    $panel.innerHTML = `<div class="win" style="max-width:720px">${winHead('scroll', 'Nhật Ký Nhiệm Vụ (10 nhiệm vụ)')}${h}</div>`;
    bindClose();
    $panel.querySelectorAll('[data-pin]').forEach((b) => (b.onclick = () => { G.pinnedQuest = b.dataset.pin; SFX.play('ui'); refreshQuest(); renderQuest(); }));
  }

  function openShop() { G.state = 'play'; shopTab = 'craft'; openPanel('shop'); }
  function renderShop() {
    const p = G.p; refreshShop(); let h = '';
    if (shopTab === 'craft') {
      h += '<div style="font-size:12.5px;color:var(--dim);margin-bottom:10px">Thu thập nguyên liệu rơi từ quái ở 5 khu vực để rèn vũ khí, giáp &amp; <b>Thần Binh Tro Tàn</b>!</div>';
      RECIPES.forEach((rec) => {
        const iconId = rec.classIcon ? CLASSES[p.cls].wicon : rec.icon;
        const ok = canCraft(rec);
        const stats = Object.entries(rec.fixed).map(([k, v]) => {
          if (k === 'burn') return 'Thiêu đốt';
          if (k === 'crit') return `+${Math.round(v * 100)}% Bạo kích`;
          if (k === 'aspd') return `+${Math.round(v * 100)}% Tốc đánh`;
          return `+${v} ${{ atk: 'Công', def: 'Thủ', hp: 'Máu', mp: 'Mana', spd: 'Tốc chạy' }[k]}`;
        }).join(' · ');
        const pills = Object.entries(rec.mats).map(([mk, need]) => {
          const have = (p.mats && p.mats[mk]) || 0, m = MATERIALS[mk];
          return `<span class="mpill ${have >= need ? 'ok' : 'miss'}">${ico(m.icon)}${m.name} ${have}/${need}</span>`;
        }).join('');
        h += `<div class="row">
          <div class="it" style="border-color:${RARITY[rec.rar].c};color:${RARITY[rec.rar].c}">${ico(iconId)}</div>
          <div class="info"><div class="nm" style="color:${RARITY[rec.rar].c}">${rec.name} <span style="font-size:10.5px;color:var(--dim)">(Cấp ${rec.ilvl} · ${RARITY[rec.rar].n})</span></div><div>${stats}</div><div class="rec-mats">${pills}</div></div>
          <div class="pr">${ico('coin', 'sm gold')}${rec.gold}</div>
          <button class="act" data-cr="${rec.id}" ${ok ? '' : 'disabled'}>${ico('hammer', 'sm')}Rèn</button>
        </div>`;
      });
    } else if (shopTab === 'buy') {
      h += `<div class="row"><div class="it" style="color:#ff5e72;border-color:#ff5e72">${ico('potion-hp')}</div><div class="info"><div class="nm">Bình Máu</div>Hồi 45% sinh lực</div><div class="pr">${ico('coin', 'sm gold')}25</div><button class="act" data-b="hp" ${p.gold < 25 ? 'disabled' : ''}>Mua</button></div>`;
      h += `<div class="row"><div class="it" style="color:#6aa8ff;border-color:#6aa8ff">${ico('potion-mp')}</div><div class="info"><div class="nm">Bình Mana</div>Hồi 50% mana</div><div class="pr">${ico('coin', 'sm gold')}20</div><button class="act" data-b="mp" ${p.gold < 20 ? 'disabled' : ''}>Mua</button></div>`;
      G.shop.forEach((it, i) => {
        const cur = p.eq[it.slot], st = itemStats(it), cst = cur ? itemStats(cur) : null;
        const sc = (x) => (x ? x.atk + x.def * 0.8 + x.hp * 0.1 + x.mp * 0.06 + x.crit * 120 : 0);
        const better = sc(st) >= sc(cst);
        h += `<div class="row">${itemBox(it)}<div class="info"><div class="nm" style="color:${RARITY[it.rar].c}">${itemDisplayName(it)}</div>${itemLines(it).join(' · ')} <span style="color:${better ? '#86e595' : '#ff8a8a'}">${better ? '▲' : '▼'}</span></div><div class="pr">${ico('coin', 'sm gold')}${price(it)}</div><button class="act" data-s="${i}" ${p.gold < price(it) ? 'disabled' : ''}>Mua</button></div>`;
      });
    } else if (shopTab === 'sell') {
      if (!p.inv.length) h = '<div style="color:var(--dim)">Túi đồ đang trống.</div>';
      p.inv.forEach((it, i) => { h += `<div class="row">${itemBox(it)}<div class="info"><div class="nm" style="color:${RARITY[it.rar].c}">${itemDisplayName(it)}</div>${itemLines(it).join(' · ')}</div><div class="pr">${ico('coin', 'sm gold')}${sellP(it)}</div><button class="act" data-x="${i}">Bán</button></div>`; });
    } else {
      h += '<div style="font-size:12.5px;color:var(--dim);margin-bottom:10px">Mỗi cấp cường hóa tăng +18% công/thủ/máu/mana và +10% chỉ số phụ (tối đa +5).</div>';
      forgeList = [];
      ['weapon', 'armor', 'charm'].forEach((k) => { if (p.eq[k]) forgeList.push({ it: p.eq[k], tag: `Đang mặc · ${SLOT_LABELS[k]}` }); });
      p.inv.forEach((it) => forgeList.push({ it, tag: `Trong túi · ${SLOT_LABELS[it.slot]}` }));
      forgeList.forEach((entry, idx) => {
        const it = entry.it, cost = upgradeCost(it), maxed = (it.upg || 0) >= MAX_UPG;
        h += `<div class="row">${itemBox(it)}<div class="info"><div class="nm" style="color:${RARITY[it.rar].c}">${itemDisplayName(it)} <span style="font-size:11px;color:var(--dim)">(${entry.tag})</span></div>${itemLines(it).join(' · ')}</div><div class="pr">${maxed ? 'Tối đa' : `${ico('coin', 'sm gold')}${cost}`}</div><button class="act" data-u="${idx}" ${maxed || p.gold < cost ? 'disabled' : ''}>${maxed ? 'Đã max' : 'Cường hóa'}</button></div>`;
      });
    }
    $panel.innerHTML = `<div class="win" style="max-width:820px">${winHead('anvil', `Lò Rèn Borin — ${p.gold} vàng`)}
      <div class="tabs">
        <button data-t="craft" class="${shopTab === 'craft' ? 'on' : ''}">${ico('hammer', 'sm')}Chế tạo</button>
        <button data-t="forge" class="${shopTab === 'forge' ? 'on' : ''}">${ico('flame', 'sm')}Cường hóa</button>
        <button data-t="buy" class="${shopTab === 'buy' ? 'on' : ''}">Mua sắm</button>
        <button data-t="sell" class="${shopTab === 'sell' ? 'on' : ''}">Bán đồ</button>
      </div>${h}</div>`;
    bindClose();
    $panel.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { shopTab = b.dataset.t; SFX.play('ui'); renderShop(); }));
    $panel.querySelectorAll('[data-cr]').forEach((b) => (b.onclick = () => { const rec = RECIPES.find((r) => r.id === b.dataset.cr); if (rec && craftRecipe(rec)) renderShop(); }));
    $panel.querySelectorAll('[data-b]').forEach((b) => (b.onclick = () => { const k = b.dataset.b, c = k === 'hp' ? 25 : 20; if (p.gold < c) return toast('Không đủ vàng', 'warn'); p.gold -= c; p.potions[k]++; SFX.play('coin'); renderShop(); }));
    $panel.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { const it = G.shop[+b.dataset.s]; if (p.gold < price(it)) return; if (!addItem(it)) return toast('Túi đồ đã đầy!', 'warn'); p.gold -= price(it); G.shop.splice(+b.dataset.s, 1); SFX.play('item'); renderShop(); }));
    $panel.querySelectorAll('[data-x]').forEach((b) => (b.onclick = () => { const i = +b.dataset.x; p.gold += sellP(p.inv[i]); p.inv.splice(i, 1); SFX.play('coin'); renderShop(); }));
    $panel.querySelectorAll('[data-u]').forEach((b) => (b.onclick = () => { const entry = forgeList[+b.dataset.u]; if (entry) { upgradeItem(entry.it); api.syncWeapon(); renderShop(); } }));
  }

  function renderMap() {
    const world = getWorld(); if (!world) return;
    $panel.innerHTML = `<div class="win" style="max-width:700px">${winHead('map', 'Bản Đồ Thế Giới 3D (6 Khu Vực)')}
      <div class="wmap-wrap"><canvas id="wmap" width="580" height="580"></canvas>
        <div class="map-legend">
          <span><i style="background:#fff"></i>Bạn</span>
          <span><i style="background:#ffd23a"></i>NPC / Nhiệm vụ</span>
          <span><i style="background:#52c8ff"></i>Cổ Vật</span>
          <span><i style="background:#6ad0ff"></i>Rương</span>
          <span><i style="background:#ff5242"></i>Hầm Ngục / Boss</span>
        </div></div></div>`;
    bindClose();
    const c = $('#wmap'), g = c.getContext('2d'), sz = c.width;
    const toPx = (x, z) => [((x + WORLD_HALF) / WORLD_SIZE) * sz, ((z + WORLD_HALF) / WORLD_SIZE) * sz];
    g.fillStyle = '#070910'; g.fillRect(0, 0, sz, sz);
    g.globalAlpha = 0.28; g.drawImage(world.miniBase, 0, 0, sz, sz); g.globalAlpha = 1;
    g.drawImage(world.miniFog, 0, 0, sz, sz);
    const [ax, az] = toPx(ARENA.x, ARENA.z);
    g.save(); g.strokeStyle = 'rgba(255,140,85,.7)'; g.lineWidth = 2; g.setLineDash([6, 4]);
    g.beginPath(); g.arc(ax, az, (ARENA.r / WORLD_SIZE) * sz + 12, 0, TAU); g.stroke(); g.restore();
    const label = (x, z, txt, sub, col) => {
      const [lx, ly] = toPx(x, z); g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.9)';
      g.font = '700 12.5px "Be Vietnam Pro", sans-serif'; g.strokeText(txt, lx, ly); g.fillStyle = col; g.fillText(txt, lx, ly);
      g.font = '600 10px "Be Vietnam Pro", sans-serif'; g.strokeText(sub, lx, ly + 13); g.fillStyle = '#e6e0d2'; g.fillText(sub, lx, ly + 13);
    };
    label(VILLAGE.x, VILLAGE.z - 14, 'Làng Embervale', 'Khu an toàn', '#ffe28a');
    label(-12, 34, 'Đồng Cỏ Rìa Rừng', 'Cấp 1–3', '#9be090');
    label(RUINS.x, RUINS.z - 14, 'Rừng Sâu & Phế Tích', 'Cấp 4–7', '#7ad88a');
    label(36, 38, 'Đầm Lầy Sương Độc', 'Cấp 8–11', '#6ef0c2');
    label(22, -46, 'Cao Nguyên Tro', 'Cấp 12–14', '#ffb68a');
    label(ARENA.x, ARENA.z + 26, 'Hầm Ngục Tro Tàn', 'Cấp 15–16 · Boss', '#ff7058');
    const dot = (x, z, col, r) => { const [mx, my] = toPx(x, z); g.fillStyle = col; g.beginPath(); g.arc(mx, my, r, 0, TAU); g.fill(); };
    for (const ch of world.chests) if (!ch.open) dot(ch.x, ch.z, '#6ad0ff', 4.2);
    for (const rl of world.relics) if (!rl.taken) dot(rl.x, rl.z, '#52c8ff', 5);
    for (const n of G.npcs) dot(n.x, n.z, '#ffd23a', 5.5);
    if (G.boss && !G.boss.dead) dot(G.boss.x, G.boss.z, '#ff3a2a', 7.5);
    const tgt = getQuestTarget(); if (tgt) { const [tx, ty] = toPx(tgt.x, tgt.z); g.strokeStyle = tgt.color; g.lineWidth = 2.5; g.beginPath(); g.arc(tx, ty, 11, 0, TAU); g.stroke(); }
    dot(G.p.x, G.p.z, '#fff', 6.5);
  }

  function renderPause() {
    $panel.innerHTML = `<div class="win" style="max-width:560px">${winHead('gear', 'Tạm Dừng &amp; Cài Đặt')}<div class="pmenu">
      <button class="big primary" data-close="1">${ico('play', 'sm')}Tiếp tục</button>
      <button class="big" id="p-save">${ico('save', 'sm')}Lưu tiến trình</button>
      <label><span>Nhạc nền</span><input type="range" id="p-mus" min="0" max="1" step="0.05" value="${SFX.vol.mus}"></label>
      <label><span>Hiệu ứng âm thanh</span><input type="range" id="p-sfx" min="0" max="1" step="0.05" value="${SFX.vol.sfx}"></label>
      <div class="opt"><span>Chất lượng đồ họa 3D</span><select id="p-qual" class="opt-sel">
        <option value="ultra" ${G.settings.quality === 'ultra' ? 'selected' : ''}>Siêu thực (PBR + Bloom + DPR 2)</option>
        <option value="high" ${G.settings.quality === 'high' ? 'selected' : ''}>Cao (PBR + Bloom)</option>
        <option value="med" ${G.settings.quality === 'med' ? 'selected' : ''}>Cân bằng (Mượt hơn)</option>
        <option value="low" ${G.settings.quality === 'low' ? 'selected' : ''}>Nhẹ (Máy yếu)</option>
      </select></div>
      <div class="opt"><span>Ánh sáng ngày / đêm</span><select id="p-time" class="opt-sel">
        <option value="auto" ${G.settings.timeMode === 'auto' ? 'selected' : ''}>Tự động</option>
        <option value="day" ${G.settings.timeMode === 'day' ? 'selected' : ''}>Ban ngày</option>
        <option value="dusk" ${G.settings.timeMode === 'dusk' ? 'selected' : ''}>Hoàng hôn</option>
        <option value="night" ${G.settings.timeMode === 'night' ? 'selected' : ''}>Ban đêm</option>
      </select></div>
      <div class="opt"><span>Rung camera khi đánh</span><input type="checkbox" id="p-shake" ${G.settings.shake ? 'checked' : ''}></div>
      <div class="opt"><span>Hiển thị FPS</span><input type="checkbox" id="p-fps" ${G.settings.fps ? 'checked' : ''}></div>
      <div class="help">${helpHtml()}</div>
      <button class="big ghost" id="p-quit">${ico('exit', 'sm')}Về màn hình chính</button></div></div>`;
    bindClose();
    $('#p-save').onclick = () => { saveGame(); toast('Đã lưu tiến trình', 'info'); };
    $('#p-mus').oninput = (e) => SFX.setVol('mus', +e.target.value);
    $('#p-sfx').oninput = (e) => SFX.setVol('sfx', +e.target.value);
    $('#p-qual').onchange = (e) => { G.settings.quality = e.target.value; applyQuality(); saveGame(); };
    $('#p-time').onchange = (e) => { G.settings.timeMode = e.target.value; updateTimeIcon(); saveGame(); };
    $('#p-shake').onchange = (e) => { G.settings.shake = e.target.checked; saveGame(); };
    $('#p-fps').onchange = (e) => { G.settings.fps = e.target.checked; $('#fps').classList.toggle('hidden', !G.settings.fps); saveGame(); };
    $('#p-quit').onclick = () => { saveGame(); closePanel(); toTitle(); };
  }

  function renderHelp() {
    $panel.innerHTML = `<div class="win" style="max-width:600px">${winHead('help', 'Hướng Dẫn Điều Khiển &amp; Vật Lý 3D')}<div class="help">${helpHtml()}</div>
      <div style="margin-top:12px;font-size:12.5px;color:var(--dim);line-height:1.7">
        • <b>Vật lý thực:</b> Trọng lực, độ dốc sườn núi, lực đẩy nổi khi lội nước, đạn/tên bay parabol chịu gió, mảnh gỗ/vật phẩm nảy theo địa hình, va chạm đàn hồi theo khối lượng và áo choàng vải Verlet!<br>
        • <b>Cây kỹ năng (K):</b> Mỗi khi lên cấp hoặc xong nhiệm vụ nhận Điểm Kỹ Năng để nâng cấp chiêu lên Cấp 5.<br>
        • <b>Rèn vũ khí từ quái:</b> Đánh quái thu thập 8 loại nguyên liệu → tới <b>Thợ Rèn Borin</b> → tab <b>Chế tạo</b> để rèn <b>Thần Binh Tro Tàn</b>.<br>
        • Có thể cài đặt thành App PWA ngay từ biểu tượng "Cài đặt" trên thanh địa chỉ Chrome/Edge!
      </div></div>`;
    bindClose();
  }

  const helpHtml = () => `<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> di chuyển · <kbd>Space</kbd> nhảy · <kbd>Shift</kbd> lăn né (tiêu hao thể lực)<br>
    <kbd>Chuột trái</kbd> / <kbd>J</kbd> tấn công · <kbd>Chuột phải kéo</kbd> xoay camera · <kbd>Cuộn</kbd> zoom<br>
    <kbd>Q</kbd> kỹ năng 1 · <kbd>E</kbd> kỹ năng 2 · <kbd>R</kbd> <b>Tối thượng</b> · <kbd>F</kbd> nói chuyện / mở rương<br>
    <kbd>1</kbd> bình máu · <kbd>2</kbd> bình mana · <kbd>I</kbd> túi đồ/nguyên liệu · <kbd>K</kbd> <b>cây kỹ năng</b> · <kbd>L</kbd> nhiệm vụ · <kbd>M</kbd> bản đồ`;

  function updateTimeIcon() {
    const b = $('#btn-time'); if (!b) return;
    const m = G.settings.timeMode;
    b.innerHTML = ico(m === 'night' ? 'moon' : m === 'auto' ? 'compass' : 'sun', 'sm');
    b.title = `Ánh sáng: ${{ auto: 'Tự động', day: 'Ban ngày', dusk: 'Hoàng hôn', night: 'Ban đêm' }[m]}`;
  }
  function refreshInv() { if (lastPanel === 'inv') renderInv(); }
  function refreshQuest() {
    const p = G.p; if (!p) return;
    const t = $('#tracker');
    let id = G.pinnedQuest && p.quests[G.pinnedQuest] && p.quests[G.pinnedQuest].state !== 'done' ? G.pinnedQuest : null;
    if (!id) for (const s of ['ready', 'active']) { id = Object.keys(p.quests).find((q) => p.quests[q].state === s); if (id) break; }
    if (!id) {
      const av = Object.keys(QUESTS).find((q) => questAvailable(q));
      t.innerHTML = av ? `<div class="tq">${ico('scroll', 'sm')}<span>Nhiệm vụ mới</span></div>Gặp ${NPCS[QUESTS[av].giver].name} tại làng.` : `<div class="tq">${ico('crown', 'sm')}<span>Tự do khám phá</span></div>Săn tiền thưởng &amp; rèn Thần Binh.`;
    } else {
      const q = QUESTS[id], st = p.quests[id], pr = questProg(id);
      t.innerHTML = `<div class="tq">${ico('scroll', 'sm')}<span>${q.name}</span></div>` +
        (st.state === 'ready' ? `<span class="ok">Hoàn thành! Về gặp ${NPCS[q.giver].name}</span>` : q.obj.map((o, i) => `<div class="${pr[i] >= o.n ? 'ok' : ''}">${o.label}: ${Math.min(pr[i], o.n)}/${o.n}</div>`).join('') + `<i>${q.hint}</i>`);
    }
    if (lastPanel === 'quest') renderQuest();
  }
  function showDeath() { $('#death').classList.remove('hidden'); }
  function hideDeath() { $('#death').classList.add('hidden'); }
  function showEnding() {
    G.state = 'panel';
    $('#end-stats').innerHTML = `<span class="chip">Cấp: <b>${G.p.lvl}</b></span><span class="chip">Thời gian: <b>${fmtTime(G.time)}</b></span><span class="chip">Quái diệt: <b>${G.p.kills}</b></span><span class="chip">Đòn mạnh nhất: <b>${G.stats.maxHit}</b></span><span class="chip">Đã rèn: <b>${G.stats.crafted || 0}</b></span>`;
    $('#ending').classList.remove('hidden');
  }
  function showHud(v) { $hud.classList.toggle('hidden', !v); }

  return { toast, banner, zone, dialog, dialogAdvance, dialogKey, closeDialog, openPanel, closePanel, togglePanel, openShop, refreshInv, refreshQuest, showDeath, hideDeath, showEnding, showHud, update, buildSkills, helpHtml, render, updateTimeIcon };
}
