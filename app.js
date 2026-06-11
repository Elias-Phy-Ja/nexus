'use strict';

/* ============================================================
   NEXUS — Lagezentrum
   Alle Datenquellen ohne API-Key, CORS-fähig.
   ============================================================ */

const CFG = {
  lat: 47.31, lon: 8.22, city: 'Fahrwangen',
  coins: ['bitcoin','ethereum','solana','cardano','ripple'],
  refresh: { weather: 600000, markets: 60000, news: 900000, tech: 600000 } // ms
};

const $  = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
const fmtNum = (n,d=2) => n==null ? '—' : Number(n).toLocaleString('de-CH',{minimumFractionDigits:d,maximumFractionDigits:d});
const fmtUSD = n => n>=1 ? '$'+fmtNum(n,2) : '$'+fmtNum(n,4);

/* ---------- NAVIGATION ---------- */
function showView(name){
  $$('.view').forEach(v=>v.classList.remove('active'));
  $$('.tab').forEach(t=>t.classList.remove('active'));
  const view = $('#view-'+name);
  if(view) view.classList.add('active');
  const tab = document.querySelector(`.tab[data-view="${name}"]`);
  if(tab) tab.classList.add('active');
  window.scrollTo({top:0,behavior:'smooth'});
  if(name==='markets') initMarketsDetail();
  if(name==='news')    loadNewsFull();
  if(name==='tech')    loadTechFull();
  if(name==='weather') loadWeatherDetail();
}
document.addEventListener('click', e=>{
  const el = e.target.closest('[data-view]');
  if(el){ showView(el.dataset.view); }
});

/* ---------- CLOCK ---------- */
function tickClock(){
  const now = new Date();
  $('#clock').textContent = now.toLocaleTimeString('de-CH',{hour12:false});
  $('#date').textContent = now.toLocaleDateString('de-CH',
    {weekday:'long',day:'2-digit',month:'long',year:'numeric'});
}
setInterval(tickClock,1000); tickClock();

/* ============================================================
   WETTER — Open-Meteo (kein Key)
   ============================================================ */
const WMO = {
  0:['Klar','sun'],1:['Überwiegend klar','sun'],2:['Teils bewölkt','cloud'],
  3:['Bedeckt','cloud'],45:['Nebel','fog'],48:['Reifnebel','fog'],
  51:['Leichter Niesel','rain'],53:['Niesel','rain'],55:['Starker Niesel','rain'],
  61:['Leichter Regen','rain'],63:['Regen','rain'],65:['Starker Regen','rain'],
  66:['Eisregen','rain'],67:['Starker Eisregen','rain'],
  71:['Leichter Schnee','snow'],73:['Schnee','snow'],75:['Starker Schnee','snow'],
  77:['Schneegriesel','snow'],80:['Regenschauer','rain'],81:['Regenschauer','rain'],
  82:['Heftige Schauer','rain'],85:['Schneeschauer','snow'],86:['Schneeschauer','snow'],
  95:['Gewitter','storm'],96:['Gewitter + Hagel','storm'],99:['Schweres Gewitter','storm']
};
const wxIcon = {sun:'☀️',cloud:'☁️',rain:'🌧️',snow:'❄️',fog:'🌫️',storm:'⛈️'};
function wxInfo(code,isDay=1){
  const w = WMO[code]||['Unbekannt','cloud'];
  let type = w[1];
  if(type==='sun'&&!isDay) return [w[0],'moon'];
  return [w[0],type];
}

