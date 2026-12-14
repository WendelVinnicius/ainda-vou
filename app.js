/* Ainda vou — app.js
   Seus lugares pra conhecer: mapa do Google com sua localização ao vivo, "O que fazer hoje", roteiros com rota,
   previsão do tempo, avisos e os dados numa planilha do Google Sheets que fica na sua conta. */
(() => {
'use strict';

/* ---------- configuração ---------- */
const CFG = window.AINDAVOU_CONFIG || {};
const okKey = v => typeof v === 'string' && !!v.trim() && !/COLE_AQUI/i.test(v);
const HAS_MAPS = okKey(CFG.MAPS_API_KEY), HAS_AUTH = okKey(CFG.OAUTH_CLIENT_ID);
const MODE = HAS_AUTH ? 'google' : 'local';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE = 'https://www.googleapis.com/drive/v3/files', SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets', SPREAD = 'application/vnd.google-apps.spreadsheet';
const LS = 'aindavou:v2';

/* ---------- trava de uso do Google: conta por mês, em cada aparelho ----------
   Passou do limite, o app usa a alternativa grátis até o mês virar. As cotas grátis do Google são maiores que isso:
   10.000 mapas, 5.000 rotas com trânsito, 1.000 consultas de horário e 1.000 buscas de ideias por mês. */
const limite = (v, d) => { const n = Number(v ?? d); return isFinite(n) && n >= 0 ? n : d; };
const LIM = { mapas: limite(CFG.LIMITE_MAPAS_MES, 1500), buscas: limite(CFG.LIMITE_BUSCAS_MES, 120), detalhes: limite(CFG.LIMITE_DETALHES_MES, 120),
  rotas: limite(CFG.LIMITE_ROTAS_MES, 300), descobrir: limite(CFG.LIMITE_DESCOBRIR_MES, 40) };
/* IA (Gemini, plano grátis): trava por dia, em cada aparelho. O Google dá 500 por dia nesse plano. */
const IA_DIA = limite(CFG.LIMITE_IA_DIA, 40), IA_KEY = 'aindavou-ia-dia';
function iaUso() { const hoje = new Date().toISOString().slice(0, 10); try { const u = JSON.parse(localStorage.getItem(IA_KEY)); if (u?.dia === hoje) return u; } catch {} return { dia: hoje, n: 0 }; }
function iaGastar() { const u = iaUso(); if (u.n >= IA_DIA) return false; u.n++; try { localStorage.setItem(IA_KEY, JSON.stringify(u)); } catch {} return true; }
const USO_NOMES = { mapas: 'Mapas abertos', buscas: 'Buscas de lugar', detalhes: 'Horários conferidos', rotas: 'Rotas', descobrir: 'Buscas de ideias' };
const USO_KEY = 'aindavou-uso-google', mesAtual = () => new Date().toISOString().slice(0, 7);
function uso() { const z = { mes: mesAtual() }; for (const k in LIM) z[k] = 0; try { const u = JSON.parse(localStorage.getItem(USO_KEY)); if (u && u.mes === z.mes) return { ...z, ...u }; } catch {} return z; }
const podeUsar = t => uso()[t] < LIM[t];
function gastar(t) { const u = uso(); if (u[t] >= LIM[t]) return false; u[t]++; try { localStorage.setItem(USO_KEY, JSON.stringify(u)); } catch {} return true; }
const trava = () => Object.assign(new Error('trava'), { code: 'trava' });

/* ---------- utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const str = x => x == null ? '' : String(x);
const num = x => { if (typeof x === 'number') return isFinite(x) ? x : null; const s = String(x ?? '').trim().replace(',', '.'); if (!s) return null; const n = Number(s); return isFinite(n) ? n : null; };
const httpsOnly = x => /^https:\/\//i.test(str(x).trim()) ? str(x).trim() : '';
const newId = (p = 'p') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const ymd = (t = new Date()) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
const dateOf = s => { const [y, m, d] = str(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const addDays = (s, n) => { const t = dateOf(s); t.setDate(t.getDate() + n); return ymd(t); };
const stamp = (t = new Date()) => `${ymd(t)} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
const fmtDate = s => { if (!s) return ''; const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; };
const fmtDM = s => { if (!s) return ''; const [, m, d] = s.split('-'); return `${d}/${m}`; };
const SEM = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'], SEMC = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const diaLongo = s => { const t = dateOf(s); return `${SEM[t.getDay()]}, ${t.getDate()} de ${MESES[t.getMonth()]}`; };
const diaCurto = s => { const t = dateOf(s); return `${SEMC[t.getDay()]} ${fmtDM(s)}`; };
const hhmm = m => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
const secs = s => num(str(s).replace(/s$/, '')) ?? 0;
const fmtDur = s => { const m = Math.max(1, Math.round(s / 60)); if (m < 60) return `${m} min`; const h = Math.floor(m / 60), r = m % 60; return r ? `${h}h${pad(r)}` : `${h}h`; };
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const slug = s => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
function fixUrl(s) { s = str(s).trim(); if (!s) return ''; if (/^https:\/\//i.test(s)) return s; if (/^http:\/\//i.test(s)) return 'https://' + s.slice(7); if (/^[\w-]+(\.[\w-]+)+(\/|$)/.test(s)) return 'https://' + s; return ''; }
function dateFrom(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + v * 864e5).toISOString().slice(0, 10);
  const s = str(v).trim(); let m = s.match(/^(\d{4})-(\d\d)-(\d\d)/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
}
function daysLeft(s) { if (!s) return null; const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((dateOf(s) - t) / 864e5); }
function ateTag(p) {
  const i = daysLeft(p.inicio); if (i != null && i > 0) return i === 1 ? 'começa amanhã' : `começa ${fmtDM(p.inicio)}`;
  const n = daysLeft(p.ate); if (n == null) return i === 0 ? 'começa hoje' : '';
  if (n < 0) return 'já acabou'; if (n === 0) return 'último dia'; if (n === 1) return 'acaba amanhã'; return n <= 30 ? `acaba em ${n} dias` : `até ${fmtDM(p.ate)}`;
}
function parseCoords(s) {
  s = str(s).trim(); if (!s) return null;
  const m = s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) || s.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/) ||
    s.match(/[?&](?:q|query|ll|destination|center)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i) || s.match(/^\(?\s*(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)\s*\)?$/);
  if (!m) return null; const lat = +m[1], lng = +m[2]; return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}
function distKm(p, from = myPos) {
  if (!from || p?.lat == null || p?.lng == null) return null;
  const R = 6371, k = Math.PI / 180, a = (p.lat - from.lat) * k, b = (p.lng - from.lng) * k;
  const h = Math.sin(a / 2) ** 2 + Math.cos(from.lat * k) * Math.cos(p.lat * k) * Math.sin(b / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
const fmtDist = d => d == null ? '' : d < 1 ? `${Math.max(10, Math.round(d * 100) * 10)} m` : d < 10 ? `${d.toFixed(1).replace('.', ',')} km` : `${Math.round(d).toLocaleString('pt-BR')} km`;

/* ---------- ícones ---------- */
const svg = (d, w = 22) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = {
  heart: svg('<path d="M12 20s-7.2-4.5-9.3-9.1A5.1 5.1 0 0 1 12 6.2a5.1 5.1 0 0 1 9.3 4.7C19.2 15.5 12 20 12 20z"/>'),
  route: svg('<circle cx="6" cy="19" r="2.4"/><circle cx="18" cy="5" r="2.4"/><path d="M8.4 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.6"/>', 20),
  share: svg('<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>', 20),
  graf: svg('<path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 6-7"/>', 18),
  grip: '<svg width="14" height="14" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><circle cx="4" cy="2.5" r="1.25"/><circle cx="8" cy="2.5" r="1.25"/><circle cx="4" cy="6" r="1.25"/><circle cx="8" cy="6" r="1.25"/><circle cx="4" cy="9.5" r="1.25"/><circle cx="8" cy="9.5" r="1.25"/></svg>',
  ticket: svg('<path d="M3 9V6h18v3a3 3 0 0 0 0 6v3H3v-3a3 3 0 0 0 0-6z"/><path d="M15 6v12" stroke-dasharray="2 2.5"/>'),
  nuvem: svg('<path d="M7 19h10a4 4 0 0 0 .7-7.94A6 6 0 0 0 6.2 11.2 3.9 3.9 0 0 0 7 19z"/>', 18),
  cal: svg('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>', 20),
  up: svg('<path d="m6 15 6-6 6 6"/>', 18), down: svg('<path d="m6 9 6 6 6-6"/>', 18),
  map: svg('<path d="m9 4-6 2.2v14L9 18l6 2 6-2.2v-14L15 6z"/><path d="M9 4v14M15 6v14"/>'),
  pin: svg('<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'),
  rot: svg('<circle cx="5.5" cy="5.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/><circle cx="12" cy="12" r="2.5"/><path d="M7.3 7.3l2.9 2.9M13.8 13.8l2.9 2.9"/>'),
  spark: svg('<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>'),
  bolt: svg('<path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12z"/>', 22),
  plus: svg('<path d="M12 5v14M5 12h14"/>', 26),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', 20),
  locate: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  claude: svg('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/>', 20)
};

/* ---------- categorias e etiquetas ---------- */
const CATS = [
  { k: 'rest', n: 'Restaurantes', s: 'Restaurante', e: '🍽️', c: '#F2462A', q: 'restaurante' },
  { k: 'cafe', n: 'Cafés e doces', s: 'Café e doces', e: '☕', c: '#B8641A', h: 'café, padaria, doceria, sorveteria', q: 'café' },
  { k: 'bar', n: 'Bares e noite', s: 'Bar e noite', e: '🍹', c: '#8447F5', h: 'bar, balada, show', a: ['bar e festa', 'bares e festas'], q: 'bar' },
  { k: 'cult', n: 'Cultura', s: 'Cultura', e: '🎭', c: '#2D55F0', h: 'museu, exposição, teatro, cinema', q: 'museu' },
  { k: 'loja', n: 'Compras e livrarias', s: 'Compras e livraria', e: '🛍️', c: '#DB2F78', h: 'livraria, loja, brechó, feirinha', a: ['livraria e loja', 'livrarias e lojas'], q: 'livraria' },
  { k: 'nat', n: 'Natureza', s: 'Natureza', e: '🌳', c: '#12924F', h: 'parque, trilha, praia, cachoeira', q: 'parque' },
  { k: 'pass', n: 'Passeios', s: 'Passeio', e: '🎡', c: '#008C9E', h: 'mirante, feira, bairro, kart, parque de diversão', q: 'passeio turístico' },
  { k: 'viag', n: 'Viagens', s: 'Viagem', e: '✈️', c: '#E07F00', h: 'outra cidade ou país', q: 'cidade turística' }];
const CAT = Object.fromEntries(CATS.map(c => [c.k, c]));
/* categoria só pros shows (não aparece nos filtros nem no cadastro de lugar) */
CAT.show = { k: 'show', n: 'Shows', s: 'Show', e: '🎤', c: '#8447F5', q: 'show' };
const catFrom = v => { const f = fold(v); return CATS.find(c => c.k === f || fold(c.s) === f || fold(c.n) === f || c.a?.includes(f))?.k || ''; };
const TEMPO = [{ k: 'horas', n: 'Poucas horas' }, { k: 'meio', n: 'Meio dia' }, { k: 'dia', n: 'Dia inteiro' }, { k: 'fds', n: 'Fim de semana' }, { k: 'viagem', n: 'Viagem longa' }];
const TI = Object.fromEntries(TEMPO.map((t, i) => [t.k, i]));
const tempoFrom = v => { const f = fold(v); return TEMPO.find(t => t.k === f || fold(t.n) === f)?.k || ''; };
const CUSTO = [{ n: 'Grátis', s: 'Grátis' }, { n: 'Barato', s: '$' }, { n: 'Médio', s: '$$' }, { n: 'Caro', s: '$$$' }];
const custoFrom = v => { if (typeof v === 'number') return [0, 1, 2, 3].includes(v) ? v : null; const f = fold(v); if (!f) return null; const i = CUSTO.findIndex(c => fold(c.s) === f || fold(c.n) === f); return i >= 0 ? i : ([0, 1, 2, 3].includes(+f) ? +f : null); };
const QUEM = [{ k: 'so', n: 'Sozinho', e: '🙋', a: ['sozinha'] }, { k: 'dois', n: 'A dois', e: '💑', a: ['casal', 'date', 'dupla'] }, { k: 'galera', n: 'Em galera', e: '🎉', a: ['galera', 'amigos', 'turma', 'grupo', 'familia'] }];
const CLIMA = [{ k: 'sol', n: 'Dia de sol', e: '☀️', a: ['sol', 'ensolarado', 'calor'] }, { k: 'chuva', n: 'Dia de chuva', e: '🌧️', a: ['chuva', 'coberto'] }];
const ESTACAO = [{ k: 'verao', n: 'Verão', e: '🏖️', a: [] }, { k: 'inverno', n: 'Inverno', e: '🧣', a: [] }];
const listFrom = (v, defs) => { const parts = (Array.isArray(v) ? v : str(v).split(/[,;/|+]+/)).map(fold).filter(Boolean); return defs.filter(d => parts.some(x => x === d.k || x === fold(d.n) || (d.a || []).includes(x))).map(d => d.k); };
const listNames = (v, defs) => (v || []).map(k => defs.find(d => d.k === k)).filter(Boolean);
function tagsFrom(v) { const out = []; for (const m of str(Array.isArray(v) ? v.join(' ') : v).matchAll(/#?([\p{L}\p{N}][\p{L}\p{N}_-]*)/gu)) { const t = m[1].toLowerCase().slice(0, 30); if (!out.includes(t)) out.push(t); } return out.slice(0, 12); }
const estacaoAgora = () => { const m = new Date().getMonth(); return m === 11 || m <= 2 ? 'verao' : m >= 5 && m <= 8 ? 'inverno' : ''; };
function catFromTypes(types) {
  const L = { cafe: ['cafe', 'coffee_shop', 'bakery', 'dessert_shop', 'ice_cream_shop', 'confectionery', 'tea_house', 'chocolate_shop', 'donut_shop', 'juice_shop', 'cafeteria', 'candy_store', 'dessert_restaurant'],
    bar: ['bar', 'pub', 'night_club', 'wine_bar', 'bar_and_grill', 'karaoke', 'cocktail_bar', 'brewery', 'event_venue', 'concert_hall', 'dance_hall', 'live_music_venue'],
    cult: ['museum', 'art_gallery', 'performing_arts_theater', 'movie_theater', 'cultural_center', 'library', 'historical_landmark', 'opera_house', 'art_studio', 'auditorium', 'planetarium', 'cultural_landmark', 'monument', 'historical_place'],
    nat: ['park', 'national_park', 'hiking_area', 'beach', 'campground', 'botanical_garden', 'garden', 'state_park', 'natural_feature', 'zoo', 'nature_preserve', 'mountain_peak', 'lake', 'river', 'waterfall', 'wildlife_park'],
    pass: ['tourist_attraction', 'plaza', 'observation_deck', 'amusement_park', 'aquarium', 'water_park', 'marina', 'visitor_center', 'market', 'farmers_market', 'neighborhood', 'sublocality', 'go_karting_venue', 'amusement_center', 'bowling_alley'],
    viag: ['locality', 'administrative_area_level_1', 'administrative_area_level_2', 'country', 'colloquial_area'] };
  for (const t of types || []) {
    for (const k of ['cafe', 'bar', 'cult', 'nat']) if (L[k].includes(t)) return k;
    if (t === 'restaurant' || t.endsWith('_restaurant') || ['meal_takeaway', 'food_court', 'diner', 'steak_house', 'pizzeria'].includes(t)) return 'rest';
    if (t === 'book_store' || t === 'store' || t === 'shopping_mall' || t.endsWith('_store') || t === 'gift_shop') return 'loja';
    for (const k of ['pass', 'viag']) if (L[k].includes(t)) return k;
  }
  return '';
}
const addrLine = a => [a.road && (a.road + (a.house_number ? ', ' + a.house_number : '')), a.suburb || a.neighbourhood || a.city_district, a.city || a.town || a.village || a.municipality, a.state].filter(Boolean).join(', ');
function catFromOSM(cat, type) {
  const M = { amenity: { restaurant: 'rest', fast_food: 'rest', food_court: 'rest', cafe: 'cafe', ice_cream: 'cafe', bar: 'bar', pub: 'bar', nightclub: 'bar', biergarten: 'bar', events_venue: 'bar', theatre: 'cult', cinema: 'cult', arts_centre: 'cult', library: 'cult', marketplace: 'pass' },
    shop: { bakery: 'cafe', pastry: 'cafe', confectionery: 'cafe', coffee: 'cafe', chocolate: 'cafe', '*': 'loja' },
    tourism: { museum: 'cult', gallery: 'cult', artwork: 'cult', attraction: 'pass', viewpoint: 'pass', theme_park: 'pass', aquarium: 'pass', zoo: 'nat', picnic_site: 'nat', camp_site: 'nat' },
    leisure: { park: 'nat', nature_reserve: 'nat', garden: 'nat', beach_resort: 'nat', '*': 'pass' }, natural: { '*': 'nat' }, waterway: { waterfall: 'nat' }, historic: { '*': 'cult' },
    place: { city: 'viag', town: 'viag', village: 'viag', island: 'viag', municipality: 'viag', suburb: 'pass', neighbourhood: 'pass', quarter: 'pass' }, boundary: { administrative: 'viag' } };
  const t = M[cat]; return t ? (t[type] || t['*'] || '') : '';
}

/* ---------- dados do Google guardados no lugar (horário, nota, telefone…) ---------- */
function parseG(v) {
  let o = v; if (typeof v === 'string') { if (!v.trim()) return null; try { o = JSON.parse(v); } catch { return null; } }
  if (!o || typeof o !== 'object') return null;
  const n = x => typeof x === 'number' && isFinite(x) ? x : null;
  return { t: n(o.t) || 0, s: str(o.s).slice(0, 30), r: n(o.r), n: n(o.n), tel: str(o.tel).slice(0, 40), site: httpsOnly(o.site), u: n(o.u), tp: str(o.tp).slice(0, 60),
    w: Array.isArray(o.w) ? o.w.map(x => str(x).slice(0, 90)).slice(0, 7) : [],
    p: Array.isArray(o.p) ? o.p.filter(a => Array.isArray(a) && a.length >= 3).map(a => a.slice(0, 6).map(x => x == null ? null : Number(x))).slice(0, 40) : [] };
}

/* ---------- planilha: colunas das abas "Lugares" e "Roteiros" ---------- */
function table(k, title, cols, normF, cells, must) {
  const KEYS = cols.map(c => c[0]), HEAD = cols.map(c => c[1]);
  return { k, title, KEYS, HEAD, must, norm: normF, headOf: Object.fromEntries(cols),
    keyOf: h => cols.find(c => fold(c[1]) === fold(h) || c[0] === str(h).trim())?.[0] || null,
    row: (o, keys) => keys.map(x => !x ? null : cells[x] ? cells[x](o) : str(o[x] ?? '')) };
}
const listCell = defs => v => listNames(v, defs).map(d => d.n).join(', ');
const COLS = [['id', 'id'], ['nome', 'Nome'], ['cat', 'Categoria'], ['oferece', 'O que tem lá'], ['endereco', 'Endereço'], ['cidade', 'Cidade'], ['lat', 'Latitude'], ['lng', 'Longitude'],
  ['placeId', 'Place ID'], ['mapsUrl', 'Link do Maps'], ['dicaUrl', 'Link da dica'], ['tempo', 'Tempo'], ['custo', 'Custo'], ['epoca', 'Melhor época'], ['ate', 'Até quando'],
  ['obs', 'Observações'], ['fotos', 'Fotos'], ['status', 'Status'], ['nota', 'Nota'], ['visitadoEm', 'Visitado em'], ['criadoEm', 'Criado em'], ['atualizadoEm', 'Atualizado em'], ['mini', 'Miniatura'],
  ['fav', 'Favorito'], ['quem', 'Com quem'], ['clima', 'Clima'], ['estacao', 'Estação'], ['tags', 'Hashtags'], ['inicio', 'Começa em'], ['google', 'Google (automático)'], ['ajuste', 'Ajuste das fotos']];
const PCELL = { cat: p => CAT[p.cat].s, tempo: p => p.tempo ? TEMPO[TI[p.tempo]].n : '', custo: p => p.custo == null ? '' : CUSTO[p.custo].s, fotos: p => p.fotos.join(' '),
  status: p => p.status === 'fui' ? 'Já fui' : 'Quero ir', lat: p => p.lat ?? '', lng: p => p.lng ?? '', nota: p => p.nota ?? '',
  fav: p => p.fav ? 'Sim' : '', quem: p => listCell(QUEM)(p.quem), clima: p => listCell(CLIMA)(p.clima), estacao: p => listCell(ESTACAO)(p.estacao),
  tags: p => p.tags.map(t => '#' + t).join(' '), google: p => p.google ? JSON.stringify(p.google) : '',
  ajuste: p => { const o = {}; for (const f of p.fotos) if (p.ajuste[f]) o[f] = p.ajuste[f]; return Object.keys(o).length ? JSON.stringify(o) : ''; } };
/* ajuste de cada foto: ponto de foco (0 a 100) e zoom (1 a 3), que valem pra todos os formatos de card */
function parseAjuste(v) {
  let o = v; if (typeof v === 'string') { if (!v.trim()) return {}; try { o = JSON.parse(v); } catch { return {}; } }
  const r = {}; if (!o || typeof o !== 'object') return r;
  for (const [k, a] of Object.entries(o)) if (Array.isArray(a) && a.length >= 2) { const c = (x, lo, hi, d) => { x = Number(x); return isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; }; r[str(k).trim()] = [c(a[0], 0, 100, 50), c(a[1], 0, 100, 50), c(a[2], 1, 3, 1)]; }
  return r;
}
const fotoAjuste = (p, f) => p?.ajuste?.[f] || [50, 50, 1];
const fotoStyle = (p, f) => { const [x, y, z] = fotoAjuste(p, f); return `object-position:${x}% ${y}%;${z > 1.001 ? `transform:scale(${z});transform-origin:${x}% ${y}%;` : ''}`; };
function norm(d) {
  d = d || {}; let lat = num(d.lat), lng = num(d.lng);
  if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) lat = lng = null;
  const n = num(d.nota), mini = str(d.mini);
  return { id: str(d.id).trim(), nome: str(d.nome).trim() || 'Sem nome', cat: catFrom(d.cat) || 'pass', oferece: str(d.oferece), endereco: str(d.endereco), cidade: str(d.cidade),
    lat, lng, placeId: str(d.placeId).trim(), mapsUrl: httpsOnly(d.mapsUrl), dicaUrl: httpsOnly(d.dicaUrl), tempo: tempoFrom(d.tempo), custo: custoFrom(d.custo), epoca: str(d.epoca),
    ate: dateFrom(d.ate), inicio: dateFrom(d.inicio), obs: str(d.obs),
    fotos: (Array.isArray(d.fotos) ? d.fotos : str(d.fotos).split(/[\s,;]+/)).map(String).filter(x => /^[\w-]{6,}$/.test(x)).slice(0, 8),
    status: /fui|visit/.test(fold(d.status)) ? 'fui' : 'quero', nota: [1, 2, 3, 4, 5].includes(n) ? n : null, visitadoEm: dateFrom(d.visitadoEm),
    criadoEm: str(d.criadoEm), atualizadoEm: str(d.atualizadoEm), mini: /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(mini) ? mini : '',
    fav: d.fav === true || /^(sim|s|true|1|x|★|⭐|♥|❤️)$/.test(fold(d.fav)), quem: listFrom(d.quem, QUEM), clima: listFrom(d.clima, CLIMA), estacao: listFrom(d.estacao, ESTACAO),
    tags: tagsFrom(d.tags), google: parseG(d.google), ajuste: parseAjuste(d.ajuste) };
}
const TL = table('L', 'Lugares', COLS, norm, PCELL, 'nome');
const plain = p => { const o = {}; for (const k of TL.KEYS) o[k] = p[k]; return o; };

const MODOS = [{ k: 'carro', n: 'Carro', e: '🚗', api: 'DRIVE', gm: 'driving' }, { k: 'pe', n: 'A pé', e: '🚶', api: 'WALK', gm: 'walking' }, { k: 'transporte', n: 'Transporte público', e: '🚌', api: 'TRANSIT', gm: 'transit' }];
const MODO = Object.fromEntries(MODOS.map(m => [m.k, m]));
const modoFrom = v => { const f = fold(v); return MODOS.find(m => m.k === f || fold(m.n) === f)?.k || (/^(a pe|ape|caminhando)$/.test(f) ? 'pe' : /transp|onibus|metro|trem/.test(f) ? 'transporte' : 'carro'); };
const CORES = ['#FFC21A', '#F2462A', '#4338F2', '#12924F', '#DB2F78', '#008C9E'];
const EMOJIS = ['🧭', '🏙️', '🌳', '🎭', '🍽️', '🏖️', '⛰️', '🎉', '☕', '🛍️', '🎡', '✈️'];
function normR(d) {
  d = d || {};
  let dias = d.dias; if (typeof dias === 'string') { try { dias = JSON.parse(dias); } catch { dias = null; } }
  dias = (Array.isArray(dias) ? dias : []).slice(0, 14).map(x => ({ d: dateFrom(x?.d), t: str(x?.t).slice(0, 60),
    s: (Array.isArray(x?.s) ? x.s : []).slice(0, 25).map(s => ({ id: str(s?.id).trim(), h: /^\d\d:\d\d$/.test(str(s?.h)) ? s.h : '', n: str(s?.n).slice(0, 200) })).filter(s => s.id) }));
  if (!dias.length) dias = [{ d: '', t: '', s: [] }];
  let levar = d.levar; if (typeof levar === 'string') { try { levar = JSON.parse(levar); } catch { levar = levar.split(/\n|;/).map(t => ({ t, ok: false })); } }
  levar = (Array.isArray(levar) ? levar : []).map(x => typeof x === 'string' ? { t: x.trim(), ok: false } : { t: str(x?.t).trim(), ok: !!x?.ok }).filter(x => x.t).map(x => ({ t: x.t.slice(0, 60), ok: x.ok })).slice(0, 40);
  const cor = str(d.cor).trim();
  return { id: str(d.id).trim(), nome: str(d.nome).trim() || 'Meu roteiro', emoji: str(d.emoji).trim().slice(0, 8) || '🧭', cor: /^#[0-9a-f]{6}$/i.test(cor) ? cor.toUpperCase() : CORES[0],
    dias, levar, obs: str(d.obs), modo: modoFrom(d.modo), criadoEm: str(d.criadoEm), atualizadoEm: str(d.atualizadoEm) };
}
const RCOLS = [['id', 'id'], ['nome', 'Nome'], ['emoji', 'Emoji'], ['cor', 'Cor'], ['resumo', 'Resumo'], ['modo', 'Como vamos'], ['obs', 'Notas'],
  ['dias', 'Dias (automático)'], ['levar', 'O que levar (automático)'], ['criadoEm', 'Criado em'], ['atualizadoEm', 'Atualizado em']];
const resumoR = r => r.dias.map((d, i) => `Dia ${i + 1}${d.d ? ' (' + fmtDM(d.d) + ')' : ''}: ${d.s.map(s => places.find(p => p.id === s.id)?.nome).filter(Boolean).join(' > ') || 'sem paradas'}`).join(' | ');
const RCELL = { dias: r => JSON.stringify(r.dias), levar: r => JSON.stringify(r.levar), modo: r => MODO[r.modo].n, resumo: resumoR };
const TR = table('R', 'Roteiros', RCOLS, normR, RCELL, 'nome');
const plainR = r => ({ id: r.id, nome: r.nome, emoji: r.emoji, cor: r.cor, dias: r.dias, levar: r.levar, obs: r.obs, modo: r.modo, criadoEm: r.criadoEm, atualizadoEm: r.atualizadoEm });

/* ---------- shows (ingressos comprados) ---------- */
function normS(d) {
  d = d || {}; let lat = num(d.lat), lng = num(d.lng); if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) lat = lng = null;
  const n = num(d.nota), hora = str(d.hora).trim().slice(0, 5);
  return { id: str(d.id).trim(), nome: str(d.nome).trim() || 'Show', data: dateFrom(d.data), fim: dateFrom(d.fim), hora: /^\d\d:\d\d$/.test(hora) ? hora : '',
    local: str(d.local).trim(), endereco: str(d.endereco), cidade: str(d.cidade), lat, lng, placeId: str(d.placeId).trim(), ingresso: httpsOnly(d.ingresso),
    setor: str(d.setor), comoVou: str(d.comoVou), quem: listFrom(d.quem, QUEM), obs: str(d.obs), foto: str(d.foto).trim(), ajuste: parseAjuste(d.ajuste),
    nota: n >= 1 && n <= 5 ? Math.round(n) : null, criadoEm: str(d.criadoEm), atualizadoEm: str(d.atualizadoEm) };
}
const SCOLS = [['id', 'id'], ['nome', 'Show'], ['data', 'Data'], ['fim', 'Último dia'], ['hora', 'Horário'], ['local', 'Local'], ['endereco', 'Endereço'], ['cidade', 'Cidade'],
  ['lat', 'Latitude'], ['lng', 'Longitude'], ['placeId', 'Place ID'], ['ingresso', 'Link do ingresso'], ['setor', 'Setor ou ingresso'], ['comoVou', 'Como vou'], ['quem', 'Com quem'],
  ['obs', 'Observações'], ['foto', 'Foto'], ['ajuste', 'Ajuste da foto'], ['nota', 'Nota'], ['criadoEm', 'Criado em'], ['atualizadoEm', 'Atualizado em']];
const SCELL = { lat: s => s.lat ?? '', lng: s => s.lng ?? '', nota: s => s.nota ?? '', quem: s => listCell(QUEM)(s.quem), ajuste: s => s.foto && s.ajuste[s.foto] ? JSON.stringify({ [s.foto]: s.ajuste[s.foto] }) : '' };
const TS = table('S', 'Shows', SCOLS, normS, SCELL, 'nome');
const plainS = x => { const o = {}; for (const k of TS.KEYS) o[k] = x[k]; return o; };
const showFim = x => x.fim && x.fim >= x.data ? x.fim : x.data;
const showPassou = x => !!x.data && showFim(x) < ymd();

/* ---------- estado e cache no aparelho ---------- */
const cache = { get() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch { return {}; } }, set(o) { try { localStorage.setItem(LS, JSON.stringify(o)); } catch {} } };
const store = cache.get(); store.prefs = store.prefs || {};
let places = (store.places || []).map(norm).filter(p => p.id);
let roteiros = (store.roteiros || []).map(normR).filter(r => r.id);
let shows = (store.shows || []).map(normS).filter(x => x.id);
const F0 = { q: '', cat: '', st: 'quero', tempo: '', ord: 'recente', quem: '', clima: '', fav: false, aberto: false, evento: false };
let F = { ...F0 };
let tab = ['mapa', 'lugares', 'roteiros', 'shows'].includes(store.tab) ? store.tab : 'mapa';
let myPos = null, lastPos = store.lastPos || null, selId = null;
let tok = store.tok && store.tok.exp > Date.now() ? store.tok : null;
let snapT = 0;
function persist() { store.places = places.map(plain); store.roteiros = roteiros.map(plainR); store.shows = shows.map(plainS); cache.set(store); clearTimeout(snapT); snapT = setTimeout(snapshotSW, 1500); }
const centerOfPlaces = () => { const c = places.filter(p => p.lat != null); if (!c.length) return null; return { lat: c.reduce((s, p) => s + p.lat, 0) / c.length, lng: c.reduce((s, p) => s + p.lng, 0) / c.length }; };
const SP_CENTRO = { lat: -23.5505, lng: -46.6333 };
const aquiPos = () => myPos || lastPos || centerOfPlaces() || SP_CENTRO;

/* ---------- avisos rápidos ---------- */
let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3400); }
function showNote(m) { $('#noteTx').textContent = m; $('#note').hidden = false; }
const hideNote = () => { $('#note').hidden = true; };
function errMsg(e) {
  if (e?.code === 'trava') return 'Limite do mês do Google atingido neste aparelho. Volta no mês que vem.';
  if (e?.code === 'semgoogle') return 'Os recursos do Google não estão disponíveis agora.';
  if (e?.code === 'popup_closed') return 'Login cancelado.';
  if (e?.code === 'popup_failed_to_open') return 'O navegador bloqueou a janela de login. Toque em "Entrar" de novo.';
  if (e?.code === 'scope') return 'Pra salvar, marque a permissão do Google Drive na tela de login.';
  if (e?.status === 403) return 'O Google recusou o acesso. Confira se as APIs estão ativadas (LEIA-ME).';
  if (e?.status === 429) return 'Muitos pedidos ao Google agora. Tente daqui a pouco.';
  if (!navigator.onLine) return 'Sem internet agora. Tente de novo quando conectar.';
  return 'Não consegui falar com o Google agora. Tente de novo.';
}

/* ---------- marca: a placa "av" com o carimbo da tela e as letras próprias de "ainda vou" ---------- */
/* letras desenhadas com o mesmo traço do "av": um caminho só, com espessura W e pontas redondas */
const LT = { d: 'M16.5 50a33.5 33.5 0 1 0 67 0a33.5 33.5 0 1 0 -67 0M100 16.5V83.5M152 16.5V83.5M204 16.5V83.5M204 50a33.5 33.5 0 0 1 67 0V83.5M323 50a33.5 33.5 0 1 0 67 0a33.5 33.5 0 1 0 -67 0M406.5 -46V83.5M458.5 50a33.5 33.5 0 1 0 67 0a33.5 33.5 0 1 0 -67 0M542 16.5V83.5M633 16.5L683 83.5L733 16.5M779 50a33.5 33.5 0 1 0 67 0a33.5 33.5 0 1 0 -67 0M898 16.5V50a33.5 33.5 0 0 0 67 0M965 16.5V83.5',
  i: [152, -26, 18], v: [683, 22, 14.5], vb: [-2, -64.5, 985.5, 166.5], W: 33 };
