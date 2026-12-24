// LED 전광판: 낮은 해상도 화면(점 하나 = LED 하나)에 그린 뒤 둥근 점으로 키운다
export const COLORS = [['하늘','#7cc8ff'],['달빛','#fff0b8'],['노을','#ff9a66'],['새벽','#c9a8ff']];
const OFF = '#0a1430', calm = matchMedia('(prefers-reduced-motion:reduce)');
const F = {s:['12px Galmuri11,monospace',12], m:['15px Galmuri14,monospace',15]};
export const fontsReady = Promise.all([document.fonts.load(F.s[0],'가A'), document.fonts.load(F.m[0],'가A')]).catch(()=>{});
const mk = (w,h) => { const c = document.createElement('canvas'); c.width = Math.max(1,w); c.height = Math.max(1,h); return c; };
const meter = mk(1,1).getContext('2d');
const width = (t,f) => { meter.font = F[f][0]; return Math.ceil(meter.measureText(t).width); };
const cache = new Map();
function text(t, f, color) {   // 글자를 LED에 맞춰 또렷하게 (번진 가장자리는 켜거나 끈다)
  const k = f+color+t; if (cache.has(k)) return cache.get(k);
  const c = mk(width(t,f)+1, F[f][1]+2), g = c.getContext('2d',{willReadFrequently:true}); g.font = F[f][0]; g.fillStyle = color; g.textBaseline = 'alphabetic'; g.fillText(t, 0, F[f][1]-1);
  const d = g.getImageData(0,0,c.width,c.height); for (let i=3;i<d.data.length;i+=4) d.data[i] = d.data[i]>105?255:0; g.putImageData(d,0,0);
  if (cache.size>400) cache.clear(); cache.set(k,c); return c;
}
function wrap(t, f, max) {   // 되도록 띄어쓰기에서 줄을 바꾸고, 긴 낱말은 글자에서 자른다
  const out = []; let line = '';
  for (const w of t.split(' ')) { const next = line ? line+' '+w : w; if (width(next,f)<=max) { line = next; continue; } if (line) out.push(line); line = '';
    for (const ch of w) { if (line && width(line+ch,f)>max) { out.push(line); line = ''; } line += ch; } }
  if (line) out.push(line); return out;
}
const cloud = seed => { let r = seed; const rnd = () => (r = r*16807%2147483647)/2147483647, w = 34+rnd()*34|0, h = w*.42|0, c = mk(w,h), g = c.getContext('2d'); g.fillStyle = '#142a5c';
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) { const u = x/w, base = h*.92, bumps = [[.17,.74,.15],[.39,.5,.2],[.62,.58,.18],[.83,.76,.14]]; if (y<base && bumps.some(([a,b,s])=>((u-a)/s)**2+((y/h-b)/(s*2.4))**2<1)) g.fillRect(x,y,1,1); } return c; };

