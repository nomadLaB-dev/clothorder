  // 見出しごとに、画像は左・解説は右に並べる
  (function(){
    var isH = function(e){ return /^H[234]$/.test(e.tagName); };
    document.querySelectorAll('.wrap, .wrap > div[class$="-s"]').forEach(function(parent){
      var kids = Array.prototype.slice.call(parent.children), i = 0;
      while(i < kids.length){
        if(!isH(kids[i])){ i++; continue; }
        var group = [], k = i + 1;
        while(k < kids.length && !isH(kids[k])){ group.push(kids[k]); k++; }
        var figs = group.filter(function(e){ return e.tagName === 'FIGURE'; });
        var rest = group.filter(function(e){ return e.tagName !== 'FIGURE'; });
        if(figs.length && rest.length){
          var box = document.createElement('div'); box.className = 'split';
          var l = document.createElement('div'); l.className = 'fig'; var fi = document.createElement('div'); fi.className = 'figin'; l.appendChild(fi);
          var r = document.createElement('div'); r.className = 'txt';
          parent.insertBefore(box, group[0]);
          figs.forEach(function(f){ fi.appendChild(f); });
          rest.forEach(function(e){ r.appendChild(e); });
          box.appendChild(l); box.appendChild(r);
        }
        i = k;
      }
    });
  })();

  // 画像に、赤い数字の目印を付ける（丸は、画像の左右の余白に出す。文字にかぶらない）
  var NS = 'http://www.w3.org/2000/svg', GUT = 38;
  function el(n, a){ var e = document.createElementNS(NS, n); for(var k in a) e.setAttribute(k, a[k]); return e; }
  var running = 1;   // ページ全体で、番号が重ならないように、通し番号にする
  document.querySelectorAll('figure[data-marks]').forEach(function(f){
    var im = f.querySelector('img'); if(!im) return;
    var w = document.createElement('div'); w.className = 'mk';
    var inner = document.createElement('div'); inner.className = 'mkin';
    im.parentNode.insertBefore(w, im); w.appendChild(inner); inner.appendChild(im);
    var svg = el('svg', {class: 'ov'}); inner.appendChild(svg);
    var start = running; running += f.dataset.marks.split(';').length;
    var pts = f.dataset.marks.split(';').map(function(p, i){
      var t = p.split(','); return {x: parseFloat(t[0]), y: parseFloat(t[1]), n: start + i};
    });
    function draw(){
      var W = im.clientWidth, H = im.clientHeight; if(!W || !H) return;
      svg.setAttribute('width', W + GUT * 2); svg.setAttribute('height', H);
      svg.setAttribute('viewBox', '0 0 ' + (W + GUT * 2) + ' ' + H);
      while(svg.firstChild) svg.removeChild(svg.firstChild);
      var sides = {L: [], R: []};
      pts.forEach(function(p){
        p.tx = GUT + W * p.x / 100; p.ty = H * p.y / 100;
        p.side = p.x <= 50 ? 'L' : 'R'; p.by = p.ty; sides[p.side].push(p);
      });
      ['L', 'R'].forEach(function(s){            // 丸どうしが重ならないように、ずらす
        var a = sides[s].sort(function(m, n){ return m.ty - n.ty; });
        for(var i = 1; i < a.length; i++){ if(a[i].by - a[i-1].by < 32) a[i].by = a[i-1].by + 32; }
      });
      pts.forEach(function(p){
        var bx = p.side === 'L' ? GUT / 2 : W + GUT + GUT / 2;
        var dx = p.tx - bx, dy = p.ty - p.by, dl = Math.sqrt(dx*dx + dy*dy) || 1, ex = p.tx - dx / dl * 5, ey = p.ty - dy / dl * 5;
        svg.appendChild(el('line', {x1: bx, y1: p.by, x2: ex, y2: ey, stroke: '#fff', 'stroke-width': 4, 'stroke-linecap': 'round', opacity: .8}));
        svg.appendChild(el('line', {x1: bx, y1: p.by, x2: ex, y2: ey, stroke: '#d6001c', 'stroke-width': 2, 'stroke-linecap': 'round', opacity: .85}));
        svg.appendChild(el('circle', {cx: p.tx, cy: p.ty, r: 5, fill: 'none', stroke: '#fff', 'stroke-width': 4.5}));
        svg.appendChild(el('circle', {cx: p.tx, cy: p.ty, r: 5, fill: 'none', stroke: '#d6001c', 'stroke-width': 2}));
        svg.appendChild(el('circle', {cx: bx, cy: p.by, r: 14, fill: '#d6001c', stroke: '#fff', 'stroke-width': 2}));
        var t = el('text', {x: bx, y: p.by + 5.5, 'text-anchor': 'middle', fill: '#fff', 'font-size': 16, 'font-weight': 700, 'font-family': 'sans-serif'});
        t.textContent = p.n; svg.appendChild(t);
      });
    }
    if(im.complete) draw(); else im.addEventListener('load', draw);
    if(window.ResizeObserver) new ResizeObserver(draw).observe(im); else window.addEventListener('resize', draw);
  });
  // 左の画像を、文章のスクロールに合わせて、ついてこさせる（長い画像は、少しずつ下へ動かす）
  var splits = Array.prototype.slice.call(document.querySelectorAll('.split'));
  var ticking = false;
  function follow(){
    ticking = false;
    var narrow = window.innerWidth <= 860, top = 88;
    splits.forEach(function(box){
      var fig = box.querySelector('.fig'), fi = box.querySelector('.figin');
      if(narrow){ fi.style.transform = ''; box.style.minHeight = ''; return; }
      var avail = fig.clientHeight, inner = fi.scrollHeight;
      if(inner <= avail + 2){ fi.style.transform = ''; box.style.minHeight = ''; return; }
      box.style.minHeight = inner + 'px';
      var range = box.offsetHeight - avail;
      var p = range > 0 ? Math.min(1, Math.max(0, (top - box.getBoundingClientRect().top) / range)) : 0;
      fi.style.transform = 'translateY(' + (-p * (inner - avail)) + 'px)';
    });
  }
  function req(){ if(!ticking){ ticking = true; requestAnimationFrame(follow); } }
  window.addEventListener('scroll', req, {passive: true});
  window.addEventListener('resize', req);
  window.addEventListener('load', req);
  document.querySelectorAll('.fig img').forEach(function(im){ if(!im.complete) im.addEventListener('load', req); });
  req();

  // 文字の大きさ
  var root = document.documentElement;
  var btns = document.querySelectorAll('.size button');
  function setFs(v){
    root.style.setProperty('--fs', v + 'px');
    btns.forEach(function(b){ b.classList.toggle('on', b.dataset.fs === String(v)); });
    try{ localStorage.setItem('manual-fs', v); }catch{}
  }
  btns.forEach(function(b){ b.addEventListener('click', function(){ setFs(b.dataset.fs); }); });
  try{ var s = localStorage.getItem('manual-fs'); if(s) setFs(s); }catch{}

  // 画像をひろげる
  var z = document.getElementById('zoom'), zi = z.querySelector('img');
  document.querySelectorAll('figure img').forEach(function(im){
    im.addEventListener('click', function(){ zi.src = im.src; zi.alt = im.alt; z.style.display = 'block'; });
  });
  z.addEventListener('click', function(){ z.style.display = 'none'; });
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape') z.style.display = 'none'; });