const letreiroSVG = (cls = 'lt') => `<svg class="${cls}" viewBox="${LT.vb.join(' ')}" aria-hidden="true" focusable="false"><path d="${LT.d}" fill="none" stroke-width="${LT.W}" stroke-linecap="round" stroke-linejoin="round"/><circle class="lt-i" cx="${LT.i[0]}" cy="${LT.i[1]}" r="${LT.i[2]}"/><circle class="lt-v" cx="${LT.v[0]}" cy="${LT.v[1]}" r="${LT.v[2]}"/></svg>`;
/* desenha as letras num canvas: (x, y) é o canto de cima à esquerda; h é a altura toda. Devolve a largura. */
function drawLetreiro(g, x, y, h, o = {}) {
  const [mx, my, vw, vh] = LT.vb, s = h / vh, w = vw * s, x0 = o.right ? x - w : x;
  g.save(); g.translate(x0 - mx * s, y - my * s); g.scale(s, s);
  g.lineWidth = LT.W; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = o.ink || '#1B1B3A'; g.stroke(new Path2D(LT.d));
  for (const [c, cor] of [[LT.i, o.i || '#FFC21A'], [LT.v, o.v || o.i || '#FFC21A']]) { g.beginPath(); g.arc(c[0], c[1], c[2], 0, Math.PI * 2); g.fillStyle = cor; g.fill(); }
  g.restore(); return w;
}
/* desenhos dos carimbos de cada tela (quadro de 48) */
const MARCA_PICT = {
  mapa: '<path d="M11 15.5l9-3.5 8 3.5 9-3.5v21l-9 3.5-8-3.5-9 3.5z"/><path d="M20 12v21M28 15.5v21"/>',
  lugares: '<path d="M24 38s-11-9-11-17.5a11 11 0 0 1 22 0C35 29 24 38 24 38z"/><circle cx="24" cy="20.5" r="3.4"/>',
  hoje: '<circle cx="24" cy="24" r="6.2"/><path d="M24 9.5v3.5M24 35v3.5M9.5 24H13M35 24h3.5M13.7 13.7l2.5 2.5M31.8 31.8l2.5 2.5M13.7 34.3l2.5-2.5M31.8 16.2l2.5-2.5"/>',
  roteiros: '<path d="M10 24h28"/><circle class="mk-fur" cx="12" cy="24" r="4"/><circle class="mk-fur" cx="24" cy="24" r="4"/><circle class="mk-fur" cx="36" cy="24" r="4"/>',
  shows: '<path d="M11 17.5v-5h26v5a4.5 4.5 0 0 0 0 9v5H11v-5a4.5 4.5 0 0 0 0-9z"/><path d="M29.5 13.5v17" stroke-dasharray="2.4 3.2"/>',
};
const MARCA_NOME = { mapa: 'Mapa', lugares: 'Lugares', hoje: 'Hoje', roteiros: 'Roteiros', shows: 'Shows' };
/* a placa com o "av" (embaixo, à esquerda) e o carimbo redondo batendo no canto (em cima, à direita) */
const marcaSVG = () => `<svg class="marca" viewBox="0 0 124 121" aria-hidden="true" focusable="false">
  <g transform="translate(0 17)"><rect class="mk-pl" width="104" height="104" rx="26"/><rect class="mk-fi" x="6.5" y="6.5" width="91" height="91" rx="20" fill="none" stroke-width="3"/>
    <g class="mk-av" fill="none" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"><circle cx="33" cy="58" r="13"/><path d="M50.5 42v30M60 40l13.5 32L87 40"/></g><circle class="mk-dot" cx="73.5" cy="45" r="6"/></g>
  <g transform="translate(77.4 0) scale(.46)"><g class="mk-st"><circle class="mk-pa" cx="50" cy="50" r="48"/><circle class="mk-ri" cx="50" cy="50" r="43.5" fill="none" stroke-width="3.6" stroke-dasharray=".1 7.3" stroke-linecap="round"/><circle class="mk-fu" cx="50" cy="50" r="36"/>
    <g class="mk-pi" transform="translate(26 26)" fill="none" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round">${Object.entries(MARCA_PICT).map(([k, d]) => `<g data-k="${k}">${d}</g>`).join('')}</g></g></g></svg>`;
let marcaAtual = '';
function setMarca(k) {
  k = MARCA_NOME[k] ? k : 'mapa'; if (k === marcaAtual) return;
  const antes = marcaAtual; marcaAtual = k; document.body.dataset.marca = k;
  const n = $('#tabName'); if (n) n.textContent = MARCA_NOME[k];
  const st = $('.marca .mk-st'); if (st && antes) { st.classList.remove('bate'); void st.getBoundingClientRect(); st.classList.add('bate'); }
}

/* ---------- login Google (o app só mexe nos arquivos que ele mesmo cria) ---------- */
let gisP = null, tokenClient = null, pend = null;
const haveToken = () => !!tok && tok.exp > Date.now();
function loadGIS() {
  return gisP || (gisP = new Promise((res, rej) => {
    if (window.google?.accounts?.oauth2) return res();
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => res(); s.onerror = () => { gisP = null; rej(new Error('gis')); }; document.head.appendChild(s);
  }));
}
function initTC() {
  if (tokenClient || !window.google?.accounts?.oauth2) return;
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: CFG.OAUTH_CLIENT_ID, scope: SCOPE,
    callback: r => {
      const p = pend; pend = null;
      if (r && r.access_token && google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) {
        tok = { v: r.access_token, exp: Date.now() + ((+r.expires_in || 3599) - 60) * 1e3 }; store.tok = tok; store.consented = true; cache.set(store); setSync(); p?.res(tok.v);
      } else p?.rej(Object.assign(new Error('auth'), { code: r?.access_token ? 'scope' : (r?.error || 'auth') }));
    },
    error_callback: e => { const p = pend; pend = null; p?.rej(Object.assign(new Error('auth'), { code: e?.type || 'popup' })); }
  });
}
function requestTok() {
  if (pend && Date.now() - pend.t < 120000) return pend.p;
  let res, rej; const p = new Promise((a, b) => { res = a; rej = b; }); pend = { p, res, rej, t: Date.now() };
  try { tokenClient.requestAccessToken(store.consented ? { prompt: '' } : {}); } catch (e) { pend = null; rej(e); }
  return p;
}
function ensureToken() {
  if (MODE !== 'google') return Promise.resolve(null);
  if (haveToken()) return Promise.resolve(tok.v);
  initTC();
  if (tokenClient) return requestTok();
  return loadGIS().then(() => { initTC(); return requestTok(); });
}
function signOut() {
  if (tok && window.google?.accounts?.oauth2) try { google.accounts.oauth2.revoke(tok.v, () => {}); } catch {}
  tok = null; delete store.tok; store.consented = false; cache.set(store); setSync();
}
async function gfetch(url, opt = {}, retry = true) {
  const t = await ensureToken();
  const r = await fetch(url, { ...opt, headers: { ...(opt.headers || {}), Authorization: 'Bearer ' + t } });
  if (r.status === 401 && retry) { tok = null; delete store.tok; cache.set(store); return gfetch(url, opt, false); }
  if (!r.ok) { let msg = ''; try { msg = (await r.json()).error?.message || ''; } catch {} throw Object.assign(new Error(msg || 'HTTP ' + r.status), { status: r.status }); }
  return r;
}
const gjson = async (u, o) => { const r = await gfetch(u, o); return r.status === 204 ? null : r.json(); };
const JSONH = { 'Content-Type': 'application/json' };
const post = (u, body, method = 'POST') => gjson(u, { method, headers: JSONH, body: JSON.stringify(body) });
/* ações que mudam dados pedem login antes (no mesmo toque, pra janela do Google abrir) */
function needAuth(fn) { if (MODE !== 'google' || haveToken()) return fn(); ensureToken().then(() => { sync(); fn(); }, e => toast(errMsg(e))); }