async function loadWeather(){
  try{
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${CFG.lat}&longitude=${CFG.lon}`+
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,`+
      `wind_speed_10m,precipitation,is_day&hourly=temperature_2m,weather_code,`+
      `precipitation_probability&daily=temperature_2m_max,temperature_2m_min,`+
      `precipitation_probability_max,weather_code&timezone=auto&forecast_days=7`;
    const r = await fetch(u); const d = await r.json();
    const c = d.current;
    const [desc,type] = wxInfo(c.weather_code,c.is_day);
    $('#wxTemp').innerHTML = `${Math.round(c.temperature_2m)}<sup>°C</sup>`;
    $('#wxDesc').textContent = `${wxIcon[type]||''} ${desc}`;
    $('#wxFeels').textContent = `${Math.round(c.apparent_temperature)}°`;
    $('#wxWind').innerHTML  = `${Math.round(c.wind_speed_10m)} <small>km/h</small>`;
    $('#wxHum').innerHTML   = `${c.relative_humidity_2m}<small>%</small>`;
    const nextRain = d.hourly.precipitation_probability?.[new Date().getHours()] ?? 0;
    $('#wxRain').innerHTML  = `${nextRain}<small>%</small>`;
    animateWeather(type, c.is_day);

    // next 8 hours
    const hrs = d.hourly.time, now = Date.now();
    let idx = hrs.findIndex(t=>new Date(t).getTime()>=now);
    if(idx<0) idx=0;
    const html = [];
    for(let i=idx;i<idx+8 && i<hrs.length;i++){
      const [,t] = wxInfo(d.hourly.weather_code[i],
        (new Date(hrs[i]).getHours()>6 && new Date(hrs[i]).getHours()<21)?1:0);
      html.push(`<div class="wx-hr"><div class="h">${new Date(hrs[i]).getHours()}h</div>
        <div class="i">${wxIcon[t]||'·'}</div>
        <div class="t">${Math.round(d.hourly.temperature_2m[i])}°</div></div>`);
    }
    $('#wxHourly').innerHTML = html.join('');
    window._wxDaily = d.daily; window._wxHourly = d.hourly;
    window._wxNow = {temp:Math.round(c.temperature_2m), desc, feels:Math.round(c.apparent_temperature),
      wind:Math.round(c.wind_speed_10m), rain:nextRain, city:CFG.city,
      max:Math.round(d.daily.temperature_2m_max[0]), min:Math.round(d.daily.temperature_2m_min[0])};
  }catch(e){ $('#wxDesc').textContent = '⚠ Wetterdaten nicht erreichbar'; }
}