export class Led {
  constructor(canvas, {rows = 135, cols = 0, strip = false, preview = false} = {}) {
    Object.assign(this, {canvas, want:rows, wantCols:cols, strip, preview, items:[], queue:[], pos:[0,0,0], t0:0, i:-1, live:true, inset:0, foot:0}); this.g = canvas.getContext('2d',{alpha:false});
    this.clouds = [11,227,4021].map((s,i)=>({c:cloud(s), x:i*.37+.05, y:[.12,.5,.3][i], v:[1.1,.7,1.6][i]}));
    new ResizeObserver(()=>this.fit()).observe(canvas); this.fit(); fontsReady.then(()=>{ cache.clear(); this.show = null; });
    const loop = t => { if (t-(this.last||0) > 31) { const dt = Math.min(.1,(t-(this.last||t))/1000); this.last = t; this.draw(t/1000,dt); } requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  }
  fit() {
    const r = this.canvas.getBoundingClientRect(), d = Math.min(devicePixelRatio||1,2); if (!r.width) return;
    const tall = r.height>r.width, p = Math.max(2, Math.round(this.wantCols ? r.width*d/this.wantCols : tall&&!this.strip ? r.width*d/116 : this.strip ? r.height*d/this.want : Math.min(r.height*d/this.want,r.width*d/225)));
    this.p = p; this.C = Math.ceil(r.width*d/p); this.R = Math.max(12,Math.floor(r.height*d/p)); this.canvas.width = Math.round(r.width*d); this.canvas.height = Math.round(r.height*d);
    this.low = mk(this.C,this.R); this.lg = this.low.getContext('2d'); this.d = d; this.show = null;
    const m = mk(p,p), g = m.getContext('2d'); g.fillStyle = '#050a18'; g.fillRect(0,0,p,p); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(p/2,p/2,p*(p<4?.52:.43),0,7); g.fill(); this.mask = this.g.createPattern(m,'repeat');
  }
  set(items, fresh = []) { this.items = items; this.queue.push(...fresh.slice().reverse()); this.queue = this.queue.filter(m=>items.some(x=>x.id===m.id)); if (this.now && !this.now.hint && !items.some(x=>x.id===this.now.id)) this.now = this.show = null; }
  rowsOf() { return this.R>this.C?2:this.R>170?3:this.R>145?2:1; }
  next() {
    const q = this.queue.shift(); this.fresh = !!q; if (q) this.now = q;
    else if (!this.items.length) this.now = {hint:true, t:'구름을 보며 떠오른 말을 남겨 주세요', n:'', c:0};
    else { this.i = (this.i+1)%this.items.length; this.now = this.items[this.i]; } this.show = null; this.t0 = 0;
  }
  layout(m, w, h) {   // 짧은 글은 두 배로 크게
    const big = wrap(m.t,'s',Math.floor(w/2)); if (big.length*28<=h && big.length<=2) return {lines:big,f:'s',k:2,step:28};
    const mid = wrap(m.t,'m',w); if (mid.length*18<=h) return {lines:mid,f:'m',k:1,step:18}; return {lines:wrap(m.t,'s',w).slice(0,Math.max(1,h/13|0)),f:'s',k:1,step:13};
  }
  draw(t, dt) {
    if (!this.low) return; const g = this.lg, {C,R} = this, still = calm.matches; g.fillStyle = OFF; g.fillRect(0,0,C,R); g.imageSmoothingEnabled = false;
    if (this.strip) this.ticker(0, Math.round((R-13)/2), dt, still, C-this.inset);
    else {
      for (const c of this.clouds) { if (!still) c.x += c.v*dt/C; if (c.x>1.02) c.x = -c.c.width/C; g.drawImage(c.c, Math.round(c.x*C), Math.round(c.y*(R-c.c.height))); }
      let top = 4, bottom = R-4-this.foot;
      if (!this.preview) {
        const name = this.fresh&&(still||Math.floor(t*2)%2||t-this.t0>5) ? text('방금 도착한 감상','s','#ffffff') : this.fresh ? null : text('JUST CLOUD','s','#e8f3ff'); if (name) g.drawImage(name,4,3); const d = new Date(), clock = String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'), s = text(this.live?clock:'다시 연결 중','s',this.live?'#6f8fc9':'#ff9a66'); if (C-s.width-3>4+text('방금 도착한 감상','s','#ffffff').width+4) g.drawImage(s,C-s.width-3,3); else if (!this.live) { g.fillStyle = '#ff9a66'; g.fillRect(C-7,7,3,3); }
        g.fillStyle = '#1d3570'; g.fillRect(0,18,C,1); const n = this.rowsOf(); bottom = R-this.foot-n*16-2; g.fillRect(0,bottom,C,1); for (let i=0;i<n;i++) this.ticker(i,bottom+3+i*16,dt,still,C); top = 21; bottom -= 2;
      }
      if (!this.now) this.next(); const m = this.now, w = C-8-this.inset, h = bottom-top-(m.n?16:0);
      if (!this.show) { this.show = this.layout(m,w,h); this.t0 = t; } const {lines,f,k,step} = this.show, age = t-this.t0, hold = 6+m.t.length*.09, col = COLORS[m.c]?.[1]||COLORS[0][1];
      const full = lines.length*step+(m.n?16:0); let y = Math.max(top,Math.round(top+(bottom-top-full)/2)); const on = still||this.preview ? 1 : Math.min(1,age/.7), off = still||this.preview ? 0 : Math.max(0,(age-hold)/.5);
      g.save(); g.beginPath(); g.rect(Math.round(C*Math.min(1,off)),0,Math.round(C*on)-Math.round(C*Math.min(1,off)),R); g.clip();
      for (const l of lines) { const s = text(l,f,col); g.drawImage(s,4,y,s.width*k,s.height*k); y += step; }
      if (m.n) g.drawImage(text('- '+m.n,'s','#a9bde6'),4,y+2); g.restore();
      if (!this.preview && age>hold+.6) this.next();
    }
    const o = this.g, W = C*this.p, H = R*this.p, oy = (this.canvas.height-H)/2|0; o.fillStyle = '#050a18'; o.fillRect(0,0,this.canvas.width,this.canvas.height);
    o.imageSmoothingEnabled = false; o.drawImage(this.low,0,oy,W,H); o.save(); o.translate(0,oy); o.fillStyle = this.mask; o.fillRect(0,0,W,H); o.restore();
    o.imageSmoothingEnabled = true; o.globalCompositeOperation = 'lighter'; o.globalAlpha = .28; o.drawImage(this.low,0,oy,W,H); o.globalAlpha = 1; o.globalCompositeOperation = 'source-over';
  }
  ticker(i, y, dt, still, w) {
    const g = this.lg, src = this.items.length ? this.items : [{t:'감상을 남기면 이 자리에 흘러갑니다',n:'',c:0}], list = src.length>2 ? src.filter((_,j)=>j%3===i%3||src.length<6) : src; if (!list.length) return;
    const parts = []; for (const m of list) { parts.push(text(m.t,'s',COLORS[m.c]?.[1]||COLORS[0][1])); if (m.n) parts.push(text('- '+m.n,'s','#8aa2d6')); parts.push(null); }
    const total = parts.reduce((a,p)=>a+(p?p.width+6:20),0); if (!still) this.pos[i] = (this.pos[i]+[17,12,21][i]*dt)%total;
    g.save(); g.beginPath(); g.rect(0,0,w,this.R); g.clip(); let x = -Math.floor(this.pos[i])+(this.strip?4:i*30); while (x>0) x -= total;
    while (x<w) for (const p of parts) { if (!p) { x += 20; continue; } if (x<w && x+p.width>0) g.drawImage(p,x,y); x += p.width+6; } g.restore();
  }
}
