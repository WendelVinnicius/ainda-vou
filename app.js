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
  return { t: n(o.t) || 0, s: str(o.s).slice(0, 30), r: n(o.r), n: n(o.n), tel: str(o.tel).slice(0, 40), site: httpsOnly(o.site), u: n(o.u),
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
  ['fav', 'Favorito'], ['quem', 'Com quem'], ['clima', 'Clima'], ['estacao', 'Estação'], ['tags', 'Hashtags'], ['inicio', 'Começa em'], ['google', 'Google (automático)']];
const PCELL = { cat: p => CAT[p.cat].s, tempo: p => p.tempo ? TEMPO[TI[p.tempo]].n : '', custo: p => p.custo == null ? '' : CUSTO[p.custo].s, fotos: p => p.fotos.join(' '),
  status: p => p.status === 'fui' ? 'Já fui' : 'Quero ir', lat: p => p.lat ?? '', lng: p => p.lng ?? '', nota: p => p.nota ?? '',
  fav: p => p.fav ? 'Sim' : '', quem: p => listCell(QUEM)(p.quem), clima: p => listCell(CLIMA)(p.clima), estacao: p => listCell(ESTACAO)(p.estacao),
  tags: p => p.tags.map(t => '#' + t).join(' '), google: p => p.google ? JSON.stringify(p.google) : '' };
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
    tags: tagsFrom(d.tags), google: parseG(d.google) };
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