/* ---------- planilha (abas Lugares e Roteiros) e pasta de fotos ---------- */
const rng = (title, a1) => encodeURIComponent(`'${title.replace(/'/g, "''")}'!${a1}`);
const putRange = (id, title, a1, values) => post(`${SHEETS}/${id}/values/${rng(title, a1)}?valueInputOption=RAW`, { values }, 'PUT');
const colLetter = i => { let s = '', n = i + 1; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
async function findFile(kind, mime) {
  const q = `appProperties has { key='aindavou' and value='${kind}' } and trashed=false and mimeType='${mime}'`;
  const r = await gjson(`${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=5&spaces=drive`);
  return r.files?.[0]?.id || null;
}
async function ensureBook(again = true) {
  try {
    let id = store.book?.id || store.sheet?.id || await findFile('dados', SPREAD), created = false;
    if (!id) { id = (await post(DRIVE + '?fields=id', { name: 'Ainda vou – meus lugares', mimeType: SPREAD, appProperties: { aindavou: 'dados' } })).id; created = true; }
    const meta = await gjson(`${SHEETS}/${id}?fields=sheets.properties(sheetId,title)`);
    const tabs = meta.sheets.map(s => s.properties);
    let tl = tabs.find(s => s.title === 'Lugares') || tabs.find(s => s.sheetId === store.sheet?.gid) || tabs.find(s => s.title !== 'Roteiros') || tabs[0];
    let tr = tabs.find(s => s.title === 'Roteiros'), ts = tabs.find(s => s.title === 'Shows');
    const reqs = [];
    if (created) reqs.push({ updateSheetProperties: { properties: { sheetId: tl.sheetId, title: 'Lugares', gridProperties: { frozenRowCount: 1 } }, fields: 'title,gridProperties.frozenRowCount' } },
      { repeatCell: { range: { sheetId: tl.sheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } });
    if (!tr) reqs.push({ addSheet: { properties: { title: 'Roteiros', gridProperties: { frozenRowCount: 1 } } } });
    if (!ts) reqs.push({ addSheet: { properties: { title: 'Shows', gridProperties: { frozenRowCount: 1 } } } });
    if (reqs.length) {
      const r = await post(`${SHEETS}/${id}:batchUpdate`, { requests: reqs }), novas = (r?.replies || []).map(x => x?.addSheet?.properties).filter(Boolean);
      if (created) tl = { ...tl, title: 'Lugares' };
      if (!tr) { tr = novas.find(x => x.title === 'Roteiros'); if (!tr) throw new Error('aba Roteiros'); await putRange(id, 'Roteiros', 'A1', [TR.HEAD]); }
      if (!ts) { ts = novas.find(x => x.title === 'Shows'); if (!ts) throw new Error('aba Shows'); await putRange(id, 'Shows', 'A1', [TS.HEAD]); }
    }
    if (created) await putRange(id, 'Lugares', 'A1', [TL.HEAD]);
    store.book = { id, L: { gid: tl.sheetId, title: tl.title }, R: { gid: tr.sheetId, title: tr.title }, S: { gid: ts.sheetId, title: ts.title }, ajustes: tabs.some(s => s.title === 'Ajustes') };
    delete store.sheet; cache.set(store); return store.book;
  } catch (e) {
    if (again && (store.book?.id || store.sheet?.id) && (e.status === 404 || e.status === 403)) { delete store.book; delete store.sheet; cache.set(store); return ensureBook(false); }
    throw e;
  }
}
async function ensureFolder() {
  if (store.folderId) return store.folderId;
  let id = await findFile('fotos', 'application/vnd.google-apps.folder');
  if (!id) id = (await post(DRIVE + '?fields=id', { name: 'Ainda vou – fotos', mimeType: 'application/vnd.google-apps.folder', appProperties: { aindavou: 'fotos' } })).id;
  store.folderId = id; cache.set(store); return id;
}
/* a aba tem um número fixo de colunas no Google: antes de pôr um cabeçalho novo no fim, abre espaço */
async function growCols(id, tb, n) {
  const meta = await gjson(`${SHEETS}/${id}?fields=sheets.properties`);
  const have = meta.sheets?.find(s => s.properties.sheetId === tb.gid)?.properties?.gridProperties?.columnCount ?? 26;
  if (have < n) await post(`${SHEETS}/${id}:batchUpdate`, { requests: [{ appendDimension: { sheetId: tb.gid, dimension: 'COLUMNS', length: n - have + 4 } }] });
}
async function readTable(T) {
  const b = await ensureBook(), tb = b[T.k];
  const r = await gjson(`${SHEETS}/${b.id}/values/${rng(tb.title, 'A1:ZZ')}?valueRenderOption=UNFORMATTED_VALUE`);
  const rows = r.values || [], head = rows[0] || [];
  let keys = head.map(T.keyOf);
  if (!keys.includes(T.must)) { keys = T.KEYS.slice(); await growCols(b.id, tb, T.HEAD.length); await putRange(b.id, tb.title, 'A1', [T.HEAD]); }
  else { const miss = T.KEYS.filter(k => !keys.includes(k)); if (miss.length) { await growCols(b.id, tb, head.length + miss.length); await putRange(b.id, tb.title, colLetter(head.length) + '1', [miss.map(k => T.headOf[k])]); keys = keys.concat(miss); } }
  tb.keys = keys;
  const list = [], fix = [], idCol = keys.indexOf('id');
  rows.slice(1).forEach((row, i) => {
    const o = {}; keys.forEach((k, j) => { if (k) o[k] = row[j]; });
    if (!str(o.nome).trim() && !str(o.id).trim()) return;
    const x = T.norm(o);
    if (!x.id && idCol >= 0) { x.id = newId({ R: 'r', S: 's' }[T.k] || 'p'); fix.push({ range: `'${tb.title.replace(/'/g, "''")}'!${colLetter(idCol)}${i + 2}`, values: [[x.id]] }); }
    if (!x.id) return;
    x._row = i + 2; list.push(x);
  });
  if (fix.length) await post(`${SHEETS}/${b.id}/values:batchUpdate`, { valueInputOption: 'RAW', data: fix });
  return list;
}
async function writeRow(T, x) {
  const list = await readTable(T), b = store.book, tb = b[T.k], keys = tb.keys, ex = list.find(y => y.id === x.id), row = T.row(x, keys);
  if (ex) await putRange(b.id, tb.title, `A${ex._row}:${colLetter(keys.length - 1)}${ex._row}`, [row]);
  else await post(`${SHEETS}/${b.id}/values/${rng(tb.title, 'A1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: [row] });
}
async function eraseRow(T, id) {
  const list = await readTable(T), ex = list.find(y => y.id === id), b = store.book; if (!ex) return;
  await post(`${SHEETS}/${b.id}:batchUpdate`, { requests: [{ deleteDimension: { range: { sheetId: b[T.k].gid, dimension: 'ROWS', startIndex: ex._row - 1, endIndex: ex._row } } }] });
}

/* ---------- salvar, apagar e sincronizar ---------- */
let syncing = 0, lastSync = 0; const dirtyR = new Set(), rTimers = new Map();
async function savePlace(p) {
  const prev = places; places = places.filter(x => x.id !== p.id).concat(p); persist(); render();
  if (MODE !== 'google') return;
  syncing++; setSync();
  try { await writeRow(TL, p); } catch (e) { places = prev; persist(); render(); throw e; } finally { syncing--; setSync(); }
}
async function deletePlace(p) {
  const prev = places; places = places.filter(x => x.id !== p.id); persist(); render();
  if (MODE !== 'google') return;
  syncing++; setSync();
  try { await eraseRow(TL, p.id); for (const f of p.fotos) await deletePhoto(f); } catch (e) { places = prev; persist(); render(); throw e; } finally { syncing--; setSync(); }
}
/* roteiros salvam sozinhos, um pouquinho depois da última mudança */
function saveRoteiro(r, now = false) {
  r.atualizadoEm = stamp(); roteiros = roteiros.filter(x => x.id !== r.id).concat(r); persist(); dirtyR.add(r.id); renderRoteiros();
  if (MODE !== 'google' || !haveToken()) { setSync(); return Promise.resolve(false); }
  clearTimeout(rTimers.get(r.id));
  return new Promise(res => rTimers.set(r.id, setTimeout(async () => {
    rTimers.delete(r.id); const cur = roteiros.find(x => x.id === r.id); if (!cur) return res(false);
    syncing++; setSync();
    try { await writeRow(TR, cur); dirtyR.delete(r.id); res(true); } catch (e) { console.error(e); toast(errMsg(e)); res(false); } finally { syncing--; setSync(); }
  }, now ? 0 : 1200)));
}
async function deleteRoteiro(r) {
  clearTimeout(rTimers.get(r.id)); dirtyR.delete(r.id);
  const prev = roteiros; roteiros = roteiros.filter(x => x.id !== r.id); persist(); renderRoteiros();
  if (MODE !== 'google') return;
  syncing++; setSync();
  try { await eraseRow(TR, r.id); } catch (e) { roteiros = prev; persist(); renderRoteiros(); throw e; } finally { syncing--; setSync(); }
}
/* shows salvam na hora, como os lugares */
async function saveShow(x) {
  const prev = shows; shows = shows.filter(y => y.id !== x.id).concat(x); persist(); renderShows();
  if (MODE !== 'google') return;
  syncing++; setSync();
  try { await writeRow(TS, x); } catch (e) { shows = prev; persist(); renderShows(); throw e; } finally { syncing--; setSync(); }
}
async function deleteShow(x) {
  const prev = shows; shows = shows.filter(y => y.id !== x.id); persist(); renderShows();
  if (MODE !== 'google') return;
  syncing++; setSync();
  try { await eraseRow(TS, x.id); if (x.foto) await deletePhoto(x.foto); } catch (e) { shows = prev; persist(); renderShows(); throw e; } finally { syncing--; setSync(); }
}
/* aba "Ajustes" da planilha: guarda a chave do Gemini longe do código público */
async function readAjustes() {
  const b = store.book; if (!b?.id || !b.ajustes) return;
  try {
    const r = await gjson(`${SHEETS}/${b.id}/values/${rng('Ajustes', 'A1:B30')}?valueRenderOption=UNFORMATTED_VALUE`);
    const row = (r.values || []).find(x => /gemini/.test(fold(x[0])));
    const key = str(row?.[1]).trim(); if ((key || '') !== (store.gemini || '')) { store.gemini = key || undefined; cache.set(store); }
  } catch (e) { console.warn('Ajustes:', e); }
}
async function saveGeminiKey(key) {
  const b = await ensureBook();
  if (!b.ajustes) { await post(`${SHEETS}/${b.id}:batchUpdate`, { requests: [{ addSheet: { properties: { title: 'Ajustes', gridProperties: { frozenRowCount: 1 } } } }] }); b.ajustes = true; cache.set(store); }
  await putRange(b.id, 'Ajustes', 'A1', [['Ajuste', 'Valor'], ['Chave do Gemini', key]]);
  store.gemini = key || undefined; cache.set(store);
}

async function sync(loud) {
  if (MODE !== 'google' || !haveToken()) { setSync(); return; }
  syncing++; setSync();
  try {
    for (const id of [...dirtyR]) { const r = roteiros.find(x => x.id === id); if (r && !rTimers.has(id)) { await writeRow(TR, r); dirtyR.delete(id); } }
    const pl = await readTable(TL), rs = await readTable(TR), sh = await readTable(TS);
    places = pl; roteiros = rs.filter(r => !dirtyR.has(r.id)).concat(roteiros.filter(r => dirtyR.has(r.id))); shows = sh;
    await readAjustes();
    lastSync = Date.now(); persist(); render(); hideNote(); limpaCapas(); if (loud) toast('Tudo sincronizado.');
  } catch (e) { console.error(e); if (loud) toast(errMsg(e)); }
  finally { syncing--; setSync(); }
}
function setSync() {
  const b = $('#sync'); if (!b) return; if (MODE !== 'google') { b.hidden = true; return; }
  b.hidden = false; b.className = 'sync';
  if (!haveToken()) { b.classList.add('login'); b.textContent = dirtyR.size ? 'Entrar e salvar' : 'Entrar'; b.setAttribute('aria-label', 'Entrar com a conta Google pra sincronizar'); }
  else if (syncing) { b.classList.add('busy'); b.innerHTML = '<i></i><b>Salvando</b>'; b.setAttribute('aria-label', 'Sincronizando'); }
  else { b.innerHTML = '<i></i><b>Na nuvem</b>'; b.setAttribute('aria-label', 'Sincronizado. Toque pra atualizar'); }
}

/* ---------- fotos (ficam no seu Google Drive) ---------- */
const photoCache = new Map(), freshBlobs = new Map();
function photoURL(id) {
  if (photoCache.has(id)) return photoCache.get(id);
  const pr = (async () => {
    if (freshBlobs.has(id)) return URL.createObjectURL(freshBlobs.get(id));
    if (MODE !== 'google' || !haveToken()) return '';
    const r = await gfetch(`${DRIVE}/${encodeURIComponent(id)}?alt=media`); return URL.createObjectURL(await r.blob());
  })().catch(() => { photoCache.delete(id); return ''; });
  photoCache.set(id, pr); return pr;
}
function hydrate(root) { for (const img of root.querySelectorAll('img[data-ph]')) photoURL(img.dataset.ph).then(u => { if (u) img.src = u; }); }
async function toCanvas(src, max) {
  const bmp = await createImageBitmap(src), k = Math.min(1, max / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k)); cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); bmp.close?.(); return cv;
}
async function shrink(file) { try { const cv = await toCanvas(file, 1600); return await new Promise(r => cv.toBlob(b => r(b || file), 'image/jpeg', .82)); } catch { return file; } }
async function miniFrom(blob) { try { return (await toCanvas(blob, 160)).toDataURL('image/jpeg', .6); } catch { return ''; } }
async function uploadPhoto(blob, nome, again = true) {
  const folder = await ensureFolder(), fd = new FormData();
  fd.append('metadata', new Blob([JSON.stringify({ name: `${str(nome).slice(0, 40) || 'foto'} ${stamp()}.jpg`, parents: [folder] })], { type: 'application/json' }));
  fd.append('file', blob);
  try { const r = await gjson('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', body: fd }); freshBlobs.set(r.id, blob); return r.id; }
  catch (e) { if (again && e.status === 404) { delete store.folderId; return uploadPhoto(blob, nome, false); } throw e; }
}
async function deletePhoto(id) { try { await gfetch(`${DRIVE}/${encodeURIComponent(id)}`, { method: 'DELETE' }); } catch {} photoCache.delete(id); }
/* capa em boa resolução pros cards: baixa uma vez, guarda reduzida no aparelho e serve até sem internet */
const CAPAS = 'aindavou-capas', coverMem = new Map(), coverDone = new Map();
const capaReq = id => new Request(`./__capa/${encodeURIComponent(id)}`);
function coverURL(id) {
  if (!id) return Promise.resolve('');
  if (coverMem.has(id)) return coverMem.get(id);
  const pr = (async () => {
    let c = null; try { c = await caches.open(CAPAS); const hit = await c.match(capaReq(id)); if (hit) return URL.createObjectURL(await hit.blob()); } catch {}
    if (!freshBlobs.has(id) && !(MODE === 'google' && haveToken())) return null;
    const blob = freshBlobs.get(id) || await (await gfetch(`${DRIVE}/${encodeURIComponent(id)}?alt=media`)).blob();
    let small = blob; try { const cv = await toCanvas(blob, 960); small = await new Promise(r => cv.toBlob(x => r(x || blob), 'image/jpeg', .78)); } catch {}
    try { await c?.put(capaReq(id), new Response(small, { headers: { 'Content-Type': 'image/jpeg' } })); } catch {}
    return URL.createObjectURL(small);
  })().catch(e => { console.warn('Capa não baixou:', e); return ''; });
  /* null = ainda sem login (tenta de novo depois); '' = falhou (não insiste nesta sessão) */
  const out = pr.then(u => { if (u) coverDone.set(id, u); else if (u === null) coverMem.delete(id); return u || ''; });
  coverMem.set(id, out); return out;
}
/* sem a foto boa (sem internet ou sem login), fica a miniatura, sem o desfoque */
function hydrateCapas(root) { for (const img of root.querySelectorAll('img[data-capa]')) coverURL(img.dataset.capa).then(u => { if (!img.isConnected) return; if (u) img.src = u; img.classList.add('ok'); }); }
async function limpaCapas() {
  try { const keep = new Set([...places.map(p => p.fotos[0]), ...places.map(p => p.fotos[1]), ...shows.map(x => x.foto)].filter(Boolean).map(id => capaReq(id).url));
    const c = await caches.open(CAPAS); for (const k of await c.keys()) if (!keep.has(k.url)) await c.delete(k); } catch {}
}
async function blobOf(id) { if (freshBlobs.has(id)) return freshBlobs.get(id); try { return await (await gfetch(`${DRIVE}/${encodeURIComponent(id)}?alt=media`)).blob(); } catch { return null; } }

/* ---------- Google Maps: carregador e dados dos lugares ---------- */
let googleFailed = false;
const gOk = () => HAS_MAPS && !googleFailed;
function bootMaps() {
  if (window.google?.maps?.importLibrary) return;
  /* carregador oficial do Google Maps (importLibrary) */
  ((g) => { var h, a, k, p = 'The Google Maps JavaScript API', c = 'google', l = 'importLibrary', q = '__ib__', m = document, b = window; b = b[c] || (b[c] = {}); var d = b.maps || (b.maps = {}), r = new Set, e = new URLSearchParams, u = () => h || (h = new Promise(async (f, n) => { await (a = m.createElement('script')); e.set('libraries', [...r] + ''); for (k in g) e.set(k.replace(/[A-Z]/g, t => '_' + t[0].toLowerCase()), g[k]); e.set('callback', c + '.maps.' + q); a.src = `https://maps.${c}apis.com/maps/api/js?` + e; d[q] = f; a.onerror = () => h = n(Error(p + ' could not load.')); a.nonce = m.querySelector('script[nonce]')?.nonce || ''; m.head.append(a); })); d[l] ? console.warn(p + ' only loads once. Ignoring:', g) : d[l] = (f, ...n) => r.add(f) && u().then(() => d[l](f, ...n)); })({ key: CFG.MAPS_API_KEY, v: 'weekly', language: 'pt-BR', region: 'BR' });
}
const semGoogle = () => Object.assign(new Error('sem google'), { code: 'semgoogle' });
async function placesLib() { if (!gOk()) throw semGoogle(); bootMaps(); return google.maps.importLibrary('places'); }
const G_BASE = ['displayName', 'formattedAddress', 'location', 'googleMapsURI', 'addressComponents', 'types', 'primaryType', 'primaryTypeDisplayName'];
const G_INFO = ['businessStatus', 'utcOffsetMinutes', 'regularOpeningHours', 'rating', 'userRatingCount', 'nationalPhoneNumber', 'websiteURI'];
function gInfo(pl) {
  const oh = pl.regularOpeningHours;
  return parseG({ t: Date.now(), s: pl.businessStatus || '', r: pl.rating ?? null, n: pl.userRatingCount ?? null, tel: pl.nationalPhoneNumber || '', site: pl.websiteURI || '', u: pl.utcOffsetMinutes ?? null, tp: pl.primaryTypeDisplayName || '',
    w: oh?.weekdayDescriptions || [], p: (oh?.periods || []).map(x => [x.open?.day, x.open?.hour, x.open?.minute ?? 0, x.close?.day ?? null, x.close?.hour ?? null, x.close?.minute ?? 0]) });
}
function fromGoogle(pl) {
  const comps = pl.addressComponents || [], comp = t => comps.find(c => (c.types || []).includes(t))?.longText || '';
  const lat = pl.location ? (typeof pl.location.lat === 'function' ? pl.location.lat() : pl.location.lat) : null, lng = pl.location ? (typeof pl.location.lng === 'function' ? pl.location.lng() : pl.location.lng) : null;
  return { nome: pl.displayName || '', endereco: pl.formattedAddress || '', cidade: comp('locality') || comp('administrative_area_level_2') || comp('administrative_area_level_1') || '',
    lat, lng, placeId: pl.id || '', mapsUrl: httpsOnly(pl.googleMapsURI), cat: catFromTypes([pl.primaryType, ...(pl.types || [])].filter(Boolean)), google: gInfo(pl) };
}
/* confere de novo no Google o horário, a nota e se o lugar continua aberto (no máximo uma vez por semana por lugar) */
const refreshing = new Map();
function refreshGoogle(p, maxAgeDays = 7) {
  if (!p?.placeId || !gOk()) return Promise.resolve(p?.google || null);
  if (p.google && Date.now() - p.google.t < maxAgeDays * 864e5) return Promise.resolve(p.google);
  if (refreshing.has(p.id)) return refreshing.get(p.id);
  const job = (async () => {
    if (!gastar('detalhes')) return p.google;
    const { Place } = await placesLib();
    const pl = new Place({ id: p.placeId, requestedLanguage: 'pt-BR' });
    await pl.fetchFields({ fields: G_INFO });
    const g = gInfo(pl), cur = places.find(x => x.id === p.id); if (!cur) return g; if (!g.tp && cur.google?.tp) g.tp = cur.google.tp;
    const np = { ...cur, google: g }; places = places.map(x => x.id === p.id ? np : x); persist();
    if (MODE === 'google' && haveToken()) writeRow(TL, np).catch(e => console.warn(e));
    return g;
  })().catch(e => { console.warn(e); return p.google; }).finally(() => refreshing.delete(p.id));
  refreshing.set(p.id, job); return job;
}

/* ---------- horário de funcionamento ---------- */
const WEEK = 10080;
function intervals(g) {
  const out = [];
  for (const [od, oh, om, cd, ch, cm] of g?.p || []) {
    if (od == null || oh == null || isNaN(od)) continue;
    const s = od * 1440 + oh * 60 + (om || 0);
    if (cd == null || ch == null) { out.push([0, WEEK * 2]); continue; }
    let e = cd * 1440 + ch * 60 + (cm || 0); if (e <= s) e += WEEK; out.push([s, e]);
  }
  return out;
}
const placeMinute = g => { const t = new Date(Date.now() + (g?.u ?? -180) * 60000); return t.getUTCDay() * 1440 + t.getUTCHours() * 60 + t.getUTCMinutes(); };
function openInfo(g) {
  if (!g) return null;
  if (g.s === 'CLOSED_PERMANENTLY') return { closed: true, perm: true, label: 'Fechou de vez, segundo o Google', cls: 'bad' };
  if (g.s === 'CLOSED_TEMPORARILY') return { closed: true, label: 'Fechado temporariamente', cls: 'bad' };
  const iv = intervals(g); if (!iv.length) return null;
  const now = placeMinute(g);
  for (const [s, e] of iv) for (const x of [now, now + WEEK]) if (x >= s && x < e) {
    if (e - s >= WEEK) return { open: true, label: 'Aberto 24 horas', cls: 'ok' };
    const left = e - x; return { open: true, left, label: left <= 60 ? `Fecha em ${left} min` : `Aberto até ${hhmm(e % 1440)}`, cls: left <= 60 ? 'warn' : 'ok' };
  }
  let best = null; for (const [s] of iv) for (const x of [s, s + WEEK]) if (x > now && (best == null || x < best)) best = x;
  if (best == null) return { closed: true, label: 'Fechado', cls: 'bad' };
  const dd = Math.floor(best / 1440) - Math.floor(now / 1440), dow = Math.floor(best / 1440) % 7, h = hhmm(best % 1440);
  return { closed: true, opensIn: best - now, label: dd === 0 ? `Fechado agora, abre às ${h}` : dd === 1 ? `Fechado, abre amanhã às ${h}` : `Fechado, abre ${SEM[dow]} às ${h}`, cls: dd === 0 ? 'warn' : 'bad' };
}
const weekMinute = (day, h = '12:00') => { const [hh, mm] = h.split(':').map(Number); return dateOf(day).getDay() * 1440 + hh * 60 + (mm || 0); };
const isOpenAt = (g, wm) => intervals(g).some(([s, e]) => [wm, wm + WEEK].some(x => x >= s && x < e));
const closedAllDay = (g, dow) => { const iv = intervals(g); if (!iv.length) return false; const a = dow * 1440, b = a + 1440; return !iv.some(([s, e]) => [0, WEEK].some(k => s + k < b && e + k > a)); };
const hoursOfDay = (g, dow) => { const w = g?.w?.[(dow + 6) % 7]; return w ? w.replace(/^[^:]+:\s*/, '').replace(/^atendimento\s+/i, '') : ''; };

/* ---------- rotas (Routes API do Google) ---------- */
const routeCache = new Map();
const rnd = x => `${(+x.lat).toFixed(4)},${(+x.lng).toFixed(4)}`;
const wpOf = x => x.lat != null ? { location: { latLng: { latitude: x.lat, longitude: x.lng } } } : { placeId: x.placeId };
async function computeRoute(from, to, modo, mids = []) {
  const key = JSON.stringify([rnd(from), to.lat != null ? rnd(to) : to.placeId, modo, mids.map(rnd)]), c = routeCache.get(key);
  if (c && Date.now() - c.t < 10 * 60e3) return c.r;
  if (!gOk()) throw semGoogle(); if (!gastar('rotas')) throw trava();
  const m = MODO[modo], body = { origin: wpOf(from), destination: wpOf(to), travelMode: m.api, polylineEncoding: 'GEO_JSON_LINESTRING', languageCode: 'pt-BR', units: 'METRIC' };
  if (mids.length) body.intermediates = mids.map(wpOf);
  if (m.api === 'DRIVE') body.routingPreference = 'TRAFFIC_AWARE';
  const mask = 'routes.duration,routes.staticDuration,routes.distanceMeters,routes.polyline.geoJsonLinestring,routes.legs.duration,routes.legs.distanceMeters,' +
    'routes.legs.steps.travelMode,routes.legs.steps.staticDuration,routes.legs.steps.distanceMeters,routes.legs.steps.navigationInstruction,routes.legs.steps.transitDetails';
  const r = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': CFG.MAPS_API_KEY, 'X-Goog-FieldMask': mask }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error?.message || 'HTTP ' + r.status), { status: r.status });
  const rt = j.routes?.[0]; if (!rt) throw Object.assign(new Error('sem rota'), { code: 'semrota' });
  const td = t => t ? { linha: t.transitLine?.nameShort || t.transitLine?.name || '', nome: t.transitLine?.name || '', cor: t.transitLine?.color || '', tcor: t.transitLine?.textColor || '',
    tipo: t.transitLine?.vehicle?.type || '', veiculo: t.transitLine?.vehicle?.name?.text || '', de: t.stopDetails?.departureStop?.name || '', ate: t.stopDetails?.arrivalStop?.name || '',
    sai: t.localizedValues?.departureTime?.time?.text || '', chega: t.localizedValues?.arrivalTime?.time?.text || '', paradas: t.stopCount || 0, sentido: t.headsign || '' } : null;
  const out = { dur: secs(rt.duration), sdur: secs(rt.staticDuration), dist: rt.distanceMeters || 0, path: (rt.polyline?.geoJsonLinestring?.coordinates || []).map(([lng, lat]) => ({ lat, lng })),
    legs: (rt.legs || []).map(l => ({ dur: secs(l.duration), dist: l.distanceMeters || 0, steps: (l.steps || []).map(s => ({ mode: s.travelMode || '', dur: secs(s.staticDuration), dist: s.distanceMeters || 0, txt: s.navigationInstruction?.instructions || '', tr: td(s.transitDetails) })) })) };
  routeCache.set(key, { t: Date.now(), r: out }); return out;
}
const VEIC = { BUS: '🚌', INTERCITY_BUS: '🚌', TROLLEYBUS: '🚎', SUBWAY: '🚇', METRO_RAIL: '🚇', HEAVY_RAIL: '🚆', COMMUTER_TRAIN: '🚆', RAIL: '🚆', HIGH_SPEED_TRAIN: '🚄', LONG_DISTANCE_TRAIN: '🚆', MONORAIL: '🚝', TRAM: '🚊', LIGHT_RAIL: '🚊', FERRY: '⛴️', CABLE_CAR: '🚡', GONDOLA_LIFT: '🚡', FUNICULAR: '🚞', SHARE_TAXI: '🚐' };

/* ---------- ideias de lugares novos (busca do Google) ---------- */
async function searchIdeas(textQuery, center) {
  if (!gOk()) throw semGoogle(); if (!gastar('descobrir')) throw trava();
  const { Place } = await placesLib();
  const { places: res } = await Place.searchByText({ textQuery, fields: ['id', ...G_BASE, ...G_INFO], locationBias: { center, radius: 20000 }, maxResultCount: 15, language: 'pt-BR', region: 'br' });
  return res || [];
}

/* ---------- previsão do tempo (Open-Meteo, grátis) ---------- */
const WX = new Map();
async function weatherAt(pos) {
  if (!pos) return null;
  const k = `${pos.lat.toFixed(2)},${pos.lng.toFixed(2)}`, c = WX.get(k); if (c && Date.now() - c.t < 30 * 60e3) return c.p;
  const p = (async () => {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${pos.lat.toFixed(3)}&longitude=${pos.lng.toFixed(3)}&current=temperature_2m,weather_code,is_day,precipitation` +
      '&hourly=temperature_2m,precipitation_probability,weather_code,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=America%2FSao_Paulo&forecast_days=16';
    const r = await fetch(u); if (!r.ok) throw new Error('tempo ' + r.status); return r.json();
  })();
  WX.set(k, { t: Date.now(), p }); p.catch(() => WX.delete(k)); return p;
}
function wxInfo(c, day = 1) {
  if (c == null) return { e: '🌡️', n: '' };
  if (c === 0) return day ? { e: '☀️', n: 'Céu limpo' } : { e: '🌙', n: 'Céu limpo' };
  if (c <= 2) return day ? { e: '🌤️', n: 'Poucas nuvens' } : { e: '☁️', n: 'Poucas nuvens' };
  if (c === 3) return { e: '☁️', n: 'Nublado' };
  if (c <= 48) return { e: '🌫️', n: 'Neblina' };
  if (c <= 57) return { e: '🌦️', n: 'Garoa' };
  if (c <= 67) return { e: '🌧️', n: 'Chuva' };
  if (c <= 77) return { e: '❄️', n: 'Neve' };
  if (c <= 82) return { e: '🌦️', n: 'Pancadas de chuva' };
  return { e: '⛈️', n: 'Tempestade' };
}
function wxNow(d) {
  if (!d?.current) return null; const cur = d.current, H = d.hourly || { time: [], precipitation_probability: [] };
  const i0 = Math.max(0, H.time.indexOf(str(cur.time).slice(0, 13) + ':00'));
  const prox = H.precipitation_probability.slice(i0, i0 + 5).filter(x => x != null), prob = prox.length ? Math.max(...prox) : 0;
  return { temp: Math.round(cur.temperature_2m), ...wxInfo(cur.weather_code, cur.is_day), prob, chuva: cur.weather_code >= 51 || prob >= 50, calor: cur.temperature_2m >= 26, frio: cur.temperature_2m <= 15, i0 };
}
function wxDay(d, day) {
  const D = d?.daily; if (!D) return null; const i = D.time.indexOf(day); if (i < 0) return null;
  return { ...wxInfo(D.weather_code[i]), max: Math.round(D.temperature_2m_max[i]), min: Math.round(D.temperature_2m_min[i]), prob: D.precipitation_probability_max[i] ?? 0 };
}
const wxDayTxt = w => w ? `${w.e} ${w.max}° / ${w.min}°, ${w.prob}% de chance de chuva` : '';

/* ---------- "O que tem lá" escrito pela IA (Gemini, plano grátis, sem faturamento) ----------
   A chave fica na aba "Ajustes" da planilha, fora do código público do app.
   Vai pro Gemini só o nome, o tipo, o endereço e o site oficial do lugar.
   Não usa a busca do Google ao vivo: as regras do Google não deixam guardar textos feitos com ela,
   e aqui o texto fica salvo na planilha. A IA lê o site oficial (quando tem) e usa o que já sabe. */
const IA_URL = m => `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`;
const IA_MODELOS = [...new Set([CFG.GEMINI_MODELO, 'gemini-flash-lite-latest', 'gemini-3.5-flash-lite'].filter(x => okKey(x)))];
const iaErr = (code, msg) => Object.assign(new Error(msg || code), { code });
const sleep = ms => new Promise(r => setTimeout(r, ms));
/* rede social, cardápio de delivery e link de bio não contam como site oficial */
function siteOficial(u) {
  u = httpsOnly(u); if (!u) return '';
  try { const h = new URL(u).hostname.toLowerCase(); return /(^|\.)(instagram\.com|facebook\.com|fb\.com|fb\.me|tiktok\.com|linktr\.ee|linktree\.com|wa\.me|whatsapp\.com|ifood\.com\.br|goomer\.app|beacons\.ai|bio\.link|youtube\.com|youtu\.be|twitter\.com|x\.com|g\.page|google\.[a-z.]+)$/.test(h) ? '' : u; } catch { return ''; }
}
function iaPrompt(x, site) {
  const tipo = [x.google?.tp, CAT[x.cat]?.s].filter(Boolean).filter((t, i, a) => a.findIndex(y => fold(y) === fold(t)) === i).join(' / ');
  return `Escreva em português do Brasil uma descrição curta de um lugar, pra um app pessoal de lugares que eu quero conhecer.
Regras:
- 1 ou 2 frases, no máximo 240 caracteres no total.
- Diga o que é o lugar e o que ele oferece. Se for restaurante, bar, café, padaria ou lanchonete, diga o tipo de comida ou bebida que serve.
- Use só o que você sabe com segurança sobre este lugar${site ? ' e o que estiver no site oficial' : ''}. Se não souber detalhes, descreva de forma geral pelo tipo do lugar, sem inventar.
- Não fale de preço, horário, endereço, nota, avaliações nem prêmios. Sem emojis, aspas, hashtags ou listas. Não comece com o nome do lugar.
- Responda só com a descrição.

Lugar: ${x.nome}
${tipo ? `Tipo: ${tipo}\n` : ''}${x.endereco || x.cidade ? `Endereço: ${[x.endereco, x.cidade && !fold(x.endereco).includes(fold(x.cidade)) ? x.cidade : ''].filter(Boolean).join(', ')}\n` : ''}${site ? `Site oficial: ${site}\n` : ''}`;
}
function limpaIA(t) {
  t = str(t).replace(/\[\d+(?:[,\s]+\d+)*\]/g, '').replace(/[*_#`>]+/g, '').replace(/\s+/g, ' ').replace(/^["“”'«»\s-]+|["“”'«»\s]+$/g, '').trim();
  if (t.length > 260) { const cut = t.slice(0, 260), i = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! ')); t = i > 80 ? cut.slice(0, i + 1) : cut.replace(/[\s,;:]+\S*$/, '') + '…'; }
  return t;
}
async function iaDescrever(x) {
  const key = str(store.gemini).trim(); if (!key) throw iaErr('semchave');
  if (!iaGastar()) throw iaErr('limite');
  const site = siteOficial(x.google?.site);
  const body = { contents: [{ role: 'user', parts: [{ text: iaPrompt(x, site) }] }], generationConfig: { temperature: .4 } };
  if (site) body.tools = [{ url_context: {} }];
  let last = null;
  for (const m of IA_MODELOS) {
    let r;
    try { r = await fetch(IA_URL(m), { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body), ...(AbortSignal.timeout ? { signal: AbortSignal.timeout(30000) } : {}) }); }
    catch (e) { console.warn('Gemini não respondeu:', e); last = iaErr('rede'); continue; }
    if (r.status === 429) throw iaErr('cota');
    if (r.ok) {
      const d = await r.json().catch(() => null), txt = limpaIA((d?.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join(' '));
      if (txt) return txt; last = iaErr('vazio'); continue;
    }
    let msg = ''; try { msg = (await r.json()).error?.message || ''; } catch {}
    console.warn(`Gemini (${m}) respondeu ${r.status}:`, msg);
    if (r.status === 401 || r.status === 403 || /api key|api_key/i.test(msg)) throw iaErr('chave', msg);
    if (r.status === 400 && body.tools) delete body.tools; /* tenta de novo sem ler o site */
    last = iaErr(r.status === 404 ? 'modelo' : 'rede', msg);
  }
  throw last || iaErr('rede');
}
function iaErroTexto(e) {
  return { semchave: MODE === 'google' && !haveToken() ? 'Pra usar a IA, entre com a sua conta Google: a chave do Gemini fica guardada na sua planilha.' : 'A IA ainda não está ligada: falta a chave do Gemini na aba "Ajustes" da sua planilha.',
    limite: `Chegou na trava de ${IA_DIA} textos por dia neste aparelho. Amanhã libera de novo.`,
    cota: 'O limite grátis do Gemini acabou por agora. Tente de novo mais tarde.',
    chave: 'A chave do Gemini não funcionou. Confira a aba "Ajustes" da sua planilha.',
    vazio: 'A IA não conseguiu escrever sobre esse lugar. Tente de novo ou escreva você mesmo.' }[e?.code] || 'A IA não respondeu agora. Confira a internet e tente de novo.';
}
/* preencher de uma vez os lugares sem descrição (devagar, pra respeitar o limite grátis por minuto) */
let iaLote = null;
async function iaPreencherVazios(onStep) {
  if (iaLote) return iaLote;
  const fila = places.filter(p => !p.oferece.trim()).map(p => p.id);
  iaLote = { total: fila.length, feitos: 0, falhas: 0, parar: false, erro: '' };
  for (const [i, id] of fila.entries()) {
    if (iaLote.parar) break;
    const p = places.find(x => x.id === id); if (!p || p.oferece.trim()) continue;
    try { const txt = await iaDescrever(p), cur = places.find(x => x.id === id); if (cur && !cur.oferece.trim()) { await savePlace(norm({ ...plain(cur), oferece: txt, atualizadoEm: stamp() })); iaLote.feitos++; } }
    catch (e) { iaLote.falhas++; iaLote.erro = iaErroTexto(e); if (['limite', 'cota', 'chave', 'semchave'].includes(e.code)) break; }
    onStep?.(iaLote);
    if (i < fila.length - 1 && !iaLote.parar) await sleep(4500);
  }
  const r = iaLote; iaLote = null; onStep?.(r, true); return r;
}

/* ---------- mapa: Google Maps, com o OpenStreetMap de reserva automática ---------- */
let map = null, markers = new Map(), sigs = new Map(), overlays = [], mapMode = { kind: 'normal' };
function showMapMsg(t, m) { const el = $('#mapMsg'); el.innerHTML = `<div><b>${esc(t)}</b><span>${esc(m)}</span></div>`; el.hidden = false; }
const startPos = () => myPos || lastPos || centerOfPlaces() || { lat: -23.55, lng: -46.73 };
function onMapClick() { if (mapMode.kind === 'normal' && selId) { selId = null; hidePeek(); render(); } }
function freshHost() { const host = document.createElement('div'); host.className = 'maphost'; $('#map').replaceChildren(host); return host; }
const zoomLabels = z => $('#map').classList.toggle('zl', z >= 14);
const elOf = html => { const d = document.createElement('div'); d.innerHTML = html; const el = d.firstElementChild; el.remove(); return el; };
const mapsHref = p => p.mapsUrl || 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([p.nome, p.endereco, p.cidade].filter(Boolean).join(', ') || `${p.lat},${p.lng}`) + (p.placeId ? '&query_place_id=' + encodeURIComponent(p.placeId) : '');
const dirHref = (p, modo = 'carro') => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(p.lat != null ? `${p.lat},${p.lng}` : [p.nome, p.endereco, p.cidade].filter(Boolean).join(', ')) +
  (p.placeId ? '&destination_place_id=' + encodeURIComponent(p.placeId) : '') + '&travelmode=' + MODO[modo].gm;

async function googleEngine(start, zoom) {
  bootMaps();
  const [{ Map: GMap, Polyline }, { AdvancedMarkerElement: AME }, { LatLngBounds, ControlPosition }] = await Promise.all([google.maps.importLibrary('maps'), google.maps.importLibrary('marker'), google.maps.importLibrary('core')]);
  if (googleFailed) throw new Error('chave recusada');
  const m = new GMap(freshHost(), { center: start, zoom, mapId: okKey(CFG.MAP_ID) ? CFG.MAP_ID : 'DEMO_MAP_ID', disableDefaultUI: true, zoomControl: true, zoomControlOptions: { position: ControlPosition?.LEFT_BOTTOM ?? 10 },
    fullscreenControl: false, clickableIcons: false, gestureHandling: 'greedy', colorScheme: 'FOLLOW_SYSTEM' });
  m.addListener('click', onMapClick); m.addListener('zoom_changed', () => zoomLabels(m.getZoom() ?? 13)); zoomLabels(zoom);
  const content = (html, o) => { const el = elOf(html); if (o.anchor === 'center') el.style.transform = 'translateY(50%)'; return el; };
  let me = null;
  return { kind: 'google',
    center(lat, lng, z) { m.panTo({ lat, lng }); if (z != null) m.setZoom(z); },
    zoom() { return m.getZoom() ?? 13; },
    fit(pts, pad = 60) {
      if (!pts.length) return; if (pts.length === 1) { m.setCenter(pts[0]); m.setZoom(15); return; }
      const b = new LatLngBounds(); pts.forEach(q => b.extend(q)); m.fitBounds(b, pad); google.maps.event?.addListenerOnce?.(m, 'idle', () => { if (m.getZoom() > 16) m.setZoom(16); });
    },
    marker(pos, html, o = {}) {
      const mk = new AME({ map: m, position: pos, content: content(html, o), title: o.title || '', gmpClickable: !!o.onClick, zIndex: o.z ?? null });
      if (o.onClick) { if (mk.addEventListener) mk.addEventListener('gmp-click', o.onClick); else mk.addListener('click', o.onClick); }
      return { set(p2, h2, o2 = {}) { mk.position = p2; mk.content = content(h2, o); mk.title = o2.title || ''; mk.zIndex = o2.z ?? null; }, remove() { mk.map = null; } };
    },
    line(path, o = {}) {
      const w = o.w || 6, base = { path, map: m, clickable: false };
      const casing = o.dash ? null : new Polyline({ ...base, strokeColor: '#ffffff', strokeOpacity: .95, strokeWeight: w + 4, zIndex: 1 });
      const ln = new Polyline({ ...base, strokeColor: o.color || '#4338F2', strokeOpacity: o.dash ? 0 : 1, strokeWeight: w, zIndex: 2,
        icons: o.dash ? [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, strokeColor: o.color || '#4338F2', strokeWeight: 4, scale: 3 }, offset: '0', repeat: '16px' }] : null });
      return { remove() { casing?.setMap(null); ln.setMap(null); } };
    },
    me(pos) { if (!me) { const d = document.createElement('div'); d.className = 'me'; d.style.transform = 'translateY(50%)'; me = new AME({ map: m, position: pos, content: d, title: 'Você está aqui', zIndex: 1000 }); } else me.position = pos; },
    resize() {} };
}
function osmEngine(start, zoom) {
  const m = L.map(freshHost(), { zoomControl: false, attributionControl: true, worldCopyJump: true }).setView([start.lat, start.lng], zoom);
  L.control.zoom({ position: 'bottomleft', zoomInTitle: 'Aproximar', zoomOutTitle: 'Afastar' }).addTo(m);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
  m.on('click', onMapClick); m.on('zoomend', () => zoomLabels(m.getZoom())); zoomLabels(zoom);
  const icon = (html, o) => { const sz = o.size || [38, 46]; return L.divIcon({ className: 'pinwrap', html, iconSize: sz, iconAnchor: o.anchor === 'center' ? [sz[0] / 2, sz[1] / 2] : [sz[0] / 2, sz[1]] }); };
  let me = null;
  return { kind: 'osm',
    center(lat, lng, z) { m.setView([lat, lng], z ?? m.getZoom()); },
    zoom() { return m.getZoom(); },
    fit(pts, pad = 50) { if (pts.length) m.fitBounds(L.latLngBounds(pts.map(q => [q.lat, q.lng])), { padding: [pad, pad], maxZoom: 16 }); },
    marker(pos, html, o = {}) {
      const mk = L.marker([pos.lat, pos.lng], { icon: icon(html, o), title: o.title || '', keyboard: !!o.onClick, interactive: !!o.onClick, zIndexOffset: o.z || 0 }).addTo(m);
      if (o.onClick) mk.on('click', o.onClick);
      return { set(p2, h2, o2 = {}) { mk.setLatLng([p2.lat, p2.lng]); mk.setIcon(icon(h2, o)); mk.setZIndexOffset(o2.z || 0); }, remove() { mk.remove(); } };
    },
    line(path, o = {}) {
      const pts = path.map(q => [q.lat, q.lng]);
      const casing = o.dash ? null : L.polyline(pts, { color: '#fff', weight: (o.w || 6) + 4, opacity: .95, interactive: false }).addTo(m);
      const ln = L.polyline(pts, { color: o.color || '#4338F2', weight: o.dash ? 4 : (o.w || 6), opacity: 1, dashArray: o.dash ? '2 12' : null, lineCap: 'round', interactive: false }).addTo(m);
      return { remove() { casing?.remove(); ln.remove(); } };
    },
    me(pos) { if (!me) me = L.marker([pos.lat, pos.lng], { icon: L.divIcon({ className: 'pinwrap', html: '<div class="me"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }), interactive: false, keyboard: false, zIndexOffset: 2000 }).addTo(m); else me.setLatLng([pos.lat, pos.lng]); },
    resize() { m.invalidateSize(); } };
}
function afterMap() { $('#mapMsg').hidden = true; markers.clear(); sigs.clear(); clearOverlays(); updateMarkers(); placeMe(); if (!myPos && !lastPos && withCoords().length) fitAll(); }
function useOsm(zoom) {
  if (!window.L) { map = null; showMapMsg('Não consegui carregar o mapa', 'Confira a internet e abra o app de novo. A lista continua funcionando.'); return; }
  try { map = osmEngine(startPos(), zoom ?? (myPos || lastPos ? 14 : 11)); afterMap(); }
  catch (e) { console.error(e); map = null; showMapMsg('Não consegui carregar o mapa', 'Confira a internet e abra o app de novo. A lista continua funcionando.'); }
}
/* se a chave do Google for recusada (ex.: faturamento desativado), o app troca sozinho pro mapa grátis */
window.gm_authFailure = () => { googleFailed = true; if (map?.kind === 'google') { console.warn('Google Maps recusado: usando OpenStreetMap'); const z = map.zoom(); useOsm(z); } };
async function initMap() {
  try { new ResizeObserver(() => map?.resize()).observe($('#map')); } catch {}
  if (HAS_MAPS && !podeUsar('mapas')) setTimeout(() => toast('Limite do mês do mapa Google atingido neste aparelho. Usando o mapa grátis até o mês virar.'), 800);
  if (HAS_MAPS && gastar('mapas')) {
    try {
      const eng = await Promise.race([googleEngine(startPos(), myPos || lastPos ? 14 : 11), new Promise((_, rej) => setTimeout(() => rej(new Error('demorou')), 15000))]);
      if (!googleFailed) { map = eng; afterMap(); return; }
    } catch (e) { console.warn('Google Maps indisponível: usando OpenStreetMap', e); }
  }
  useOsm();
}
function fitAll() { const pts = withCoords().map(p => ({ lat: p.lat, lng: p.lng })); if (!map || !pts.length) return; if (myPos) pts.push(myPos); map.fit(pts); }

/* ---------- pins ---------- */
const isSoon = p => { const n = daysLeft(p.ate); return p.status === 'quero' && n != null && n >= 0 && n <= 7; };
const pinHTML = p => { const c = CAT[p.cat]; return `<div class="pinw${p.id === selId ? ' on' : ''}${p.status === 'fui' ? ' fui' : ''}${p.fav ? ' fav' : ''}${isSoon(p) ? ' soon' : ''}" style="--c:${c.c}"><div class="pin"><span>${c.e}</span></div><span class="pl">${esc(p.nome)}</span></div>`; };
const stopHTML = (n, nome, cor) => `<div class="stopw" style="--c:${cor}"><div class="stop">${n}</div><span class="pl">${esc(nome)}</span></div>`;
function updateMarkers() {
  if (!map) return;
  const want = new Map(mapMode.kind === 'roteiro' ? [] : withCoords().map(p => [p.id, p]));
  if (mapMode.kind === 'rota') { const p = places.find(x => x.id === mapMode.id); if (p?.lat != null) want.set(p.id, p); }
  if (selId && mapMode.kind === 'normal' && !want.has(selId)) { const p = places.find(x => x.id === selId); if (p?.lat != null) want.set(p.id, p); }
  for (const [id, h] of markers) if (!want.has(id)) { h.remove(); markers.delete(id); sigs.delete(id); }
  for (const [id, p] of want) {
    const sig = [p.lat, p.lng, p.cat, p.status, p.nome, p.fav, isSoon(p), id === selId].join('|'); if (sigs.get(id) === sig) continue;
    const o = { title: p.nome, z: id === selId ? 999 : p.fav ? 50 : null };
    let h = markers.get(id);
    if (!h) { h = map.marker({ lat: p.lat, lng: p.lng }, pinHTML(p), { ...o, onClick: () => pinClick(id) }); markers.set(id, h); }
    else h.set({ lat: p.lat, lng: p.lng }, pinHTML(p), o);
    sigs.set(id, sig);
  }
}
function pinClick(id) { const p = places.find(x => x.id === id); if (!p) return; if (mapMode.kind !== 'normal') return openDetail(id); selId = id; render(); showPeek(placePeek(p), 'lugar'); }
function focusPlace(p, zoom = true, peek = true) {
  if (mapMode.kind !== 'normal') exitMapMode(false);
  selId = p.id; render();
  if (!map || p.lat == null) return;
  if (tab !== 'mapa' && innerWidth < 900) setTab('mapa');
  map.center(p.lat, p.lng, zoom ? Math.max(map.zoom(), 15) : undefined);
  if (peek) showPeek(placePeek(p), 'lugar');
}

/* ---------- cartão flutuante do mapa: lugar, rota e roteiro ---------- */
function showPeek(html, kind) { const el = $('#peek'); el.innerHTML = html; el.dataset.kind = kind || ''; el.hidden = false; document.body.classList.add('peeking'); }
function hidePeek() { const el = $('#peek'); el.hidden = true; el.innerHTML = ''; el.dataset.kind = ''; document.body.classList.remove('peeking'); }
function clearOverlays() { for (const o of overlays) try { o.remove(); } catch {} overlays = []; }
function exitMapMode(doRender = true) { mapMode = { kind: 'normal' }; clearOverlays(); hidePeek(); selId = null; if (doRender) render(); }
function placePeek(p) {
  const c = CAT[p.cat], d = distKm(p), oi = openInfo(p.google);
  return `<div class="pk-place" style="--c:${c.c}"><button class="pk-img" data-p="detail" data-id="${esc(p.id)}" aria-label="Ver detalhes de ${esc(p.nome)}">${p.mini ? `<img src="${esc(p.mini)}" alt="">` : `<span>${c.e}</span>`}</button>
    <div class="pk-b"><b>${esc(p.nome)}</b><span class="cm">${c.e} ${esc(c.s)}${d != null ? `, a ${fmtDist(d)}` : ''}</span>${oi ? `<span class="st ${oi.cls}">${esc(oi.label)}</span>` : ''}</div>
    <button class="x sm" data-p="close" aria-label="Fechar">×</button>
    <div class="pk-act"><button class="btn sm" data-p="go" data-id="${esc(p.id)}">${IC.route} Ir até lá</button><button class="btn ghost sm" data-p="detail" data-id="${esc(p.id)}">Ver detalhes</button></div></div>`;
}
let posWaiters = [];
function waitPos(ms) {
  if (myPos) return Promise.resolve(myPos); startGeo(false);
  return new Promise(res => { const done = p => { clearTimeout(t); res(p); }; const t = setTimeout(() => { posWaiters = posWaiters.filter(f => f !== done); res(null); }, ms); posWaiters.push(done); });
}
const isRoute = (p, modo) => mapMode.kind === 'rota' && mapMode.id === p.id && mapMode.modo === modo;
const sample = (arr, n) => arr.length <= n ? arr : arr.filter((_, i) => i % Math.ceil(arr.length / n) === 0);
async function goRoute(p, modo = store.prefs.modo || 'carro') {
  if (!p) return;
  closeSheet(); if (innerWidth < 900) setTab('mapa');
  mapMode = { kind: 'rota', id: p.id, modo }; selId = p.id; clearOverlays(); render();
  if (p.lat == null && !p.placeId) { showPeek(routeHTML(p, modo, null, { msg: 'Esse lugar ainda não tem localização. Edite e busque ele no Google.' }), 'rota'); return; }
  showPeek(routeHTML(p, modo, null, 'loading'), 'rota');
  if (p.lat != null && map) map.center(p.lat, p.lng);
  const from = myPos || await waitPos(8000) || lastPos;
  if (!isRoute(p, modo)) return;
  if (!from) { showPeek(routeHTML(p, modo, null, { msg: 'Pra traçar a rota, preciso da sua localização. Libere a localização e toque no jeito de ir de novo.' }), 'rota'); return; }
  try {
    const r = await computeRoute(from, p, modo);
    if (!isRoute(p, modo)) return;
    clearOverlays();
    if (map && r.path.length) { overlays.push(map.line(r.path, { color: '#4338F2' })); map.fit([from, ...sample(r.path, 30), r.path[r.path.length - 1]], 70); }
    showPeek(routeHTML(p, modo, r, null, from !== myPos), 'rota');
  } catch (e) {
    console.warn(e); if (!isRoute(p, modo)) return;
    const jeito = modo === 'transporte' ? 'de transporte público' : modo === 'pe' ? 'a pé' : 'de carro';
    showPeek(routeHTML(p, modo, null, { msg: e.code === 'semrota' ? `O Google não achou um caminho ${jeito} até lá. Tente outro jeito de ir.` : errMsg(e) }), 'rota');
  }
}
function routeHTML(p, modo, r, state, aprox) {
  const c = CAT[p.cat];
  const modos = `<div class="modos" role="group" aria-label="Como ir">${MODOS.map(m => `<button class="chip${m.k === modo ? ' on' : ''}" data-p="modo" data-k="${m.k}" aria-pressed="${m.k === modo}">${m.e} ${m.k === 'transporte' ? 'Transporte' : m.n}</button>`).join('')}</div>`;
  let body = '';
  if (state === 'loading') body = '<p class="rt-load">Calculando o melhor caminho…</p>';
  else if (state?.msg) body = `<p class="hint warn">${esc(state.msg)}</p>`;
  else if (r) {
    const chega = new Date(Date.now() + r.dur * 1000), steps = r.legs.flatMap(l => l.steps);
    const transito = modo === 'carro' && r.sdur && r.dur - r.sdur >= 300 ? `<span class="hint warn">Trânsito pesado agora: sem ele seriam ${fmtDur(r.sdur)}.</span>` : '';
    const resumo = modo === 'transporte' ? `<div class="legs">${steps.filter(s => s.tr || s.dur >= 120).map(s => s.tr ? `<span class="leg tr" style="--lc:${esc(s.tr.cor || '#555')};--lt:${esc(s.tr.tcor || '#fff')}">${VEIC[s.tr.tipo] || '🚌'} ${esc(s.tr.linha)}</span>` : `<span class="leg">🚶 ${fmtDur(s.dur)}</span>`).join('<i aria-hidden="true">›</i>')}</div>` : '';
    const passos = steps.filter(s => s.txt || s.tr).slice(0, 40).map(s => s.tr
      ? `<li class="tr"><b>${VEIC[s.tr.tipo] || '🚌'} ${esc(s.tr.veiculo || 'Linha')} ${esc(s.tr.linha)}${s.tr.sentido ? `, sentido ${esc(s.tr.sentido)}` : ''}</b><span>${s.tr.sai ? `Sai às ${esc(s.tr.sai)} de ` : 'Embarque em '}${esc(s.tr.de)}. Desça em ${esc(s.tr.ate)}${s.tr.chega ? ` (${esc(s.tr.chega)})` : ''}${s.tr.paradas ? `, depois de ${plural(s.tr.paradas, 'parada', 'paradas')}` : ''}.</span></li>`
      : `<li>${esc(s.txt)}${s.dist ? ` <small>${fmtDist(s.dist / 1000)}</small>` : ''}</li>`).join('');
    body = `<div class="rt-main"><b class="rt-time">${fmtDur(r.dur)}</b><span>${fmtDist(r.dist / 1000)}, chega por volta das ${pad(chega.getHours())}:${pad(chega.getMinutes())}</span>${transito}${aprox ? '<span class="hint">Saindo da sua última localização conhecida.</span>' : ''}</div>${resumo}
      ${passos ? `<details class="passos"><summary>Passo a passo</summary><ol>${passos}</ol></details>` : ''}`;
  }
  return `<div class="pk-route"><div class="pk-h"><span class="pk-e" style="--c:${c.c}">${c.e}</span><div><small>Rota até</small><b>${esc(p.nome)}</b></div><button class="x sm" data-p="exit" aria-label="Fechar a rota">×</button></div>
    ${modos}${body}<div class="pk-act"><a class="btn sm" href="${esc(dirHref(p, modo))}" target="_blank" rel="noopener">Navegar no Google Maps</a><button class="btn ghost sm" data-p="detail" data-id="${esc(p.id)}">Detalhes</button></div></div>`;
}
const lineColor = c => str(c).toUpperCase() === '#FFC21A' ? '#D18F00' : c;
async function showRoteiroMap(r, di = 0) {
  closeSheet(); if (innerWidth < 900) setTab('mapa');
  mapMode = { kind: 'roteiro', rid: r.id, dia: di }; selId = null; clearOverlays(); render();
  const st = stopsOf(r, di).filter(s => s.p.lat != null), cor = lineColor(r.cor);
  if (map) {
    st.forEach((s, i) => overlays.push(map.marker({ lat: s.p.lat, lng: s.p.lng }, stopHTML(i + 1, s.p.nome, cor), { title: `${i + 1}. ${s.p.nome}`, z: 600 + i, anchor: 'center', size: [36, 36], onClick: () => openDetail(s.p.id) })));
    if (st.length) map.fit(st.map(s => ({ lat: s.p.lat, lng: s.p.lng })), 80);
  }
  showPeek(roteiroPeek(r, di, null, st.length > 1 ? 'loading' : null), 'roteiro');
  if (st.length < 2) return;
  let res; try { res = await dayRoute(r, di); } catch (e) { console.warn(e); res = { err: e }; }
  if (mapMode.kind !== 'roteiro' || mapMode.rid !== r.id || mapMode.dia !== di) return;
  if (map) overlays.push(res?.path?.length ? map.line(res.path, { color: cor }) : map.line(st.map(s => ({ lat: s.p.lat, lng: s.p.lng })), { color: cor, dash: true }));
  showPeek(roteiroPeek(r, di, res), 'roteiro');
}
function roteiroPeek(r, di, res, state) {
  const d = r.dias[di], st = stopsOf(r, di), n = r.dias.length, com = st.filter(s => s.p.lat != null);
  const info = state === 'loading' ? 'Calculando o caminho…' : res?.err ? errMsg(res.err) : res ? `${fmtDur(res.dur)} de ${MODO[r.modo].n.toLowerCase()} entre as paradas (${fmtDist(res.dist / 1000)})` : st.length < 2 ? 'Adicione pelo menos duas paradas pra ver o caminho.' : '';
  return `<div class="pk-rot" style="--c:${lineColor(r.cor)}"><div class="pk-h"><span class="pk-e">${esc(r.emoji)}</span><div><small>Roteiro</small><b>${esc(r.nome)}</b></div><button class="x sm" data-p="exit" aria-label="Sair do roteiro no mapa">×</button></div>
    <div class="pk-days">${n > 1 ? `<button class="mini" data-p="rdia" data-k="${di - 1}"${di ? '' : ' disabled'} aria-label="Dia anterior">‹</button>` : ''}<b>Dia ${di + 1}${d.d ? `, ${diaCurto(d.d)}` : ''}</b>${n > 1 ? `<button class="mini" data-p="rdia" data-k="${di + 1}"${di < n - 1 ? '' : ' disabled'} aria-label="Próximo dia">›</button>` : ''}<span>${plural(st.length, 'parada', 'paradas')}</span></div>
    ${info ? `<p class="hint${res?.err ? ' warn' : ''}">${esc(info)}</p>` : ''}
    <div class="pk-act"><button class="btn sm" data-p="rot">Abrir o roteiro</button>${com.length > 1 ? `<a class="btn ghost sm" href="${esc(dayDirUrl(st, r.modo))}" target="_blank" rel="noopener">Navegar no Google Maps</a>` : ''}</div></div>`;
}
$('#peek').addEventListener('click', e => {
  const b = e.target.closest('[data-p]'); if (!b) return; const a = b.dataset.p, id = b.dataset.id;
  if (a === 'close') { selId = null; hidePeek(); render(); }
  if (a === 'exit') exitMapMode();
  if (a === 'detail') openDetail(id);
  if (a === 'go') goRoute(places.find(x => x.id === id));
  if (a === 'modo') { store.prefs.modo = b.dataset.k; cache.set(store); goRoute(places.find(x => x.id === mapMode.id), b.dataset.k); }
  if (a === 'rdia') { const r = roteiros.find(x => x.id === mapMode.rid); if (r) showRoteiroMap(r, +b.dataset.k); }
  if (a === 'rot') openRoteiro(mapMode.rid, mapMode.dia);
});

/* ---------- localização ao vivo e "perto de você" ---------- */
let watchId = null, centeredOnce = false, nearId = null; const nearShown = new Set();
function placeMe() { if (map && myPos) map.me(myPos); }
function startGeo(ask) {
  if (!('geolocation' in navigator)) { if (ask) toast('Este aparelho não informa a localização.'); return; }
  if (watchId != null) { if (ask && myPos && map) map.center(myPos.lat, myPos.lng, 15); return; }
  watchId = navigator.geolocation.watchPosition(pos => {
    const first = !myPos; myPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    if (!lastPos || distKm(myPos, lastPos) > .3) { lastPos = myPos; store.lastPos = myPos; cache.set(store); }
    $('#locBtn').classList.add('on'); placeMe();
    const w = posWaiters; posWaiters = []; w.forEach(f => f(myPos));
    if (map && mapMode.kind === 'normal' && (!centeredOnce || ask)) { centeredOnce = true; ask = false; if (!selId) map.center(myPos.lat, myPos.lng, Math.max(map.zoom(), 14)); }
    if (first) loadWeatherChip();
    checkNear(); renderSoft();
  }, err => {
    watchId = null; $('#locBtn').classList.remove('on');
    if (ask || err.code === 1) toast(err.code === 1 ? 'A localização está bloqueada. Libere nas permissões do navegador pra ver onde você está.' : 'Não consegui pegar sua localização agora.');
  }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 });
}
function checkNear() {
  const lim = store.prefs.near ?? 1000; if (!lim || !myPos) return;
  const hit = places.filter(p => p.status === 'quero' && p.lat != null).map(p => [distKm(p) * 1000, p]).filter(([d]) => d <= lim).sort((a, b) => a[0] - b[0]).find(([, p]) => !nearShown.has(p.id));
  if (!hit) return;
  const [d, p] = hit; nearShown.add(p.id); nearId = p.id;
  const oi = openInfo(p.google), msg = `Você está a ${fmtDist(d / 1000)} de ${p.nome}!`;
  $('#nearTx').textContent = msg + (oi && !oi.perm ? ` ${oi.label}.` : ''); $('#near').hidden = false;
  if (tab !== 'mapa' && innerWidth < 900) toast(msg);
  try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(80); } catch {}
  if (notifOk()) notify(`Você está perto de ${p.nome}`, `A ${fmtDist(d / 1000)} daqui.${oi ? ' ' + oi.label + '.' : ''} Toque pra ver.`, 'perto-' + p.id, './?lugar=' + encodeURIComponent(p.id));
}

/* ---------- folhas que sobem de baixo ---------- */
const sheetBg = $('#sheetBg'), sheet = $('#sheet'); let sticky = false, onClose = null, openId = null;
function openSheet(html, kind, isSticky = false, keep = false) {
  const f = onClose; onClose = null; if (f) f(true);
  const top = keep ? sheet.scrollTop : 0;
  sheet.innerHTML = html; sheet.dataset.kind = kind; sheet.dataset.rid = ''; sticky = isSticky;
  sheet.onclick = sheet.onchange = sheet.oninput = sheet.onkeydown = sheet.onpaste = null;
  sheetBg.hidden = false; requestAnimationFrame(() => sheetBg.classList.add('on')); sheet.scrollTop = top; setMarca(kind === 'hoje' ? 'hoje' : tab);
  if (!keep) setTimeout(() => sheet.querySelector('.x')?.focus({ preventScroll: true }), 60);
}
function closeSheet() {
  const f = onClose; onClose = null; f && f(false); openId = null;
  sheetBg.classList.remove('on'); setMarca(tab); setTimeout(() => { if (!sheetBg.classList.contains('on')) { sheetBg.hidden = true; sheet.innerHTML = ''; sheet.dataset.kind = ''; } }, 220);
}
sheetBg.addEventListener('click', e => { if (e.target === sheetBg && !sticky) closeSheet(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheetBg.hidden && !sticky) closeSheet(); });
const head = (t, extra = '') => `<div class="sh">${t ? `<h2>${t}</h2>` : ''}${extra}<button class="x" data-s="close" aria-label="Fechar">×</button></div>`;
function optsHTML(name, items, val, o = {}) {
  const multi = !!o.multi, toggle = o.toggle ?? true, vals = multi ? (val || []).map(String) : null;
  return `<div class="opts" data-name="${name}"${multi ? ' data-multi' : toggle ? ' data-toggle' : ''} role="group">${items.map(([v, l, c]) => {
    const on = multi ? vals.includes(String(v)) : String(v) === String(val ?? '');
    return `<button type="button" class="chip${on ? ' on' : ''}" data-v="${esc(v)}" aria-pressed="${on}"${c ? ` style="--c:${c}"` : ''}>${esc(l)}</button>`; }).join('')}</div>`;
}
const optVal = name => sheet.querySelector(`.opts[data-name="${name}"] .on`)?.dataset.v ?? '';
const optVals = name => $$(`.opts[data-name="${name}"] .on`, sheet).map(b => b.dataset.v);
function setOpt(name, v) { const g = sheet.querySelector(`.opts[data-name="${name}"]`); if (!g) return; for (const b of g.children) { const on = b.dataset.v === String(v); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } }
sheet.addEventListener('click', e => {
  const b = e.target.closest('.opts > button'); if (!b) return; const g = b.parentElement;
  if (g.hasAttribute('data-multi')) { const on = !b.classList.contains('on'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
  else { const was = b.classList.contains('on'); for (const x of g.children) { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); } if (!(was && g.hasAttribute('data-toggle'))) { b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); } }
  g.dispatchEvent(new Event('change', { bubbles: true }));
});

/* ---------- abas ---------- */
const TAB_COR = { mapa: '#4338F2', lugares: '#F2462A', roteiros: '#12924F', shows: '#8447F5' };
function setTab(t) {
  tab = t; document.body.dataset.tab = t; store.tab = t; cache.set(store);
  for (const b of $$('[data-act=tab]')) { const on = b.dataset.k === t; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  $('#fab').setAttribute('aria-label', t === 'roteiros' ? 'Novo roteiro' : 'Adicionar lugar');
  document.documentElement.style.setProperty('--tab', TAB_COR[t] || TAB_COR.mapa); setMarca(t);
  if (map) setTimeout(() => map.resize(), 60);
  if (t === 'roteiros') renderRoteiros();
  if (t === 'shows') renderShows();
  statsLine();
}
function statsLine() {
  const el = $('#stats'); if (!el) return;
  if (tab === 'shows') { const v = shows.filter(x => !showPassou(x)).length, f = shows.length - v; el.textContent = shows.length ? `${plural(v, 'show pela frente', 'shows pela frente')}${f ? `, ${f} que já ${f === 1 ? 'foi' : 'foram'}` : ''}` : 'Seus ingressos'; return; }
  if (tab === 'roteiros') { el.textContent = roteiros.length ? plural(roteiros.length, 'roteiro', 'roteiros') : 'Seus passeios'; return; }
  const q = places.filter(p => p.status === 'quero').length, fu = places.length - q;
  el.textContent = places.length ? `${plural(q, 'lugar', 'lugares')} pra conhecer${fu ? `, ${fu} já ${fu === 1 ? 'visitado' : 'visitados'}` : ''}` : 'Seus lugares pra conhecer';
}

/* ---------- filtros e lista ---------- */
function matchQ(p, q) { return fold([p.nome, p.oferece, p.endereco, p.cidade, p.obs, CAT[p.cat].n, CAT[p.cat].s, p.google?.tp, listCell(QUEM)(p.quem), listCell(CLIMA)(p.clima)].join(' ')).includes(q); }
function visible(f = F) {
  const q = fold(f.q).trim(), big = 1e9;
  const r = places.filter(p => (f.st === 'todos' || p.status === f.st) && (!f.cat || p.cat === f.cat) &&
    (!f.tempo || (p.tempo && TI[p.tempo] <= TI[f.tempo])) && (!f.quem || p.quem.includes(f.quem)) && (!f.clima || p.clima.includes(f.clima)) &&
    (!f.fav || p.fav) && (!f.aberto || openInfo(p.google)?.open) && (!f.evento || ((p.ate || p.inicio) && !(daysLeft(p.ate) < 0))) && (!q || matchQ(p, q)));
  const by = { recente: (a, b) => b.criadoEm.localeCompare(a.criadoEm), az: (a, b) => a.nome.localeCompare(b.nome, 'pt-BR'),
    perto: (a, b) => (distKm(a) ?? big) - (distKm(b) ?? big),
    acaba: (a, b) => { const x = daysLeft(a.ate), y = daysLeft(b.ate); return (x == null || x < 0 ? big : x) - (y == null || y < 0 ? big : y); },
    fav: (a, b) => (b.fav - a.fav) || b.criadoEm.localeCompare(a.criadoEm),
    nota: (a, b) => ((b.nota || 0) - (a.nota || 0)) || ((b.google?.r || 0) - (a.google?.r || 0)) };
  return r.sort(by[f.ord] || by.recente);
}
const withCoords = () => visible().filter(p => p.lat != null);
/* bairro a partir do endereço do Google ("Rua X, 10 - Pinheiros, São Paulo - SP, …") */
function bairroDe(p) {
  const e = str(p.endereco).trim(), m = e.match(/\s[-–]\s([^,\d][^,]*),\s*[^,]+?\s[-–]\s[A-Z]{2}\b/);
  if (m) return m[1].trim();
  return e && !/\d/.test(e) && !e.includes(',') && e.length <= 40 ? e : '';
}
const ondeCurto = p => { const b = bairroDe(p), c = str(p.cidade).trim(); return [b, c && fold(c) !== fold(b) ? c : ''].filter(Boolean).join(', '); };
const notaG = g => g?.r ? `★ ${String(g.r).replace('.', ',')}` : '';
function tagsHTML(p, full = false) {
  const d = distKm(p), n = daysLeft(p.ate), at = ateTag(p), near = d != null && d * 1000 <= (store.prefs.near ?? 1000) && p.status === 'quero', oi = openInfo(p.google), t = [];
  if (near) t.push('<span class="close">perto de você</span>');
  if (oi && p.status === 'quero' && !full) t.push(`<span class="st ${oi.cls}">${esc(oi.label)}</span>`);
  if (at && !full) t.push(`<span class="${n != null && n >= 0 && n <= 7 ? 'warn' : ''}">${esc(at)}</span>`);
  if (p.status === 'fui') t.push(`<span class="star">${p.nota ? 'Já fui ★ ' + p.nota : 'Já fui'}</span>`);
  if (!full && p.google?.r) t.push(`<span>${notaG(p.google)}</span>`);
  if (d != null && !near && !full) t.push(`<span>${fmtDist(d)}</span>`);
  if (p.tempo) t.push(`<span>${TEMPO[TI[p.tempo]].n}</span>`);
  return t.join('');
}
/* foto de capa: começa com a miniatura e troca pela versão boa quando ela chega */
function coverImg(p) {
  const f = p.fotos[0], done = f && coverDone.get(f), src = done || p.mini;
  if (!f && !p.mini) return `<span class="noph" aria-hidden="true">${CAT[p.cat]?.e || '📍'}</span>`;
  return `<img class="cv${done ? ' ok' : ''}"${src ? ` src="${esc(src)}"` : ''}${f && !done ? ` data-capa="${esc(f)}"` : ''} alt="" style="${fotoStyle(p, f)}" decoding="async">`;
}
/* versão curta do horário, pra caber numa linha do verso */
const abertoCurto = t => t.replace(/^Fechado agora, abre às /, 'Fechado, abre ').replace(/^Fechado, abre amanhã às .*/, 'Fechado, abre amanhã')
  .replace(/^Fechado, abre (\S+) às .*/, 'Fechado até $1').replace(', segundo o Google', '').replace('Fechado temporariamente', 'Fechado por enquanto');
/* endereço sem CEP, estado e país */
const endCurto = p => str(p.endereco).replace(/,?\s*Brasil$/i, '').replace(/,?\s*\d{5}-?\d{3}/, '').replace(/\s[-–]\s[A-Z]{2}$/, '').trim();
/* o que vai no verso do card: se está aberto, se o evento acaba logo, se já foi */
function versoInfo(p) {
  const oi = openInfo(p.google), at = ateTag(p), n = daysLeft(p.ate), out = [];
  if (p.status === 'fui') out.push(['var(--sol)', p.nota ? `Já fui, nota ${p.nota}` : 'Já fui']);
  if (oi) out.push([oi.cls === 'ok' ? 'var(--ok)' : oi.cls === 'warn' ? 'var(--sol)' : 'var(--bad)', abertoCurto(oi.label)]);
  if (at) out.push([n != null && n >= 0 && n <= 7 ? 'var(--pitanga)' : 'var(--anil)', cap(at)]);
  if (!out.length) out.push(['', 'Sem horário no Google']);
  return out.slice(0, 2);
}
const PIN_P = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>';
/* card do mosaico: na frente só a foto e o nome; um toque vira e mostra o resto */
let flipId = null;
function cardHTML(p) {
  const c = CAT[p.cat], id = esc(p.id), fl = p.id === flipId, onde = ondeCurto(p), d = distKm(p);
  const fav = `<button class="favb${p.fav ? ' on' : ''}" data-act="fav" data-id="${id}" aria-pressed="${p.fav}" aria-label="${p.fav ? 'Tirar dos favoritos' : 'Favoritar'} ${esc(p.nome)}">${IC.heart}</button>`;
  return `<article class="card cb flipc${p.status === 'fui' ? ' done' : ''}${p.id === selId ? ' sel' : ''}${fl ? ' flip' : ''}" style="--c:${c.c}" data-id="${id}"><div class="fl">
    <button class="face fr" data-act="flip" data-id="${id}" aria-expanded="${fl}"${fl ? ' inert' : ''}><span class="cph">${coverImg(p)}</span><b class="cn">${esc(p.nome)}</b><span class="sr">. ${esc(c.s)}. Toque pra ver mais.</span></button>
    <div class="face bk"${fl ? '' : ' inert'}><button class="bkflip" data-act="flip" data-id="${id}" aria-label="Virar o card de ${esc(p.nome)} de volta"></button>
      <b class="bn">${esc(p.nome)}</b>
      ${versoInfo(p).map(([cor, t]) => `<span class="bst${cor ? '' : ' mute'}"><i style="background:${cor || 'var(--line)'}"></i>${esc(t)}</span>`).join('')}
      <span class="bdw"><span class="bd${p.oferece ? '' : ' vazio'}">${p.oferece ? esc(p.oferece) : 'Ainda sem descrição.'}</span></span>
      ${onde || d != null ? `<span class="bo">${PIN_P}<span>${esc(onde || 'Distância')}</span>${d != null ? `<small>${fmtDist(d)}</small>` : ''}</span>` : ''}
      <span class="ba"><button class="btn sm" data-act="open" data-id="${id}">Ver detalhes</button>${fav}</span></div></div></article>`;
}
/* descrição do verso ocupa o espaço que sobra, sem cortar no meio da linha */
function fitVerso(card) {
  const w = card?.querySelector('.bdw'), t = w?.firstElementChild; if (!t) return;
  const lh = parseFloat(getComputedStyle(t).lineHeight) || 17; t.style.setProperty('--lc', Math.max(1, Math.floor((w.clientHeight + 1) / lh)));
}
/* vira um card (e desvira o que estava virado) */
function setFace(card, on) {
  if (!card) return; card.classList.toggle('flip', on);
  const fr = card.querySelector('.fr'), bk = card.querySelector('.bk'); fr.inert = on; bk.inert = !on; fr.setAttribute('aria-expanded', on);
}
function flipCard(id, foco) {
  const list = $('#list'), q = x => list.querySelector(`.card[data-id="${CSS.escape(x)}"]`);
  if (flipId && flipId !== id) setFace(q(flipId), false);
  const on = flipId !== id; flipId = on ? id : null; const card = q(id); if (!card) return;
  if (on) fitVerso(card); setFace(card, on);
  if (foco) (on ? card.querySelector('.ba .btn') : card.querySelector('.fr'))?.focus({ preventScroll: true });
}
function todayHTML() {
  const it = [], hoje = ymd(), amanha = addDays(hoje, 1);
  for (const x of shows) if (x.data && (x.data === hoje || x.data === amanha || (x.data < hoje && showFim(x) >= hoje))) it.push(`<button class="hl show" data-act="show" data-id="${esc(x.id)}"><span class="hle">🎤</span><span><b>${x.data === amanha ? 'Amanhã' : 'Hoje'}: ${esc(x.nome)}</b><small>${esc([x.hora ? 'às ' + x.hora : '', x.local].filter(Boolean).join(', ') || 'Show')}</small></span></button>`);
  for (const r of roteiros) r.dias.forEach((d, i) => { if (d.d === hoje || d.d === amanha) it.push(`<button class="hl" data-act="rot" data-id="${esc(r.id)}" data-i="${i}" style="--c:${lineColor(r.cor)}"><span class="hle">${esc(r.emoji)}</span><span><b>${d.d === hoje ? 'Hoje' : 'Amanhã'}: ${esc(r.nome)}</b><small>${plural(stopsOf(r, i).length, 'parada', 'paradas')}</small></span></button>`); });
  places.filter(p => p.status === 'quero').map(p => [daysLeft(p.ate), p]).filter(([n]) => n != null && n >= 0 && n <= 7).sort((a, b) => a[0] - b[0]).slice(0, 3)
    .forEach(([, p]) => it.push(`<button class="hl warn" data-act="open" data-id="${esc(p.id)}"><span class="hle">⏳</span><span><b>${esc(p.nome)}</b><small>${esc(cap(ateTag(p)))}</small></span></button>`));
  places.filter(p => p.status === 'quero' && distKm(p) != null && distKm(p) <= 2).sort((a, b) => distKm(a) - distKm(b)).slice(0, 2)
    .forEach(p => it.push(`<button class="hl perto" data-act="open" data-id="${esc(p.id)}"><span class="hle">📍</span><span><b>${esc(p.nome)}</b><small>Pertinho, a ${fmtDist(distKm(p))}</small></span></button>`));
  return it.join('');
}
function render() {
  const q = places.filter(p => p.status === 'quero').length, fu = places.length - q;
  statsLine();
  for (const b of $$('[data-act=st]')) { const on = b.dataset.k === F.st; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); const s = b.querySelector('small'); if (s) s.textContent = b.dataset.k === 'quero' ? q : fu; }
  const nf = ['tempo', 'quem', 'clima', 'cat', 'fav', 'aberto', 'evento'].filter(k => F[k]).length + (F.ord !== 'recente' ? 1 : 0); $('#fcount').textContent = nf || '';
  const fb = $('#favFab'); fb.classList.toggle('on', F.fav); fb.setAttribute('aria-pressed', F.fav); fb.setAttribute('aria-label', F.fav ? 'Mostrar todos os lugares' : 'Mostrar só os favoritos');
  const L = visible(), noC = L.filter(p => p.lat == null).length;
  $('#lhead').innerHTML = L.length ? `${F.fav ? plural(L.length, 'favorito', 'favoritos') : plural(L.length, 'lugar', 'lugares')}${F.st === 'fui' ? (L.length === 1 ? ' visitado' : ' visitados') : F.st === 'todos' ? '' : ' pra conhecer'}${noC ? `. ${noC} sem localização no mapa` : ''}` : '';
  const list = $('#list'); list.className = 'list lb'; if (flipId && !L.some(p => p.id === flipId)) flipId = null;
  list.innerHTML = !places.length ? `<div class="empty"><span class="empty-e">🗺️</span><b>Sua lista está vazia</b><span>Comece por aquela dica que você salvou no Instagram ou no TikTok.</span><button class="btn" data-act="add">Adicionar o primeiro lugar</button><button class="btn ghost" data-act="descobrir">${IC.spark} Descobrir ideias</button></div>` :
    !L.length && F.fav ? `<div class="empty"><span class="empty-e">❤️</span><b>Nenhum favorito por aqui</b><span>Toque num card pra virar e depois no coração. Ele passa a aparecer aqui.</span><button class="btn ghost" data-act="favs">Ver todos os lugares</button></div>` :
    !L.length ? `<div class="empty"><b>Nada por aqui</b><span>${F.st === 'fui' ? 'Quando você marcar um lugar como visitado, ele aparece aqui.' : 'Nenhum lugar bate com essa busca ou com esses filtros.'}</span><button class="btn ghost" data-act="clearAll">Limpar filtros</button></div>` :
    L.map(cardHTML).join('');
  hydrateCapas(list); if (flipId) fitVerso(list.querySelector('.card.flip'));
  const td = todayHTML(); $('#today').innerHTML = td; $('#today').hidden = !td;
  if (tab === 'roteiros') renderRoteiros();
  if (tab === 'shows') renderShows();
  updateMarkers(); setSync(); checkNear();
  if (openId && !places.some(p => p.id === openId) && sheet.dataset.kind === 'detail' && !sheetBg.hidden) closeSheet();
}
let softT = 0; function renderSoft() { if (Date.now() - softT > 4000) { softT = Date.now(); render(); } }

/* ---------- filtros (folha) ---------- */
function openFilters() {
  openSheet(head('Filtros') +
    `<p class="lbl">Quais lugares</p>${optsHTML('st', [['quero', 'Quero ir'], ['fui', 'Já fui'], ['todos', 'Todos']], F.st, { toggle: false })}
    <p class="lbl">Só mostrar</p>${optsHTML('so', [['fav', '❤️ Favoritos'], ['aberto', '🟢 Abertos agora'], ['evento', '⏳ Eventos com data']], ['fav', 'aberto', 'evento'].filter(k => F[k]), { multi: true })}
    <p class="lbl">Categoria</p>${optsHTML('cat', [['', 'Todas'], ...CATS.map(c => [c.k, `${c.e} ${c.n}`, c.c])], F.cat, { toggle: false })}
    <p class="lbl">Com quem</p>${optsHTML('quem', QUEM.map(q => [q.k, q.e + ' ' + q.n]), F.quem)}
    <p class="lbl">Clima</p>${optsHTML('clima', CLIMA.map(q => [q.k, q.e + ' ' + q.n]), F.clima)}
    <p class="lbl">Cabe em quanto tempo?</p>${optsHTML('tempo', TEMPO.map(t => [t.k, t.n]), F.tempo)}
    <p class="lbl">Ordenar por</p>${optsHTML('ord', [['recente', 'Mais recentes'], ['perto', 'Mais perto de mim'], ['fav', 'Favoritos primeiro'], ['acaba', 'Acabam logo'], ['nota', 'Melhor nota'], ['az', 'A a Z']], F.ord, { toggle: false })}
    ${myPos ? '' : '<p class="hint">"Mais perto de mim" precisa da sua localização ligada.</p>'}
    <p class="hint">"Melhor nota" usa a nota que você deu nos lugares em que já foi. Vira o seu ranking.</p>
    <div class="row stickyb"><button type="button" class="btn ghost" data-s="clear">Limpar</button><button type="button" class="btn" data-s="apply" id="fApply">Ver lugares</button></div>`, 'filters');
  const cur = () => { const so = optVals('so'); return { ...F, st: optVal('st') || 'quero', cat: optVal('cat'), fav: so.includes('fav'), aberto: so.includes('aberto'), evento: so.includes('evento'), quem: optVal('quem'), clima: optVal('clima'), tempo: optVal('tempo'), ord: optVal('ord') || 'recente' }; };
  const upd = () => { const n = visible(cur()).length; $('#fApply').textContent = `Ver ${plural(n, 'lugar', 'lugares')}`; }; upd();
  sheet.onchange = upd;
  sheet.onclick = e => { const s = e.target.closest('[data-s]')?.dataset.s; if (s === 'close') closeSheet();
    if (s === 'apply') { F = cur(); render(); closeSheet(); }
    if (s === 'clear') { F = { ...F0, q: F.q }; render(); closeSheet(); } };
}

/* ---------- busca do Google (autocompletar) usada no cadastro e nos roteiros ---------- */
async function attachAutocomplete(host, onPick, fallback) {
  if (!host) return false;
  if (!gOk() || !podeUsar('buscas')) { fallback?.(gOk() ? 'limite' : 'semgoogle'); return false; }
  try {
    const { PlaceAutocompleteElement } = await placesLib();
    const pac = new PlaceAutocompleteElement({}); pac.setAttribute('placeholder', 'Buscar lugar no Google');
    const c = myPos || lastPos; if (c) try { pac.locationBias = { center: c, radius: 50000 }; } catch {}
    host.appendChild(pac);
    let contou = false; pac.addEventListener('focusin', () => { if (!contou) { contou = true; gastar('buscas'); } });
    const pick = async place => { try { await place.fetchFields({ fields: [...G_BASE, ...G_INFO] }); onPick(place); } catch (err) { console.error(err); toast('Não consegui buscar os dados desse lugar.'); } };
    pac.addEventListener('gmp-select', e => pick(e.placePrediction.toPlace()));
    pac.addEventListener('gmp-placeselect', e => e.place && pick(e.place));
    pac.addEventListener('gmp-error', e => { console.warn('Caixa de sugestões do Google falhou:', e?.error || e); pac.remove(); fallback?.('erro'); });
    return true;
  } catch (err) { console.warn('Caixa de sugestões do Google não abriu:', err); fallback?.(err?.code === 'semgoogle' ? 'semgoogle' : 'erro'); return false; }
}

/* ---------- detalhe de um lugar ---------- */
function hoursBlock(p) {
  const g = p.google, oi = openInfo(g), hj = (new Date().getDay() + 6) % 7;
  if (g?.w?.length) return `<details class="hrs blk"><summary><b>Horário</b>${oi ? ` <span class="st ${oi.cls}">${esc(oi.label)}</span>` : ''}</summary>
    <ul>${g.w.map((x, i) => `<li${i === hj ? ' class="hoje"' : ''}>${esc(cap(x))}</li>`).join('')}</ul>
    <p class="hint">Conferido no Google em ${fmtDate(ymd(new Date(g.t)))}. <button class="lnk" data-s="gref">Conferir de novo</button></p></details>`;
  if (g?.s && oi) return `<div class="blk"><h3>Situação</h3><p><span class="st ${oi.cls}">${esc(oi.label)}</span></p></div>`;
  if (p.placeId && gOk()) return `<p class="hint blk">O Google não informa o horário desse lugar. <button class="lnk" data-s="gref">Conferir agora</button></p>`;
  return `<p class="hint blk">Pra ver o horário de funcionamento, toque em Editar e escolha o lugar na busca do Google.</p>`;
}
function eventBlock(p) {
  if (!p.ate && !p.inicio) return '';
  const quando = p.inicio && p.ate ? `De ${fmtDate(p.inicio)} a ${fmtDate(p.ate)}` : p.ate ? `Até ${fmtDate(p.ate)}` : `A partir de ${fmtDate(p.inicio)}`;
  const n = daysLeft(p.ate), lembrar = p.ate && n != null && n >= 0 ? `<a class="btn ghost sm" href="${esc(agendaHref({ titulo: `Último dia: ${p.nome}`, dia: p.ate, local: [p.endereco, p.cidade].filter(Boolean).join(', '), detalhes: `Salvo no Ainda vou.${p.oferece ? ' ' + p.oferece : ''}` }))}" target="_blank" rel="noopener">${IC.cal} Lembrar no Google Agenda</a>` : '';
  return `<div class="blk"><h3>Evento</h3><p>${esc(quando)}${ateTag(p) ? ` <span class="tagline">${esc(ateTag(p))}</span>` : ''}</p>${lembrar}</div>`;
}
function combinaBlock(p) {
  const ch = [...listNames(p.quem, QUEM), ...listNames(p.clima, CLIMA)].map(x => `<span>${x.e} ${x.n}</span>`);
  return ch.length ? `<div class="blk"><h3>Combina com</h3><div class="tags">${ch.join('')}</div></div>` : '';
}
function openDetail(id, keep = false, back = null) {
  const p = places.find(x => x.id === id); if (!p) return; openId = id; const c = CAT[p.cat], d = distKm(p), g = p.google;
  const gal = p.fotos.length ? `<div class="galw"><div class="gal" id="gal" tabindex="0" aria-label="Fotos">${p.fotos.map((f, i) => `<span class="gi"><img data-ph="${esc(f)}"${i === 0 && (coverDone.get(f) || p.mini) ? ` src="${esc(coverDone.get(f) || p.mini)}"` : ''} alt="Foto ${i + 1} de ${esc(p.nome)}" style="${fotoStyle(p, f)}"></span>`).join('')}</div>
      ${p.fotos.length > 1 ? '<button class="gnav p" data-s="gp" aria-label="Foto anterior">‹</button><button class="gnav n" data-s="gn" aria-label="Próxima foto">›</button>' : ''}</div>` : `<div class="ph" style="--c:${c.c}"><span>${c.e}</span></div>`;
  const blk = (t, v, pre) => v ? `<div class="blk"><h3>${t}</h3><p${pre ? ' class="pre"' : ''}>${esc(v)}</p></div>` : '';
  const where = [p.endereco, p.cidade && !fold(p.endereco).includes(fold(p.cidade)) ? p.cidade : ''].filter(Boolean).join(', ');
  const nota = g?.r ? `<span class="rt">★ ${String(g.r).replace('.', ',')}${g.n ? ` <small>(${g.n.toLocaleString('pt-BR')} avaliações no Google)</small>` : ''}</span>` : '';
  const links = [g?.tel ? `<a class="btn ghost sm" href="tel:${esc(g.tel.replace(/[^\d+]/g, ''))}">Ligar ${esc(g.tel)}</a>` : '', g?.site ? `<a class="btn ghost sm" href="${esc(g.site)}" target="_blank" rel="noopener">Site oficial</a>` : '',
    p.dicaUrl ? `<a class="btn ghost sm" href="${esc(p.dicaUrl)}" target="_blank" rel="noopener">Ver a dica original</a>` : ''].join('');
  openSheet(`<div class="sh">${back ? '<button class="btn ghost sm voltar" data-s="voltar">‹ Roteiro</button>' : ''}<span class="catb" style="--c:${c.c}">${c.e} ${esc(c.s)}</span><button class="favb big${p.fav ? ' on' : ''}" data-s="fav" aria-pressed="${p.fav}" aria-label="${p.fav ? 'Tirar dos favoritos' : 'Favoritar'}">${IC.heart}</button><button class="x" data-s="close" aria-label="Fechar">×</button></div>` + gal +
    `<h2 class="dn">${esc(p.nome)}</h2><p class="dloc">${esc(where)}${d != null ? ` <b>a ${esc(fmtDist(d))} de você</b>` : ''}</p>
    ${nota ? `<p class="gline">${nota}</p>` : ''}
    <div class="acts3">${p.lat != null || p.placeId ? `<button class="btn" data-s="go">${IC.route} Ir até lá</button>` : ''}<button class="btn ghost" data-s="addrot">${IC.rot} Pôr num roteiro</button>${p.lat != null && map ? `<button class="btn ghost" data-s="onmap">${IC.map} Ver no mapa</button>` : ''}</div>
    <div class="tags">${tagsHTML(p, true)}</div>
    <div class="blk"><div class="blkh"><h3>O que tem lá</h3><button type="button" class="iab" data-s="claude">${IC.claude} Pedir ao Claude</button></div>${p.oferece ? `<p>${esc(p.oferece)}</p>` : '<p class="hint">Ainda sem descrição. O Claude pesquisa o lugar e grava o texto na sua planilha.</p>'}</div>${hoursBlock(p)}${eventBlock(p)}${combinaBlock(p)}${blk('Suas anotações', p.obs, true)}
    ${p.status === 'fui' ? blk('Você foi', (p.nota ? '★'.repeat(p.nota) + '☆'.repeat(5 - p.nota) + '  ' : '') + (p.visitadoEm ? 'em ' + fmtDate(p.visitadoEm) : '')) : ''}
    <div class="links">${links}${p.lat != null ? `<button class="btn ghost sm" data-s="tempo">${IC.nuvem} Previsão do tempo aqui</button>` : ''}<a class="btn ghost sm" href="${esc(mapsHref(p))}" target="_blank" rel="noopener">Abrir no Google Maps</a><button class="btn ghost sm" data-s="share">${IC.share} Mandar pra alguém</button></div>
    ${g ? '<p class="src">Horário, nota e telefone: Google.</p>' : ''}
    <div id="dAct"></div>`, 'detail', false, keep);
  hydrate(sheet);
  const acts = () => { $('#dAct').innerHTML = `<div class="row">${p.status === 'quero' ? '<button type="button" class="btn sun" data-s="fui">Já fui!</button>' : '<button type="button" class="btn ghost" data-s="unfui">Quero ir de novo</button>'}
    <button type="button" class="btn ghost" data-s="edit">Editar</button><button type="button" class="btn ghost danger" data-s="del">Apagar</button></div>`; }; acts();
  const galEl = $('#gal'); galEl?.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); galEl.scrollBy({ left: (e.key === 'ArrowRight' ? 1 : -1) * galEl.clientWidth, behavior: 'smooth' }); } });
  const update = async (data, ok, btn) => { if (btn) btn.disabled = true; try { await savePlace(norm({ ...plain(p), ...data, atualizadoEm: stamp() })); if (ok) toast(ok); if (openId === p.id) openDetail(p.id, true, back); } catch (err) { if (btn) btn.disabled = false; toast(errMsg(err)); } };
  sheet.onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close') closeSheet();
    if (s === 'voltar') back?.();
    if (s === 'gp' || s === 'gn') galEl.scrollBy({ left: (s === 'gn' ? 1 : -1) * galEl.clientWidth, behavior: 'smooth' });
    if (s === 'onmap') { closeSheet(); focusPlace(p); }
    if (s === 'go') goRoute(p);
    if (s === 'addrot') openAddToRoteiro(p);
    if (s === 'tempo') openTempo({ lat: p.lat, lng: p.lng }, { nome: p.nome, cidade: p.cidade, back: () => openDetail(p.id, false, back) });
    if (s === 'fav') needAuth(() => update({ fav: !p.fav }, p.fav ? 'Saiu dos favoritos.' : 'Favoritado!', b));
    if (s === 'gref') { b.disabled = true; b.textContent = 'Conferindo…'; refreshGoogle(p, 0).then(() => { if (openId === p.id) openDetail(p.id, true, back); }); }
    if (s === 'share') openShareLugar(p, () => openDetail(p.id, false, back));
    if (s === 'claude') descricaoClaude(p);
    if (s === 'edit') needAuth(() => openForm(p));
    if (s === 'fui') needAuth(() => { $('#dAct').innerHTML = `<p class="lbl">Que nota você dá?</p><div class="stars" id="stars">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-s="star" data-n="${n}" aria-label="${n} estrela${n > 1 ? 's' : ''}">★</button>`).join('')}</div>
      <div class="row"><button type="button" class="btn ghost" data-s="back">Cancelar</button><button type="button" class="btn sun" data-s="savefui">Marcar como visitado</button></div>`; });
    if (s === 'star') { const n = +b.dataset.n; $('#stars').dataset.n = n; [...$('#stars').children].forEach((x, i) => x.classList.toggle('on', i < n)); }
    if (s === 'back') acts();
    if (s === 'savefui') update({ status: 'fui', nota: +($('#stars')?.dataset.n || 0) || null, visitadoEm: ymd() }, 'Boa! Mais um lugar conhecido.', b);
    if (s === 'unfui') needAuth(() => update({ status: 'quero' }, 'Voltou pra lista "quero ir".', b));
    if (s === 'del') needAuth(() => { $('#dAct').innerHTML = `<p class="lbl">Apagar "${esc(p.nome)}" de vez?</p><p class="hint">As fotos dele também saem do seu Google Drive.</p><div class="row"><button type="button" class="btn ghost" data-s="back">Cancelar</button><button type="button" class="btn" data-s="delok">Apagar</button></div>`; });
    if (s === 'delok') { b.disabled = true; deletePlace(p).then(() => { closeSheet(); toast('Lugar apagado.'); }, err => { b.disabled = false; toast(errMsg(err)); }); }
  };
  /* confere o horário de novo se a informação tiver mais de uma semana */
  if (p.placeId && gOk() && (!g || Date.now() - g.t > 7 * 864e5)) refreshGoogle(p).then(ng => { if (ng && ng !== g && openId === id && sheet.dataset.kind === 'detail') openDetail(id, true, back); });
}

/* ---------- "O que tem lá" escrito pelo Claude: abre o Claude com o pedido pronto ---------- */
function descricaoClaude(p) {
  const c = CAT[p.cat], b = store.book, site = httpsOnly(p.google?.site);
  const txt = `Pesquise na internet o lugar abaixo e escreva o "O que tem lá" dele pro meu app Ainda vou: 1 ou 2 frases, até 240 caracteres, dizendo o que é e o que ele oferece. Se for restaurante, bar, café ou padaria, diga o tipo de comida ou bebida. Use só o que encontrar em fontes confiáveis. Sem preço, horário, nota, emojis ou aspas, e sem começar pelo nome do lugar.
${b?.id && MODE === 'google' ? `
Depois grave o texto na minha planilha "Ainda vou – meus lugares", no Google Sheets (id ${b.id}): aba Lugares, coluna "O que tem lá", na linha em que a coluna "id" é ${p.id}. Não mexa em nenhuma outra célula. No fim, me mostre o texto que você gravou.
` : ''}
Lugar: ${p.nome}
Categoria: ${c.s}${p.google?.tp && fold(p.google.tp) !== fold(c.s) ? ` (${p.google.tp})` : ''}
Endereço: ${[p.endereco, p.cidade && !fold(p.endereco).includes(fold(p.cidade)) ? p.cidade : ''].filter(Boolean).join(', ') || 'não informado'}
Google Maps: ${mapsHref(p)}${site ? `\nSite: ${site}` : ''}${p.dicaUrl ? `\nOnde vi a dica: ${p.dicaUrl}` : ''}
O que está escrito hoje: ${p.oferece || '(vazio)'}`;
  navigator.clipboard?.writeText(txt).catch(() => {});
  window.open('https://claude.ai/new?q=' + encodeURIComponent(txt), '_blank', 'noopener');
  toast('Abri o Claude com o pedido pronto. Se não aparecer escrito, é só colar e enviar. Depois, sincronize o app.');
}

/* ---------- adicionar / editar ---------- */
function openForm(p, preset = null) {
  const ed = !!p, v = p || norm({ cat: F.cat, ...(preset || {}) });
  let fotos = [...v.fotos], added = [], removed = [], saved = false, aj = { ...v.ajuste }, iaBusy = false;
  let loc = v.lat != null ? { lat: v.lat, lng: v.lng } : null, placeId = v.placeId, mapsUrl = v.mapsUrl, google = v.google;
  const canPhoto = MODE === 'google', temData = !!(v.ate || v.inicio);
  openSheet(head(ed ? 'Editar lugar' : 'Novo lugar') +
    `<div class="gbox"><p><b>Buscar o lugar:</b> digite o nome e escolha na lista. Endereço, localização, horário e a descrição vêm sozinhos.</p>
      <div id="pacHost"></div><div class="srch" id="osmSrch" hidden><input id="f_q" placeholder="Ex.: Beco do Batman, São Paulo" autocomplete="off" enterkeyhint="search"><button type="button" class="btn sm" data-s="geo">Buscar</button></div>
      <div id="geoRes" aria-live="polite"></div><p class="found" id="found" hidden></p></div>
    <label class="lbl" for="f_nome">Nome do lugar *</label><input id="f_nome" value="${esc(ed || preset ? v.nome : '')}" placeholder="Ex.: Livraria Megafauna" autocomplete="off"><p class="err" id="e_nome"></p>
    <p class="lbl">Categoria *</p>${optsHTML('cat', CATS.map(c => [c.k, c.e + ' ' + c.s, c.c]), ed || preset || F.cat ? v.cat : '')}<p class="hint" id="catHint"></p><p class="err" id="e_cat"></p>
    <div class="lblrow"><label class="lbl" for="f_of">O que tem lá</label><button type="button" class="iab" data-s="ia" id="iaBtn">${IC.spark} ${v.oferece ? 'Escrever de novo' : 'Escrever com IA'}</button></div>
    <textarea id="f_of" class="of" rows="3" placeholder="Ex.: cantina italiana com massas frescas e carta de vinhos">${esc(v.oferece)}</textarea><p class="hint" id="iaSt" aria-live="polite"></p>
    <div class="two"><div><label class="lbl" for="f_end">Endereço ou bairro</label><input id="f_end" value="${esc(v.endereco)}" placeholder="Ex.: Pinheiros"></div>
      <div><label class="lbl" for="f_cid">Cidade</label><input id="f_cid" value="${esc(v.cidade)}" placeholder="Ex.: São Paulo"></div></div>
    <details class="more"${!loc && ed ? ' open' : ''}><summary>Não achou na busca? Cole o link do Google Maps</summary>
      <input id="f_loc" value="" placeholder="Cole um link do Google Maps ou as coordenadas" autocomplete="off" style="margin-top:8px"><p class="hint" id="locSt"></p></details>
    <h3 class="fsec">Combina com</h3>
    <p class="lbl">Com quem</p>${optsHTML('quem', QUEM.map(q => [q.k, q.e + ' ' + q.n]), v.quem, { multi: true })}
    <p class="lbl">Clima</p>${optsHTML('clima', CLIMA.map(q => [q.k, q.e + ' ' + q.n]), v.clima, { multi: true })}<p class="hint">"Dia de chuva" é pra lugar coberto, que dá pra curtir mesmo chovendo.</p>
    <h3 class="fsec">Pra planejar</h3>
    <p class="lbl">Quanto tempo pede <small>(com a ida e a volta)</small></p>${optsHTML('tempo', TEMPO.map(t => [t.k, t.n]), v.tempo)}
    <div class="swrow"><div><b id="swLbl">Tem data pra acabar?</b><span>Ligue pra exposição, temporada ou festival. Aí aparecem as datas.</span></div>
      <button type="button" class="sw" role="switch" aria-checked="${temData}" aria-labelledby="swLbl" data-s="temdata"><i></i></button></div>
    <div class="two" id="datas"${temData ? '' : ' hidden'}><div><label class="lbl" for="f_ini">Começa em</label><input id="f_ini" type="date" value="${esc(v.inicio)}"></div><div><label class="lbl" for="f_ate">Termina em</label><input id="f_ate" type="date" value="${esc(v.ate)}"></div></div>
    <h3 class="fsec">Fotos</h3>
    <p class="hint">Arraste pela alça <span aria-hidden="true">⠿</span> pra mudar a ordem: a primeira é a capa. Toque numa foto pra ajustar o enquadramento.</p>
    <div class="thumbs" id="thumbs"></div><p class="hint" id="fotoSt" aria-live="polite"></p>
    <h3 class="fsec">Extras</h3>
    <label class="lbl" for="f_dica">Link da dica <small>(o post onde você viu)</small></label><input id="f_dica" value="${esc(v.dicaUrl)}" placeholder="https://www.instagram.com/…" inputmode="url" autocomplete="off">
    <label class="lbl" for="f_obs">Observações</label><textarea id="f_obs" placeholder="Ex.: reservar antes, ir com fome, estacionamento difícil…">${esc(v.obs)}</textarea>
    <label class="favrow"><input type="checkbox" id="f_fav"${v.fav ? ' checked' : ''}><span>${IC.heart} Favorito</span></label>
    <div class="row stickyb"><button type="button" class="btn ghost" data-s="close">Cancelar</button><button type="button" class="btn" data-s="save">${ed ? 'Salvar alterações' : 'Salvar lugar'}</button></div>`, 'form', true);
  const g = id => $('#' + id, sheet).value.trim();
  const catHint = () => { const c = CAT[optVal('cat')]; $('#catHint').textContent = c?.h ? 'Inclui: ' + c.h + '.' : ''; }; catHint();
  const showLoc = how => { const el = $('#found'); if (!loc) { el.hidden = true; return; } const d = distKm(loc); el.hidden = false; el.textContent = `${how || 'Localização marcada'}${d != null ? `, a ${fmtDist(d)} de você` : ''}.`; };
  if (loc) showLoc(ed ? 'Já está no mapa' : preset ? 'Achei no Google' : '');
  const locSt = () => { const el = $('#locSt'), val = g('f_loc'); if (!val) { el.textContent = 'Links curtos do celular não trazem a posição. No Google Maps, segure o dedo no lugar e copie os números.'; el.className = 'hint'; return; }
    const c = parseCoords(val); if (c) { loc = c; placeId = ''; google = null; mapsUrl = /[a-z]/i.test(val) ? fixUrl(val) : ''; showLoc('Localização marcada pelo link'); el.textContent = ''; } else { el.textContent = 'Não achei a posição nesse link. Tente copiar os números (ex.: -23.56, -46.69).'; el.className = 'hint warn'; } }; locSt();
  /* fotos: a primeira é a capa; arrastar pela alça muda a ordem; tocar abre o ajuste */
  const thumbs = () => {
    $('#thumbs').innerHTML = fotos.map((f, i) => `<div class="tb${i === 0 ? ' capa' : ''}" data-f="${esc(f)}"><button type="button" class="tbimg" data-s="ajf" data-f="${esc(f)}" aria-label="Ajustar a foto ${i + 1}${i === 0 ? ', a capa' : ''}"><img data-ph="${esc(f)}" alt="" style="${fotoStyle({ ajuste: aj }, f)}"></button>${i === 0 ? '<span class="capab">Capa</span>' : ''}
      <button type="button" class="rm" data-s="rmf" data-f="${esc(f)}" aria-label="Tirar a foto ${i + 1}">×</button>${fotos.length > 1 ? `<button type="button" class="grip" data-f="${esc(f)}" aria-label="Mudar a ordem da foto ${i + 1}: arraste, ou use as setas do teclado" title="Arraste pra mudar a ordem">${IC.grip}</button>` : ''}</div>`).join('') +
      (canPhoto && fotos.length < 8 ? '<label class="tb add2" aria-label="Pôr fotos">+<input type="file" id="fotoIn" accept="image/*" multiple></label>' : '');
    hydrate($('#thumbs')); if (!canPhoto) $('#fotoSt').textContent = 'As fotos funcionam depois de configurar a conta Google (LEIA-ME).'; };
  thumbs();
  dragThumbs($('#thumbs'), order => { fotos = order; thumbs(); }, (f, d) => { const i = fotos.indexOf(f), j = i + d; if (i < 0 || j < 0 || j >= fotos.length) return; [fotos[i], fotos[j]] = [fotos[j], fotos[i]]; thumbs(); $(`.grip[data-f="${CSS.escape(f)}"]`, sheet)?.focus(); });
  const tirarFoto = f => { fotos = fotos.filter(x => x !== f); delete aj[f]; if (added.includes(f)) { added = added.filter(x => x !== f); deletePhoto(f); } else removed.push(f); thumbs(); };
  /* "O que tem lá" escrito pela IA */
  async function escreverIA(auto) {
    if (iaBusy) return; const st = $('#iaSt'), bt = $('#iaBtn'), nome = g('f_nome');
    if (!nome) { if (!auto) { $('#e_nome').textContent = 'Escreva o nome do lugar antes.'; $('#f_nome').focus(); } return; }
    if (!store.gemini) { if (!auto) { st.className = 'hint warn'; st.textContent = iaErroTexto({ code: 'semchave' }); } return; }
    iaBusy = true; bt.disabled = true; bt.innerHTML = `${IC.spark} Escrevendo…`; st.className = 'hint'; st.textContent = 'A IA está escrevendo a descrição…';
    try {
      const txt = await iaDescrever({ nome, cat: optVal('cat'), endereco: g('f_end'), cidade: g('f_cid'), google });
      if (!bt.isConnected) return;
      $('#f_of').value = txt; st.className = 'hint'; st.textContent = 'Escrito pela IA (Gemini). Confira e mude o que quiser.';
    } catch (e) { if (bt.isConnected) { st.className = 'hint warn'; st.textContent = iaErroTexto(e); } }
    finally { iaBusy = false; if (bt.isConnected) { bt.disabled = false; bt.innerHTML = `${IC.spark} Escrever de novo`; } }
  }
  const fillGoogle = place => {
    const x = fromGoogle(place);
    $('#f_nome').value = x.nome || g('f_nome'); $('#f_end').value = x.endereco; $('#f_cid').value = x.cidade;
    if (x.lat != null) loc = { lat: x.lat, lng: x.lng }; placeId = x.placeId; mapsUrl = x.mapsUrl; google = x.google;
    if (!optVal('cat') && x.cat) { setOpt('cat', x.cat); catHint(); }
    const oi = openInfo(google); showLoc('Achei no Google' + (oi ? `. ${oi.label}` : '')); $('#e_nome').textContent = '';
    if (!g('f_of')) escreverIA(true);
  };
  const POR_QUE = { semgoogle: 'O Google não carregou neste aparelho agora, então a busca usa o OpenStreetMap, que conhece menos lugares.', limite: 'A trava de buscas do Google deste mês chegou ao limite neste aparelho. Até o mês virar, a busca usa o OpenStreetMap, que conhece menos lugares.' };
  attachAutocomplete($('#pacHost', sheet), fillGoogle, why => { $('#osmSrch').hidden = false; if (POR_QUE[why]) $('#geoRes').innerHTML = `<p class="hint">${POR_QUE[why]}</p>`; });
  /* busca: primeiro o Google (dentro da trava), depois o OpenStreetMap */
  let geoList = [], gList = [], lastGeo = 0;
  async function geoSearch() {
    const out = $('#geoRes'), q = g('f_q') || [g('f_nome'), g('f_cid')].filter(Boolean).join(', ');
    if (!q) { out.innerHTML = '<p class="hint">Digite o nome do lugar pra buscar.</p>'; $('#f_q').focus(); return; }
    if (Date.now() - lastGeo < 1200) return; lastGeo = Date.now();
    out.innerHTML = '<p class="hint">Buscando…</p>';
    const c = myPos || lastPos;
    if (gOk() && gastar('buscas')) {
      try {
        const { Place } = await placesLib();
        const { places: res } = await Place.searchByText({ textQuery: q, fields: ['id', ...G_BASE, ...G_INFO], ...(c ? { locationBias: { center: c, radius: 50000 } } : {}), maxResultCount: 6, language: 'pt-BR', region: 'br' });
        gList = res || [];
        if (!gList.length) { out.innerHTML = '<p class="hint warn">O Google não achou esse lugar. Confira o nome ou ponha o bairro e a cidade junto.</p>'; return; }
        out.innerHTML = gList.map((pl, i) => { const x = fromGoogle(pl), d = c && x.lat != null ? distKm({ lat: x.lat, lng: x.lng }, c) : null;
          return `<button type="button" class="res" data-s="gpick" data-i="${i}"><b>${esc(x.nome)}</b><span>${esc(x.endereco)}${d != null ? ', ' + esc(fmtDist(d)) : ''}</span></button>`; }).join('');
        return;
      } catch (err) { console.warn('Busca do Google falhou, usando o OpenStreetMap:', err); }
    }
    let url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&accept-language=pt-BR&q=' + encodeURIComponent(q);
    if (c) url += `&viewbox=${c.lng - 1},${c.lat + 1},${c.lng + 1},${c.lat - 1}`;
    try {
      const r = await fetch(url, { headers: { Accept: 'application/json' } }); if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json(); geoList = Array.isArray(data) ? data.slice(0, 6) : [];
      if (!geoList.length) { out.innerHTML = '<p class="hint warn">Não achei esse lugar. Tente com o bairro ou a cidade junto, ou cole o link do Google Maps mais abaixo.</p>'; return; }
      out.innerHTML = geoList.map((x, i) => { const a = x.address || {}, d = c && distKm({ lat: +x.lat, lng: +x.lon }, c);
        return `<button type="button" class="res" data-s="pick" data-i="${i}"><b>${esc(x.name || str(x.display_name).split(',')[0])}</b><span>${esc(addrLine(a) || x.display_name)}${d != null ? ', ' + esc(fmtDist(d)) : ''}</span></button>`; }).join('');
    } catch (err) { console.error(err); out.innerHTML = '<p class="hint warn">A busca não respondeu agora. Tente de novo em alguns segundos ou cole o link do Google Maps mais abaixo.</p>'; }
  }
  function pickGeo(i) {
    const x = geoList[i]; if (!x) return; const a = x.address || {};
    if (!g('f_nome')) $('#f_nome').value = x.name || str(x.display_name).split(',')[0];
    $('#f_end').value = [a.road && (a.road + (a.house_number ? ', ' + a.house_number : '')), a.suburb || a.neighbourhood || a.city_district].filter(Boolean).join(', ');
    $('#f_cid').value = a.city || a.town || a.village || a.municipality || a.county || a.state || '';
    loc = { lat: +x.lat, lng: +x.lon }; placeId = ''; mapsUrl = ''; google = null;
    if (!optVal('cat')) { const k = catFromOSM(x.category, x.type); if (k) { setOpt('cat', k); catHint(); } }
    $('#geoRes').innerHTML = ''; showLoc('Achei no mapa'); $('#e_nome').textContent = '';
  }
  async function addFotos(files) {
    const st = $('#fotoSt'), list = [...files].filter(f => /^image\//.test(f.type) || !f.type).slice(0, 8 - fotos.length);
    for (let i = 0; i < list.length; i++) {
      st.textContent = `Enviando foto ${i + 1} de ${list.length} pro seu Google Drive…`;
      try { const id = await uploadPhoto(await shrink(list[i]), g('f_nome')); fotos.push(id); added.push(id); thumbs(); }
      catch (err) { console.error(err); st.textContent = 'Não consegui enviar uma das fotos. ' + errMsg(err); return; }
    }
    st.textContent = '';
  }
  onClose = () => { if (!saved) for (const f of added) deletePhoto(f); };
  sheet.oninput = e => { if (e.target.id === 'f_loc') locSt(); };
  sheet.onkeydown = e => { if (e.target.id === 'f_q' && e.key === 'Enter') { e.preventDefault(); geoSearch(); } };
  sheet.onchange = e => { if (e.target.id === 'fotoIn' && e.target.files.length) addFotos(e.target.files); if (e.target.closest?.('.opts[data-name=cat]')) catHint(); };
  /* colar uma imagem (Ctrl+V) também põe a foto */
  sheet.onpaste = e => { if (!canPhoto || !sheet.contains($('#thumbs')) || fotos.length >= 8) return; const fs = [...(e.clipboardData?.files || [])].filter(f => /^image\//.test(f.type)); if (fs.length) { e.preventDefault(); addFotos(fs); } };
  sheet.onclick = async e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close') closeSheet();
    if (s === 'geo') geoSearch();
    if (s === 'pick') pickGeo(+b.dataset.i);
    if (s === 'gpick') { const pl = gList[+b.dataset.i]; if (pl) { fillGoogle(pl); $('#geoRes').innerHTML = ''; } }
    if (s === 'ia') escreverIA(false);
    if (s === 'temdata') { const on = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', on); $('#datas').hidden = !on; if (on) $('#f_ini').focus(); }
    if (s === 'rmf') tirarFoto(b.dataset.f);
    if (s === 'ajf') { const f = b.dataset.f, r = await ajustarFoto(f, aj[f], fotos.indexOf(f) === 0, fotos.length); if (!r) return;
      if (r.tirar) { tirarFoto(f); return; }
      if (r.a[0] === 50 && r.a[1] === 50 && r.a[2] === 1) delete aj[f]; else aj[f] = r.a;
      const i = fotos.indexOf(f); if (r.capa && i > 0) fotos = [f, ...fotos.filter(x => x !== f)]; else if (!r.capa && i === 0 && fotos.length > 1) fotos = [fotos[1], f, ...fotos.slice(2)];
      thumbs(); }
    if (s === 'save') {
      $('#e_nome').textContent = g('f_nome') ? '' : 'Dê um nome ao lugar.'; $('#e_cat').textContent = optVal('cat') ? '' : 'Escolha uma categoria.';
      if (!g('f_nome')) { $('#f_nome').focus(); return; } if (!optVal('cat')) { $('#e_cat').scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
      b.disabled = true; b.textContent = 'Salvando…';
      let mini = v.mini; if (fotos[0] !== v.fotos[0]) { const bl = fotos[0] ? await blobOf(fotos[0]) : null; mini = bl ? await miniFrom(bl) : ''; }
      const datas = sheet.querySelector('[data-s=temdata]').getAttribute('aria-checked') === 'true';
      const np = norm({ ...plain(v), id: ed ? v.id : newId(), nome: g('f_nome'), cat: optVal('cat'), oferece: g('f_of'), endereco: g('f_end'), cidade: g('f_cid'),
        lat: loc?.lat ?? null, lng: loc?.lng ?? null, placeId, mapsUrl, google, dicaUrl: fixUrl(g('f_dica')), tempo: optVal('tempo'),
        ate: datas ? g('f_ate') : '', inicio: datas ? g('f_ini') : '', obs: $('#f_obs').value.trim(), fotos, mini, ajuste: aj, status: ed ? v.status : 'quero', criadoEm: ed ? v.criadoEm : stamp(), atualizadoEm: stamp(),
        fav: $('#f_fav').checked, quem: optVals('quem'), clima: optVals('clima') });
      try { await savePlace(np); saved = true; for (const f of removed) deletePhoto(f); toast(ed ? 'Alterações salvas.' : 'Lugar salvo!'); openDetail(np.id); if (np.lat != null && mapMode.kind === 'normal') focusPlace(np, false, false); }
      catch (err) { console.error(err); b.disabled = false; b.textContent = ed ? 'Salvar alterações' : 'Salvar lugar'; toast(errMsg(err)); }
    }
  };
}

/* ---------- fotos do cadastro: arrastar pra mudar a ordem (a primeira é a capa) ---------- */
function dragThumbs(box, onDrop, onKeyMove) {
  let d = null;
  const tiles = () => [...box.querySelectorAll('.tb[data-f]')];
  box.addEventListener('pointerdown', e => {
    const h = e.target.closest('.grip'); if (!h || e.button > 0) return;
    const tb = h.closest('.tb'); e.preventDefault();
    try { h.setPointerCapture(e.pointerId); } catch {}
    const r = tb.getBoundingClientRect();
    d = { tb, id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false };
    tb.classList.add('drag');
  });
  box.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return; e.preventDefault(); d.moved = true;
    const { tb } = d; tb.style.transform = '';
    const all = tiles(), over = all.find(x => { if (x === tb) return false; const r = x.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; });
    if (over) { /* troca de lugar sem tirar a foto arrastada da página (o dedo continua preso nela) */
      const a = all.indexOf(tb), b = all.indexOf(over);
      if (a < b) for (let i = a + 1; i <= b; i++) tb.before(all[i]); else for (let i = a - 1; i >= b; i--) tb.after(all[i]);
    }
    const r = tb.getBoundingClientRect();
    tb.style.transform = `translate(${e.clientX - d.dx - r.left}px, ${e.clientY - d.dy - r.top}px)`;
  });
  const end = e => { if (!d || e.pointerId !== d.id) return; const { tb, moved } = d; d = null; tb.style.transform = ''; tb.classList.remove('drag'); if (moved) onDrop(tiles().map(x => x.dataset.f)); };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  box.addEventListener('keydown', e => { const h = e.target.closest('.grip'); if (!h) return; const k = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (k) { e.preventDefault(); onKeyMove(h.dataset.f, k); } });
}

/* ---------- ajustar o enquadramento de uma foto (vale pra todos os formatos de card) ---------- */
function ajustarFoto(f, cur, isCapa, total) {
  return new Promise(resolve => {
    let [x, y, z] = cur || [50, 50, 1], capa = isCapa, iw = 0, ih = 0;
    const prev = document.activeElement, v = document.createElement('div');
    v.className = 'ajv'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-labelledby', 'ajT');
    v.innerHTML = `<div class="ajh"><button type="button" class="ajb" data-a="cancel">Cancelar</button><h2 id="ajT">Ajustar a foto</h2><button type="button" class="ajok" data-a="ok">Pronto</button></div>
      <div class="ajstage"><div class="ajframe" tabindex="0" aria-label="Foto. Arraste, ou use as setas, pra posicionar. Mais e menos mudam o zoom."><img alt="" draggable="false"><i class="g1"></i><i class="g2"></i><i class="g3"></i><i class="g4"></i></div></div>
      <p class="ajtip">Arraste a foto pra posicionar. O quadro grande é o card em mosaico; os pequenos mostram o card grande, a lista e a foto do detalhe.</p>
      <div class="ajprev" aria-hidden="true"><span class="pa"><img alt=""></span><span class="pc"><img alt=""></span><span class="ps"><img alt=""></span></div>
      <div class="ajzoom"><label for="ajZ">Zoom</label><input type="range" id="ajZ" min="100" max="300" step="5" value="${Math.round(z * 100)}"></div>
      <div class="ajrow"><div><b id="ajCl">Usar como capa</b><span>É a foto que aparece no card e no compartilhar</span></div><button type="button" class="sw" role="switch" aria-checked="${capa}" aria-labelledby="ajCl" data-a="capa"${total < 2 ? ' disabled' : ''}><i></i></button></div>
      <div class="ajfoot"><button type="button" class="btn ghost sm" data-a="reset">Voltar ao centro</button><button type="button" class="btn ghost sm danger" data-a="tirar">Tirar esta foto</button></div>`;
    document.body.append(v);
    const fr = v.querySelector('.ajframe'), imgs = [...v.querySelectorAll('img')], zr = v.querySelector('#ajZ');
    const fora = [...document.body.children].filter(e => e !== v && !e.inert); fora.forEach(e => { e.inert = true; });
    const apply = () => { const st = `object-position:${x}% ${y}%;${z > 1.001 ? `transform:scale(${z});transform-origin:${x}% ${y}%;` : ''}`; for (const im of imgs) im.style.cssText = st; zr.value = Math.round(z * 100); };
    const setSrc = u => { if (!u || !v.isConnected) return; for (const im of imgs) im.src = u; const im = imgs[0], ok = () => { iw = im.naturalWidth; ih = im.naturalHeight; }; if (im.complete && im.naturalWidth) ok(); else im.addEventListener('load', ok, { once: true }); };
    setSrc(coverDone.get(f)); photoURL(f).then(setSrc); apply();
    const lim = (n, a, b) => Math.min(b, Math.max(a, n));
    /* quanto a foto passa do quadro, em pixels (com o zoom) */
    const sobra = () => { const fw = fr.clientWidth, fh = fr.clientHeight; if (!iw || !fw) return [0, 0]; const s = Math.max(fw / iw, fh / ih); return [z * iw * s - fw, z * ih * s - fh]; };
    const pts = new Map(); let g0 = null;
    fr.addEventListener('pointerdown', e => { fr.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); g0 = { x, y, z, pts: new Map(pts) }; e.preventDefault(); });
    fr.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId) || !g0) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
      const ids = [...g0.pts.keys()].filter(k => pts.has(k));
      if (ids.length >= 2) { const dist = m => Math.hypot(m.get(ids[0])[0] - m.get(ids[1])[0], m.get(ids[0])[1] - m.get(ids[1])[1]); z = lim(g0.z * dist(pts) / Math.max(1, dist(g0.pts)), 1, 3); }
      else if (ids.length === 1) { const [ox, oy] = sobra(), a = g0.pts.get(ids[0]), b = pts.get(ids[0]); if (ox > .5) x = lim(g0.x - (b[0] - a[0]) * 100 / ox, 0, 100); if (oy > .5) y = lim(g0.y - (b[1] - a[1]) * 100 / oy, 0, 100); }
      x = Math.round(x * 10) / 10; y = Math.round(y * 10) / 10; z = Math.round(z * 100) / 100; apply();
    });
    const up = e => { pts.delete(e.pointerId); g0 = pts.size ? { x, y, z, pts: new Map(pts) } : null; };
    fr.addEventListener('pointerup', up); fr.addEventListener('pointercancel', up);
    fr.addEventListener('wheel', e => { e.preventDefault(); z = lim(Math.round(z * (1 - e.deltaY * .0015) * 100) / 100, 1, 3); apply(); }, { passive: false });
    fr.addEventListener('keydown', e => { const k = e.key; if (k === 'ArrowLeft') x = lim(x - 2, 0, 100); else if (k === 'ArrowRight') x = lim(x + 2, 0, 100); else if (k === 'ArrowUp') y = lim(y - 2, 0, 100); else if (k === 'ArrowDown') y = lim(y + 2, 0, 100); else if (k === '+' || k === '=') z = lim(z + .1, 1, 3); else if (k === '-') z = lim(z - .1, 1, 3); else return; e.preventDefault(); apply(); });
    zr.addEventListener('input', () => { z = +zr.value / 100; apply(); });
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); fim(null); } };
    addEventListener('keydown', onKey, true);
    function fim(r) { removeEventListener('keydown', onKey, true); fora.forEach(e => { e.inert = false; }); v.remove(); prev?.focus?.({ preventScroll: true }); resolve(r); }
    v.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
      if (a === 'cancel') fim(null);
      if (a === 'ok') fim({ a: [x, y, z], capa });
      if (a === 'tirar') fim({ tirar: true });
      if (a === 'reset') { x = 50; y = 50; z = 1; apply(); }
      if (a === 'capa') { capa = !capa; b.setAttribute('aria-checked', capa); } });
    setTimeout(() => fr.focus({ preventScroll: true }), 40);
  });
}

/* ---------- "O que fazer hoje": sugestão que pesa clima, horário, com quem, tempo e distância ---------- */
function scoreHoje(p, o, wx) {
  if (p.status !== 'quero') return null;
  const n = daysLeft(p.ate), ini = daysLeft(p.inicio); if (n != null && n < 0) return null; if (ini != null && ini > 0) return null;
  const T = o.tempo ? TI[o.tempo] : 9, D = +o.dist || 0, d = distKm(p, aquiPos());
  if (p.tempo && TI[p.tempo] > T) return null; if (D && d != null && d > D) return null;
  let w = 1; const why = [];
  const oi = openInfo(p.google);
  if (oi?.perm) return null;
  if (oi?.open) { w *= 2; why.push(['ok', oi.label]); }
  else if (oi?.closed) { if (oi.opensIn != null && oi.opensIn <= 240 && oi.cls === 'warn') { w *= .8; why.push(['warn', oi.label]); } else return null; }
  if (wx) {
    const fora = p.clima.includes('sol') || (!p.clima.includes('chuva') && p.cat === 'nat'), dentro = p.clima.includes('chuva') || (!p.clima.length && ['cult', 'cafe', 'rest', 'bar', 'loja'].includes(p.cat));
    if (wx.chuva) { if (p.clima.includes('chuva')) { w *= 2.4; why.push(['', '🌧️ Bom pra dia de chuva']); } else if (fora) { w *= .12; why.push(['warn', '🌧️ É ao ar livre e pode chover']); } else if (dentro) w *= 1.25; }
    else if (!wx.frio && fora) { w *= 1.8; why.push(['', p.clima.includes('sol') ? `☀️ Combina com o tempo de hoje (${wx.temp}°)` : `☀️ Dia bom pra ar livre (${wx.temp}°)`]); }
  }
  if (o.quem && p.quem.length) { if (p.quem.includes(o.quem)) { const q = QUEM.find(x => x.k === o.quem); w *= 1.8; why.push(['', `${q.e} Bom ${o.quem === 'so' ? 'pra ir sozinho' : o.quem === 'dois' ? 'a dois' : 'em galera'}`]); } else w *= .35; }
  if (n != null && n <= 7) { w *= 3; why.push(['warn', `⏳ ${cap(ateTag(p))}`]); }
  if (ini === 0) { w *= 2; why.push(['', '🎉 Começa hoje']); }
  if (p.fav) { w *= 1.6; why.push(['', '❤️ Um dos seus favoritos']); }
  if (d != null) { w *= d < 5 ? 1.8 : d < 20 ? 1.3 : .8; why.push(['', `📍 A ${fmtDist(d)}`]); }
  return { p, w, why };
}
async function openHoje() {
  const o = Object.assign({ quem: '', tempo: '', dist: '' }, store.prefs.hoje);
  openSheet(head('O que fazer hoje') + `<p class="hjdate">${cap(diaLongo(ymd()))}</p><div id="hjWx" class="hjwx" aria-live="polite">Vendo a previsão do tempo…</div>
    <div id="hjOut" aria-live="polite"></div>
    <details class="more" id="hjAj"${o.quem || o.tempo || o.dist ? ' open' : ''}><summary>Ajustar: com quem, tempo e distância</summary>
      <p class="lbl">Com quem</p>${optsHTML('quem', [['', 'Tanto faz'], ...QUEM.map(q => [q.k, q.e + ' ' + q.n])], o.quem, { toggle: false })}
      <p class="lbl">Quanto tempo você tem</p>${optsHTML('tempo', [['', 'Tanto faz'], ...TEMPO.slice(0, 3).map(t => [t.k, t.n])], o.tempo, { toggle: false })}
      <p class="lbl">Distância</p>${optsHTML('dist', [['', 'Tanto faz'], ['5', 'Até 5 km'], ['20', 'Até 20 km'], ['60', 'Até 60 km']], o.dist, { toggle: false })}
    </details>
    <div class="row"><button class="btn ghost" data-s="disc">${IC.spark} Quero lugares novos</button></div>`, 'hoje');
  let wx = null, list = [], i = 0, timer = null;
  const pos = aquiPos();
  try { const d = await Promise.race([weatherAt(pos), new Promise(r => setTimeout(() => r(null), 3000))]); wx = wxNow(d); } catch {}
  if (sheet.dataset.kind !== 'hoje') return;
  $('#hjWx').innerHTML = wx ? `<span class="wxe">${wx.e}</span><span><b>${wx.temp}° e ${esc(wx.n.toLowerCase())}</b><small>${wx.chuva ? `Chance de chuva de ${wx.prob}% nas próximas horas. Dei preferência pra lugares cobertos.` : wx.prob >= 30 ? `${wx.prob}% de chance de chuva nas próximas horas.` : 'Sem chuva prevista pras próximas horas.'}</small></span>` : '<small>Não consegui ver a previsão agora. A sugestão vai sem ela.</small>';
  /* frente: foto e nome; um toque vira e mostra o porquê, a descrição e o link pros detalhes */
  let virado = false;
  const VIRA = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 8a8.5 8.5 0 0 0-15-1.5"/><path d="M4 3v4h4"/><path d="M4 16a8.5 8.5 0 0 0 15 1.5"/><path d="M20 21v-4h-4"/></svg>';
  const RELO = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  const card = s => { const p = s.p, c = CAT[p.cat], id = esc(p.id), v = virado, hj = p.google ? hoursOfDay(p.google, new Date().getDay()) : '', end = endCurto(p) || ondeCurto(p);
    return `<div class="hjcard flipc${v ? ' flip' : ''}" style="--c:${c.c}"><div class="fl">
      <button class="face fr" data-s="flip" aria-expanded="${v}"${v ? ' inert' : ''}><span class="cph">${p.fotos[0] || p.mini ? coverImg(p) : `<span class="noph" aria-hidden="true">${c.e}</span>`}</span>
        <span class="hjtop"><span class="hjcat">${c.e} ${esc(c.s)}</span><span class="hjvira" aria-hidden="true">${VIRA}</span></span><b class="hjn">${esc(p.nome)}</b><span class="sr">. Toque pra ver por que e o que tem lá.</span></button>
      <div class="face bk"${v ? '' : ' inert'}><button class="bkflip" data-s="flip" aria-label="Virar o card de volta"></button>
        <span class="bcat">${c.e} ${esc(c.s)}${p.cidade ? ' em ' + esc(p.cidade) : ''}</span><b class="bn">${esc(p.nome)}</b>
        <div class="tags why">${s.why.slice(0, 5).map(([k, t]) => `<span class="${k ? 'st ' + k : ''}">${esc(t)}</span>`).join('')}</div>
        <span class="bdw"><span class="bd${p.oferece ? '' : ' vazio'}">${p.oferece ? esc(p.oferece) : 'Ainda sem descrição. Em Detalhes tem as fotos e o link da dica.'}</span></span>
        ${hj ? `<span class="hjl">${RELO}<span>Hoje: ${esc(hj)}</span></span>` : ''}${end ? `<span class="hjl">${PIN_P}<span>${esc(end)}</span></span>` : ''}
        <span class="ba"><button class="btn ghost" data-s="see" data-id="${id}">Ver detalhes</button></span></div></div></div>
      <div class="hjact"><button class="btn" data-s="go" data-id="${id}">${IC.route} Bora! Ir até lá</button><button class="btn ghost" data-s="again">Outra ideia</button></div>`; };
  const virar = foco => { const el = $('#hjOut .hjcard'); if (!el || el.classList.contains('spin')) return; virado = !virado; if (virado) fitVerso(el);
    el.classList.toggle('flip', virado); const fr = el.querySelector('.fr'), bk = el.querySelector('.bk'); fr.inert = virado; bk.inert = !virado; fr.setAttribute('aria-expanded', virado);
    if (foco) (virado ? bk.querySelector('.ba .btn') : fr).focus({ preventScroll: true }); };
  const show = spin => {
    clearInterval(timer); const out = $('#hjOut'); if (!out) return; virado = false;
    if (!list.length) { out.innerHTML = `<div class="empty"><b>${places.some(p => p.status === 'quero') ? 'Nada da sua lista cabe nisso hoje.' : 'Sua lista ainda está vazia.'}</b><span>${places.some(p => p.status === 'quero') ? 'Tente com mais tempo, mais distância, ou descubra lugares novos.' : 'Adicione lugares ou descubra ideias perto de você.'}</span></div>`; return; }
    const s = list[i];
    if (spin && list.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      let k = 0; out.innerHTML = `<div class="hjcard flipc spin"><div class="fl"><div class="face fr"><span class="noph" aria-hidden="true">🎲</span><b class="hjn" id="hjName">…</b></div></div></div>`;
      const nm = $('#hjName'); timer = setInterval(() => { nm.textContent = list[Math.floor(Math.random() * list.length)].p.nome; if (++k > 10) { clearInterval(timer); fim(s); } }, 70);
    } else fim(s);
  };
  const fim = s => { const out = $('#hjOut'); if (!out) return; out.innerHTML = card(s); hydrateCapas(out); if (virado) fitVerso(out.querySelector('.hjcard'));
    if (s.p.placeId && gOk() && (!s.p.google || Date.now() - s.p.google.t > 3 * 864e5)) refreshGoogle(s.p, 3).then(() => { const np = places.find(x => x.id === s.p.id); if (np && list[i]?.p.id === np.id && $('#hjOut')) { const ns = scoreHoje(np, cur(), wx); if (ns) { list[i] = ns; out.innerHTML = card(ns); hydrateCapas(out); if (virado) fitVerso(out.querySelector('.hjcard')); } } }); };
  const cur = () => ({ quem: optVal('quem'), tempo: optVal('tempo'), dist: optVal('dist') });
  const roll = () => { const q = cur(); store.prefs.hoje = q; cache.set(store); list = places.map(p => scoreHoje(p, q, wx)).filter(Boolean).map(s => [Math.random() ** (1 / s.w), s]).sort((a, b) => b[0] - a[0]).map(x => x[1]); i = 0; show(true); };
  onClose = () => clearInterval(timer);
  sheet.onchange = roll;
  sheet.onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close') closeSheet();
    if (s === 'flip') virar(e.detail === 0);
    if (s === 'again') { if (i + 1 < list.length) { i++; show(true); } else roll(); }
    if (s === 'see') openDetail(b.dataset.id);
    if (s === 'go') goRoute(places.find(x => x.id === b.dataset.id));
    if (s === 'disc') openDescobrir(); };
  roll();
}

/* ---------- Descobrir lugares novos (Google) e pedir ideias ao Claude ---------- */
function topCats(n = 3) { const c = new Map(); for (const p of places) c.set(p.cat, (c.get(p.cat) || 0) + 1 + (p.fav ? 2 : 0) + (p.nota >= 4 ? 2 : 0)); return [...c].sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]); }
function topCity() { const c = new Map(); for (const p of places) if (p.cidade) c.set(p.cidade, (c.get(p.cidade) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] || ''; }
function openDescobrir() {
  const tc = topCats(1)[0], base = tc ? CAT[tc].q : 'lugares legais pra conhecer';
  const chips = [['minha', `✨ Com a minha cara`, base], ...CATS.map(c => [c.k, `${c.e} ${c.n}`, c.q])];
  const u = uso(), perto = myPos ? 'perto de você' : 'perto dos seus lugares';
  openSheet(head('Descobrir lugares novos') + `<p class="hint">Ideias ${perto}, com nota, horário e endereço direto do Google.</p>
    <div class="dchips">${chips.map(([k, l, q]) => `<button class="chip${k === 'minha' ? ' hot' : ''}" data-s="q" data-q="${esc(q)}">${esc(l)}</button>`).join('')}</div>
    <div class="srch"><input id="dq" placeholder="Ou procure: rooftop, café pra trabalhar, show…" autocomplete="off" enterkeyhint="search"><button class="btn sm" data-s="busca">Buscar</button></div>
    <div id="dres" aria-live="polite"></div>
    <p class="hint">Buscas de ideias este mês: <b id="duso">${u.descobrir}</b> de ${LIM.descobrir}.</p>
    <div class="claude"><div><b>Pedir ideias ao Claude</b><p>O Claude pesquisa na internet lugares e eventos novos que combinam com a sua lista, com datas e horários conferidos.</p></div>
      <button class="btn ghost" data-s="claude">${IC.claude} Pedir ideias ao Claude</button></div>`, 'descobrir');
  let res = [];
  const center = aquiPos();
  const draw = () => { $('#dres').innerHTML = res.length ? res.map((pl, i) => { const x = fromGoogle(pl), c = CAT[x.cat || 'pass'], d = distKm(x, center), oi = openInfo(x.google), ja = places.some(p => p.placeId && p.placeId === x.placeId);
    return `<div class="dres" style="--c:${c.c}"><span class="dre">${c.e}</span><div class="drb"><b>${esc(x.nome)}</b><span class="cm">${esc(x.endereco)}</span><div class="tags">${x.google?.r ? `<span>★ ${String(x.google.r).replace('.', ',')}${x.google.n ? ` (${x.google.n.toLocaleString('pt-BR')})` : ''}</span>` : ''}${oi ? `<span class="st ${oi.cls}">${esc(oi.label)}</span>` : ''}${d != null ? `<span>${fmtDist(d)}</span>` : ''}</div></div>
      <div class="dra">${ja ? '<span class="salvo">Na sua lista</span>' : `<button class="btn sm" data-s="salvar" data-i="${i}">Salvar</button>`}<a class="btn ghost sm" href="${esc(x.mapsUrl || mapsHref(x))}" target="_blank" rel="noopener">Ver no Maps</a></div></div>`; }).join('') : ''; };
  const busca = async q => {
    q = str(q).trim(); if (!q) return; const out = $('#dres'); out.innerHTML = '<p class="hint">Procurando…</p>';
    try { res = await searchIdeas(q, center); $('#duso').textContent = uso().descobrir; if (!res.length) { out.innerHTML = '<p class="hint">O Google não achou nada com isso por perto. Tente outra palavra.</p>'; return; } draw(); }
    catch (e) { console.warn(e); out.innerHTML = `<p class="hint warn">${esc(errMsg(e))}</p>`; }
  };
  sheet.onkeydown = e => { if (e.target.id === 'dq' && e.key === 'Enter') { e.preventDefault(); busca(e.target.value); } };
  sheet.onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close') closeSheet();
    if (s === 'q') { for (const x of $$('.dchips .chip', sheet)) x.classList.toggle('on', x === b); busca(b.dataset.q); }
    if (s === 'busca') busca($('#dq').value);
    if (s === 'claude') pedirClaude();
    if (s === 'salvar') { const pl = res[+b.dataset.i]; if (!pl) return; needAuth(async () => {
      b.disabled = true; b.textContent = 'Salvando…'; const x = fromGoogle(pl);
      try { await savePlace(norm({ ...x, cat: x.cat || 'pass', id: newId(), status: 'quero', criadoEm: stamp(), atualizadoEm: stamp() })); b.outerHTML = '<span class="salvo">Salvo!</span>'; toast('Salvo na sua lista.'); }
      catch (err) { b.disabled = false; b.textContent = 'Salvar'; toast(errMsg(err)); } }); }
  };
}
function claudePrompt() {
  const cats = topCats(3).map(k => CAT[k].n.toLowerCase()), favs = places.filter(p => p.fav).slice(0, 8).map(p => p.nome);
  const amei = places.filter(p => p.status === 'fui' && p.nota >= 4).sort((a, b) => b.nota - a.nota).slice(0, 6).map(p => `${p.nome} (nota ${p.nota})`);
  const quem = QUEM.map(q => [q, places.filter(p => p.quem.includes(q.k)).length]).sort((a, b) => b[1] - a[1]).filter(x => x[1]).map(x => x[0].n.toLowerCase());
  const ja = places.slice(0, 70).map(p => p.nome).join('; ');
  return `Uso um app pessoal pra guardar lugares que quero conhecer. Meus lugares ficam mais por ${topCity() || 'São Paulo'} e região. Me sugira 6 lugares ou eventos NOVOS na região que combinem comigo.
${cats.length ? `O que eu mais salvo: ${cats.join(', ')}.` : ''}${favs.length ? `\nMeus favoritos: ${favs.join(', ')}.` : ''}${amei.length ? `\nLugares em que fui e gostei: ${amei.join(', ')}.` : ''}${quem.length ? `\nCostumo ir: ${quem.join(', ')}.` : ''}
${ja ? `Já tenho salvos (não repita): ${ja}.` : ''}
Pesquise na internet pra garantir que a informação está atualizada: confira se o lugar está funcionando, o horário e, pra eventos e exposições, as datas. Pra cada sugestão, diga o nome, o bairro e a cidade, por que combina comigo, o horário ou as datas e o link oficial ou do Google Maps.`;
}
async function pedirClaude() {
  const txt = claudePrompt();
  try { await navigator.clipboard.writeText(txt); } catch {}
  window.open('https://claude.ai/new?q=' + encodeURIComponent(txt), '_blank', 'noopener');
  toast('Abri o Claude com o pedido pronto. Se ele não aparecer escrito, é só colar e enviar.');
}

/* ---------- roteiros: vários lugares, em um ou mais dias, na ordem 1, 2, 3 ---------- */
function stopsOf(r, di) { return (r.dias[di]?.s || []).map((s, k) => ({ ...s, k, p: places.find(p => p.id === s.id) })).filter(x => x.p); }
const nStops = r => r.dias.reduce((a, d, i) => a + stopsOf(r, i).length, 0);
function datasR(r) {
  const ds = r.dias.map(d => d.d).filter(Boolean).sort();
  if (!ds.length) return r.dias.length > 1 ? `${r.dias.length} dias, sem data` : 'Sem data';
  return ds[0] === ds[ds.length - 1] ? cap(diaCurto(ds[0])) : `${fmtDM(ds[0])} a ${fmtDM(ds[ds.length - 1])}`;
}
function quandoR(r) {
  const ds = r.dias.map(d => d.d).filter(Boolean).sort(); if (!ds.length) return '';
  if (ds.includes(ymd())) return 'Hoje'; if (daysLeft(ds[ds.length - 1]) < 0) return 'Já passou';
  const n = daysLeft(ds[0]); return n === 1 ? 'Amanhã' : n > 1 && n <= 7 ? `Em ${n} dias` : '';
}
function rotCardHTML(r) {
  const n = nStops(r), q = quandoR(r), pts = r.dias.flatMap((d, i) => stopsOf(r, i)).slice(0, 7);
  return `<button class="rcard${q === 'Já passou' ? ' past' : ''}" data-act="rot" data-id="${esc(r.id)}" style="--c:${lineColor(r.cor)}">
    <span class="rc-e">${esc(r.emoji)}</span><span class="rc-b"><b>${esc(r.nome)}</b><small>${esc(datasR(r))}, ${plural(n, 'parada', 'paradas')}</small>
    ${pts.length ? `<span class="rc-line">${pts.map(s => `<i title="${esc(s.p.nome)}">${CAT[s.p.cat].e}</i>`).join('')}</span>` : ''}</span>${q ? `<span class="rc-q">${esc(q)}</span>` : ''}</button>`;
}
function renderRoteiros() {
  const el = $('#rotList'); if (!el) return;
  const first = r => r.dias.map(d => d.d).filter(Boolean).sort()[0] || '', grp = r => { const f = first(r); if (!f) return 1; const last = r.dias.map(d => d.d).filter(Boolean).sort().pop(); return daysLeft(last) < 0 ? 2 : 0; };
  const list = [...roteiros].sort((a, b) => grp(a) - grp(b) || first(a).localeCompare(first(b)) || b.atualizadoEm.localeCompare(a.atualizadoEm));
  el.innerHTML = list.length ? list.map(rotCardHTML).join('') : `<div class="empty"><span class="empty-e">🧭</span><b>Nenhum roteiro ainda</b><span>Junte vários lugares num passeio de um ou mais dias. O app mostra a ordem no mapa, o tempo entre as paradas e a previsão do tempo.</span><button class="btn" data-act="newrot">Criar o primeiro roteiro</button></div>`;
}
function novoRoteiro(first = null) {
  needAuth(() => {
    const r = normR({ id: newId('r'), nome: first ? `Rolê: ${first.nome}` : 'Novo roteiro', emoji: first ? CAT[first.cat].e : EMOJIS[roteiros.length % EMOJIS.length], cor: CORES[roteiros.length % CORES.length],
      dias: [{ d: '', t: '', s: first ? [{ id: first.id }] : [] }], modo: store.prefs.modo || 'carro', criadoEm: stamp() });
    saveRoteiro(r, true); openRoteiro(r.id, 0);
    if (!first) setTimeout(() => { const i = $('#r_nome'); if (i) { i.focus(); i.select(); } }, 300);
  });
}

/* ---------- tempo entre as paradas (Routes API) ---------- */
const dayCache = new Map();
const dayKey = (r, st) => [r.modo, ...st.map(s => s.p.id)].join('|');
async function dayRoute(r, di) {
  const st = stopsOf(r, di).filter(s => s.p.lat != null); if (st.length < 2) return null;
  const key = dayKey(r, st); if (dayCache.has(key)) return dayCache.get(key);
  let res;
  if (r.modo === 'transporte') {
    const legs = [], path = []; let dur = 0, dist = 0;
    for (let i = 0; i < st.length - 1; i++) { const x = await computeRoute(st[i].p, st[i + 1].p, 'transporte'); legs.push({ dur: x.dur, dist: x.dist }); path.push(...x.path); dur += x.dur; dist += x.dist; }
    res = { legs, path, dur, dist };
  } else { const x = await computeRoute(st[0].p, st[st.length - 1].p, r.modo, st.slice(1, -1).map(s => s.p)); res = { legs: x.legs.map(l => ({ dur: l.dur, dist: l.dist })), path: x.path, dur: x.dur, dist: x.dist }; }
  dayCache.set(key, res);
  store.legs = Object.fromEntries(Object.entries(store.legs || {}).filter(([, v]) => Date.now() - v.t < 864e5).slice(-30));
  store.legs[key] = { t: Date.now(), d: res.legs.map(l => [l.dur, l.dist]) }; cache.set(store);
  return res;
}
function legsKnown(r, di) {
  const st = stopsOf(r, di); if (st.length < 2 || st.some(s => s.p.lat == null)) return null;
  const key = dayKey(r, st), c = dayCache.get(key); if (c) return c.legs.map(l => [l.dur, l.dist]);
  const s = store.legs?.[key]; return s && Date.now() - s.t < 864e5 ? s.d : null;
}
function dayDirUrl(st, modo) {
  const pts = st.map(s => s.p).filter(p => p.lat != null); if (pts.length < 2) return '';
  const f = p => `${p.lat},${p.lng}`;
  return `https://www.google.com/maps/dir/?api=1&origin=${f(pts[0])}&destination=${f(pts[pts.length - 1])}${pts.length > 2 ? '&waypoints=' + encodeURIComponent(pts.slice(1, -1).slice(0, 9).map(f).join('|')) : ''}&travelmode=${MODO[modo].gm}`;
}
/* organiza as paradas pelo caminho mais curto, mantendo a primeira como ponto de partida */
function orderShortest(r, di) {
  const dia = r.dias[di], com = dia.s.filter(s => places.find(p => p.id === s.id)?.lat != null), sem = dia.s.filter(s => !com.includes(s));
  if (com.length < 3) return false;
  const P = com.map(s => places.find(p => p.id === s.id)), n = P.length, D = (a, b) => distKm(P[a], P[b]);
  let rt = [0]; const left = new Set([...Array(n).keys()].slice(1));
  while (left.size) { const last = rt[rt.length - 1]; let best = null, bd = Infinity; for (const j of left) { const d = D(last, j); if (d < bd) { bd = d; best = j; } } rt.push(best); left.delete(best); }
  const len = x => x.slice(1).reduce((a, v, i) => a + D(x[i], v), 0);
  for (let melhorou = true, voltas = 0; melhorou && voltas < 50; voltas++) { melhorou = false;
    for (let i = 1; i < n - 1; i++) for (let k = i + 1; k < n; k++) { const nr = [...rt.slice(0, i), ...rt.slice(i, k + 1).reverse(), ...rt.slice(k + 1)]; if (len(nr) + 1e-9 < len(rt)) { rt = nr; melhorou = true; } } }
  const antes = dia.s.map(s => s.id).join(); dia.s = [...rt.map(i => com[i]), ...sem];
  return antes !== dia.s.map(s => s.id).join();
}

/* ---------- o que levar ---------- */
function sugLevar(r, wxs = []) {
  const tem = t => r.levar.some(x => fold(x.t).includes(fold(t)));
  const cats = new Set(r.dias.flatMap((d, i) => stopsOf(r, i).map(s => s.p.cat))), s = [];
  if (wxs.some(w => w.prob >= 40)) s.push('☂️ Guarda-chuva');
  if (wxs.some(w => w.max >= 27)) s.push('🧴 Protetor solar', '💧 Garrafa de água');
  if (wxs.some(w => w.min <= 15)) s.push('🧥 Casaco');
  if (cats.has('nat')) s.push('👟 Tênis confortável', '🦟 Repelente');
  if (cats.has('viag') || r.dias.length > 1) s.push('🪥 Nécessaire', '🔌 Carregador do celular');
  s.push('🔋 Carregador portátil', '🪪 Documento', '💳 Cartão e um pouco de dinheiro', '😎 Óculos de sol');
  return [...new Set(s)].filter(t => !tem(t.replace(/^\S+\s/, ''))).slice(0, 8);
}

/* ---------- Google Agenda (lembrete com hora marcada, no app de agenda do celular) ---------- */
function agendaHref({ titulo, dia, hora = '', durMin = 120, local = '', detalhes = '' }) {
  const d0 = dia.replace(/-/g, ''); let dates;
  if (hora) { const [h, m] = hora.split(':').map(Number), t = dateOf(dia); t.setHours(h, m + durMin); dates = `${d0}T${hora.replace(':', '')}00/${ymd(t).replace(/-/g, '')}T${pad(t.getHours())}${pad(t.getMinutes())}00`; }
  else dates = `${d0}/${addDays(dia, 1).replace(/-/g, '')}`;
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(titulo)}&dates=${dates}&ctz=America%2FSao_Paulo&details=${encodeURIComponent(detalhes)}&location=${encodeURIComponent(local)}`;
}
function roteiroTexto(r) {
  const L = [`${r.emoji} *${r.nome}*`];
  r.dias.forEach((d, i) => { const st = stopsOf(r, i); if (!st.length) return;
    L.push('', `*Dia ${i + 1}${d.d ? `, ${diaLongo(d.d)}` : ''}*${d.t ? `: ${d.t}` : ''}`);
    st.forEach((s, j) => L.push(`${j + 1}. ${s.h ? s.h + ' ' : ''}${s.p.nome}${s.p.endereco ? ` (${s.p.endereco})` : ''}`));
    const u = dayDirUrl(st, r.modo); if (u) L.push(`Rota no Google Maps: ${u}`); });
  return L.join('\n');
}

/* ---------- tela de um roteiro ---------- */
function openRoteiro(id, di = 0, keep = false) {
  const r = roteiros.find(x => x.id === id); if (!r) return;
  di = Math.max(0, Math.min(+di || 0, r.dias.length - 1));
  const same = keep || (sheet.dataset.kind === 'roteiro' && sheet.dataset.rid === id && !sheetBg.hidden);
  const dia = r.dias[di], st = stopsOf(r, di), legs = legsKnown(r, di), cor = lineColor(r.cor);
  const stopRow = (s, j) => {
    const p = s.p, c = CAT[p.cat], g = p.google; let h = '', hc = '';
    if (g?.s === 'CLOSED_PERMANENTLY') { h = 'Fechou de vez, segundo o Google'; hc = 'bad'; }
    else if (g && dia.d && intervals(g).length) { const dow = dateOf(dia.d).getDay(), hd = hoursOfDay(g, dow);
      if (closedAllDay(g, dow)) { h = `Fechado ${SEM[dow] === 'sábado' || SEM[dow] === 'domingo' ? 'no' : 'na'} ${SEM[dow]}`; hc = 'bad'; }
      else if (s.h && !isOpenAt(g, weekMinute(dia.d, s.h))) { h = `Fechado nesse horário${hd ? `. Abre ${hd}` : ''}`; hc = 'warn'; }
      else if (hd) { h = /24 horas/i.test(hd) ? 'Aberto 24 horas' : `Funciona das ${hd.replace(/\s*–\s*/g, ' às ')}`; hc = 'ok'; } }
    return `<div class="est"><span class="bol">${j + 1}</span><div class="estb"><div class="est1"><input type="time" class="hora" data-f="hora" data-k="${s.k}" value="${esc(s.h)}" aria-label="Horário em ${esc(p.nome)}"><button class="estn" data-s="verlugar" data-id="${esc(p.id)}">${c.e} ${esc(p.nome)}</button></div>${h ? `<span class="st ${hc}">${esc(h)}</span>` : ''}</div>
      <div class="estc"><button class="mini" data-s="sobe" data-j="${j}" aria-label="Subir ${esc(p.nome)}"${j ? '' : ' disabled'}>${IC.up}</button><button class="mini" data-s="desce" data-j="${j}" aria-label="Descer ${esc(p.nome)}"${j < st.length - 1 ? '' : ' disabled'}>${IC.down}</button><button class="mini" data-s="tira" data-k="${s.k}" aria-label="Tirar ${esc(p.nome)} do roteiro">×</button></div></div>
      ${j < st.length - 1 ? `<div class="trecho">${legs?.[j] ? `${MODO[r.modo].e} ${fmtDur(legs[j][0])}, ${fmtDist(legs[j][1] / 1000)}` : ''}</div>` : ''}`;
  };
  const tot = legs ? legs.reduce((a, l) => a + l[0], 0) : 0;
  openSheet(`<div class="sh rsh" style="--c:${cor}"><button class="remoji" data-s="emoji" aria-label="Trocar o emoji">${esc(r.emoji)}</button><input id="r_nome" class="rname" data-f="nome" value="${esc(r.nome)}" aria-label="Nome do roteiro" maxlength="60"><button class="x" data-s="close" aria-label="Fechar">×</button></div>
    <div class="cores" role="group" aria-label="Cor do roteiro">${CORES.map(c => `<button class="cor${c === r.cor ? ' on' : ''}" data-s="cor" data-c="${c}" style="--c:${c}" aria-label="Cor ${c}" aria-pressed="${c === r.cor}"></button>`).join('')}</div>
    <div class="days" role="tablist">${r.dias.map((d, i) => `<button class="day${i === di ? ' on' : ''}" data-s="dia" data-i="${i}" role="tab" aria-selected="${i === di}"><b>Dia ${i + 1}</b><small>${d.d ? esc(diaCurto(d.d)) : 'sem data'}</small></button>`).join('')}<button class="day add" data-s="novodia">＋ Dia</button></div>
    <div class="dpanel" style="--c:${cor}">
      <div class="two"><div><label class="lbl" for="r_data">Data</label><input id="r_data" type="date" data-f="data" value="${esc(dia.d)}"></div><div><label class="lbl" for="r_tit">Nome do dia <small>(opcional)</small></label><input id="r_tit" data-f="titulo" value="${esc(dia.t)}" placeholder="Ex.: Centro histórico" maxlength="60"></div></div>
      <div class="rwx" id="rwx">${dia.d ? '' : 'Escolha a data pra ver a previsão do tempo e conferir os horários.'}</div>
      <p class="lbl">Como vocês vão</p>${optsHTML('modo', MODOS.map(m => [m.k, m.e + ' ' + (m.k === 'transporte' ? 'Transporte' : m.n)]), r.modo, { toggle: false })}
      <div class="linha">${st.length ? st.map(stopRow).join('') : '<p class="hint">Nenhuma parada nesse dia ainda.</p>'}</div>
      <div class="row tools"><button class="btn sm" data-s="addstop">＋ Adicionar lugares</button>${st.length > 2 ? '<button class="btn ghost sm" data-s="ordem">Organizar pelo caminho</button>' : ''}${st.length ? `<button class="btn ghost sm" data-s="mapa">${IC.map} Ver no mapa</button>` : ''}</div>
      ${st.length > 1 ? (legs ? `<p class="tot">Deslocamento total: <b>${fmtDur(tot)}</b></p>` : `<button class="btn ghost sm calc" data-s="calc">Calcular o tempo entre as paradas</button>`) : ''}
      ${r.dias.length > 1 ? `<button class="lnk danger tiradia" data-s="tiradia">Tirar o dia ${di + 1}</button>` : ''}
    </div>
    <h3 class="fsec">O que levar</h3>
    <ul class="check">${r.levar.map((x, i) => `<li><label><input type="checkbox" data-f="ok" data-i="${i}"${x.ok ? ' checked' : ''}><span>${esc(x.t)}</span></label><button class="mini" data-s="tiraitem" data-i="${i}" aria-label="Tirar ${esc(x.t)}">×</button></li>`).join('')}</ul>
    <div class="srch"><input id="r_item" placeholder="Adicionar um item" maxlength="60" enterkeyhint="done"><button class="btn sm" data-s="additem">Adicionar</button></div>
    <div class="sugs" id="rsug">${sugLevar(r).map(t => `<button class="chip sm" data-s="sug" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>
    <label class="lbl" for="r_obs">Notas</label><textarea id="r_obs" data-f="obs" placeholder="Ex.: comprar ingresso antes, ponto de encontro…">${esc(r.obs)}</textarea>
    <div class="row"><button class="btn" data-s="share">${IC.share} Compartilhar</button><button class="btn ghost" data-s="agenda">${IC.cal} Pôr na agenda</button></div>
    <div class="row" id="rAct"><button class="btn ghost" data-s="dup">Duplicar</button><button class="btn ghost danger" data-s="del">Apagar roteiro</button></div>`, 'roteiro', false, same);
  sheet.dataset.rid = id;
  const save = (re = true) => { saveRoteiro(r); if (re) openRoteiro(id, di, true); };
  /* previsão do tempo do dia (até 16 dias pra frente) */
  const pos = st.find(s => s.p.lat != null)?.p || aquiPos();
  const datas = r.dias.map(d => d.d).filter(d => d && daysLeft(d) >= 0 && daysLeft(d) <= 15);
  if (datas.length) weatherAt({ lat: pos.lat, lng: pos.lng }).then(w => {
    if (sheet.dataset.rid !== id) return;
    const wd = dia.d ? wxDay(w, dia.d) : null, el = $('#rwx');
    if (el && wd) {
      const hs = st.map(x => x.h).filter(Boolean).sort(), n = daysLeft(dia.d);
      const win = hs.length ? [Math.max(CEU_H0, +hs[0].slice(0, 2)), Math.min(CEU_H1 + 1, Math.max(+hs[0].slice(0, 2) + 1, +hs[hs.length - 1].slice(0, 2) + 2))] : null;
      const ceu = ceuHTML(w, dia.d, win);
      el.innerHTML = `<p><b>${esc(wd.n)}</b>: ${esc(wxDayTxt(wd))}.</p>${ceu ? `${ceu}<p class="ceu-txt">${esc(ceuTexto(w, dia.d, win))}</p>${ceuLegenda()}` : ''}
        ${n >= 0 && n <= 6 ? `<button class="btn ghost sm mgbtn" data-s="mg">${IC.graf} Meteograma do CPTEC</button>` : ''}<p class="src">Previsão e nuvens: Open-Meteo.${win ? ' A faixa colorida marca o horário das paradas.' : ''}</p>`;
    }
    const wxs = datas.map(d => wxDay(w, d)).filter(Boolean), sg = $('#rsug'); if (sg) sg.innerHTML = sugLevar(r, wxs).map(t => `<button class="chip sm" data-s="sug" data-t="${esc(t)}">${esc(t)}</button>`).join('');
  }).catch(() => {});
  else if (dia.d) { const n = daysLeft(dia.d); $('#rwx').textContent = n < 0 ? 'Esse dia já passou.' : 'A previsão do tempo aparece quando faltarem 16 dias ou menos.'; }
  sheet.onchange = e => {
    const t = e.target, f = t.dataset?.f;
    if (t.closest?.('.opts[data-name=modo]')) { r.modo = optVal('modo') || 'carro'; save(); return; }
    if (f === 'nome') { r.nome = t.value.trim() || 'Meu roteiro'; save(false); }
    if (f === 'data') { dia.d = t.value; save(); }
    if (f === 'titulo') { dia.t = t.value.trim(); save(false); }
    if (f === 'hora') { const s = dia.s[+t.dataset.k]; if (s) { s.h = t.value; save(); } }
    if (f === 'ok') { const x = r.levar[+t.dataset.i]; if (x) { x.ok = t.checked; save(false); } }
    if (f === 'obs') { r.obs = t.value; save(false); }
  };
  sheet.onkeydown = e => { if (e.target.id === 'r_item' && e.key === 'Enter') { e.preventDefault(); sheet.querySelector('[data-s=additem]')?.click(); } };
  sheet.onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close') closeSheet();
    if (s === 'dia') openRoteiro(id, +b.dataset.i, true);
    if (s === 'novodia') { const last = r.dias.map(d => d.d).filter(Boolean).sort().pop(); r.dias.push({ d: last ? addDays(last, 1) : '', t: '', s: [] }); saveRoteiro(r); openRoteiro(id, r.dias.length - 1, true); }
    if (s === 'tiradia') { if (dia.s.length && b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = `Tirar o dia ${di + 1} e as ${plural(dia.s.length, 'parada', 'paradas')} dele? Toque de novo pra confirmar`; return; } r.dias.splice(di, 1); saveRoteiro(r); openRoteiro(id, Math.max(0, di - 1), true); }
    if (s === 'emoji') { r.emoji = EMOJIS[(EMOJIS.indexOf(r.emoji) + 1) % EMOJIS.length]; save(); }
    if (s === 'cor') { r.cor = b.dataset.c; save(); }
    if (s === 'sobe' || s === 'desce') { const j = +b.dataset.j, o = s === 'sobe' ? j - 1 : j + 1; if (st[o]) { const a = st[j].k, c = st[o].k; [dia.s[a], dia.s[c]] = [dia.s[c], dia.s[a]]; save(); } }
    if (s === 'tira') { dia.s.splice(+b.dataset.k, 1); save(); }
    if (s === 'addstop') openPicker(r, di);
    if (s === 'ordem') { if (orderShortest(r, di)) { save(); toast('Organizei pelo caminho mais curto. Confira os horários.'); } else toast('As paradas já estão no caminho mais curto.'); }
    if (s === 'mapa') showRoteiroMap(r, di);
    if (s === 'mg') openMeteograma(pos, st.find(x => x.p.lat != null)?.p.cidade);
    if (s === 'calc') { b.disabled = true; b.textContent = 'Calculando…'; dayRoute(r, di).then(() => openRoteiro(id, di, true), err => { b.disabled = false; b.textContent = 'Calcular o tempo entre as paradas'; toast(errMsg(err)); }); }
    if (s === 'additem') { const inp = $('#r_item'), t = inp.value.trim(); if (!t) { inp.focus(); return; } r.levar.push({ t: t.slice(0, 60), ok: false }); save(); setTimeout(() => $('#r_item')?.focus(), 80); }
    if (s === 'sug') { r.levar.push({ t: b.dataset.t, ok: false }); save(); }
    if (s === 'tiraitem') { r.levar.splice(+b.dataset.i, 1); save(); }
    if (s === 'verlugar') openDetail(b.dataset.id, false, () => openRoteiro(id, di));
    if (s === 'share') openShare(r);
    if (s === 'agenda') {
      if (!dia.d) { toast('Escolha a data do dia primeiro.'); $('#r_data').focus(); return; }
      const sts = stopsOf(r, di), hs = sts.map(x => x.h).filter(Boolean).sort(), ini = hs[0] || '', fim = hs[hs.length - 1];
      const dur = ini && fim && fim > ini ? (weekMinute(dia.d, fim) - weekMinute(dia.d, ini)) + 90 : 240;
      window.open(agendaHref({ titulo: `${r.emoji} ${r.nome}${r.dias.length > 1 ? ` (dia ${di + 1})` : ''}`, dia: dia.d, hora: ini, durMin: dur, local: sts[0] ? [sts[0].p.nome, sts[0].p.endereco].filter(Boolean).join(', ') : '',
        detalhes: sts.map((x, j) => `${j + 1}. ${x.h ? x.h + ' ' : ''}${x.p.nome}`).join('\n') + (r.levar.length ? `\n\nLevar: ${r.levar.map(x => x.t).join(', ')}` : '') }), '_blank', 'noopener');
    }
    if (s === 'dup') { const c = normR({ ...plainR(r), id: newId('r'), nome: `${r.nome} (cópia)`, criadoEm: stamp() }); saveRoteiro(c, true); toast('Roteiro duplicado.'); openRoteiro(c.id, 0); }
    if (s === 'del') { $('#rAct').innerHTML = `<p class="lbl">Apagar o roteiro "${esc(r.nome)}"?</p><p class="hint">Os lugares continuam na sua lista.</p><div class="row"><button class="btn ghost" data-s="delno">Cancelar</button><button class="btn" data-s="delok">Apagar</button></div>`; }
    if (s === 'delno') openRoteiro(id, di, true);
    if (s === 'delok') { b.disabled = true; deleteRoteiro(r).then(() => { closeSheet(); toast('Roteiro apagado.'); }, err => { b.disabled = false; toast(errMsg(err)); }); }
  };
}

/* ---------- escolher vários lugares de uma vez ---------- */
function openPicker(r, di) {
  const ja = new Set(r.dias[di].s.map(s => s.id)), order = []; let q = '';
  const ref = stopsOf(r, di).map(s => s.p).filter(p => p.lat != null).pop() || aquiPos();
  openSheet(head(`Adicionar ao dia ${di + 1}`) + `<p class="hint">Marque quantos quiser. Eles entram na ordem em que você marcar.</p>
    <label class="search inl"><span class="sr">Buscar</span>${IC.search}<input id="pk_q" type="search" placeholder="Buscar nos seus lugares" autocomplete="off"></label>
    <div id="pk_list" class="pk"></div>
    <div class="gbox"><p><b>Não está na lista?</b> Busque no Google. O lugar entra na sua lista também.</p><div id="pacHost2"></div><p class="hint" id="pk_g"></p></div>
    <div class="row stickyb"><button class="btn ghost" data-s="back">Voltar</button><button class="btn" data-s="ok" id="pk_ok">Adicionar</button></div>`, 'picker');
  const draw = () => {
    const list = places.filter(p => !q || matchQ(p, fold(q))).sort((a, b) => (a.status === 'fui') - (b.status === 'fui') || (distKm(a, ref) ?? 1e9) - (distKm(b, ref) ?? 1e9));
    $('#pk_list').innerHTML = list.map(p => { const c = CAT[p.cat], d = distKm(p, ref), n = order.indexOf(p.id) + 1;
      return `<label class="pki${ja.has(p.id) ? ' ja' : ''}"><input type="checkbox" data-id="${esc(p.id)}"${n ? ' checked' : ''}${ja.has(p.id) ? ' disabled' : ''}><span class="pke" style="--c:${c.c}">${n || c.e}</span><span class="pkb"><b>${esc(p.nome)}</b><small>${ja.has(p.id) ? 'Já está neste dia' : esc([c.s, p.cidade, d != null ? fmtDist(d) : ''].filter(Boolean).join(', '))}</small></span></label>`; }).join('') || '<p class="hint">Nenhum lugar com esse nome. Busque no Google aqui embaixo.</p>';
    $('#pk_ok').textContent = order.length ? `Adicionar ${plural(order.length, 'lugar', 'lugares')}` : 'Adicionar';
  };
  draw();
  attachAutocomplete($('#pacHost2'), async place => {
    const x = fromGoogle(place), ex = places.find(p => p.placeId && p.placeId === x.placeId);
    if (ex) { if (!order.includes(ex.id) && !ja.has(ex.id)) order.push(ex.id); draw(); return; }
    const np = norm({ ...x, cat: x.cat || 'pass', id: newId(), status: 'quero', criadoEm: stamp(), atualizadoEm: stamp() });
    $('#pk_g').textContent = `Salvando ${np.nome}…`;
    try { await savePlace(np); order.push(np.id); $('#pk_g').textContent = `${np.nome} entrou na sua lista e foi marcado.`; draw(); } catch (err) { $('#pk_g').textContent = errMsg(err); }
  }, () => { $('#pk_g').textContent = 'A busca do Google não está disponível agora. Cadastre o lugar pelo botão + e depois adicione aqui.'; });
  sheet.oninput = e => { if (e.target.id === 'pk_q') { q = e.target.value; draw(); } };
  sheet.onchange = e => { const id = e.target.dataset?.id; if (!id) return; if (e.target.checked) { if (!order.includes(id)) order.push(id); } else order.splice(order.indexOf(id), 1); draw(); };
  sheet.onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close' || s === 'back') openRoteiro(r.id, di);
    if (s === 'ok') { if (!order.length) { toast('Marque pelo menos um lugar.'); return; } const cur = roteiros.find(x => x.id === r.id) || r; cur.dias[di].s.push(...order.map(id => ({ id, h: '', n: '' }))); saveRoteiro(cur); toast(`${plural(order.length, 'lugar entrou', 'lugares entraram')} no dia ${di + 1}.`); openRoteiro(r.id, di); }
  };
}

/* ---------- pôr um lugar num roteiro (a partir do detalhe) ---------- */
function openAddToRoteiro(p) {
  needAuth(() => {
    const list = [...roteiros].filter(r => quandoR(r) !== 'Já passou').sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm));
    openSheet(head('Pôr num roteiro') + `<p class="hint">Em qual roteiro entra "${esc(p.nome)}"?</p>
      <div class="rlist">${list.map(r => `<button class="rpick" data-s="r" data-id="${esc(r.id)}" style="--c:${lineColor(r.cor)}"><span class="rpe">${esc(r.emoji)}</span><span><b>${esc(r.nome)}</b><small>${esc(datasR(r))}, ${plural(nStops(r), 'parada', 'paradas')}</small></span></button>`).join('')}</div>
      <div id="rdias"></div>
      <div class="row"><button class="btn${list.length ? ' ghost' : ''}" data-s="novo">＋ Novo roteiro com este lugar</button></div>`, 'addrot');
    const addTo = (r, i) => { if (!r) return; if (r.dias[i].s.some(s => s.id === p.id)) { toast('Esse lugar já está nesse dia.'); return openRoteiro(r.id, i); } r.dias[i].s.push({ id: p.id, h: '', n: '' }); saveRoteiro(r); toast(`Entrou no roteiro "${r.nome}".`); openRoteiro(r.id, i); };
    sheet.onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
      if (s === 'close') closeSheet();
      if (s === 'novo') novoRoteiro(p);
      if (s === 'r') { const r = roteiros.find(x => x.id === b.dataset.id); if (!r) return; if (r.dias.length === 1) return addTo(r, 0);
        $('#rdias').innerHTML = `<p class="lbl">Em qual dia?</p><div class="dchips">${r.dias.map((d, i) => `<button class="chip" data-s="dia" data-id="${esc(r.id)}" data-i="${i}">Dia ${i + 1}${d.d ? ', ' + esc(diaCurto(d.d)) : ''}</button>`).join('')}</div>`; }
      if (s === 'dia') addTo(roteiros.find(x => x.id === b.dataset.id), +b.dataset.i);
    };
  });
}