/* ---------- CANVAS WETTER-ANIMATION (signature) ---------- */
let wxRAF=null, wxState={type:'cloud',day:1,parts:[]};
function animateWeather(type,isDay){
  const cv = $('#wxCanvas'); if(!cv) return;
  const ctx = cv.getContext('2d');
  function resize(){ cv.width=cv.offsetWidth*devicePixelRatio; cv.height=cv.offsetHeight*devicePixelRatio;
    ctx.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0); }
  resize();
  wxState.type=type; wxState.day=isDay;
  const W=()=>cv.offsetWidth, H=()=>cv.offsetHeight;

  // build particles
  wxState.parts=[];
  const n = (type==='rain'||type==='storm')?90 : (type==='snow')?60 : 0;
  for(let i=0;i<n;i++) wxState.parts.push({
    x:Math.random()*W(), y:Math.random()*H(),
    s:type==='snow'?(1+Math.random()*2):(4+Math.random()*8),
    v:type==='snow'?(0.4+Math.random()*0.8):(3+Math.random()*4),
    o:0.3+Math.random()*0.5, dx:type==='snow'?(Math.random()-0.5)*0.4:0.6
  });
  let cloudX=0, flash=0, t=0;
  const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;

  function frame(){
    t+=0.016;
    ctx.clearRect(0,0,W(),H());
    // sky gradient by day/night
    const g = ctx.createLinearGradient(0,0,0,H());
    if(isDay){ g.addColorStop(0,'#27374d'); g.addColorStop(1,'#0e1521'); }
    else { g.addColorStop(0,'#10182a'); g.addColorStop(1,'#080c16'); }
    ctx.fillStyle=g; ctx.fillRect(0,0,W(),H());

    // sun / moon
    if(type==='sun'){
      const cx=W()*0.78, cy=H()*0.32, r=isDay?26:20;
      if(isDay){
        const sg=ctx.createRadialGradient(cx,cy,4,cx,cy,r*2.4);
        sg.addColorStop(0,'rgba(255,214,120,.9)'); sg.addColorStop(1,'rgba(255,214,120,0)');
        ctx.fillStyle=sg; ctx.beginPath(); ctx.arc(cx,cy,r*2.4,0,7); ctx.fill();
        ctx.fillStyle='#ffd96b';
      } else ctx.fillStyle='#dfe7f5';
      ctx.beginPath(); ctx.arc(cx,cy,r,0,7); ctx.fill();
      if(!isDay){ ctx.fillStyle='#10182a'; ctx.beginPath(); ctx.arc(cx+8,cy-5,r,0,7); ctx.fill(); }
    }
    if(type==='moon'){
      const cx=W()*0.78, cy=H()*0.3;
      ctx.fillStyle='#dfe7f5'; ctx.beginPath(); ctx.arc(cx,cy,20,0,7); ctx.fill();
      ctx.fillStyle=isDay?'#27374d':'#10182a'; ctx.beginPath(); ctx.arc(cx+8,cy-5,20,0,7); ctx.fill();
    }

    // clouds
    if(['cloud','rain','snow','storm','fog'].includes(type)){
      if(!reduce) cloudX=(cloudX+0.15)%(W()+200);
      const drawCloud=(bx,by,sc,al)=>{
        ctx.fillStyle=`rgba(${type==='fog'?'150,160,175':'70,82,100'},${al})`;
        [[0,0,26],[24,-10,30],[52,0,26],[26,8,30]].forEach(([dx,dy,rr])=>{
          ctx.beginPath(); ctx.arc(bx+dx*sc,by+dy*sc,rr*sc,0,7); ctx.fill();
        });
      };
      drawCloud(cloudX-120,H()*0.32,1,.55);
      drawCloud(((cloudX*0.6)+W()*0.4)%(W()+200)-120,H()*0.22,0.7,.4);
    }

    // precipitation
    if(n>0){
      wxState.parts.forEach(p=>{
        if(type==='snow'){
          ctx.fillStyle=`rgba(255,255,255,${p.o})`;
          ctx.beginPath(); ctx.arc(p.x,p.y,p.s,0,7); ctx.fill();
          if(!reduce){ p.y+=p.v; p.x+=Math.sin(t+p.y*0.05)*p.dx; }
        } else {
          ctx.strokeStyle=`rgba(140,180,230,${p.o})`; ctx.lineWidth=1.2;
          ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineTo(p.x-p.dx*2,p.y+p.s); ctx.stroke();
          if(!reduce){ p.y+=p.v*2.5; p.x+=p.dx; }
        }
        if(p.y>H()){ p.y=-10; p.x=Math.random()*W(); }
      });
    }
    // lightning
    if(type==='storm' && !reduce){
      if(Math.random()<0.006) flash=1;
      if(flash>0){ ctx.fillStyle=`rgba(220,230,255,${flash*0.5})`; ctx.fillRect(0,0,W(),H()); flash-=0.05; }
    }
    // fog overlay
    if(type==='fog'){
      ctx.fillStyle='rgba(160,170,185,0.12)'; ctx.fillRect(0,0,W(),H());
    }
    if(!reduce) wxRAF=requestAnimationFrame(frame);
  }
  if(wxRAF) cancelAnimationFrame(wxRAF);
  frame();
  window.addEventListener('resize',resize,{once:true});
}