/* ---------- estado e cache no aparelho ---------- */
const cache = { get() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch { return {}; } }, set(o) { try { localStorage.setItem(LS, JSON.stringify(o)); } catch {} } };
const store = cache.get(); store.prefs = store.prefs || {};
let places = (store.places || []).map(norm).filter(p => p.id);
let roteiros = (store.roteiros || []).map(normR).filter(r => r.id);
const F0 = { q: '', cat: '', st: 'quero', tempo: '', custo: '', ord: 'recente', quem: '', clima: '', estacao: '', tag: '', fav: false, aberto: false, evento: false };
let F = { ...F0 };
let tab = ['mapa', 'lugares', 'roteiros'].includes(store.tab) ? store.tab : 'mapa';
let myPos = null, lastPos = store.lastPos || null, selId = null;
let tok = store.tok && store.tok.exp > Date.now() ? store.tok : null;
let snapT = 0;
function persist() { store.places = places.map(plain); store.roteiros = roteiros.map(plainR); cache.set(store); clearTimeout(snapT); snapT = setTimeout(snapshotSW, 1500); }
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
    let tr = tabs.find(s => s.title === 'Roteiros');
    const reqs = [];
    if (created) reqs.push({ updateSheetProperties: { properties: { sheetId: tl.sheetId, title: 'Lugares', gridProperties: { frozenRowCount: 1 } }, fields: 'title,gridProperties.frozenRowCount' } },
      { repeatCell: { range: { sheetId: tl.sheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } });
    if (!tr) reqs.push({ addSheet: { properties: { title: 'Roteiros', gridProperties: { frozenRowCount: 1 } } } });
    if (reqs.length) {
      const r = await post(`${SHEETS}/${id}:batchUpdate`, { requests: reqs });
      if (created) tl = { ...tl, title: 'Lugares' };
      if (!tr) { tr = r?.replies?.find(x => x?.addSheet)?.addSheet?.properties; if (!tr) throw new Error('aba Roteiros'); await putRange(id, 'Roteiros', 'A1', [TR.HEAD]); }
    }
    if (created) await putRange(id, 'Lugares', 'A1', [TL.HEAD]);
    store.book = { id, L: { gid: tl.sheetId, title: tl.title }, R: { gid: tr.sheetId, title: tr.title } }; delete store.sheet; cache.set(store); return store.book;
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
async function readTable(T) {
  const b = await ensureBook(), tb = b[T.k];
  const r = await gjson(`${SHEETS}/${b.id}/values/${rng(tb.title, 'A1:ZZ')}?valueRenderOption=UNFORMATTED_VALUE`);
  const rows = r.values || [], head = rows[0] || [];
  let keys = head.map(T.keyOf);
  if (!keys.includes(T.must)) { keys = T.KEYS.slice(); await putRange(b.id, tb.title, 'A1', [T.HEAD]); }
  else { const miss = T.KEYS.filter(k => !keys.includes(k)); if (miss.length) { await putRange(b.id, tb.title, colLetter(head.length) + '1', [miss.map(k => T.headOf[k])]); keys = keys.concat(miss); } }
  tb.keys = keys;
  const list = [], fix = [], idCol = keys.indexOf('id');
  rows.slice(1).forEach((row, i) => {
    const o = {}; keys.forEach((k, j) => { if (k) o[k] = row[j]; });
    if (!str(o.nome).trim() && !str(o.id).trim()) return;
    const x = T.norm(o);
    if (!x.id && idCol >= 0) { x.id = newId(T.k === 'R' ? 'r' : 'p'); fix.push({ range: `'${tb.title.replace(/'/g, "''")}'!${colLetter(idCol)}${i + 2}`, values: [[x.id]] }); }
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
async function sync(loud) {
  if (MODE !== 'google' || !haveToken()) { setSync(); return; }
  syncing++; setSync();
  try {
    for (const id of [...dirtyR]) { const r = roteiros.find(x => x.id === id); if (r && !rTimers.has(id)) { await writeRow(TR, r); dirtyR.delete(id); } }
    const pl = await readTable(TL), rs = await readTable(TR);
    places = pl; roteiros = rs.filter(r => !dirtyR.has(r.id)).concat(roteiros.filter(r => dirtyR.has(r.id)));
    lastSync = Date.now(); persist(); render(); hideNote(); if (loud) toast('Tudo sincronizado.');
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
const G_BASE = ['displayName', 'formattedAddress', 'location', 'googleMapsURI', 'addressComponents', 'types', 'primaryType'];
const G_INFO = ['businessStatus', 'utcOffsetMinutes', 'regularOpeningHours', 'rating', 'userRatingCount', 'nationalPhoneNumber', 'websiteURI'];
function gInfo(pl) {
  const oh = pl.regularOpeningHours;
  return parseG({ t: Date.now(), s: pl.businessStatus || '', r: pl.rating ?? null, n: pl.userRatingCount ?? null, tel: pl.nationalPhoneNumber || '', site: pl.websiteURI || '', u: pl.utcOffsetMinutes ?? null,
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
    const g = gInfo(pl), cur = places.find(x => x.id === p.id); if (!cur) return g;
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
  sheet.onclick = sheet.onchange = sheet.oninput = sheet.onkeydown = null;
  sheetBg.hidden = false; requestAnimationFrame(() => sheetBg.classList.add('on')); sheet.scrollTop = top;
  if (!keep) setTimeout(() => sheet.querySelector('.x')?.focus({ preventScroll: true }), 60);
}
function closeSheet() {
  const f = onClose; onClose = null; f && f(false); openId = null;
  sheetBg.classList.remove('on'); setTimeout(() => { if (!sheetBg.classList.contains('on')) { sheetBg.hidden = true; sheet.innerHTML = ''; sheet.dataset.kind = ''; } }, 220);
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
function setTab(t) {
  tab = t; document.body.dataset.tab = t; store.tab = t; cache.set(store);
  for (const b of $$('[data-act=tab]')) { const on = b.dataset.k === t; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  $('#fab').setAttribute('aria-label', t === 'roteiros' ? 'Novo roteiro' : 'Adicionar lugar');
  if (map) setTimeout(() => map.resize(), 60);
  if (t === 'roteiros') renderRoteiros();
}

/* ---------- filtros e lista ---------- */
function matchQ(p, q) { return fold([p.nome, p.oferece, p.endereco, p.cidade, p.obs, p.epoca, CAT[p.cat].n, p.tags.map(t => '#' + t).join(' '), listCell(QUEM)(p.quem), listCell(CLIMA)(p.clima), listCell(ESTACAO)(p.estacao)].join(' ')).includes(q); }
function visible(f = F) {
  const q = fold(f.q).replace(/^#/, ''), big = 1e9;
  const r = places.filter(p => (f.st === 'todos' || p.status === f.st) && (!f.cat || p.cat === f.cat) &&
    (!f.tempo || (p.tempo && TI[p.tempo] <= TI[f.tempo])) && (f.custo === '' || (p.custo != null && p.custo <= +f.custo)) &&
    (!f.quem || p.quem.includes(f.quem)) && (!f.clima || p.clima.includes(f.clima)) && (!f.estacao || p.estacao.includes(f.estacao)) && (!f.tag || p.tags.includes(f.tag)) &&
    (!f.fav || p.fav) && (!f.aberto || openInfo(p.google)?.open) && (!f.evento || ((p.ate || p.inicio) && !(daysLeft(p.ate) < 0))) && (!q || matchQ(p, q)));
  const by = { recente: (a, b) => b.criadoEm.localeCompare(a.criadoEm), az: (a, b) => a.nome.localeCompare(b.nome, 'pt-BR'),
    perto: (a, b) => (distKm(a) ?? big) - (distKm(b) ?? big),
    acaba: (a, b) => { const x = daysLeft(a.ate), y = daysLeft(b.ate); return (x == null || x < 0 ? big : x) - (y == null || y < 0 ? big : y); },
    fav: (a, b) => (b.fav - a.fav) || b.criadoEm.localeCompare(a.criadoEm),
    nota: (a, b) => ((b.nota || 0) - (a.nota || 0)) || ((b.google?.r || 0) - (a.google?.r || 0)) };
  return r.sort(by[f.ord] || by.recente);
}
const withCoords = () => visible().filter(p => p.lat != null);
function tagsHTML(p, full = false) {
  const d = distKm(p), n = daysLeft(p.ate), at = ateTag(p), near = d != null && d * 1000 <= (store.prefs.near ?? 1000) && p.status === 'quero', oi = openInfo(p.google), t = [];
  if (near) t.push('<span class="close">perto de você</span>');
  if (oi && p.status === 'quero' && !full) t.push(`<span class="st ${oi.cls}">${esc(oi.label)}</span>`);
  if (at && !full) t.push(`<span class="${n != null && n >= 0 && n <= 7 ? 'warn' : ''}">${esc(at)}</span>`);
  if (d != null && !near && !full) t.push(`<span>${fmtDist(d)}</span>`);
  if (p.tempo) t.push(`<span>${TEMPO[TI[p.tempo]].n}</span>`);
  if (p.custo != null) t.push(`<span>${CUSTO[p.custo].s}</span>`);
  if (p.status === 'fui') t.push(`<span class="star">${p.nota ? '★ ' + p.nota : 'já fui'}</span>`);
  if (!full) for (const g of p.tags.slice(0, 2)) t.push(`<span class="ht">#${esc(g)}</span>`);
  return t.join('');
}
function cardHTML(p) {
  const c = CAT[p.cat], img = p.mini ? `<img src="${esc(p.mini)}" alt="">` : `<span>${c.e}</span>`;
  return `<article class="card${p.status === 'fui' ? ' done' : ''}${p.id === selId ? ' sel' : ''}" style="--c:${c.c}">
    <button class="cardmain" data-act="open" data-id="${esc(p.id)}"><span class="thumb">${img}</span>
      <span class="cb"><b class="cn">${esc(p.nome)}</b><span class="cm">${c.e} ${esc(c.s)}${p.cidade ? ' em ' + esc(p.cidade) : ''}</span><span class="tags">${tagsHTML(p)}</span></span></button>
    <button class="favb${p.fav ? ' on' : ''}" data-act="fav" data-id="${esc(p.id)}" aria-pressed="${p.fav}" aria-label="${p.fav ? 'Tirar dos favoritos' : 'Favoritar'} ${esc(p.nome)}">${IC.heart}</button></article>`;
}
function buildChips() {
  $('#cats').innerHTML = `<button class="chip" data-act="cat" data-k="">Tudo</button>` +
    [['fav', '⭐ Favoritos'], ['aberto', '🟢 Aberto agora'], ['evento', '⏳ Eventos']].map(([k, n]) => `<button class="chip q" data-act="qf" data-k="${k}">${n}</button>`).join('') +
    '<span class="sep" aria-hidden="true"></span>' + CATS.map(c => `<button class="chip" data-act="cat" data-k="${c.k}" style="--c:${c.c}">${c.e} ${esc(c.n)}</button>`).join('');
}
function todayHTML() {
  const it = [], hoje = ymd(), amanha = addDays(hoje, 1);
  for (const r of roteiros) r.dias.forEach((d, i) => { if (d.d === hoje || d.d === amanha) it.push(`<button class="hl" data-act="rot" data-id="${esc(r.id)}" data-i="${i}" style="--c:${lineColor(r.cor)}"><span class="hle">${esc(r.emoji)}</span><span><b>${d.d === hoje ? 'Hoje' : 'Amanhã'}: ${esc(r.nome)}</b><small>${plural(stopsOf(r, i).length, 'parada', 'paradas')}</small></span></button>`); });
  places.filter(p => p.status === 'quero').map(p => [daysLeft(p.ate), p]).filter(([n]) => n != null && n >= 0 && n <= 7).sort((a, b) => a[0] - b[0]).slice(0, 3)
    .forEach(([, p]) => it.push(`<button class="hl warn" data-act="open" data-id="${esc(p.id)}"><span class="hle">⏳</span><span><b>${esc(p.nome)}</b><small>${esc(cap(ateTag(p)))}</small></span></button>`));
  places.filter(p => p.status === 'quero' && distKm(p) != null && distKm(p) <= 2).sort((a, b) => distKm(a) - distKm(b)).slice(0, 2)
    .forEach(p => it.push(`<button class="hl perto" data-act="open" data-id="${esc(p.id)}"><span class="hle">📍</span><span><b>${esc(p.nome)}</b><small>Pertinho, a ${fmtDist(distKm(p))}</small></span></button>`));
  return it.join('');
}
function render() {
  const q = places.filter(p => p.status === 'quero').length, fu = places.length - q;
  $('#stats').textContent = places.length ? `${plural(q, 'lugar', 'lugares')} pra conhecer${fu ? `, ${fu} já ${fu === 1 ? 'visitado' : 'visitados'}` : ''}` : 'Seus lugares pra conhecer';
  for (const b of $$('#cats [data-act=cat]')) { const on = b.dataset.k === F.cat; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
  for (const b of $$('#cats [data-act=qf]')) { const on = !!F[b.dataset.k]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
  for (const b of $$('[data-act=st]')) { const on = b.dataset.k === F.st; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); const s = b.querySelector('small'); if (s) s.textContent = b.dataset.k === 'quero' ? q : fu; }
  const nf = ['tempo', 'custo', 'quem', 'clima', 'estacao', 'tag'].filter(k => F[k]).length + (F.ord !== 'recente' ? 1 : 0); $('#fcount').textContent = nf || '';
  const L = visible(), noC = L.filter(p => p.lat == null).length;
  $('#lhead').innerHTML = L.length ? `${plural(L.length, 'lugar', 'lugares')}${F.st === 'fui' ? (L.length === 1 ? ' visitado' : ' visitados') : F.st === 'todos' ? '' : ' pra conhecer'}${F.tag ? ` com <b>#${esc(F.tag)}</b> <button class="lnk" data-act="untag">tirar</button>` : ''}${noC ? `. ${noC} sem localização no mapa` : ''}` : '';
  $('#list').innerHTML = !places.length ? `<div class="empty"><span class="empty-e">🗺️</span><b>Sua lista está vazia</b><span>Comece por aquela dica que você salvou no Instagram ou no TikTok.</span><button class="btn" data-act="add">Adicionar o primeiro lugar</button><button class="btn ghost" data-act="descobrir">${IC.spark} Descobrir ideias</button></div>` :
    !L.length ? `<div class="empty"><b>Nada por aqui</b><span>${F.st === 'fui' ? 'Quando você marcar um lugar como visitado, ele aparece aqui.' : 'Nenhum lugar bate com esses filtros.'}</span><button class="btn ghost" data-act="clearAll">Limpar filtros</button></div>` :
    L.map(cardHTML).join('');
  const td = todayHTML(); $('#today').innerHTML = td; $('#today').hidden = !td;
  if (tab === 'roteiros') renderRoteiros();
  updateMarkers(); setSync(); checkNear();
  if (openId && !places.some(p => p.id === openId) && sheet.dataset.kind === 'detail' && !sheetBg.hidden) closeSheet();
}
let softT = 0; function renderSoft() { if (Date.now() - softT > 4000) { softT = Date.now(); render(); } }
function topTags(n = 8) { const c = new Map(); for (const p of places) for (const t of p.tags) c.set(t, (c.get(t) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]); }

/* ---------- filtros (folha) ---------- */
function openFilters() {
  const tags = topTags(14);
  openSheet(head('Filtros') +
    `<p class="lbl">Mostrar</p>${optsHTML('st', [['quero', 'Quero ir'], ['fui', 'Já fui'], ['todos', 'Todos']], F.st, { toggle: false })}
    <p class="lbl">Com quem</p>${optsHTML('quem', QUEM.map(q => [q.k, q.e + ' ' + q.n]), F.quem)}
    <p class="lbl">Clima</p>${optsHTML('clima', CLIMA.map(q => [q.k, q.e + ' ' + q.n]), F.clima)}
    <p class="lbl">Estação</p>${optsHTML('estacao', ESTACAO.map(q => [q.k, q.e + ' ' + q.n]), F.estacao)}
    ${tags.length ? `<p class="lbl">Hashtag</p>${optsHTML('tag', tags.map(t => [t, '#' + t]), F.tag)}` : ''}
    <p class="lbl">Cabe em quanto tempo?</p>${optsHTML('tempo', TEMPO.map(t => [t.k, t.n]), F.tempo)}
    <p class="lbl">Custo máximo</p>${optsHTML('custo', CUSTO.map((c, i) => [String(i), c.n + (i ? ' (' + c.s + ')' : '')]), F.custo)}
    <p class="lbl">Ordenar por</p>${optsHTML('ord', [['recente', 'Mais recentes'], ['perto', 'Mais perto de mim'], ['fav', 'Favoritos primeiro'], ['acaba', 'Acabam logo'], ['nota', 'Melhor nota'], ['az', 'A a Z']], F.ord, { toggle: false })}
    ${myPos ? '' : '<p class="hint">"Mais perto de mim" precisa da sua localização ligada.</p>'}
    <p class="hint">"Melhor nota" usa a nota que você deu nos lugares em que já foi. Vira o seu ranking.</p>
    <div class="row stickyb"><button type="button" class="btn ghost" data-s="clear">Limpar</button><button type="button" class="btn" data-s="apply" id="fApply">Ver lugares</button></div>`, 'filters');
  const cur = () => ({ ...F, st: optVal('st') || 'quero', quem: optVal('quem'), clima: optVal('clima'), estacao: optVal('estacao'), tag: optVal('tag'), tempo: optVal('tempo'), custo: optVal('custo'), ord: optVal('ord') || 'recente' });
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
  const ch = [...listNames(p.quem, QUEM), ...listNames(p.clima, CLIMA), ...listNames(p.estacao, ESTACAO)].map(x => `<span>${x.e} ${x.n}</span>`);
  const tg = p.tags.map(t => `<button class="ht" data-s="tag" data-t="${esc(t)}">#${esc(t)}</button>`);
  return ch.length || tg.length ? `<div class="blk"><h3>Combina com</h3><div class="tags">${ch.join('')}${tg.join('')}</div></div>` : '';
}
function openDetail(id, keep = false, back = null) {
  const p = places.find(x => x.id === id); if (!p) return; openId = id; const c = CAT[p.cat], d = distKm(p), g = p.google;
  const gal = p.fotos.length ? `<div class="galw"><div class="gal" id="gal" tabindex="0" aria-label="Fotos">${p.fotos.map((f, i) => `<img data-ph="${esc(f)}"${i === 0 && p.mini ? ` src="${esc(p.mini)}"` : ''} alt="Foto ${i + 1} de ${esc(p.nome)}">`).join('')}</div>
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
    ${blk('O que tem lá', p.oferece)}${hoursBlock(p)}${eventBlock(p)}${combinaBlock(p)}${blk('Melhor horário', p.epoca)}${blk('Suas anotações', p.obs, true)}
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
    if (s === 'tag') { F = { ...F, tag: b.dataset.t, st: 'todos' }; closeSheet(); setTab('lugares'); render(); }
    if (s === 'share') { const txt = `${c.e} ${p.nome}${where ? ` (${where})` : ''}\n${mapsHref(p)}`; if (navigator.share) navigator.share({ title: p.nome, text: txt }).catch(() => {}); else navigator.clipboard?.writeText(txt).then(() => toast('Copiado! É só colar na conversa.')); }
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

/* ---------- adicionar / editar ---------- */
function openForm(p, preset = null) {
  const ed = !!p, v = p || norm({ cat: F.cat, ...(preset || {}) });
  let fotos = [...v.fotos], added = [], removed = [], saved = false;
  let loc = v.lat != null ? { lat: v.lat, lng: v.lng } : null, placeId = v.placeId, mapsUrl = v.mapsUrl, google = v.google;
  const canPhoto = MODE === 'google', sugTags = topTags(10).filter(t => !v.tags.includes(t));
  openSheet(head(ed ? 'Editar lugar' : 'Novo lugar') +
    `<div class="gbox"><p><b>Buscar o lugar:</b> digite o nome e escolha na lista. Endereço, localização e horário vêm sozinhos.</p>
      <div id="pacHost"></div><div class="srch" id="osmSrch" hidden><input id="f_q" placeholder="Ex.: Beco do Batman, São Paulo" autocomplete="off" enterkeyhint="search"><button type="button" class="btn sm" data-s="geo">Buscar</button></div>
      <div id="geoRes" aria-live="polite"></div><p class="found" id="found" hidden></p></div>
    <label class="lbl" for="f_nome">Nome do lugar *</label><input id="f_nome" value="${esc(ed || preset ? v.nome : '')}" placeholder="Ex.: Livraria Megafauna" autocomplete="off"><p class="err" id="e_nome"></p>
    <p class="lbl">Categoria *</p>${optsHTML('cat', CATS.map(c => [c.k, c.e + ' ' + c.s, c.c]), ed || preset || F.cat ? v.cat : '')}<p class="hint" id="catHint"></p><p class="err" id="e_cat"></p>
    <label class="lbl" for="f_of">O que tem lá <small>(o prato, a exposição, o show…)</small></label><input id="f_of" value="${esc(v.oferece)}" placeholder="Ex.: rodízio de massas, exposição de fotografia">
    <div class="two"><div><label class="lbl" for="f_end">Endereço ou bairro</label><input id="f_end" value="${esc(v.endereco)}" placeholder="Ex.: Pinheiros"></div>
      <div><label class="lbl" for="f_cid">Cidade</label><input id="f_cid" value="${esc(v.cidade)}" placeholder="Ex.: São Paulo"></div></div>
    <details class="more"${!loc && ed ? ' open' : ''}><summary>Não achou na busca? Cole o link do Google Maps</summary>
      <input id="f_loc" value="" placeholder="Cole um link do Google Maps ou as coordenadas" autocomplete="off" style="margin-top:8px"><p class="hint" id="locSt"></p></details>
    <h3 class="fsec">Combina com</h3>
    <p class="lbl">Com quem</p>${optsHTML('quem', QUEM.map(q => [q.k, q.e + ' ' + q.n]), v.quem, { multi: true })}
    <p class="lbl">Clima</p>${optsHTML('clima', CLIMA.map(q => [q.k, q.e + ' ' + q.n]), v.clima, { multi: true })}<p class="hint">"Dia de chuva" é pra lugar coberto, que dá pra curtir mesmo chovendo.</p>
    <p class="lbl">Estação</p>${optsHTML('estacao', ESTACAO.map(q => [q.k, q.e + ' ' + q.n]), v.estacao, { multi: true })}<p class="hint">Deixe sem marcar se dá pra ir o ano todo.</p>
    <h3 class="fsec">Pra planejar</h3>
    <p class="lbl">Quanto tempo pede <small>(com a ida e a volta)</small></p>${optsHTML('tempo', TEMPO.map(t => [t.k, t.n]), v.tempo)}
    <p class="lbl">Quanto custa</p>${optsHTML('custo', CUSTO.map((c, i) => [String(i), c.n + (i ? ' (' + c.s + ')' : '')]), v.custo == null ? '' : String(v.custo))}
    <label class="lbl" for="f_ep">Melhor horário</label><input id="f_ep" value="${esc(v.epoca)}" placeholder="Ex.: sábado de manhã, pôr do sol, fugir de feriado">
    <label class="lbl" for="f_tags">Hashtags <small>(pra achar rápido)</small></label><input id="f_tags" value="${esc(v.tags.map(t => '#' + t).join(' '))}" placeholder="#rooftop #date #vegano" autocomplete="off">
    ${sugTags.length ? `<div class="tagsug">${sugTags.map(t => `<button type="button" class="chip sm" data-s="addtag" data-t="${esc(t)}">#${esc(t)}</button>`).join('')}</div>` : ''}
    <h3 class="fsec">Evento com data <small>(exposição, show, festival)</small></h3>
    <div class="two"><div><label class="lbl" for="f_ini">Começa em</label><input id="f_ini" type="date" value="${esc(v.inicio)}"></div><div><label class="lbl" for="f_ate">Termina em</label><input id="f_ate" type="date" value="${esc(v.ate)}"></div></div>
    <h3 class="fsec">Extras</h3>
    <label class="lbl" for="f_dica">Link da dica <small>(o post onde você viu)</small></label><input id="f_dica" value="${esc(v.dicaUrl)}" placeholder="https://www.instagram.com/…" inputmode="url" autocomplete="off">
    <p class="lbl">Fotos</p><div class="thumbs" id="thumbs"></div><p class="hint" id="fotoSt"></p>
    <label class="lbl" for="f_obs">Observações</label><textarea id="f_obs" placeholder="Ex.: reservar antes, ir com fome, estacionamento difícil…">${esc(v.obs)}</textarea>
    <label class="favrow"><input type="checkbox" id="f_fav"${v.fav ? ' checked' : ''}><span>${IC.heart} Favorito</span></label>
    <div class="row stickyb"><button type="button" class="btn ghost" data-s="close">Cancelar</button><button type="button" class="btn" data-s="save">${ed ? 'Salvar alterações' : 'Salvar lugar'}</button></div>`, 'form', true);
  const g = id => $('#' + id, sheet).value.trim();
  const catHint = () => { const c = CAT[optVal('cat')]; $('#catHint').textContent = c?.h ? 'Inclui: ' + c.h + '.' : ''; }; catHint();
  const showLoc = how => { const el = $('#found'); if (!loc) { el.hidden = true; return; } const d = distKm(loc); el.hidden = false; el.textContent = `${how || 'Localização marcada'}${d != null ? `, a ${fmtDist(d)} de você` : ''}.`; };
  if (loc) showLoc(ed ? 'Já está no mapa' : preset ? 'Achei no Google' : '');
  const locSt = () => { const el = $('#locSt'), val = g('f_loc'); if (!val) { el.textContent = 'Links curtos do celular não trazem a posição. No Google Maps, segure o dedo no lugar e copie os números.'; el.className = 'hint'; return; }
    const c = parseCoords(val); if (c) { loc = c; placeId = ''; google = null; mapsUrl = /[a-z]/i.test(val) ? fixUrl(val) : ''; showLoc('Localização marcada pelo link'); el.textContent = ''; } else { el.textContent = 'Não achei a posição nesse link. Tente copiar os números (ex.: -23.56, -46.69).'; el.className = 'hint warn'; } }; locSt();
  const thumbs = () => { $('#thumbs').innerHTML = fotos.map(f => `<div class="tb"><img data-ph="${esc(f)}" alt=""><button type="button" data-s="rmf" data-f="${esc(f)}" aria-label="Remover foto">×</button></div>`).join('') +
    (canPhoto && fotos.length < 8 ? '<label class="tb add2" aria-label="Adicionar fotos">+<input type="file" id="fotoIn" accept="image/*" multiple></label>' : '');
    hydrate($('#thumbs')); if (!canPhoto) $('#fotoSt').textContent = 'As fotos funcionam depois de configurar a conta Google (LEIA-ME).'; }; thumbs();
  const fillGoogle = place => {
    const x = fromGoogle(place);
    $('#f_nome').value = x.nome || g('f_nome'); $('#f_end').value = x.endereco; $('#f_cid').value = x.cidade;
    if (x.lat != null) loc = { lat: x.lat, lng: x.lng }; placeId = x.placeId; mapsUrl = x.mapsUrl; google = x.google;
    if (!optVal('cat') && x.cat) { setOpt('cat', x.cat); catHint(); }
    const oi = openInfo(google); showLoc('Achei no Google' + (oi ? `. ${oi.label}` : '')); $('#e_nome').textContent = '';
  };
  const POR_QUE = { semgoogle: 'O Google não carregou neste aparelho agora, então a busca usa o OpenStreetMap, que conhece menos lugares.', limite: 'A trava de buscas do Google deste mês chegou ao limite neste aparelho. Até o mês virar, a busca usa o OpenStreetMap, que conhece menos lugares.' };
  attachAutocomplete($('#pacHost', sheet), fillGoogle, why => { $('#osmSrch').hidden = false; if (POR_QUE[why]) $('#geoRes').innerHTML = `<p class="hint">${POR_QUE[why]}</p>`; });
  /* busca gratuita (OpenStreetMap), se o Google não estiver disponível */
  let geoList = [], gList = [], lastGeo = 0;
  async function geoSearch() {
    const out = $('#geoRes'), q = g('f_q') || [g('f_nome'), g('f_cid')].filter(Boolean).join(', ');
    if (!q) { out.innerHTML = '<p class="hint">Digite o nome do lugar pra buscar.</p>'; $('#f_q').focus(); return; }
    if (Date.now() - lastGeo < 1200) return; lastGeo = Date.now();
    out.innerHTML = '<p class="hint">Buscando…</p>';
    const c = myPos || lastPos;
    /* primeiro a busca do Google (dentro da trava de buscas); se não der, o OpenStreetMap */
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
    const st = $('#fotoSt'), list = [...files].slice(0, 8 - fotos.length);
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
  sheet.onclick = async e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close') closeSheet();
    if (s === 'geo') geoSearch();
    if (s === 'pick') pickGeo(+b.dataset.i);
    if (s === 'gpick') { const pl = gList[+b.dataset.i]; if (pl) { fillGoogle(pl); $('#geoRes').innerHTML = ''; } }
    if (s === 'addtag') { const inp = $('#f_tags'); inp.value = (inp.value.trim() + ' #' + b.dataset.t).trim(); b.remove(); }
    if (s === 'rmf') { const f = b.dataset.f; fotos = fotos.filter(x => x !== f); if (added.includes(f)) { added = added.filter(x => x !== f); deletePhoto(f); } else removed.push(f); thumbs(); }
    if (s === 'save') {
      $('#e_nome').textContent = g('f_nome') ? '' : 'Dê um nome ao lugar.'; $('#e_cat').textContent = optVal('cat') ? '' : 'Escolha uma categoria.';
      if (!g('f_nome')) { $('#f_nome').focus(); return; } if (!optVal('cat')) { $('#e_cat').scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
      b.disabled = true; b.textContent = 'Salvando…';
      let mini = v.mini; if (fotos[0] !== v.fotos[0]) { const bl = fotos[0] ? await blobOf(fotos[0]) : null; mini = bl ? await miniFrom(bl) : ''; }
      const cv = optVal('custo');
      const np = norm({ ...plain(v), id: ed ? v.id : newId(), nome: g('f_nome'), cat: optVal('cat'), oferece: g('f_of'), endereco: g('f_end'), cidade: g('f_cid'),
        lat: loc?.lat ?? null, lng: loc?.lng ?? null, placeId, mapsUrl, google, dicaUrl: fixUrl(g('f_dica')), tempo: optVal('tempo'), custo: cv === '' ? null : +cv,
        epoca: g('f_ep'), ate: g('f_ate'), inicio: g('f_ini'), obs: $('#f_obs').value.trim(), fotos, mini, status: ed ? v.status : 'quero', criadoEm: ed ? v.criadoEm : stamp(), atualizadoEm: stamp(),
        fav: $('#f_fav').checked, quem: optVals('quem'), clima: optVals('clima'), estacao: optVals('estacao'), tags: g('f_tags') });
      try { await savePlace(np); saved = true; for (const f of removed) deletePhoto(f); toast(ed ? 'Alterações salvas.' : 'Lugar salvo!'); openDetail(np.id); if (np.lat != null && mapMode.kind === 'normal') focusPlace(np, false, false); }
      catch (err) { console.error(err); b.disabled = false; b.textContent = ed ? 'Salvar alterações' : 'Salvar lugar'; toast(errMsg(err)); }
    }
  };
}

/* ---------- "O que fazer hoje": sugestão que pesa clima, horário, com quem, tempo, gasto e distância ---------- */
function scoreHoje(p, o, wx) {
  if (p.status !== 'quero') return null;
  const n = daysLeft(p.ate), ini = daysLeft(p.inicio); if (n != null && n < 0) return null; if (ini != null && ini > 0) return null;
  const T = o.tempo ? TI[o.tempo] : 9, C = o.custo === '' ? 3 : +o.custo, D = +o.dist || 0, d = distKm(p, aquiPos());
  if (p.tempo && TI[p.tempo] > T) return null; if (p.custo != null && p.custo > C) return null; if (D && d != null && d > D) return null;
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
  const est = estacaoAgora();
  if (p.estacao.length) { if (est && p.estacao.includes(est)) { w *= 1.4; why.push(['', est === 'verao' ? '🏖️ Clima de verão' : '🧣 Clima de inverno']); } else if (est) w *= .4; }
  if (o.quem && p.quem.length) { if (p.quem.includes(o.quem)) { const q = QUEM.find(x => x.k === o.quem); w *= 1.8; why.push(['', `${q.e} Bom ${o.quem === 'so' ? 'pra ir sozinho' : o.quem === 'dois' ? 'a dois' : 'em galera'}`]); } else w *= .35; }
  if (n != null && n <= 7) { w *= 3; why.push(['warn', `⏳ ${cap(ateTag(p))}`]); }
  if (ini === 0) { w *= 2; why.push(['', '🎉 Começa hoje']); }
  if (p.fav) { w *= 1.6; why.push(['', '⭐ Um dos seus favoritos']); }
  if (d != null) { w *= d < 5 ? 1.8 : d < 20 ? 1.3 : .8; why.push(['', `📍 A ${fmtDist(d)}`]); }
  return { p, w, why };
}
async function openHoje() {
  const o = Object.assign({ quem: '', tempo: '', custo: '3', dist: '' }, store.prefs.hoje);
  openSheet(head('O que fazer hoje') + `<p class="hjdate">${cap(diaLongo(ymd()))}</p><div id="hjWx" class="hjwx" aria-live="polite">Vendo a previsão do tempo…</div>
    <div id="hjOut" aria-live="polite"></div>
    <details class="more" id="hjAj"${o.quem || o.tempo || o.custo !== '3' || o.dist ? ' open' : ''}><summary>Ajustar: com quem, tempo, gasto e distância</summary>
      <p class="lbl">Com quem</p>${optsHTML('quem', [['', 'Tanto faz'], ...QUEM.map(q => [q.k, q.e + ' ' + q.n])], o.quem, { toggle: false })}
      <p class="lbl">Quanto tempo você tem</p>${optsHTML('tempo', [['', 'Tanto faz'], ...TEMPO.slice(0, 3).map(t => [t.k, t.n])], o.tempo, { toggle: false })}
      <p class="lbl">Quanto quer gastar</p>${optsHTML('custo', [['0', 'Nada'], ['1', 'Pouco'], ['2', 'Médio'], ['3', 'Tanto faz']], o.custo, { toggle: false })}
      <p class="lbl">Distância</p>${optsHTML('dist', [['', 'Tanto faz'], ['5', 'Até 5 km'], ['20', 'Até 20 km'], ['60', 'Até 60 km']], o.dist, { toggle: false })}
    </details>
    <div class="row"><button class="btn ghost" data-s="disc">${IC.spark} Quero lugares novos</button></div>`, 'hoje');
  let wx = null, list = [], i = 0, timer = null;
  const pos = aquiPos();
  try { const d = await Promise.race([weatherAt(pos), new Promise(r => setTimeout(() => r(null), 3000))]); wx = wxNow(d); } catch {}
  if (sheet.dataset.kind !== 'hoje') return;
  $('#hjWx').innerHTML = wx ? `<span class="wxe">${wx.e}</span><span><b>${wx.temp}° e ${esc(wx.n.toLowerCase())}</b><small>${wx.chuva ? `Chance de chuva de ${wx.prob}% nas próximas horas. Dei preferência pra lugares cobertos.` : wx.prob >= 30 ? `${wx.prob}% de chance de chuva nas próximas horas.` : 'Sem chuva prevista pras próximas horas.'}</small></span>` : '<small>Não consegui ver a previsão agora. A sugestão vai sem ela.</small>';
  const card = s => { const p = s.p, c = CAT[p.cat];
    return `<div class="ticket" style="--c:${c.c}"><div class="tk-top">${p.mini ? `<img src="${esc(p.mini)}" alt="">` : `<span>${c.e}</span>`}</div>
      <div class="tk-body"><span class="cm">${c.e} ${esc(c.s)}${p.cidade ? ' em ' + esc(p.cidade) : ''}</span><b class="tk-name">${esc(p.nome)}</b>${p.oferece ? `<p>${esc(p.oferece)}</p>` : ''}
        <div class="tags why">${s.why.slice(0, 5).map(([k, t]) => `<span class="${k ? 'st ' + k : ''}">${esc(t)}</span>`).join('')}</div></div>
      <div class="tk-act"><button class="btn" data-s="go" data-id="${esc(p.id)}">${IC.route} Bora! Ir até lá</button><button class="btn ghost" data-s="again">Outra ideia</button><button class="btn ghost" data-s="see" data-id="${esc(p.id)}">Detalhes</button></div></div>`; };
  const show = spin => {
    clearInterval(timer); const out = $('#hjOut'); if (!out) return;
    if (!list.length) { out.innerHTML = `<div class="empty"><b>${places.some(p => p.status === 'quero') ? 'Nada da sua lista cabe nisso hoje.' : 'Sua lista ainda está vazia.'}</b><span>${places.some(p => p.status === 'quero') ? 'Tente com mais tempo, mais distância, ou descubra lugares novos.' : 'Adicione lugares ou descubra ideias perto de você.'}</span></div>`; return; }
    const s = list[i];
    if (spin && list.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      let k = 0; out.innerHTML = `<div class="ticket spin"><div class="tk-top"><span>🎲</span></div><div class="tk-body"><b class="tk-name" id="hjName">…</b></div></div>`;
      const nm = $('#hjName'); timer = setInterval(() => { nm.textContent = list[Math.floor(Math.random() * list.length)].p.nome; if (++k > 10) { clearInterval(timer); fim(s); } }, 70);
    } else fim(s);
  };
  const fim = s => { const out = $('#hjOut'); if (!out) return; out.innerHTML = card(s);
    if (s.p.placeId && gOk() && (!s.p.google || Date.now() - s.p.google.t > 3 * 864e5)) refreshGoogle(s.p, 3).then(() => { const np = places.find(x => x.id === s.p.id); if (np && list[i]?.p.id === np.id && $('#hjOut')) { const ns = scoreHoje(np, cur(), wx); if (ns) { list[i] = ns; out.innerHTML = card(ns); } } }); };
  const cur = () => ({ quem: optVal('quem'), tempo: optVal('tempo'), custo: optVal('custo') || '3', dist: optVal('dist') });
  const roll = () => { const q = cur(); store.prefs.hoje = q; cache.set(store); list = places.map(p => scoreHoje(p, q, wx)).filter(Boolean).map(s => [Math.random() ** (1 / s.w), s]).sort((a, b) => b[0] - a[0]).map(x => x[1]); i = 0; show(true); };
  onClose = () => clearInterval(timer);
  sheet.onchange = roll;
  sheet.onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close') closeSheet();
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
  const tc = topCats(1)[0], tg = topTags(4), base = tc ? CAT[tc].q + (tg[0] ? ' ' + tg[0] : '') : 'lugares legais pra conhecer';
  const chips = [['minha', `✨ Com a minha cara`, base], ...CATS.map(c => [c.k, `${c.e} ${c.n}`, c.q]), ...tg.map(t => ['t-' + t, '#' + t, t])];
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
  const tags = topTags(8).map(t => '#' + t), quem = QUEM.map(q => [q, places.filter(p => p.quem.includes(q.k)).length]).sort((a, b) => b[1] - a[1]).filter(x => x[1]).map(x => x[0].n.toLowerCase());
  const ja = places.slice(0, 70).map(p => p.nome).join('; ');
  return `Uso um app pessoal pra guardar lugares que quero conhecer. Meus lugares ficam mais por ${topCity() || 'São Paulo'} e região. Me sugira 6 lugares ou eventos NOVOS na região que combinem comigo.
${cats.length ? `O que eu mais salvo: ${cats.join(', ')}.` : ''}${favs.length ? `\nMeus favoritos: ${favs.join(', ')}.` : ''}${amei.length ? `\nLugares em que fui e gostei: ${amei.join(', ')}.` : ''}${tags.length ? `\nMinhas hashtags: ${tags.join(' ')}.` : ''}${quem.length ? `\nCostumo ir: ${quem.join(', ')}.` : ''}
${ja ? `Já tenho salvos (não repita): ${ja}.` : ''}
Pesquise na internet pra garantir que a informação está atualizada: confira se o lugar está funcionando, o horário e, pra eventos e exposições, as datas. Pra cada sugestão, diga o nome, o bairro e a cidade, por que combina comigo, o horário ou as datas, a faixa de preço e o link oficial ou do Google Maps.`;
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

/* ---------- imagem do roteiro pra mandar pros amigos (formato de story, 1080 × 1920) ---------- */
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
const DAYC = ['#1B1B3A', '#F2462A', '#4338F2', '#12924F', '#DB2F78', '#008C9E'];
async function makePoster(r) {
  const W = 1080, H = 1920, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  try { await Promise.all(['700 84px Unbounded', '700 40px Figtree', '600 30px Figtree', '500 28px Figtree'].map(f => document.fonts.load(f))); } catch {}
  const bg = r.cor, dark = lum(bg) < .35, ink = dark ? '#FFFFFF' : '#1B1B3A';
  const dias = r.dias.map((d, i) => ({ d, i, st: stopsOf(r, i) })).filter(x => x.st.length);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  /* textura de pontinhos, como lambe-lambe */
  g.fillStyle = dark ? 'rgba(255,255,255,.10)' : 'rgba(27,27,58,.08)';
  for (let y = 36, row = 0; y < 470; y += 30, row++) for (let x = W - 400 + (row % 2) * 15; x < W - 24; x += 30) { g.beginPath(); g.arc(x, y, 4.5, 0, Math.PI * 2); g.fill(); }
  g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = ink;
  g.font = `112px ${EMOJI_FONT}`; g.fillText(r.emoji, 60, 196);
  g.font = '700 84px Unbounded, Figtree, sans-serif'; let y = 318;
  for (const l of wrapText(g, r.nome, W - 120, 3)) { g.fillText(l, 60, y); y += 98; }
  const ds = r.dias.map(d => d.d).filter(Boolean).sort();
  const quando = !ds.length ? '' : ds[0] === ds[ds.length - 1] ? cap(diaLongo(ds[0])) : `De ${diaCurto(ds[0])} a ${diaCurto(ds[ds.length - 1])}`;
  if (quando) { g.font = '700 42px Figtree, sans-serif'; g.fillText(fitText(g, quando, W - 120), 60, y + 4); y += 58; }
  const total = dias.reduce((a, x) => a + x.st.length, 0), legs = dias.map(x => legsKnown(r, x.i)).filter(Boolean).flat(), desloc = legs.reduce((a, l) => a + l[0], 0);
  g.font = '500 33px Figtree, sans-serif'; g.globalAlpha = .86;
  g.fillText(fitText(g, `${plural(total, 'parada', 'paradas')}${dias.length > 1 ? ` em ${dias.length} dias` : ''}${desloc ? `, ${fmtDur(desloc)} de ${MODO[r.modo].n.toLowerCase()} entre elas` : ''}`, W - 120), 60, y + 2);
  g.globalAlpha = 1; y += 34;
  /* mapa desenhado com o caminho de cada dia */
  const rows = total + (dias.length > 1 ? dias.length : 0), mx = 54, my = y + 22, mw = W - 108, mh = Math.max(380, Math.min(760, H - 226 - my - Math.min(rows, 12) * 116));
  g.save(); rrect(g, mx, my, mw, mh, 44); g.fillStyle = '#FFFFFF'; g.fill(); g.clip();
  g.strokeStyle = '#EEF0F6'; g.lineWidth = 2;
  for (let gx = mx + 30; gx < mx + mw; gx += 56) { g.beginPath(); g.moveTo(gx, my); g.lineTo(gx, my + mh); g.stroke(); }
  for (let gy = my + 30; gy < my + mh; gy += 56) { g.beginPath(); g.moveTo(mx, gy); g.lineTo(mx + mw, gy); g.stroke(); }
  const comC = dias.map(x => x.st.filter(s => s.p.lat != null));
  const paths = comC.map(st => (st.length > 1 && dayCache.get(dayKey(r, st))?.path) || st.map(s => ({ lat: s.p.lat, lng: s.p.lng })));
  const pts = [...comC.flat().map(s => ({ lat: s.p.lat, lng: s.p.lng })), ...paths.flat()];
  if (pts.length) {
    const lat0 = pts.reduce((a, p) => a + p.lat, 0) / pts.length, k = Math.cos(lat0 * Math.PI / 180), X = p => p.lng * k, Y = p => -p.lat;
    let x0 = Math.min(...pts.map(X)), x1 = Math.max(...pts.map(X)), y0 = Math.min(...pts.map(Y)), y1 = Math.max(...pts.map(Y));
    if (x1 - x0 < .004) { x0 -= .002; x1 += .002; } if (y1 - y0 < .004) { y0 -= .002; y1 += .002; }
    const pd = 86, s = Math.min((mw - 2 * pd) / (x1 - x0), (mh - 2 * pd) / (y1 - y0)), ox = mx + (mw - (x1 - x0) * s) / 2, oy = my + (mh - (y1 - y0) * s) / 2;
    const P = p => [ox + (X(p) - x0) * s, oy + (Y(p) - y0) * s];
    g.lineJoin = g.lineCap = 'round';
    paths.forEach((path, i) => { if (path.length < 2) return; const col = dias.length > 1 ? DAYC[i % DAYC.length] : lineColor(r.cor) === '#D18F00' ? '#1B1B3A' : lineColor(r.cor);
      for (const [w, c] of [[22, '#FFFFFF'], [11, col]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); path.forEach((p, j) => { const [a, b] = P(p); j ? g.lineTo(a, b) : g.moveTo(a, b); }); g.stroke(); } });
    g.textAlign = 'center'; g.textBaseline = 'middle';
    comC.forEach((st, i) => { const col = dias.length > 1 ? DAYC[i % DAYC.length] : '#1B1B3A';
      st.forEach((x, j) => { const [a, b] = P(x.p); g.beginPath(); g.arc(a, b, 27, 0, Math.PI * 2); g.fillStyle = col; g.fill(); g.lineWidth = 6; g.strokeStyle = '#FFFFFF'; g.stroke();
        g.fillStyle = '#FFFFFF'; g.font = '700 26px Unbounded, Figtree, sans-serif'; g.fillText(String(dias[i].st.indexOf(x) + 1), a, b + 1); }); });
  } else { g.fillStyle = '#9A9BB0'; g.font = '600 32px Figtree, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Os lugares ainda não têm localização', mx + mw / 2, my + mh / 2); }
  g.restore();
  /* lista de paradas como uma linha de metrô */
  y = my + mh + 56; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const avail = H - 160 - y, rh = Math.max(56, Math.min(118, Math.floor(avail / Math.max(1, rows)))), maxRows = Math.floor(avail / rh);
  let used = 0;
  for (const [i, x] of dias.entries()) {
    if (used >= maxRows) break;
    if (dias.length > 1) { g.fillStyle = DAYC[i % DAYC.length]; g.beginPath(); g.arc(78, y + rh * .5, 11, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.strokeStyle = '#FFFFFF'; g.stroke();
      g.fillStyle = ink; g.font = `700 ${Math.round(Math.min(40, rh * .4))}px Unbounded, Figtree, sans-serif`; g.fillText(fitText(g, `Dia ${x.i + 1}${x.d.d ? `, ${diaCurto(x.d.d)}` : ''}${x.d.t ? `: ${x.d.t}` : ''}`, W - 160), 104, y + rh * .64); y += rh; used++; }
    const n = Math.min(x.st.length, maxRows - used), cx = 98, rad = Math.min(25, rh * .27);
    if (n > 1) { g.strokeStyle = ink; g.lineWidth = 9; g.beginPath(); g.moveTo(cx, y + rh / 2); g.lineTo(cx, y + rh / 2 + (n - 1) * rh); g.stroke(); }
    for (let j = 0; j < n; j++) {
      const s = x.st[j], cy = y + rh / 2;
      g.beginPath(); g.arc(cx, cy, rad, 0, Math.PI * 2); g.fillStyle = ink; g.fill(); g.lineWidth = 5; g.strokeStyle = bg; g.stroke();
      g.fillStyle = bg; g.font = `700 ${Math.round(rad * .95)}px Unbounded, Figtree, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(j + 1), cx, cy + 1);
      g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = ink;
      g.font = `700 ${Math.round(rh * .36)}px Figtree, sans-serif`; g.fillText(fitText(g, `${s.h ? s.h + '  ' : ''}${s.p.nome}`, W - 210), 146, cy + rh * .02);
      g.globalAlpha = .8; g.font = `500 ${Math.round(rh * .26)}px Figtree, sans-serif`; g.fillText(fitText(g, `${CAT[s.p.cat].e} ${CAT[s.p.cat].s}${s.p.cidade ? ', ' + s.p.cidade : ''}`, W - 210), 146, cy + rh * .34); g.globalAlpha = 1;
      y += rh; used++;
    }
    if (n < x.st.length) { g.globalAlpha = .85; g.font = `600 ${Math.round(rh * .3)}px Figtree, sans-serif`; g.fillText(`e mais ${plural(x.st.length - n, 'parada', 'paradas')}`, 146, y + rh * .4); g.globalAlpha = 1; used = maxRows; }
  }
  g.fillStyle = ink; g.font = '700 54px Unbounded, Figtree, sans-serif'; g.fillText('Bora?', 60, H - 74);
  g.font = '600 28px Figtree, sans-serif'; g.globalAlpha = .75; g.textAlign = 'right'; g.fillText('feito no app Ainda vou', W - 60, H - 84); g.globalAlpha = 1; g.textAlign = 'left';
  return cv;
}
async function openShare(r) {
  openSheet(head('Compartilhar o roteiro') + `<div class="shprev" id="shp"><p class="hint">Montando a imagem…</p></div>
    <div class="row"><button class="btn" data-s="img" disabled>${IC.share} Enviar a imagem</button><a class="btn ghost" id="shdl" hidden>Baixar a imagem</a></div>
    <div class="row"><button class="btn ghost" data-s="txt">Enviar como texto, com a rota</button></div><p class="hint">O texto vai com a lista de paradas e o link da rota no Google Maps.</p>`, 'share');
  let file = null, url = '';
  onClose = () => { if (url) setTimeout(() => URL.revokeObjectURL(url), 1000); };
  sheet.onclick = async e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close') closeSheet();
    if (s === 'img' && file) { try { await navigator.share({ files: [file], title: r.nome, text: `${r.emoji} ${r.nome}` }); } catch {} }
    if (s === 'txt') { const t = roteiroTexto(r); if (navigator.share) { try { await navigator.share({ title: r.nome, text: t }); } catch {} } else { try { await navigator.clipboard.writeText(t); toast('Copiado! É só colar na conversa.'); } catch { toast('Não consegui copiar.'); } } }
  };
  try {
    for (const [i] of r.dias.entries()) { const st = stopsOf(r, i).filter(s => s.p.lat != null); if (st.length > 1 && !dayCache.has(dayKey(r, st)) && gOk() && podeUsar('rotas')) await dayRoute(r, i).catch(() => {}); }
    const cv = await makePoster(r), blob = await new Promise(res => cv.toBlob(res, 'image/png'));
    if (sheet.dataset.kind !== 'share') return;
    url = URL.createObjectURL(blob); file = new File([blob], `${slug(r.nome) || 'roteiro'}.png`, { type: 'image/png' });
    $('#shp').innerHTML = `<img src="${url}" alt="Imagem do roteiro ${esc(r.nome)}">`;
    const dl = $('#shdl'); dl.href = url; dl.download = file.name; dl.hidden = false;
    const bt = sheet.querySelector('[data-s=img]'); if (navigator.canShare?.({ files: [file] })) bt.disabled = false; else bt.hidden = true;
  } catch (e) { console.error(e); if ($('#shp')) $('#shp').innerHTML = '<p class="hint warn">Não consegui montar a imagem.</p>'; }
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
      roteiros: roteiros.map(r => ({ id: r.id, nome: r.nome, emoji: r.emoji, dias: r.dias.map((d, i) => { const st = stopsOf(r, i), f = st[0]?.p; return { d: d.d, n: st.length, h: st[0]?.h || '', lat: f?.lat ?? null, lng: f?.lng ?? null, primeiro: f?.nome || '' }; }) })) };
    await c.put('./__dados.json', new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json' } }));
  } catch (e) { console.warn(e); }
}

/* ---------- ajustes ---------- */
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
    <h3 class="fsec">De onde vêm as informações</h3><p class="hint">Mapa, rotas, horários, notas e telefones: Google. Previsão do tempo: Open-Meteo. Mapa reserva: OpenStreetMap. O horário de cada lugar é conferido de novo no Google quando a informação tem mais de uma semana.</p>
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
    if (s === 'copy') { const txt = JSON.stringify({ lugares: places.map(plain), roteiros: roteiros.map(plainR) }, null, 1); try { await navigator.clipboard.writeText(txt); toast('Copiado!'); } catch { const t = $('#bk'); t.hidden = false; t.value = txt; t.select(); } }
  };
}

/* ---------- toques na tela ---------- */
let qt; $('#q').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => { F.q = e.target.value; render(); }, 120); });
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el || sheet.contains(el) || $('#peek').contains(el)) return; const a = el.dataset.act;
  if (a === 'tab') setTab(el.dataset.k);
  if (a === 'hoje') openHoje();
  if (a === 'descobrir') openDescobrir();
  if (a === 'cat') { F.cat = el.dataset.k; render(); }
  if (a === 'qf') { F[el.dataset.k] = !F[el.dataset.k]; render(); }
  if (a === 'st') { F.st = el.dataset.k; render(); }
  if (a === 'untag') { F.tag = ''; render(); }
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
buildChips(); setTab(tab); render();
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
if (qs.get('lugar') || qs.get('roteiro')) setTimeout(() => { const l = qs.get('lugar'), r = qs.get('roteiro'); if (l && places.some(p => p.id === l)) openDetail(l); else if (r && roteiros.some(x => x.id === r)) openRoteiro(r); history.replaceState(null, '', location.pathname); }, 700);
})();