/* ---------- Shows: ingressos comprados. Os que vão acontecer ficam "acesos"; os que já foram ficam "apagados" ---------- */
const MESC = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
function showQuando(x) {
  if (!x.data) return { big: 'Sem data', small: '' };
  const f = showFim(x), a = dateOf(x.data), b = dateOf(f);
  if (f === x.data) return { big: `${a.getDate()} de ${MESES[a.getMonth()]}`, small: `${cap(SEM[a.getDay()])}, ${a.getFullYear()}${x.hora ? `, às ${x.hora}` : ''}` };
  const nd = Math.round((b - a) / 864e5) + 1, e = nd === 2 ? ' e ' : ' a ';
  return { big: a.getMonth() === b.getMonth() ? `${a.getDate()}${e}${b.getDate()} de ${MESES[b.getMonth()]}` : `${a.getDate()} de ${MESC[a.getMonth()]}. a ${b.getDate()} de ${MESC[b.getMonth()]}.`,
    small: `${cap(SEM[a.getDay()])}${e}${SEM[b.getDay()]}, ${b.getFullYear()}${x.hora ? `, às ${x.hora}` : ''}` };
}
function showFalta(x) {
  const n = daysLeft(x.data); if (n == null) return '';
  if (n > 1) return `Faltam ${n} dias`; if (n === 1) return 'É amanhã!'; if (n === 0) return 'É hoje!';
  return daysLeft(showFim(x)) >= 0 ? 'Rolando agora' : '';
}
const showOnde = x => [x.local, x.cidade && !fold(x.local).includes(fold(x.cidade)) ? x.cidade : ''].filter(Boolean).join(', ');
const showLugar = x => ({ id: x.id, nome: x.local || x.nome, cat: 'show', lat: x.lat, lng: x.lng, placeId: x.placeId, endereco: x.endereco, cidade: x.cidade, fotos: [], google: null });
const temRota = x => x.lat != null || !!x.placeId;
function showImg(x) {
  if (!x.foto) return '<span class="noph" aria-hidden="true">🎤</span>';
  const done = coverDone.get(x.foto);
  return `<img class="cv${done ? ' ok' : ''}"${done ? ` src="${esc(done)}"` : ''}${done ? '' : ` data-capa="${esc(x.foto)}"`} alt="" style="${fotoStyle(x, x.foto)}" decoding="async">`;
}
function ticketHTML(x) {
  const q = showQuando(x), falta = showFalta(x);
  return `<article class="ing">
    <button class="ing-top" data-act="show" data-id="${esc(x.id)}" aria-label="Ver o show ${esc(x.nome)}">${showImg(x)}<span class="ing-grad"></span>${falta ? `<span class="ing-falta">${esc(falta)}</span>` : ''}
      <span class="ing-tt"><b>${esc(x.nome)}</b>${showOnde(x) ? `<span>${esc(showOnde(x))}</span>` : ''}</span></button>
    <div class="ing-perf" aria-hidden="true"><i></i></div>
    <div class="ing-info"><div><small>Quando</small><b>${esc(q.big)}</b>${q.small ? `<span>${esc(q.small)}</span>` : ''}</div>
      <div><small>${x.comoVou ? 'Como vou' : x.setor ? 'Ingresso' : 'Onde'}</small><b>${esc(x.comoVou || x.setor || x.local || 'A definir')}</b>${x.comoVou && x.setor ? `<span>${esc(x.setor)}</span>` : ''}</div>
      ${x.ingresso ? `<a class="btn sm dark" href="${esc(x.ingresso)}" target="_blank" rel="noopener">${IC.ticket} Abrir ingresso</a>` : ''}${temRota(x) ? `<button class="btn ghost sm" data-act="showgo" data-id="${esc(x.id)}">${IC.route} Como chegar</button>` : ''}</div></article>`;
}
function pastHTML(x) {
  const a = dateOf(x.data);
  return `<button class="ingp" data-act="show" data-id="${esc(x.id)}"><span class="ingp-d"><b>${a.getDate()}</b><small>${MESC[a.getMonth()]} ${String(a.getFullYear()).slice(2)}</small></span>
    <span class="ingp-b"><b>${esc(x.nome)}</b>${showOnde(x) ? `<span>${esc(showOnde(x))}</span>` : ''}<span class="ingp-n">${x.nota ? `<span aria-label="Nota ${x.nota} de 5">${'★'.repeat(x.nota)}${'☆'.repeat(5 - x.nota)}</span>` : 'Toque pra dar nota'}</span></span></button>`;
}
function renderShows() {
  const el = $('#showList'); if (!el) return;
  const prox = shows.filter(x => !showPassou(x)).sort((a, b) => (a.data || '9999').localeCompare(b.data || '9999') || a.hora.localeCompare(b.hora));
  const foi = shows.filter(showPassou).sort((a, b) => b.data.localeCompare(a.data));
  el.innerHTML = !shows.length ? `<div class="empty"><span class="empty-e">🎟️</span><b>Nenhum show ainda</b><span>Guarde aqui os ingressos que você comprou. Depois que o show passa, ele fica guardado como lembrança.</span><button class="btn" data-act="newshow">＋ Pôr um show</button></div>` :
    `${prox.length ? `<h3 class="shh">Próximos</h3><div class="ings">${prox.map(ticketHTML).join('')}</div>` : '<p class="hint shh">Nenhum show pela frente. Comprou ingresso? Toque em "＋ Show".</p>'}
    ${foi.length ? `<h3 class="shh">Já fui</h3><div class="ingps">${foi.map(pastHTML).join('')}</div>` : ''}`;
  hydrateCapas(el); if (tab === 'shows') statsLine();
}