/* ---------- WEATHER DETAIL CHARTS ---------- */
let weekChart=null, dayChart=null;
function loadWeatherDetail(){
  if(!window._wxDaily) return;
  const d=window._wxDaily, h=window._wxHourly;
  const days=d.time.map(t=>new Date(t).toLocaleDateString('de-CH',{weekday:'short'}));
  weekChart?.destroy();
  weekChart=new Chart($('#wxWeekChart'),{type:'line',data:{labels:days,datasets:[
    {label:'Max °C',data:d.temperature_2m_max,borderColor:'#F5A623',backgroundColor:'rgba(245,166,35,.08)',fill:true,tension:.4},
    {label:'Min °C',data:d.temperature_2m_min,borderColor:'#5B9DFF',backgroundColor:'rgba(91,157,255,.08)',fill:true,tension:.4}
  ]},options:chartOpts()});
  const hl=h.time.slice(0,24).map(t=>new Date(t).getHours()+'h');
  dayChart?.destroy();
  dayChart=new Chart($('#wxDayChart'),{type:'line',data:{labels:hl,datasets:[
    {label:'°C',data:h.temperature_2m.slice(0,24),borderColor:'#3DDC97',backgroundColor:'rgba(61,220,151,.1)',fill:true,tension:.4}
  ]},options:chartOpts()});
}
$('#wxSearchBtn').addEventListener('click',geoSearch);
$('#wxSearch').addEventListener('keydown',e=>{if(e.key==='Enter')geoSearch();});
async function geoSearch(){
  const q=$('#wxSearch').value.trim();
  const box=$('#geoResults');
  if(!q){ box.innerHTML=''; return; }
  box.innerHTML=`<div class="loading"><div class="loader-dots"><span></span><span></span><span></span></div></div>`;
  try{
    // count=8, ohne language-Filter zuerst (findet mehr kleine Orte), Fallback auf Englisch
    let d=await geoFetch(q,'de');
    if(!d.results?.length) d=await geoFetch(q,'en');
    if(!d.results?.length){
      box.innerHTML=`<div class="err">Kein Ort für „${esc(q)}" gefunden. Tipp: Schreibweise prüfen oder grössere Stadt in der Nähe suchen.</div>`;
      return;
    }
    box.innerHTML=d.results.map((g,i)=>{
      const region=[g.admin1,g.country].filter(Boolean).join(', ');
      return `<button class="geo-hit" data-i="${i}">
        <span style="display:flex;flex-direction:column;gap:3px">
          <b>${esc(g.name)}</b><span>${esc(region)}</span></span>
        <span class="pin">${g.latitude.toFixed(2)}°, ${g.longitude.toFixed(2)}° →</span>
      </button>`;
    }).join('');
    window._geoHits=d.results;
    box.querySelectorAll('.geo-hit').forEach(btn=>{
      btn.addEventListener('click',()=>selectPlace(window._geoHits[+btn.dataset.i]));
    });
  }catch(e){
    box.innerHTML=`<div class="err">⚠ Ortssuche nicht erreichbar.
      <button onclick="geoSearch()">erneut</button></div>`;
  }
}
function geoFetch(q,lang){
  return fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=${lang}&format=json`)
    .then(r=>r.json());
}
async function selectPlace(g){
  if(!g) return;
  CFG.lat=g.latitude; CFG.lon=g.longitude; CFG.city=g.name;
  $('#wxCity').textContent=g.name;
  $('#wxCoord').textContent=`${g.latitude.toFixed(2)}°N ${g.longitude.toFixed(2)}°E`;
  $('#geoResults').innerHTML=`<div class="geo-hit" style="cursor:default;border-color:var(--signal-dim)">
    <span style="display:flex;flex-direction:column;gap:3px"><b>${esc(g.name)}</b>
    <span>aktiv · ${[g.admin1,g.country].filter(Boolean).join(', ')}</span></span>
    <span class="pin">✓ gesetzt</span></div>`;
  await loadWeather(); loadWeatherDetail();
}

/* ============================================================
   MÄRKTE — CoinGecko (kein Key)
   ============================================================ */
async function loadMarkets(){
  try{
    const u=`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=`+
      CFG.coins.join(',')+`&order=market_cap_desc&sparkline=true&price_change_percentage=24h`;
    const r=await fetch(u); const d=await r.json();
    window._coins=d;
    $('#mktList').classList.remove('loading');$('#mktList').classList.add('reveal');
    $('#mktList').innerHTML=d.map(c=>{
      const up=c.price_change_percentage_24h>=0;
      return `<div class="mkt-row">
        <div class="mkt-ico"><img src="${c.image}" alt="${c.symbol}" loading="lazy"></div>
        <div class="mkt-name"><b>${c.name}</b><span>${c.symbol}</span></div>
        <canvas class="mkt-spark" data-spark="${c.id}"></canvas>
        <div class="mkt-px"><div class="p">${fmtUSD(c.current_price)}</div>
          <div class="c ${up?'up':'down'}">${up?'▲':'▼'} ${Math.abs(c.price_change_percentage_24h).toFixed(2)}%</div></div>
      </div>`;
    }).join('');
    d.forEach(c=>drawSpark(c));
  }catch(e){
    $('#mktList').innerHTML=`<div class="err">⚠ Marktdaten nicht erreichbar
      <button onclick="loadMarkets()">erneut</button></div>`;
  }
}
function drawSpark(c){
  const cv=document.querySelector(`[data-spark="${c.id}"]`); if(!cv)return;
  const pts=c.sparkline_in_7d?.price||[]; if(!pts.length)return;
  cv.width=80*devicePixelRatio; cv.height=32*devicePixelRatio;
  const ctx=cv.getContext('2d'); ctx.scale(devicePixelRatio,devicePixelRatio);
  const min=Math.min(...pts),max=Math.max(...pts),up=c.price_change_percentage_24h>=0;
  const col=up?'#3DDC97':'#E5484D';
  ctx.beginPath();
  pts.forEach((p,i)=>{
    const x=(i/(pts.length-1))*80, y=30-((p-min)/(max-min||1))*28;
    i?ctx.lineTo(x,y):ctx.moveTo(x,y);
  });
  ctx.strokeStyle=col; ctx.lineWidth=1.4; ctx.stroke();
}

/* ---------- MARKETS DETAIL ---------- */
let coinChart=null, mktInit=false;
function initMarketsDetail(){
  if(!window._coins) return;
  if(!mktInit){
    $('#coinSelect').innerHTML=window._coins.map(c=>`<option value="${c.id}">${c.name} (${c.symbol.toUpperCase()})</option>`).join('');
    $('#coinSelect').addEventListener('change',loadCoinChart);
    $('#rangeSelect').addEventListener('change',loadCoinChart);
    mktInit=true;
  }
  loadCoinChart();
}
async function loadCoinChart(){
  const id=$('#coinSelect').value, days=$('#rangeSelect').value;
  const c=window._coins.find(x=>x.id===id);
  $('#coinTitle').textContent=c?`${c.name} · ${fmtUSD(c.current_price)}`:'—';
  try{
    const r=await fetch(`https://api.coingecko.com/api/v3/coins/${id}/market_chart?vs_currency=usd&days=${days}`);
    const d=await r.json();
    const pts=d.prices, fmt=days==='1'?{hour:'2-digit'}:{day:'2-digit',month:'short'};
    const labels=pts.map(p=>new Date(p[0]).toLocaleDateString('de-CH',fmt));
    const up=pts[pts.length-1][1]>=pts[0][1];
    coinChart?.destroy();
    coinChart=new Chart($('#coinChart'),{type:'line',data:{labels,datasets:[{
      data:pts.map(p=>p[1]),borderColor:up?'#3DDC97':'#E5484D',
      backgroundColor:up?'rgba(61,220,151,.08)':'rgba(229,72,77,.08)',
      fill:true,tension:.3,pointRadius:0,borderWidth:2}]},options:chartOpts(true)});
    if(c) $('#coinStats').innerHTML=`
      <div class="coin-stat"><div class="k">Marktkap.</div><div class="v">$${(c.market_cap/1e9).toFixed(1)}B</div></div>
      <div class="coin-stat"><div class="k">24h Hoch</div><div class="v">${fmtUSD(c.high_24h)}</div></div>
      <div class="coin-stat"><div class="k">24h Tief</div><div class="v">${fmtUSD(c.low_24h)}</div></div>
      <div class="coin-stat"><div class="k">Volumen</div><div class="v">$${(c.total_volume/1e9).toFixed(2)}B</div></div>`;
  }catch(e){ $('#coinTitle').textContent='⚠ Daten nicht erreichbar (Limit?)'; }
}

