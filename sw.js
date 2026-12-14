/* Ainda vou — guarda os arquivos do app no aparelho pra abrir rápido e funcionar sem internet,
   e manda o resumo diário de avisos (eventos acabando, roteiros e shows de hoje e de amanhã) com o app fechado.
   As capas dos cards ficam guardadas à parte (aindavou-capas) e não são apagadas quando o app atualiza. */
const CACHE = 'aindavou-v11', DADOS = 'aindavou-dados', CAPAS = 'aindavou-capas';
const SHELL = ['./', './index.html', './style.css', './app.js', './config.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './favicon.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![CACHE, DADOS, CAPAS].includes(k)).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('/__dados.json') || u.pathname.includes('/__capa/')) return;
  e.respondWith(
    fetch(e.request.mode === 'navigate' ? e.request : new Request(e.request, { cache: 'no-cache' })).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});

/* ---------- avisos ---------- */
self.addEventListener('periodicsync', e => { if (e.tag === 'aindavou-diario') e.waitUntil(resumo()); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) if (c.url.startsWith(self.registration.scope)) { await c.focus(); try { await c.navigate(url); } catch {} return; }
    await self.clients.openWindow(url);
  })());
});
const hojeSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const entre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
async function resumo() {
  const c = await caches.open(DADOS), r = await c.match('./__dados.json'); if (!r) return;
  const d = await r.json(); if (!d.notif) return;
  const hoje = hojeSP(), sent = d.sent || {}, msgs = [];
  for (const p of d.places || []) {
    const n = p.ate ? entre(hoje, p.ate) : null, m = p.inicio ? entre(hoje, p.inicio) : null, url = './?lugar=' + encodeURIComponent(p.id);
    if (n != null && n >= 0 && n <= 3) msgs.push({ tag: 'ate-' + p.id, title: n === 0 ? `Último dia: ${p.nome}` : `${p.nome} acaba em ${n} dia${n > 1 ? 's' : ''}`, body: 'Ainda dá tempo de ir. Toque pra ver.', url });
    if (m === 0) msgs.push({ tag: 'ini-' + p.id, title: `Começa hoje: ${p.nome}`, body: 'Toque pra ver os detalhes.', url });
  }
  for (const rt of d.roteiros || []) (rt.dias || []).forEach((dia, i) => {
    if (!dia.d || !dia.n) return; const n = entre(hoje, dia.d); if (n !== 0 && n !== 1) return;
    msgs.push({ tag: `rot-${rt.id}-${i}-${n}`, title: `${n ? 'Amanhã' : 'Hoje'}: ${rt.emoji} ${rt.nome}`,
      body: `${dia.n} parada${dia.n > 1 ? 's' : ''}${dia.primeiro ? `, começando por ${dia.primeiro}${dia.h ? ' às ' + dia.h : ''}` : ''}.`, url: './?roteiro=' + encodeURIComponent(rt.id), lat: dia.lat, lng: dia.lng, dia: dia.d });
  });
  for (const s of d.shows || []) {
    if (!s.data) continue; const n = entre(hoje, s.data); if (n !== 0 && n !== 1) continue;
    msgs.push({ tag: `show-${s.id}-${n}`, title: `${n ? 'Amanhã tem show' : 'Hoje tem show'}: ${s.nome}`, body: `${s.hora ? 'Às ' + s.hora : 'Confira o horário'}${s.local ? ', em ' + s.local : ''}. Toque pra ver o ingresso.`, url: './?show=' + encodeURIComponent(s.id) });
  }
  for (const m of msgs) {
    if (sent[m.tag] === hoje) continue;
    if (m.lat != null) try {
      const w = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${m.lat}&longitude=${m.lng}&daily=temperature_2m_max,precipitation_probability_max&timezone=America%2FSao_Paulo&start_date=${m.dia}&end_date=${m.dia}`)).json();
      const p = w.daily?.precipitation_probability_max?.[0], t = w.daily?.temperature_2m_max?.[0];
      if (t != null) m.body += ` Previsão: máxima de ${Math.round(t)}°${p != null ? `, ${p}% de chance de chuva` : ''}.${p >= 50 ? ' Leve guarda-chuva!' : ''}`;
    } catch {}
    await self.registration.showNotification(m.title, { body: m.body, tag: m.tag, icon: 'icon-192.png', badge: 'icon-192.png', data: { url: m.url } });
    sent[m.tag] = hoje;
  }
  for (const k of Object.keys(sent)) if (entre(sent[k], hoje) > 10) delete sent[k];
  d.sent = sent;
  await c.put('./__dados.json', new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json' } }));
}