/* ---------- detalhe do show ---------- */
function openShowDetail(id) {
  const x = shows.find(y => y.id === id); if (!x) return;
  const q = showQuando(x), passou = showPassou(x), falta = showFalta(x), n = daysLeft(x.data);
  const onde = [x.local, x.endereco && !fold(x.endereco).includes(fold(x.local)) ? x.endereco : '', x.cidade && !fold(x.endereco).includes(fold(x.cidade)) && !fold(x.local).includes(fold(x.cidade)) ? x.cidade : ''].filter(Boolean).join(', ');
  const blk = (t, v, pre) => v ? `<div class="blk"><h3>${t}</h3><p${pre ? ' class="pre"' : ''}>${esc(v)}</p></div>` : '';
  const quem = listNames(x.quem, QUEM).map(y => `${y.e} ${y.n}`).join(', ');
  const agenda = !passou && x.data ? `<a class="btn ghost sm" href="${esc(agendaHref({ titulo: x.nome, dia: x.data, hora: x.hora, durMin: 240, local: onde, detalhes: [x.setor && 'Ingresso: ' + x.setor, x.comoVou && 'Como vou: ' + x.comoVou, x.ingresso].filter(Boolean).join('\n') }))}" target="_blank" rel="noopener">${IC.cal} Pôr na agenda</a>` : '';
  openSheet(`<div class="sh"><span class="catb" style="--c:#8447F5">🎤 Show</span><button class="x" data-s="close" aria-label="Fechar">×</button></div>
    <div class="sdtop${passou ? ' off' : ''}">${showImg(x)}${falta ? `<span class="ing-falta">${esc(falta)}</span>` : ''}</div>
    <h2 class="dn">${esc(x.nome)}</h2>${onde ? `<p class="dloc">${esc(onde)}</p>` : ''}
    ${x.ingresso || temRota(x) ? `<div class="acts3">${x.ingresso ? `<a class="btn" href="${esc(x.ingresso)}" target="_blank" rel="noopener">${IC.ticket} Abrir ingresso</a>` : ''}${temRota(x) ? `<button class="btn ghost" data-s="go">${IC.route} Como chegar</button>` : ''}</div>` : ''}
    <div class="blk"><h3>Quando</h3><p>${esc(q.big)}${q.small ? `, ${esc(q.small.charAt(0).toLowerCase() + q.small.slice(1))}` : ''}</p>${agenda}</div>
    ${blk('Setor ou ingresso', x.setor)}${blk('Como vou', x.comoVou)}${blk('Com quem', quem)}${blk('Observações', x.obs, true)}
    ${passou ? `<div class="blk"><h3>Que nota você dá?</h3><div class="stars${x.nota ? '' : ''}" id="sStars">${[1, 2, 3, 4, 5].map(k => `<button type="button" data-s="nota" data-n="${k}" class="${x.nota >= k ? 'on' : ''}" aria-label="${k} estrela${k > 1 ? 's' : ''}" aria-pressed="${x.nota === k}">★</button>`).join('')}</div></div>` : ''}
    ${!passou && x.lat != null && n != null && n <= 14 ? `<div class="links"><button class="btn ghost sm" data-s="tempo">${IC.nuvem} Previsão do tempo lá</button></div>` : ''}
    <div id="sdAct"><div class="row"><button type="button" class="btn ghost" data-s="edit">Editar</button><button type="button" class="btn ghost danger" data-s="del">Apagar</button></div></div>`, 'showdetail');
  hydrateCapas(sheet);
  sheet.onclick = async e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close') closeSheet();
    if (s === 'go') goRoute(showLugar(x));
    if (s === 'tempo') openTempo({ lat: x.lat, lng: x.lng }, { nome: x.local || x.nome, cidade: x.cidade, back: () => openShowDetail(x.id) });
    if (s === 'edit') needAuth(() => openShowForm(x));
    if (s === 'nota') needAuth(async () => { const k = +b.dataset.n; try { await saveShow(normS({ ...plainS(x), nota: x.nota === k ? null : k, atualizadoEm: stamp() })); openShowDetail(x.id); toast(x.nota === k ? 'Nota tirada.' : 'Nota salva.'); } catch (err) { toast(errMsg(err)); } });
    if (s === 'del') needAuth(() => { $('#sdAct').innerHTML = `<p class="lbl">Apagar "${esc(x.nome)}" de vez?</p>${x.foto ? '<p class="hint">A foto também sai do seu Google Drive.</p>' : ''}<div class="row"><button type="button" class="btn ghost" data-s="back">Cancelar</button><button type="button" class="btn" data-s="delok">Apagar</button></div>`; });
    if (s === 'back') openShowDetail(x.id);
    if (s === 'delok') { b.disabled = true; try { await deleteShow(x); closeSheet(); toast('Show apagado.'); } catch (err) { b.disabled = false; toast(errMsg(err)); } }
  };
}