/* ============================================================
   WELTGESCHEHEN + TECH — Hacker News (kein Key)
   ============================================================ */
async function hnTop(n=30){
  const ids=await (await fetch('https://hacker-news.firebaseio.com/v0/topstories.json')).json();
  const items=await Promise.all(ids.slice(0,n).map(id=>
    fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`).then(r=>r.json())));
  return items.filter(Boolean);
}
function domainOf(u){ try{return new URL(u).hostname.replace('www.','');}catch{return 'news.ycombinator.com';} }
function ago(ts){ const m=Math.floor((Date.now()/1000-ts)/60);
  return m<60?`vor ${m}min`:m<1440?`vor ${Math.floor(m/60)}h`:`vor ${Math.floor(m/1440)}d`; }

async function loadNews(){
  try{
    const items=(await hnTop(12)).filter(i=>i.url);
    window._news=items;
    $('#newsList').classList.remove('loading');$('#newsList').classList.add('reveal');
    $('#newsList').innerHTML=items.slice(0,5).map(i=>newsCard(i)).join('');
    buildTicker(items);
  }catch(e){ $('#newsList').innerHTML=`<div class="err">⚠ News nicht erreichbar
    <button onclick="loadNews()">erneut</button></div>`; }
}
function newsCard(i){
  return `<a class="news-item" href="${i.url}" target="_blank" rel="noopener">
    <div class="meta"><span class="src">${domainOf(i.url)}</span><span>${ago(i.time)}</span>
      <span>▲ ${i.score}</span></div>
    <h3>${esc(i.title)}</h3></a>`;
}
function esc(s){ return (s||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

function buildTicker(items){
  const make=i=>`<a class="ticker-item" href="${i.url}" target="_blank" rel="noopener"><b>${esc(i.title)}</b> · ${domainOf(i.url)}</a>`;
  const t=items.slice(0,10).map(make).join('');
  $('#ticker').innerHTML=t+t; // duplicate for seamless loop
}

async function loadNewsFull(){
  if(!window._news){ await loadNews(); }
  renderNewsFull(window._news||[]);
}
function renderNewsFull(items){
  $('#newsFull').innerHTML = items.length?items.map(newsCard).join('')
    : `<div class="err">Keine Treffer.</div>`;
}
$('#newsSearchBtn')?.addEventListener('click',doNewsSearch);
$('#newsSearch')?.addEventListener('keydown',e=>{if(e.key==='Enter')doNewsSearch();});
async function doNewsSearch(){
  const q=$('#newsSearch').value.trim().toLowerCase();
  if(!q){ renderNewsFull(window._news||[]); return; }
  // HN Algolia search (kein Key)
  try{
    const r=await fetch(`https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=story&hitsPerPage=20`);
    const d=await r.json();
    const items=d.hits.filter(h=>h.url).map(h=>({title:h.title,url:h.url,score:h.points,time:h.created_at_i}));
    renderNewsFull(items);
  }catch(e){ $('#newsFull').innerHTML=`<div class="err">⚠ Suche nicht erreichbar.</div>`; }
}

/* ---------- TECH (HN, gefiltert auf tech/security domains) ---------- */
async function loadTech(){
  try{
    const items=(await hnTop(30)).filter(i=>i.url);
    window._tech=items;
    $('#techList').classList.remove('loading');$('#techList').classList.add('reveal');
    $('#techList').innerHTML=items.slice(0,4).map(newsCard).join('');
  }catch(e){ $('#techList').innerHTML=`<div class="err">⚠ nicht erreichbar</div>`; }
}
async function loadTechFull(){
  if(!window._tech) await loadTech();
  $('#techFull').innerHTML=(window._tech||[]).slice(0,15).map(newsCard).join('');
  loadCVEFull();
}

/* ============================================================
   CVE — Shodan CVEDB (kein Key, CORS-fähig)
   ============================================================ */
async function loadCVE(target='#cveList', limit=4){
  const el=$(target); if(!el) return;
  try{
    // neueste Vulnerabilities, nach Veröffentlichung sortiert
    const r=await fetch('https://cvedb.shodan.io/cves?sort_by_epss=false&limit=20');
    const d=await r.json();
    let arr=(d.cves||d.results||d||[]).map(normalizeCVE).filter(x=>x.id);
    if(!arr.length) throw 0;
    window._cves=arr;
    el.classList.remove('loading');
    renderCVE(target,arr.slice(0,limit));
  }catch(e){
    el.innerHTML=`<div class="err">⚠ CVE-Feed momentan nicht erreichbar.
      <button onclick="loadCVE('${target}',${limit})">erneut</button></div>`;
  }
}
function normalizeCVE(rec){
  return {
    id: rec.cve_id || rec.id,
    desc: rec.summary || rec.description || 'Keine Beschreibung verfügbar.',
    score: rec.cvss ?? rec.cvss_v3 ?? rec.cvss_v2 ?? null,
    kev: rec.kev === true
  };
}
function renderCVE(target,arr){
  $(target).classList.add('reveal');
  $(target).innerHTML=arr.map(rec=>{
    const score=rec.score;
    let sev='med',lbl='Info';
    if(score>=9){sev='crit';lbl='Kritisch';}
    else if(score>=7){sev='high';lbl='Hoch';}
    else if(score>0){sev='med';lbl='Mittel';}
    const kev=rec.kev?`<span class="sev sev-crit" title="Known Exploited">⚡ KEV</span>`:'';
    return `<div class="cve"><div class="top">
      <a class="id" href="https://www.cve.org/CVERecord?id=${rec.id}" target="_blank" rel="noopener">${rec.id}</a>
      <span style="display:flex;gap:6px">${kev}
        <span class="sev sev-${sev}">${score?score+' · ':''}${lbl}</span></span></div>
      <p>${esc(rec.desc)}</p></div>`;
  }).join('');
}
function loadCVEFull(){ if(window._cves) renderCVE('#cveFull',window._cves.slice(0,12)); else loadCVE('#cveFull',12); }

/* ============================================================
   CHART STYLING
   ============================================================ */
function chartOpts(currency=false){
  return {responsive:true,maintainAspectRatio:false,resizeDelay:120,
    interaction:{intersect:false,mode:'index'},
    plugins:{legend:{labels:{color:'#7C8896',font:{family:'JetBrains Mono',size:10},
      boxWidth:10,padding:14}},
      tooltip:{backgroundColor:'#10141C',borderColor:'#2A3340',borderWidth:1,
        titleColor:'#E6EAF0',bodyColor:'#7C8896',titleFont:{family:'JetBrains Mono'},
        bodyFont:{family:'JetBrains Mono'},padding:10,
        callbacks:currency?{label:c=>' '+fmtUSD(c.parsed.y)}:{}}},
    scales:{x:{grid:{color:'rgba(31,38,48,.6)'},ticks:{color:'#4D5765',
      font:{family:'JetBrains Mono',size:9},maxTicksLimit:8}},
      y:{grid:{color:'rgba(31,38,48,.6)'},ticks:{color:'#4D5765',
        font:{family:'JetBrains Mono',size:9}}}}};
}

/* ============================================================
   LAGEBERICHT — Zusammenfassung aus echten Live-Daten
   ============================================================ */
function buildBriefing(){
  const parts=[], chips=[];
  const wx=window._wxNow, coins=window._coins, news=window._news, cves=window._cves;

  // Tageszeit-Gruss
  const h=new Date().getHours();
  const greet = h<5?'Mitten in der Nacht':h<11?'Guten Morgen':h<14?'Mittags':h<18?'Guten Tag':h<22?'Guten Abend':'Späte Stunde';

  // Wetter
  if(wx){
    parts.push(`${greet}. In <b>${esc(wx.city)}</b> sind es aktuell <b>${wx.temp}°C</b> (${wx.desc.replace(/^[^\s]+\s/,'')}), `+
      `gefühlt ${wx.feels}°, Höchstwert heute ${wx.max}°.` +
      (wx.rain>=50?` <span class="warn">Regenwahrscheinlichkeit ${wx.rain}%</span> — Schirm einpacken.`:
       wx.wind>=30?` <span class="warn">Wind bis ${wx.wind} km/h.</span>`:''));
    chips.push({view:'weather',ic:'◷',label:`${wx.temp}° ${esc(wx.city)}`});
  }

  // Märkte
  if(coins?.length){
    const sorted=[...coins].sort((a,b)=>Math.abs(b.price_change_percentage_24h)-Math.abs(a.price_change_percentage_24h));
    const mover=sorted[0];
    const up=mover.price_change_percentage_24h>=0;
    const btc=coins.find(c=>c.id==='bitcoin');
    let s=`An den Kryptomärkten `;
    if(btc) s+=`steht Bitcoin bei <b>${fmtUSD(btc.current_price)}</b> (${btc.price_change_percentage_24h>=0?'+':''}${btc.price_change_percentage_24h.toFixed(1)}%). `;
    s+=`Grösste Bewegung: <b>${mover.name}</b> ${up?'<b>+':'<span class="crit">'}${Math.abs(mover.price_change_percentage_24h).toFixed(1)}%${up?'</b>':'</span>'} in 24 Stunden.`;
    parts.push(s);
    if(btc) chips.push({view:'markets',ic:'◈',label:`BTC ${fmtUSD(btc.current_price)}`});
  }

  // Weltgeschehen
  if(news?.length){
    parts.push(`Im Weltgeschehen diskutiert wird gerade: „<b>${esc(news[0].title)}</b>" — und ${news.length-1} weitere Schlagzeilen warten in der Übersicht.`);
    chips.push({view:'news',ic:'⊹',label:`${news.length} Schlagzeilen`});
  }

  // Security
  if(cves?.length){
    const crit=cves.filter(c=>c.score>=9).length;
    const kev=cves.filter(c=>c.kev).length;
    let s=`Auf der Sicherheitsseite wurden <b>${cves.length}</b> neue Schwachstellen erfasst`;
    if(crit) s+=`, davon <span class="crit">${crit} kritisch</span>`;
    if(kev) s+=`, <span class="crit">${kev} aktiv ausgenutzt (KEV)</span>`;
    s+='.';
    parts.push(s);
    chips.push({view:'tech',ic:'⚠',label:`${cves.length} CVEs${kev?' · '+kev+' KEV':''}`});
  }

  if(!parts.length){
    $('#briefText').innerHTML=`<span class="warn">Einige Quellen sind noch nicht erreichbar.</span> Sieh dir die einzelnen Bereiche an.`;
    return;
  }

  $('#briefStamp').textContent='aktualisiert '+new Date().toLocaleTimeString('de-CH',{hour:'2-digit',minute:'2-digit'});
  typeBriefing(parts.join(' '));

  // chips
  $('#briefChips').innerHTML=chips.map(c=>
    `<button class="bchip" data-view="${c.view}"><span class="ic">${c.ic}</span> <b>${c.label}</b></button>`).join('');
}

function typeBriefing(html){
  const el=$('#briefText');
  const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
  if(reduce){ el.innerHTML=html; return; }
  // Tippeffekt: HTML-Tags überspringen, nur sichtbaren Text einzeln einblenden
  el.innerHTML='<span class="typing"></span>';
  const span=el.firstChild;
  let i=0, buf='';
  function step(){
    if(i>=html.length){ el.innerHTML=html; return; }
    const ch=html[i];
    if(ch==='<'){ const close=html.indexOf('>',i); buf+=html.slice(i,close+1); i=close+1; }
    else { buf+=ch; i++; }
    span.innerHTML=buf;
    setTimeout(step, ch==='>'||ch===' '?6:14);
  }
  step();
}
async function boot(){
  const steps=[
    ['Verbinde mit Open-Meteo…', loadWeather],
    ['Lade Marktdaten…',          loadMarkets],
    ['Hole Weltgeschehen…',       loadNews],
    ['Synchronisiere Tech-Feed…', loadTech],
    ['Prüfe Schwachstellen…',     loadCVE],
  ];
  const bar=$('#splashBar'), status=$('#splashStatus');
  for(let i=0;i<steps.length;i++){
    status.innerHTML=steps[i][0];
    bar.style.width=`${Math.round(((i+1)/steps.length)*100)}%`;
    try{ await steps[i][1](); }catch(e){}
    await new Promise(r=>setTimeout(r,180)); // kurze sichtbare Pause
  }
  status.innerHTML='<b>Bereit.</b>';
  buildBriefing();
  await new Promise(r=>setTimeout(r,350));
  $('#splash').classList.add('gone');

  setInterval(()=>{ loadWeather().then(buildBriefing); }, CFG.refresh.weather);
  setInterval(()=>{ loadMarkets().then(buildBriefing); }, CFG.refresh.markets);
  setInterval(()=>{ loadNews().then(buildBriefing); },    CFG.refresh.news);
  setInterval(loadTech,    CFG.refresh.tech);
  setInterval(()=>{ loadCVE().then(buildBriefing); },     CFG.refresh.tech);
}
boot();