/* ---------- novo show / editar ---------- */
function openShowForm(x0) {
  const ed = !!x0, v = x0 || normS({}), multi = !!(v.fim && v.fim !== v.data);
  let foto = v.foto, aj = { ...v.ajuste }, added = [], removed = [], saved = false;
  let loc = v.lat != null ? { lat: v.lat, lng: v.lng } : null, placeId = v.placeId, endereco = v.endereco;
  openSheet(head(ed ? 'Editar show' : 'Novo show') +
    `<label class="lbl" for="s_nome">Show *</label><input id="s_nome" value="${esc(ed ? v.nome : '')}" placeholder="Ex.: Tomorrowland Brasil" autocomplete="off"><p class="err" id="e_snome"></p>
    <div class="two"><div><label class="lbl" for="s_data">Data *</label><input id="s_data" type="date" value="${esc(v.data)}"></div><div><label class="lbl" for="s_hora">Horário</label><input id="s_hora" type="time" value="${esc(v.hora)}"></div></div><p class="err" id="e_sdata"></p>
    <div class="swrow"><div><b id="swMd">Mais de um dia?</b><span>Pra festival ou temporada com vários dias.</span></div><button type="button" class="sw" role="switch" aria-checked="${multi}" aria-labelledby="swMd" data-s="multi"><i></i></button></div>
    <div id="sFimBox"${multi ? '' : ' hidden'}><label class="lbl" for="s_fim">Último dia</label><input id="s_fim" type="date" value="${esc(multi ? v.fim : '')}"></div>
    <div class="gbox"><p><b>Onde vai ser:</b> busque o lugar do show no Google.</p><div id="pacHost"></div><p class="found" id="sFound"${loc ? '' : ' hidden'}>${loc ? 'Local marcado no mapa.' : ''}</p></div>
    <div class="two"><div><label class="lbl" for="s_local">Local</label><input id="s_local" value="${esc(v.local)}" placeholder="Ex.: Parque Maeda"></div><div><label class="lbl" for="s_cid">Cidade</label><input id="s_cid" value="${esc(v.cidade)}" placeholder="Ex.: Itu"></div></div>
    <h3 class="fsec">Ingresso</h3>
    <label class="lbl" for="s_ing">Link do ingresso <small>(no app ou no site da bilheteria)</small></label><input id="s_ing" value="${esc(v.ingresso)}" inputmode="url" placeholder="https://…" autocomplete="off">
    <label class="lbl" for="s_setor">Setor ou tipo de ingresso</label><input id="s_setor" value="${esc(v.setor)}" placeholder="Ex.: Pista premium, 2 dias">
    <label class="lbl" for="s_como">Como vou</label><input id="s_como" value="${esc(v.comoVou)}" placeholder="Ex.: Shuttle oficial saindo de Barueri">
    <p class="lbl">Com quem</p>${optsHTML('quem', QUEM.map(q => [q.k, q.e + ' ' + q.n]), v.quem, { multi: true })}
    <h3 class="fsec">Foto</h3><p class="hint">Aparece no ingresso. Toque nela pra ajustar o enquadramento.</p><div class="thumbs" id="sThumb"></div><p class="hint" id="sFotoSt" aria-live="polite"></p>
    <label class="lbl" for="s_obs">Observações</label><textarea id="s_obs" placeholder="Ex.: levar capa de chuva, portão 3, ponto de encontro">${esc(v.obs)}</textarea>
    <div class="row stickyb"><button type="button" class="btn ghost" data-s="close">Cancelar</button><button type="button" class="btn" data-s="save">${ed ? 'Salvar alterações' : 'Salvar show'}</button></div>`, 'showform', true);
  const g = id => $('#' + id, sheet).value.trim(), canPhoto = MODE === 'google';
  const thumb = () => { $('#sThumb').innerHTML = foto ? `<div class="tb capa" data-f="${esc(foto)}"><button type="button" class="tbimg" data-s="ajf" aria-label="Ajustar a foto"><img data-ph="${esc(foto)}" alt="" style="${fotoStyle({ ajuste: aj }, foto)}"></button><button type="button" class="rm" data-s="rmf" aria-label="Tirar a foto">×</button></div>` :
    canPhoto ? '<label class="tb add2" aria-label="Pôr uma foto">+<input type="file" id="sFotoIn" accept="image/*"></label>' : '<p class="hint">As fotos funcionam depois de configurar a conta Google (LEIA-ME).</p>'; hydrate($('#sThumb')); };
  thumb();
  const tirar = () => { if (!foto) return; if (added.includes(foto)) { added = added.filter(y => y !== foto); deletePhoto(foto); } else removed.push(foto); delete aj[foto]; foto = ''; thumb(); };
  attachAutocomplete($('#pacHost', sheet), place => {
    const y = fromGoogle(place); $('#s_local').value = y.nome || g('s_local'); $('#s_cid').value = y.cidade || g('s_cid'); endereco = y.endereco;
    if (y.lat != null) loc = { lat: y.lat, lng: y.lng }; placeId = y.placeId; const el = $('#sFound'); el.hidden = false; el.textContent = 'Achei no Google. O "Como chegar" vai até lá.';
  }, () => { const el = $('#sFound'); el.hidden = false; el.textContent = 'A busca do Google não está disponível agora. Escreva o local e a cidade abaixo.'; });
  async function addFoto(file) {
    const st = $('#sFotoSt'); st.textContent = 'Enviando a foto pro seu Google Drive…';
    try { const id = await uploadPhoto(await shrink(file), g('s_nome') || 'show'); tirar(); foto = id; added.push(id); st.textContent = ''; thumb(); }
    catch (err) { console.error(err); st.textContent = 'Não consegui enviar a foto. ' + errMsg(err); }
  }
  onClose = () => { if (!saved) for (const f of added) deletePhoto(f); };
  sheet.onchange = e => { if (e.target.id === 'sFotoIn' && e.target.files[0]) addFoto(e.target.files[0]); };
  sheet.onpaste = e => { if (!canPhoto) return; const f = [...(e.clipboardData?.files || [])].find(y => /^image\//.test(y.type)); if (f) { e.preventDefault(); addFoto(f); } };
  sheet.oninput = e => { if (e.target.id === 's_local' && !placeId) endereco = ''; };
  sheet.onclick = async e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close') closeSheet();
    if (s === 'multi') { const on = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', on); $('#sFimBox').hidden = !on; if (on) $('#s_fim').focus(); }
    if (s === 'rmf') tirar();
    if (s === 'ajf' && foto) { const r = await ajustarFoto(foto, aj[foto], true, 1); if (!r) return; if (r.tirar) { tirar(); return; } if (r.a[0] === 50 && r.a[1] === 50 && r.a[2] === 1) delete aj[foto]; else aj[foto] = r.a; thumb(); }
    if (s === 'save') {
      const nome = g('s_nome'), data = g('s_data'), md = sheet.querySelector('[data-s=multi]').getAttribute('aria-checked') === 'true', fim = md ? g('s_fim') : '';
      $('#e_snome').textContent = nome ? '' : 'Dê um nome ao show.';
      $('#e_sdata').textContent = !data ? 'Ponha a data do show.' : fim && fim < data ? 'O último dia tem que ser depois do primeiro.' : '';
      if (!nome) { $('#s_nome').focus(); return; } if (!data || (fim && fim < data)) { $(data ? '#s_fim' : '#s_data').focus(); return; }
      b.disabled = true; b.textContent = 'Salvando…';
      const nx = normS({ ...plainS(v), id: ed ? v.id : newId('s'), nome, data, fim: fim && fim !== data ? fim : '', hora: g('s_hora'), local: g('s_local'), endereco, cidade: g('s_cid'),
        lat: loc?.lat ?? null, lng: loc?.lng ?? null, placeId, ingresso: fixUrl(g('s_ing')), setor: g('s_setor'), comoVou: g('s_como'), quem: optVals('quem'), obs: $('#s_obs').value.trim(),
        foto, ajuste: foto && aj[foto] ? { [foto]: aj[foto] } : {}, criadoEm: ed ? v.criadoEm : stamp(), atualizadoEm: stamp() });
      try { await saveShow(nx); saved = true; for (const f of removed) deletePhoto(f); toast(ed ? 'Alterações salvas.' : 'Show salvo!'); if (tab !== 'shows') setTab('shows'); openShowDetail(nx.id); }
      catch (err) { console.error(err); b.disabled = false; b.textContent = ed ? 'Salvar alterações' : 'Salvar show'; toast(errMsg(err)); }
    }
  };
}

/* ---------- compartilhar: card do lugar (1080 × 1350) e story do roteiro (1080 × 1920) ---------- */
const lum = hex => { const n = parseInt(str(hex).slice(1), 16), f = c => (c /= 255) <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; return .2126 * f(n >> 16) + .7152 * f(n >> 8 & 255) + .0722 * f(n & 255); };
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function wrapText(g, text, maxW, maxLines) {
  const lines = []; let cur = '';
  for (const w of str(text).split(/\s+/)) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; } }
  if (cur) lines.push(cur);
  if (lines.length <= maxLines) return lines.map(l => fitText(g, l, maxW));
  const keep = lines.slice(0, maxLines); keep[maxLines - 1] = fitText(g, keep[maxLines - 1] + ' ' + lines[maxLines], maxW); return keep;
}
function fitText(g, text, maxW) { if (g.measureText(text).width <= maxW) return text; let t = text; while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1); return t.trimEnd() + '…'; }
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const FIG = w => `${w} Figtree, ${EMOJI_FONT}`, UNB = w => `${w} Unbounded, Figtree, ${EMOJI_FONT}`;
const loadImg = url => new Promise(res => { if (!url) return res(null); const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
const capaImg = async f => f ? loadImg(await coverURL(f)) : null;
/* a foto no quadro, com o mesmo enquadramento (foco e zoom) que ela tem no app */
function drawCover(g, img, x, y, w, h, a = [50, 50, 1]) {
  const [fx, fy, z] = a, iw = img.naturalWidth, ih = img.naturalHeight, s = Math.max(w / iw, h / ih) * z, sw = w / s, sh = h / s;
  g.drawImage(img, (iw - sw) * fx / 100, (ih - sh) * fy / 100, sw, sh, x, y, w, h);
}
function pill(g, text, x, y, o) {
  g.font = o.font; const w = g.measureText(text).width + 2 * o.pad, x0 = o.right ? x - w : x;
  rrect(g, x0, y, w, o.h, o.h / 2); g.fillStyle = o.bg; g.fill();
  g.fillStyle = o.fg; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(text, x0 + o.pad, y + o.h / 2 + 2); return w;
}
function rgb2hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1)), h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
/* fundo com a cor que mais aparece na foto, escurecida pra o texto branco ficar legível */
function paletaDe(img, cor) {
  let r = 0, gg = 0, b = 0;
  if (img) {
    const c = document.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 24, 24);
    const d = x.getImageData(0, 0, 24, 24).data; let ws = 0;
    for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]), w = .15 + (mx ? (mx - mn) / mx : 0); r += d[i] * w; gg += d[i + 1] * w; b += d[i + 2] * w; ws += w; }
    r /= ws; gg /= ws; b /= ws;
  } else { const n = parseInt(cor.slice(1), 16); r = n >> 16; gg = n >> 8 & 255; b = n & 255; }
  const [h, s] = rgb2hsl(r, gg, b);
  if (s < .12) return { bg: '#1B1B3A', sub: '#C9CBE0' };
  const S = Math.round(Math.min(.72, Math.max(.32, s)) * 100), H = Math.round(h);
  return { bg: `hsl(${H} ${S}% 20%)`, sub: `hsl(${H} 45% 86%)` };
}
/* "Hoje das 19:00 às 01:00", a partir do horário do Google; pra eventos, até quando vai */
function hojeLinha(p) {
  const n = daysLeft(p.ate);
  if (n != null && n >= 0) return daysLeft(p.inicio) > 0 ? `De ${fmtDM(p.inicio)} a ${fmtDM(p.ate)}` : n === 0 ? 'Hoje é o último dia' : `Até ${diaCurto(p.ate)}`;
  const w = p.google?.w; if (!w?.length) return '';
  const t = str(w[(new Date().getDay() + 6) % 7]).replace(/^[^:]+:\s*/, '').trim();
  if (!t) return ''; if (/fechado/i.test(t)) return 'Hoje fechado'; if (/24\s*horas/i.test(t)) return 'Hoje aberto 24 horas';
  return 'Hoje das ' + t.replace(/\s*[–—-]\s*/g, ' às ').replace(/,\s*/g, ' e das ');
}
async function makeCardLugar(p) {
  const W = 1080, H = 1350, P = 45, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  try { await Promise.all(['700 68px Unbounded', '800 35px Figtree', '600 38px Figtree', '500 40px Figtree'].map(f => document.fonts.load(f))); } catch {}
  const c = CAT[p.cat], img = await capaImg(p.fotos[0]), pal = paletaDe(img, c.c), pw = W - 2 * P, ph = 610;
  g.fillStyle = pal.bg; g.fillRect(0, 0, W, H);
  g.save(); rrect(g, P, P, pw, ph, 64); g.clip();
  if (img) drawCover(g, img, P, P, pw, ph, fotoAjuste(p, p.fotos[0]));
  else { g.fillStyle = c.c; g.fillRect(P, P, pw, ph); g.font = `260px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(c.e, W / 2, P + ph / 2 + 10); }
  g.restore();
  pill(g, `${c.e} ${c.s}`, P + 30, P + 30, { bg: '#FFFFFF', fg: '#1B1B3A', font: FIG('800 35px'), h: 86, pad: 34 });
  if (p.google?.r) pill(g, `★ ${String(p.google.r).replace('.', ',')} no Google`, P + pw - 30, P + ph - 110, { bg: 'rgba(14,7,32,.72)', fg: '#FFFFFF', font: FIG('800 35px'), h: 80, pad: 30, right: true });
  let y = P + ph + 44; const tx = P + 6, tw = pw - 12, foot = H - 175;
  g.textAlign = 'left'; g.textBaseline = 'top'; g.fillStyle = '#FFFFFF'; g.font = UNB('700 68px');
  for (const l of wrapText(g, p.nome, tw, 2)) { g.fillText(l, tx, y); y += 78; }
  const onde = ondeCurto(p);
  if (onde) { g.fillStyle = pal.sub; g.font = FIG('600 38px'); g.fillText(fitText(g, onde, tw), tx, y + 6); y += 56; }
  if (p.oferece) { g.fillStyle = '#FFFFFF'; g.font = FIG('500 40px'); y += 18; const n = Math.max(0, Math.min(4, Math.floor((foot - y) / 56))); for (const l of wrapText(g, p.oferece, tw, n || 1).slice(0, n)) { g.fillText(l, tx, y); y += 56; } }
  const linha = hojeLinha(p);
  if (linha) { g.fillStyle = pal.sub; g.font = FIG('700 33px'); g.textBaseline = 'alphabetic'; g.fillText(fitText(g, linha, tw - 300), tx, H - 140); }
  g.textBaseline = 'alphabetic'; g.fillStyle = '#FFC21A'; g.font = UNB('700 76px'); g.fillText('Bora?', tx, H - 48);
  drawLetreiro(g, W - P - 6, H - 56 - 40, 41, { ink: pal.sub, i: '#FFC21A', v: '#FFFFFF', right: true });
  return cv;
}

/* story do roteiro: as paradas como estações, com a foto de cada lugar */
function legTxt(r, l) { const t = fmtDur(l[0]); return r.modo === 'pe' ? `${t} a pé` : r.modo === 'transporte' ? `${t} de transporte` : `${t} de carro`; }
async function makeStoryRoteiro(r) {
  const W = 1080, H = 1920, X = 64, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  try { await Promise.all(['700 92px Unbounded', '800 37px Figtree', '700 43px Figtree', '600 37px Figtree'].map(f => document.fonts.load(f))); } catch {}
  const bg = r.cor, dark = lum(bg) < .35, ink = dark ? '#FFFFFF' : '#1B1B3A', sub = dark ? 'rgba(255,255,255,.8)' : 'rgba(27,27,58,.74)', chipBg = dark ? '#FFFFFF' : '#1B1B3A', chipFg = dark ? '#1B1B3A' : '#FFFFFF';
  const dias = r.dias.map((d, i) => ({ d, i, st: stopsOf(r, i) })).filter(x => x.st.length), total = dias.reduce((a, x) => a + x.st.length, 0);
  const fotos = new Map(); await Promise.all(dias.flatMap(x => x.st).map(async s => { if (s.p.fotos[0] && !fotos.has(s.p.id)) fotos.set(s.p.id, await capaImg(s.p.fotos[0])); }));
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  /* cabeçalho */
  let y = 69;
  g.beginPath(); g.arc(X + 69, y + 69, 69, 0, Math.PI * 2); g.fillStyle = '#FFFFFF'; g.fill();
  g.font = `72px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#1B1B3A'; g.fillText(r.emoji, X + 69, y + 74);
  g.textAlign = 'left'; g.fillStyle = sub; g.font = FIG('800 37px'); g.fillText(fitText(g, `Roteiro de ${plural(Math.max(1, dias.length), 'dia', 'dias')}, ${plural(total, 'parada', 'paradas')}`, W - X * 2 - 170), X + 170, y + 71);
  y += 138 + 36; g.textBaseline = 'top'; g.fillStyle = ink; g.font = UNB('700 92px');
  for (const l of wrapText(g, r.nome, W - 2 * X, 2)) { g.fillText(l, X, y); y += 98; }
  const ds = r.dias.map(d => d.d).filter(Boolean).sort(), quando = !ds.length ? '' : ds[0] === ds[ds.length - 1] ? cap(diaLongo(ds[0])) : `De ${diaCurto(ds[0])} a ${diaCurto(ds[ds.length - 1])}`;
  if (quando) { g.font = FIG('700 43px'); g.fillText(fitText(g, quando, W - 2 * X), X, y + 12); y += 70; }
  /* tempo do dia (quando a previsão já alcança a data) */
  const d0 = dias[0], p0 = d0?.st.find(s => s.p.lat != null)?.p;
  if (d0?.d.d && p0) {
    try {
      const w = await Promise.race([weatherAt({ lat: p0.lat, lng: p0.lng }), new Promise(res => setTimeout(() => res(null), 2500))]), wd = w && wxDay(w, d0.d.d);
      if (wd) { const ceu = ceuMedia(w.hourly || {}, d0.d.d, 12, 18), t = `${wd.e} ${wd.max}°, ${wd.prob >= 40 ? `${wd.prob}% de chance de chuva` : ceu ? ceu.n.toLowerCase() + ' à tarde' : wd.n.toLowerCase()}`;
        pill(g, t, X, y + 14, { bg: chipBg, fg: chipFg, font: FIG('700 37px'), h: 90, pad: 36 }); y += 120; }
    } catch {}
  }
  /* paradas */
  const items = [];
  for (const x of dias) {
    if (dias.length > 1) items.push({ k: 'dia', t: `Dia ${x.i + 1}${x.d.d ? `, ${diaCurto(x.d.d)}` : ''}${x.d.t ? `: ${x.d.t}` : ''}` });
    const legs = legsKnown(r, x.i);
    x.st.forEach((s, j) => { items.push({ k: 'st', s, n: j + 1 }); if (j < x.st.length - 1) items.push({ k: 'leg', t: legs?.[j] ? legTxt(r, legs[j]) : '' }); });
  }
  const top = y + 40, bottom = H - 200, base = { dia: 86, st: 210, leg: 104 }, need = items.reduce((a, it) => a + base[it.k], 0);
  let k = Math.min(1.1, (bottom - top) / need), cut = items;
  if (k < .6) { k = .6; let h = 0; const keep = []; for (const it of items) { if (h + base[it.k] * k > bottom - top - 70) break; keep.push(it); h += base[it.k] * k; } while (keep.length && keep[keep.length - 1].k !== 'st') keep.pop(); cut = keep; }
  const R = 100 * k, cx = X + R + 6; y = top;
  for (const it of cut) {
    const h = base[it.k] * k;
    if (it.k === 'dia') { g.fillStyle = ink; g.font = UNB(`700 ${Math.round(40 * k + 4)}px`); g.textBaseline = 'middle'; g.fillText(fitText(g, it.t, W - 2 * X), X, y + h / 2); }
    if (it.k === 'leg') { g.fillStyle = ink; rrect(g, cx - 8 * k, y - 4, 16 * k, h + 8, 8 * k); g.fill(); if (it.t) { g.font = FIG(`700 ${Math.round(37 * Math.max(k, .75))}px`); g.textBaseline = 'middle'; g.fillText(fitText(g, it.t, W - cx - R - X), cx + R + 30, y + h / 2); } }
    if (it.k === 'st') {
      const p = it.s.p, img = fotos.get(p.id), c = CAT[p.cat], cy = y + h / 2;
      g.save(); g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.closePath(); g.clip();
      if (img) drawCover(g, img, cx - R, cy - R, 2 * R, 2 * R, fotoAjuste(p, p.fotos[0])); else { g.fillStyle = c.c; g.fillRect(cx - R, cy - R, 2 * R, 2 * R); g.font = `${Math.round(R)}px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(c.e, cx, cy + 4); g.textAlign = 'left'; }
      g.restore();
      g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.lineWidth = 11 * k; g.strokeStyle = '#FFFFFF'; g.stroke();
      const bx = cx + R * .72, by = cy + R * .72, br = 37 * k;
      g.beginPath(); g.arc(bx, by, br, 0, Math.PI * 2); g.fillStyle = chipBg; g.fill(); g.lineWidth = 5 * k; g.strokeStyle = bg; g.stroke();
      g.fillStyle = chipFg; g.font = UNB(`700 ${Math.round(36 * k)}px`); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(it.n), bx, by + 2); g.textAlign = 'left';
      const tx = cx + R + 30, tw = W - X - tx, lines = [], fN = UNB(`700 ${Math.round(46 * k + 4)}px`);
      if (it.s.h) lines.push([UNB(`700 ${Math.round(37 * k + 3)}px`), sub, it.s.h]);
      g.font = fN; for (const l of wrapText(g, p.nome, tw, it.s.h ? 1 + (k >= .85) : 2)) lines.push([fN, ink, l]);
      const onde = ondeCurto(p); if (onde) lines.push([FIG(`600 ${Math.round(37 * k + 3)}px`), sub, onde]);
      const lh = lines.map(l => parseInt(l[0].match(/(\d+)px/)[1], 10) * 1.28), th = lh.reduce((a, b) => a + b, 0); let ty = cy - th / 2;
      g.textBaseline = 'top'; lines.forEach((l, i) => { g.font = l[0]; g.fillStyle = l[1]; g.fillText(fitText(g, l[2], tw), tx, ty); ty += lh[i]; });
    }
    y += h;
  }
  const resto = items.filter(it => it.k === 'st').length - cut.filter(it => it.k === 'st').length;
  if (resto > 0) { g.fillStyle = sub; g.font = FIG('700 38px'); g.textBaseline = 'top'; g.fillText(`e mais ${plural(resto, 'parada', 'paradas')}`, X, y + 14); }
  g.textBaseline = 'alphabetic'; g.fillStyle = ink; g.font = UNB('700 107px'); g.textAlign = 'left'; g.fillText('Bora?', X, H - 62);
  drawLetreiro(g, W - X, H - 72 - 44, 45, dark ? { ink: sub, i: '#FFC21A', v: '#FFFFFF', right: true } : { ink: sub, i: '#F2462A', v: '#F2462A', right: true });
  return cv;
}

/* folha de compartilhar: mostra a imagem, manda pelo celular ou baixa */
async function shareSheet(titulo, make, nome, texto, back) {
  openSheet(head(titulo) + `<div class="shprev" id="shp"><p class="hint">Montando a imagem…</p></div>
    <div class="row"><button class="btn" data-s="img" disabled>${IC.share} Enviar a imagem</button><a class="btn ghost" id="shdl" hidden>Baixar a imagem</a></div>
    <div class="row"><button class="btn ghost" data-s="txt">Enviar como texto, com o link</button></div>${back ? '<div class="row"><button class="btn ghost sm" data-s="voltar">‹ Voltar</button></div>' : ''}`, 'share');
  let file = null, url = '';
  onClose = () => { if (url) setTimeout(() => URL.revokeObjectURL(url), 1000); };
  sheet.onclick = async e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close') closeSheet();
    if (s === 'voltar') back?.();
    if (s === 'img' && file) { try { await navigator.share({ files: [file], title: titulo, text: texto().split('\n')[0] }); } catch {} }
    if (s === 'txt') { const t = texto(); if (navigator.share) { try { await navigator.share({ title: titulo, text: t }); } catch {} } else { try { await navigator.clipboard.writeText(t); toast('Copiado! É só colar na conversa.'); } catch { toast('Não consegui copiar.'); } } }
  };
  try {
    const cv = await make(), blob = await new Promise(res => cv.toBlob(res, 'image/png'));
    if (sheet.dataset.kind !== 'share') return;
    url = URL.createObjectURL(blob); file = new File([blob], `${slug(nome) || 'ainda-vou'}.png`, { type: 'image/png' });
    $('#shp').innerHTML = `<img src="${url}" alt="Imagem pra compartilhar: ${esc(nome)}">`;
    const dl = $('#shdl'); dl.href = url; dl.download = file.name; dl.hidden = false;
    const bt = sheet.querySelector('[data-s=img]'); if (navigator.canShare?.({ files: [file] })) bt.disabled = false; else bt.hidden = true;
  } catch (e) { console.error(e); if ($('#shp')) $('#shp').innerHTML = '<p class="hint warn">Não consegui montar a imagem.</p>'; }
}
function openShareLugar(p, back) {
  const c = CAT[p.cat], onde = ondeCurto(p);
  shareSheet('Mandar pra alguém', () => makeCardLugar(p), p.nome, () => `${c.e} ${p.nome}${onde ? ` (${onde})` : ''}${p.oferece ? `\n${p.oferece}` : ''}\n${mapsHref(p)}`, back);
}
async function openShare(r) {
  shareSheet('Compartilhar o roteiro', async () => {
    for (const [i] of r.dias.entries()) { const st = stopsOf(r, i).filter(s => s.p.lat != null); if (st.length > 1 && !dayCache.has(dayKey(r, st)) && !legsKnown(r, i) && gOk() && podeUsar('rotas')) await dayRoute(r, i).catch(() => {}); }
    return makeStoryRoteiro(r);
  }, r.nome, () => roteiroTexto(r));
}

/* ---------- céu hora a hora (nuvens do Open-Meteo, grátis) ----------
   Nuvens baixas e médias fecham o céu e deixam o dia cinza; as altas são um véu fino e o sol aparece. */
const CEU_H0 = 6, CEU_H1 = 21;
function ceuNome(cinza, alta = 0, noite = false) {
  if (cinza < 20) return alta >= 60 ? { k: 'veu', n: noite ? 'Nuvens altas e finas' : 'Sol com véu de nuvens altas' } : { k: 'aberto', n: 'Céu aberto' };
  if (cinza < 45) return { k: 'poucas', n: 'Poucas nuvens' };
  if (cinza < 75) return { k: 'parcial', n: 'Parcialmente nublado' };
  return { k: 'nublado', n: 'Nublado' };
}
function ceuHora(H, i) {
  const lo = H.cloud_cover_low?.[i], mi = H.cloud_cover_mid?.[i], hi = H.cloud_cover_high?.[i], tot = H.cloud_cover?.[i];
  if (lo == null && tot == null) return null;
  const cinza = lo == null ? tot : Math.max(lo, mi ?? 0), h = +str(H.time[i]).slice(11, 13);
  return { lo, mi, hi, cinza, ...ceuNome(cinza, hi ?? 0, h >= 19 || h < 6) };
}
function ceuMedia(H, day, a, b) {
  const v = []; for (let h = a; h < b; h++) { const i = H.time.indexOf(`${day}T${pad(h)}:00`); const c = i >= 0 ? ceuHora(H, i) : null; if (c) v.push(c); }
  if (!v.length) return null; const m = k => v.reduce((s, c) => s + (c[k] ?? 0), 0) / v.length;
  return ceuNome(m('cinza'), m('hi'), a >= 18);
}
function ceuTexto(d, day, win = null) {
  const H = d?.hourly; if (!H?.cloud_cover_low) return '';
  const per = [['De manhã', 7, 12], ['À tarde', 12, 18], ['À noite', 18, 22]].map(([n, a, b]) => { const c = ceuMedia(H, day, a, b); return c && { p: n, ...c }; }).filter(Boolean);
  let t = '';
  if (win) { const c = ceuMedia(H, day, win[0], win[1]); if (c) t += `No horário do roteiro (${win[0]}h às ${win[1]}h): ${c.n.toLowerCase()}. `; }
  if (per.length > 1 && per.every(x => x.k === per[0].k)) return t + `${per[0].n} o dia todo.`;
  return t + per.map(x => `${x.p}, ${x.n.toLowerCase()}.`).join(' ');
}
const ceuCor = v => { const a = [90, 180, 240], b = [158, 161, 180], t = Math.min(1, Math.max(0, (v ?? 0) / 100)); return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(' ')})`; };
function ceuHTML(d, day, win = null) {
  const H = d?.hourly; if (!H?.cloud_cover_low || !H.time.includes(`${day}T12:00`)) return '';
  const pc = v => (Math.min(100, Math.max(0, v ?? 0)) / 100 * .92).toFixed(2), cols = [];
  for (let h = CEU_H0; h <= CEU_H1; h++) {
    const i = H.time.indexOf(`${day}T${pad(h)}:00`), c = i >= 0 ? ceuHora(H, i) : null, on = win && h >= win[0] && h < win[1];
    const tip = c ? `${h}h: ${c.n.toLowerCase()} (nuvens baixas ${Math.round(c.lo ?? 0)}%, médias ${Math.round(c.mi ?? 0)}%, altas ${Math.round(c.hi ?? 0)}%)` : `${h}h: sem dados`;
    cols.push(`<div class="ch${on ? ' on' : ''}" title="${esc(tip)}"><i class="c0" style="background:${c ? ceuCor(c.cinza) : 'var(--soft)'}"></i><i class="c1" style="--a:${pc(c?.hi)}"></i><i class="c2" style="--a:${pc(c?.mi)}"></i><i class="c3" style="--a:${pc(c?.lo)}"></i>${win ? '<b></b>' : ''}<small>${h % 3 === 0 ? h + 'h' : ''}</small></div>`);
  }
  return `<div class="ceu${win ? ' w' : ''}" role="img" aria-label="${esc('Nuvens hora a hora. ' + ceuTexto(d, day, win))}"><div class="ceu-rot" aria-hidden="true"><span>Céu</span><span>Altas</span><span>Médias</span><span>Baixas</span>${win ? '<span></span>' : ''}<span></span></div><div class="ceu-hrs" aria-hidden="true">${cols.join('')}</div></div>`;
}
const ceuLegenda = () => '<p class="ceu-leg"><span><i class="c3"></i>Baixas: deixam o dia cinza</span><span><i class="c2"></i>Médias: escondem o sol</span><span><i class="c1"></i>Altas: véu fino, o sol aparece</span></p>';

/* ---------- meteograma do CPTEC/INPE (imagem oficial, direto do site deles) ---------- */
const CPTEC_API = 'https://www.cptec.inpe.br/api/', CPTEC_MG = 'https://s1.cptec.inpe.br/grafico/Modelos/WRF/GHT/meteogramas/PPN/';
async function cptecCidade(pos, nome) {
  const key = `${pos.lat.toFixed(2)},${pos.lng.toFixed(2)}|${fold(nome || '')}`, m = store.cptec || (store.cptec = {});
  if (m[key]) return m[key];
  const get = async q => { const r = await fetch(CPTEC_API + q); if (!r.ok) throw new Error('cptec ' + r.status); return r.json(); };
  const g = await get(`default-geo-forecast?latitude=${pos.lat.toFixed(4)}&longitude=${pos.lng.toFixed(4)}`);
  let c = g?.id_cidade ? { id: g.id_cidade, nome: g.cidade, uf: g.uf } : null;
  /* o CPTEC acha a sede de cidade mais perto; se o lugar é de outra cidade, procura ela pelo nome */
  if (nome && g?.uf && fold(nome) !== fold(g.cidade || '')) {
    try { const o = await get(`forecast-input?city=${encodeURIComponent(`${nome}, ${g.uf}`)}`); if (o?.id_cidade) c = { id: o.id_cidade, nome: o.cidade, uf: o.uf }; } catch {}
  }
  if (!c) throw new Error('cptec');
  const ks = Object.keys(m); if (ks.length >= 80) delete m[ks[0]];
  m[key] = c; cache.set(store); return c;
}
function openMeteograma(pos, nome) {
  if (!pos || pos.lat == null) { toast('Não sei onde fica esse lugar.'); return; }
  $('#mgv')?.remove();
  const prev = document.activeElement, v = document.createElement('div');
  v.id = 'mgv'; v.className = 'mgv'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-labelledby', 'mgvT');
  v.innerHTML = `<div class="mgh"><div><h2 id="mgvT">Meteograma do CPTEC</h2><p id="mgvC">Procurando a cidade…</p></div><button class="x" data-s="mgx" aria-label="Fechar o meteograma">×</button></div>
    <div class="mgz" id="mgz"><p class="hint">Carregando…</p></div>
    <div class="mgb"><button class="mini" data-s="zout" aria-label="Diminuir o zoom">−</button><button class="mini" data-s="zin" aria-label="Aumentar o zoom">+</button><small>Afaste dois dedos ou toque duas vezes pra dar zoom.</small></div>
    <p class="mgn">Cada dia no gráfico começa às 21h do dia anterior, no horário de Brasília: o CPTEC usa o horário de Greenwich, 3 horas à frente. O gráfico mostra cerca de 6 dias. Nas nuvens, azul são as baixas, verde as médias e laranja as altas.</p>
    <p class="src">Fonte: CPTEC/INPE, modelo regional WRF. É a previsão da cidade, não do ponto exato. <a href="https://www.cptec.inpe.br/" target="_blank" rel="noopener">Abrir o site do CPTEC</a></p>`;
  document.body.append(v);
  let z = null;
  const fora = [...document.body.children].filter(e => e !== v && !e.inert); fora.forEach(e => { e.inert = true; });
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); } };
  const close = () => { removeEventListener('keydown', onKey, true); fora.forEach(e => { e.inert = false; }); v.remove(); prev?.focus?.({ preventScroll: true }); };
  addEventListener('keydown', onKey, true);
  v.addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s; if (s === 'mgx') close(); if (s === 'zin') z?.by(1.5); if (s === 'zout') z?.by(1 / 1.5); });
  setTimeout(() => v.querySelector('.x')?.focus(), 30);
  const falha = t => { if (!v.isConnected) return; $('#mgz').innerHTML = `<p class="hint warn">${t}</p>`; };
  cptecCidade(pos, nome).then(c => {
    if (!v.isConnected) return;
    $('#mgvC').textContent = `${c.nome}, ${c.uf}`;
    const t = new Date(), ver = `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}${Math.floor(t.getUTCHours() / 6)}`, img = new Image();
    img.alt = `Meteograma do CPTEC para ${c.nome}, ${c.uf}: chuva, temperatura, umidade, vento, pressão e nuvens nos próximos dias.`; img.draggable = false;
    img.onload = () => { if (!v.isConnected) return; const box = $('#mgz'); box.innerHTML = ''; box.append(img); box.classList.add('ok'); z = zoomer(box, img); };
    img.onerror = () => falha('O CPTEC não mandou o gráfico agora. Tente de novo daqui a pouco ou abra o site do CPTEC.');
    img.src = `${CPTEC_MG}${c.id}.png?v=${ver}`;
  }, () => { if (v.isConnected) $('#mgvC').textContent = ''; falha('Não consegui falar com o CPTEC agora. Confira a internet e tente de novo.'); });
}
/* zoom com dois dedos, arrastar, toque duplo e rodinha do mouse */
function zoomer(box, img) {
  let s = 1, x = 0, y = 0, st = null, tap = 0; const pts = new Map();
  const set = () => { s = Math.min(5, Math.max(1, s)); const w = box.clientWidth, h = box.clientHeight; x = Math.min(0, Math.max(w - w * s, x)); y = Math.min(0, Math.max(h - h * s, y)); img.style.transform = `translate(${x}px,${y}px) scale(${s})`; box.classList.toggle('zoom', s > 1.01); };
  const at = (ns, cx, cy) => { const k = Math.min(5, Math.max(1, ns)) / s; x = cx - k * (cx - x); y = cy - k * (cy - y); s *= k; set(); };
  const rel = e => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const snap = () => { st = { s, x, y, a: [...pts.values()].map(p => [...p]) }; };
  box.addEventListener('pointerdown', e => {
    try { box.setPointerCapture(e.pointerId); } catch {}
    pts.set(e.pointerId, rel(e)); snap();
    if (pts.size === 1) { const t = Date.now(); if (t - tap < 320) { const [cx, cy] = rel(e); at(s > 1.2 ? 1 : 2.5, cx, cy); tap = 0; snap(); } else tap = t; }
  });
  box.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId) || !st) return; pts.set(e.pointerId, rel(e)); const a = [...pts.values()], b = st.a;
    if (a.length >= 2 && b.length >= 2) {
      const d0 = Math.hypot(b[0][0] - b[1][0], b[0][1] - b[1][1]) || 1, d1 = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]);
      const m0 = [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2], m1 = [(a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2];
      const ns = Math.min(5, Math.max(1, st.s * d1 / d0)), u = (m0[0] - st.x) / st.s, w = (m0[1] - st.y) / st.s;
      s = ns; x = m1[0] - ns * u; y = m1[1] - ns * w; set();
    } else if (a.length === 1 && b.length === 1) { x = st.x + a[0][0] - b[0][0]; y = st.y + a[0][1] - b[0][1]; set(); }
  });
  const up = e => { pts.delete(e.pointerId); snap(); };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  box.addEventListener('wheel', e => { e.preventDefault(); const [cx, cy] = rel(e); at(s * (e.deltaY < 0 ? 1.2 : 1 / 1.2), cx, cy); }, { passive: false });
  addEventListener('resize', () => box.isConnected && set());
  set();
  return { by: k => at(s * k, box.clientWidth / 2, box.clientHeight / 2) };
}

/* ---------- previsão do tempo no topo ---------- */
async function loadWeatherChip() {
  const el = $('#wxChip'); if (!el) return;
  try { const w = wxNow(await weatherAt(aquiPos())); if (!w) return; el.innerHTML = `<span aria-hidden="true">${w.e}</span>${w.temp}°`; el.hidden = false; el.setAttribute('aria-label', `Previsão do tempo: ${w.temp} graus, ${w.n.toLowerCase()}`); } catch {}
}
async function openTempo(pos = aquiPos(), o = {}) {
  openSheet(`<div class="sh">${o.back ? '<button class="btn ghost sm voltar" data-s="voltar">‹ Voltar</button>' : ''}<h2>${o.nome ? `Tempo em ${esc(o.nome)}` : 'Previsão do tempo'}</h2><button class="x" data-s="close" aria-label="Fechar">×</button></div><div id="tp"><p class="hint">Carregando…</p></div>`, 'tempo');
  let d = null, dia = '';
  const showCeu = () => { const el = $('#ceuBox'); if (!el || !d) return; el.innerHTML = ceuHTML(d, dia) + `<p class="ceu-txt">${esc(ceuTexto(d, dia))}</p>`;
    sheet.querySelectorAll('[data-s=cdia]').forEach(b => { const on = b.dataset.d === dia; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); };
  sheet.onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close') closeSheet(); if (s === 'voltar') o.back?.();
    if (s === 'cdia') { dia = b.dataset.d; showCeu(); }
    if (s === 'mg') openMeteograma(pos, o.cidade); };
  try {
    d = await weatherAt(pos); const w = wxNow(d); if (!w || sheet.dataset.kind !== 'tempo') return;
    const H = d.hourly, hrs = [];
    for (let i = w.i0; i < Math.min(H.time.length, w.i0 + 12); i++) { const h = H.time[i].slice(11, 16), hh = +h.slice(0, 2), x = wxInfo(H.weather_code[i], hh >= 6 && hh < 19 ? 1 : 0);
      hrs.push(`<div class="hr"><small>${i === w.i0 ? 'Agora' : h}</small><span>${x.e}</span><b>${Math.round(H.temperature_2m[i])}°</b><small class="pp">${H.precipitation_probability[i] ?? 0}%</small></div>`); }
    const days = d.daily.time.slice(0, 10).map((t, i) => { const x = wxDay(d, t); return `<li><span class="dd">${i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : esc(cap(diaCurto(t)))}</span><span>${x.e}</span><span class="dn2">${esc(x.n)}</span><b>${x.max}°</b><span class="mn">${x.min}°</span><span class="pp">${x.prob}%</span></li>`; }).join('');
    const dias = d.daily.time.slice(0, 7); dia = new Date().getHours() >= 18 && dias[1] ? dias[1] : dias[0];
    const chips = dias.map((t, i) => `<button class="chip sm" data-s="cdia" data-d="${t}" aria-pressed="false">${i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : esc(cap(diaCurto(t)))}</button>`).join('');
    $('#tp').innerHTML = `<div class="tpnow"><span class="tpe">${w.e}</span><div><b>${w.temp}°</b><span>${esc(w.n)}${o.nome ? ' agora' : myPos ? ' onde você está' : ''}</span></div></div>
      <div class="hrs2" tabindex="0" aria-label="Próximas horas">${hrs.join('')}</div>
      <h3 class="fsec">Como vai estar o céu</h3><div class="dchips" role="group" aria-label="Escolha o dia">${chips}</div><div id="ceuBox"></div>${ceuLegenda()}
      <button class="btn ghost sm mgbtn" data-s="mg">${IC.graf} Meteograma do CPTEC</button>
      <h3 class="fsec">Próximos 10 dias</h3><ul class="days10">${days}</ul>
      <p class="src">Previsão e nuvens: Open-Meteo, com dados abertos de serviços meteorológicos. A porcentagem é a chance de chuva.</p>`;
    showCeu();
  } catch { if ($('#tp')) $('#tp').innerHTML = '<p class="hint warn">Não consegui carregar a previsão agora.</p>'; }
}

/* ---------- avisos no celular ---------- */
const notifOk = () => !!store.prefs.notif && 'Notification' in window && Notification.permission === 'granted';
async function notify(title, body, tag, url = './') {
  try { const reg = await navigator.serviceWorker?.getRegistration?.(); if (reg?.showNotification) await reg.showNotification(title, { body, tag, icon: 'icon-192.png', badge: 'icon-192.png', data: { url } }); else new Notification(title, { body, tag, icon: 'icon-192.png' }); }
  catch (e) { console.warn(e); }
}
async function registerPeriodic() {
  try { const reg = await navigator.serviceWorker?.ready; if (!reg?.periodicSync) return false; const st = await navigator.permissions.query({ name: 'periodic-background-sync' }); if (st.state !== 'granted') return false; await reg.periodicSync.register('aindavou-diario', { minInterval: 12 * 3600e3 }); return true; } catch { return false; }
}
async function ativarAvisos() {
  if (!('Notification' in window)) { toast('Este navegador não mostra avisos.'); return false; }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast('Os avisos ficaram bloqueados. Dá pra liberar nas permissões do navegador.'); return false; }
  store.prefs.notif = true; cache.set(store); await snapshotSW(); registerPeriodic();
  notify('Avisos ligados!', 'Vou avisar quando você estiver perto de um lugar da lista e quando um evento estiver acabando.', 'teste');
  return true;
}
/* resumo dos dados que o aviso diário (com o app fechado) usa */
async function snapshotSW() {
  if (!('caches' in window)) return;
  try {
    const c = await caches.open('aindavou-dados'), old = await c.match('./__dados.json').then(r => r?.json()).catch(() => null);
    const d = { ts: Date.now(), notif: !!store.prefs.notif, sent: old?.sent || {},
      places: places.filter(p => p.status === 'quero' && (p.ate || p.inicio)).map(p => ({ id: p.id, nome: p.nome, ate: p.ate, inicio: p.inicio })),
      roteiros: roteiros.map(r => ({ id: r.id, nome: r.nome, emoji: r.emoji, dias: r.dias.map((d, i) => { const st = stopsOf(r, i), f = st[0]?.p; return { d: d.d, n: st.length, h: st[0]?.h || '', lat: f?.lat ?? null, lng: f?.lng ?? null, primeiro: f?.nome || '' }; }) })),
      shows: shows.filter(x => !showPassou(x)).map(x => ({ id: x.id, nome: x.nome, data: x.data, hora: x.hora, local: x.local })) };
    await c.put('./__dados.json', new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json' } }));
  } catch (e) { console.warn(e); }
}

/* ---------- ajustes ---------- */
function iaBoxHTML(fim = null) {
  if (!store.gemini) return `<p class="hint">${esc(iaErroTexto({ code: 'semchave' }))}</p>`;
  const vazios = places.filter(p => !p.oferece.trim()).length, L = iaLote;
  const prog = L ? `<p class="hint">Escrevendo: ${L.feitos} de ${L.total} prontos${L.falhas ? `, ${L.falhas} sem resposta` : ''}. Vai devagar, um a cada 5 segundos, pra ficar no limite grátis.</p>` :
    fim ? `<p class="hint ${fim.feitos ? 'ok' : 'warn'}">${fim.feitos ? `Pronto: ${plural(fim.feitos, 'lugar ganhou', 'lugares ganharam')} descrição.` : 'Nenhuma descrição foi escrita.'}${fim.erro ? ' ' + esc(fim.erro) : ''}</p>` : '';
  return `<p class="hint ok">Ligada, no plano grátis do Gemini (sem cobrança). A chave fica na aba "Ajustes" da sua planilha, fora do código do app.</p>
    <p class="hint">Textos escritos hoje neste aparelho: <b>${iaUso().n} de ${IA_DIA}</b>. Ao escolher um lugar na busca do Google, a descrição é escrita sozinha se estiver vazia.</p>
    ${L ? '<div class="row"><button type="button" class="btn ghost sm" data-s="ialote">Parar</button></div>' : vazios ? `<div class="row"><button type="button" class="btn sm" data-s="ialote">${IC.spark} Escrever a descrição de ${plural(vazios, 'lugar vazio', 'lugares vazios')}</button></div>` : '<p class="hint">Todos os seus lugares já têm descrição.</p>'}
    ${prog}<p class="hint">No plano grátis, o Google pode usar o que é enviado (o nome, o tipo e o endereço do lugar) pra melhorar os produtos dele.</p>`;
}
function openSettings() {
  const near = String(store.prefs.near ?? 1000), bk = store.book?.id || store.sheet?.id, u = uso();
  const conta = MODE !== 'google' ? '<p class="hint">Modo de teste: os lugares ficam só neste aparelho. Pra salvar na sua conta Google e usar em qualquer aparelho, siga o LEIA-ME.</p>' :
    haveToken() ? `<p class="hint">Conectado. Seus lugares e roteiros ficam numa planilha, e as fotos numa pasta do seu Google Drive.</p>
      <div class="row">${bk ? `<a class="btn ghost sm" href="https://docs.google.com/spreadsheets/d/${esc(encodeURIComponent(bk))}" target="_blank" rel="noopener">Abrir minha planilha</a>` : ''}<button type="button" class="btn ghost sm" data-s="sync">Sincronizar agora</button><button type="button" class="btn ghost sm danger" data-s="out">Sair</button></div>` :
    '<p class="hint">Entre pra salvar e sincronizar seus lugares. O app só mexe nos arquivos que ele mesmo cria no seu Drive.</p><div class="row"><button type="button" class="btn" data-s="in">Entrar com Google</button></div>';
  const avisos = !('Notification' in window) ? '<p class="hint">Este navegador não mostra avisos.</p>' : notifOk() ? '<p class="hint ok">Avisos ligados neste aparelho.</p><div class="row"><button class="btn ghost sm" data-s="testnotif">Mandar um aviso de teste</button><button class="btn ghost sm" data-s="offnotif">Desligar</button></div>' :
    Notification.permission === 'denied' ? '<p class="hint warn">Os avisos estão bloqueados nas permissões do navegador. Libere lá e volte aqui.</p>' : '<div class="row"><button class="btn sm" data-s="onnotif">Ligar avisos no celular</button></div>';
  openSheet(head('Ajustes') + `<p class="lbl">Conta Google</p>${conta}
    <h3 class="fsec">Avisos</h3>
    <p class="lbl">Avisar quando eu estiver perto de um lugar</p>${optsHTML('near', [['500', 'Até 500 m'], ['1000', 'Até 1 km'], ['2000', 'Até 2 km'], ['0', 'Não avisar']], near, { toggle: false })}
    <p class="lbl">Avisos no celular</p>${avisos}
    <p class="hint">Com o app aberto, o aviso de "perto de você" chega na hora. Com o app fechado e instalado, o Android manda um resumo do dia (eventos acabando e roteiros de hoje e de amanhã) no momento que ele achar melhor, então pode não ser todo dia. Pra lembrete com hora marcada, use "Pôr na agenda" nos roteiros e "Lembrar no Google Agenda" nos eventos.</p>
    ${HAS_MAPS ? `<h3 class="fsec">Uso do Google neste mês</h3><p class="hint">Neste aparelho. Passou do limite, o app usa a alternativa grátis até o mês virar, então não tem como gerar cobrança.</p>
      <ul class="uso">${Object.keys(LIM).map(k => `<li><span>${USO_NOMES[k]}</span><b>${u[k]} de ${LIM[k]}</b><i style="--p:${Math.min(100, Math.round(u[k] / Math.max(1, LIM[k]) * 100))}%"></i></li>`).join('')}</ul>` : ''}
    <h3 class="fsec">IA do "O que tem lá"</h3><div id="iaBox">${iaBoxHTML()}</div>
    <h3 class="fsec">De onde vêm as informações</h3><p class="hint">Mapa, rotas, horários, notas e telefones: Google. Descrições do "O que tem lá": IA Gemini, do Google, com o que ela sabe e o site oficial do lugar. Previsão do tempo: Open-Meteo. Mapa reserva: OpenStreetMap. O horário de cada lugar é conferido de novo no Google quando a informação tem mais de uma semana.</p>
    <h3 class="fsec">Backup</h3><p class="hint">Copia todos os seus lugares e roteiros como texto.</p><div class="row"><button type="button" class="btn ghost sm" data-s="copy">Copiar meus dados</button></div><textarea id="bk" readonly hidden></textarea>`, 'settings');
  sheet.onchange = () => { store.prefs.near = +optVal('near'); cache.set(store); nearShown.clear(); checkNear(); render(); };
  sheet.onclick = async e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close') closeSheet();
    if (s === 'in') ensureToken().then(() => { sync(true); openSettings(); }, err => toast(errMsg(err)));
    if (s === 'out') { signOut(); toast('Você saiu. Os lugares continuam na sua planilha.'); openSettings(); }
    if (s === 'sync') sync(true);
    if (s === 'onnotif') { if (await ativarAvisos()) openSettings(); }
    if (s === 'offnotif') { store.prefs.notif = false; cache.set(store); snapshotSW(); toast('Avisos desligados.'); openSettings(); }
    if (s === 'testnotif') notify('Teste do Ainda vou', 'Os avisos estão funcionando.', 'teste');
    if (s === 'ialote') { if (iaLote) { iaLote.parar = true; return; } const box = () => $('#iaBox'); iaPreencherVazios((st, fim) => { const el = box(); if (!el || sheet.dataset.kind !== 'settings') return; el.innerHTML = iaBoxHTML(fim ? st : null); }); const el = box(); if (el) el.innerHTML = iaBoxHTML(); }
    if (s === 'copy') { const txt = JSON.stringify({ lugares: places.map(plain), roteiros: roteiros.map(plainR), shows: shows.map(plainS) }, null, 1); try { await navigator.clipboard.writeText(txt); toast('Copiado!'); } catch { const t = $('#bk'); t.hidden = false; t.value = txt; t.select(); } }
  };
}

/* ---------- toques na tela ---------- */
let qt; $('#q').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => { F.q = e.target.value; render(); }, 120); });
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el || sheet.contains(el) || $('#peek').contains(el)) return; const a = el.dataset.act;
  if (a === 'tab') setTab(el.dataset.k);
  if (a === 'hoje') openHoje();
  if (a === 'descobrir') openDescobrir();
  if (a === 'flip') flipCard(el.dataset.id, e.detail === 0);
  if (a === 'favs') { F.fav = !F.fav; render(); if (F.fav) { const fb = $('#favFab'); fb.classList.remove('pop'); void fb.offsetWidth; fb.classList.add('pop'); } $('#listPane').scrollTop = 0; }
  if (a === 'st') { F.st = el.dataset.k; render(); }
  if (a === 'newshow') needAuth(() => openShowForm(null));
  if (a === 'show') openShowDetail(el.dataset.id);
  if (a === 'showgo') { const x = shows.find(y => y.id === el.dataset.id); if (x) goRoute(showLugar(x)); }
  if (a === 'open') { const p = places.find(x => x.id === el.dataset.id); if (p) { selId = p.id; render(); if (map && p.lat != null && innerWidth >= 900 && mapMode.kind === 'normal') map.center(p.lat, p.lng); openDetail(p.id); } }
  if (a === 'fav') { const p = places.find(x => x.id === el.dataset.id); if (p) needAuth(() => savePlace(norm({ ...plain(p), fav: !p.fav, atualizadoEm: stamp() })).then(() => toast(p.fav ? 'Saiu dos favoritos.' : 'Favoritado!'), err => toast(errMsg(err)))); }
  if (a === 'add') { if (tab === 'roteiros') novoRoteiro(); else needAuth(() => openForm(null)); }
  if (a === 'newrot') novoRoteiro();
  if (a === 'rot') openRoteiro(el.dataset.id, +el.dataset.i || 0);
  if (a === 'filters') openFilters();
  if (a === 'settings') openSettings();
  if (a === 'wx') openTempo();
  if (a === 'locate') startGeo(true);
  if (a === 'sync') { if (haveToken()) sync(true); else ensureToken().then(() => sync(true), err => toast(errMsg(err))); }
  if (a === 'hideNote') hideNote();
  if (a === 'nearOpen') { $('#near').hidden = true; const p = places.find(x => x.id === nearId); if (p) { focusPlace(p, true, false); openDetail(p.id); } }
  if (a === 'nearClose') $('#near').hidden = true;
  if (a === 'clearAll') { F = { ...F0 }; $('#q').value = ''; render(); }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && haveToken() && Date.now() - lastSync > 30000) sync(); });

/* ---------- início ---------- */
$('#marcaBox').innerHTML = marcaSVG(); $('#ltBox').innerHTML = letreiroSVG();
document.addEventListener('keydown', e => { if (e.key === 'Escape' && flipId && sheetBg.hidden) flipCard(flipId, true); });
setTab(tab); render();
if (MODE === 'google') {
  loadGIS().then(() => { initTC(); setSync(); }).catch(() => {});
  if (haveToken()) sync();
  else if (!store.consented) showNote('Toque em "Entrar" (lá em cima) pra conectar sua conta Google e salvar seus lugares.');
} else showNote('Modo de teste: os lugares ficam só neste aparelho. Configure a conta Google (LEIA-ME) pra salvar na nuvem.');
initMap();
if (navigator.permissions?.query) navigator.permissions.query({ name: 'geolocation' }).then(s => { if (s.state !== 'denied') startGeo(false); }, () => startGeo(false)); else startGeo(false);
loadWeatherChip(); setInterval(loadWeatherChip, 30 * 60e3);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').then(() => { snapshotSW(); if (notifOk()) registerPeriodic(); }).catch(() => {});
/* links vindos dos avisos: ?lugar=ID ou ?roteiro=ID */
const qs = new URLSearchParams(location.search);
if (qs.get('lugar') || qs.get('roteiro') || qs.get('show')) setTimeout(() => { const l = qs.get('lugar'), r = qs.get('roteiro'), sh = qs.get('show'); if (l && places.some(p => p.id === l)) openDetail(l); else if (r && roteiros.some(x => x.id === r)) openRoteiro(r); else if (sh && shows.some(x => x.id === sh)) { setTab('shows'); openShowDetail(sh); } history.replaceState(null, '', location.pathname); }, 700);
})();
