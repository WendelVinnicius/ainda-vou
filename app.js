/* Ainda vou — app.js
   Mapa do Google (com o OpenStreetMap de reserva) com sua localização ao vivo, lista, filtros, sorteio de lugar,
   cadastro com busca do Google, fotos no seu Google Drive e dados numa planilha
   do Google Sheets que fica na sua conta. */
(() => {
'use strict';

/* ---------- configuração ---------- */
const CFG = window.AINDAVOU_CONFIG || {};
const okKey = v => typeof v === 'string' && v.trim() && !/COLE_AQUI/i.test(v);
const HAS_MAPS = okKey(CFG.MAPS_API_KEY), HAS_AUTH = okKey(CFG.OAUTH_CLIENT_ID);
/* trava de uso do Google: conta por mês, neste aparelho. Passou do limite, o app usa o mapa grátis até virar o mês.
   A cota grátis do Google é de 10.000 mapas e 10.000 buscas por mês; os limites daqui ficam bem abaixo disso. */
const LIM = { mapas: Math.max(0, Number(CFG.LIMITE_MAPAS_MES ?? 1500) || 0), buscas: Math.max(0, Number(CFG.LIMITE_BUSCAS_MES ?? 150) || 0) };
const USO_KEY = 'aindavou-uso-google', mesAtual = () => new Date().toISOString().slice(0, 7);
function uso() { try { const u = JSON.parse(localStorage.getItem(USO_KEY)); if (u && u.mes === mesAtual()) return { mapas: 0, buscas: 0, ...u }; } catch {} return { mes: mesAtual(), mapas: 0, buscas: 0 }; }
const podeUsar = tipo => uso()[tipo] < LIM[tipo];
function gastar(tipo) { const u = uso(); if (u[tipo] >= LIM[tipo]) return false; u[tipo]++; try { localStorage.setItem(USO_KEY, JSON.stringify(u)); } catch {} return true; }
const MODE = HAS_AUTH ? 'google' : 'local';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE = 'https://www.googleapis.com/drive/v3/files', SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const LS = 'aindavou:v2';

/* ---------- utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const str = x => x == null ? '' : String(x);
const num = x => { if (typeof x === 'number') return isFinite(x) ? x : null; const s = String(x ?? '').trim().replace(',', '.'); if (!s) return null; const n = Number(s); return isFinite(n) ? n : null; };
const httpsOnly = x => /^https:\/\//i.test(str(x).trim()) ? str(x).trim() : '';
const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const ymd = (t = new Date()) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
const stamp = (t = new Date()) => `${ymd(t)} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
const fmtDate = s => { const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; };
function fixUrl(s) { s = str(s).trim(); if (!s) return ''; if (/^https:\/\//i.test(s)) return s; if (/^http:\/\//i.test(s)) return 'https://' + s.slice(7); if (/^[\w-]+(\.[\w-]+)+(\/|$)/.test(s)) return 'https://' + s; return ''; }
function dateFrom(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + v * 864e5).toISOString().slice(0, 10);
  const s = str(v).trim(); let m = s.match(/^(\d{4})-(\d\d)-(\d\d)/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
}
function daysLeft(s) { if (!s) return null; const [y, m, d] = s.split('-').map(Number), t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((new Date(y, m - 1, d) - t) / 864e5); }
function ateTag(p) { const n = daysLeft(p.ate); if (n == null) return ''; if (n < 0) return 'já acabou'; if (n === 0) return 'acaba hoje'; if (n === 1) return 'acaba amanhã'; return n <= 30 ? `acaba em ${n} dias` : `até ${fmtDate(p.ate)}`; }
function parseCoords(s) {
  s = str(s).trim(); if (!s) return null;
  const m = s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) || s.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/) ||
    s.match(/[?&](?:q|query|ll|destination|center)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i) || s.match(/^\(?\s*(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)\s*\)?$/);
  if (!m) return null; const lat = +m[1], lng = +m[2]; return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/* ---------- categorias, tempo e custo ---------- */
const CATS = [
  { k: 'rest', n: 'Restaurantes', s: 'Restaurante', c: '#f2542d' },
  { k: 'cafe', n: 'Cafés e doces', s: 'Café e doces', c: '#b0662a' },
  { k: 'bar', n: 'Bares e festas', s: 'Bar e festa', c: '#8b45e8', h: 'bar, balada, show' },
  { k: 'cult', n: 'Cultura', s: 'Cultura', c: '#2f5bff', h: 'museu, exposição, teatro, cinema' },
  { k: 'loja', n: 'Livrarias e lojas', s: 'Livraria e loja', c: '#c98a00' },
  { k: 'nat', n: 'Natureza', s: 'Natureza', c: '#1f9d55', h: 'parque, trilha, praia, cachoeira' },
  { k: 'pass', n: 'Passeios', s: 'Passeio', c: '#009c9c', h: 'bairro, feira, mirante' },
  { k: 'viag', n: 'Viagens', s: 'Viagem', c: '#e23b7a', h: 'outra cidade ou país' }];
const CAT = Object.fromEntries(CATS.map(c => [c.k, c]));
const catFrom = v => { const f = fold(v); return CATS.find(c => c.k === f || fold(c.s) === f || fold(c.n) === f)?.k || ''; };
const TEMPO = [{ k: 'horas', n: 'Poucas horas' }, { k: 'meio', n: 'Meio dia' }, { k: 'dia', n: 'Dia inteiro' }, { k: 'fds', n: 'Fim de semana' }, { k: 'viagem', n: 'Viagem longa' }];
const TI = Object.fromEntries(TEMPO.map((t, i) => [t.k, i]));
const tempoFrom = v => { const f = fold(v); return TEMPO.find(t => t.k === f || fold(t.n) === f)?.k || ''; };
const CUSTO = [{ n: 'Grátis', s: 'Grátis' }, { n: 'Barato', s: '$' }, { n: 'Médio', s: '$$' }, { n: 'Caro', s: '$$$' }];
const custoFrom = v => { if (typeof v === 'number') return [0, 1, 2, 3].includes(v) ? v : null; const f = fold(v); if (!f) return null; const i = CUSTO.findIndex(c => fold(c.s) === f || fold(c.n) === f); return i >= 0 ? i : ([0, 1, 2, 3].includes(+f) ? +f : null); };
function catFromTypes(types) {
  const L = { cafe: ['cafe', 'coffee_shop', 'bakery', 'dessert_shop', 'ice_cream_shop', 'confectionery', 'tea_house', 'chocolate_shop', 'donut_shop', 'juice_shop', 'cafeteria', 'candy_store', 'dessert_restaurant'],
    bar: ['bar', 'pub', 'night_club', 'wine_bar', 'bar_and_grill', 'karaoke', 'cocktail_bar', 'brewery', 'event_venue', 'concert_hall', 'dance_hall', 'live_music_venue'],
    cult: ['museum', 'art_gallery', 'performing_arts_theater', 'movie_theater', 'cultural_center', 'library', 'historical_landmark', 'opera_house', 'art_studio', 'auditorium', 'planetarium', 'cultural_landmark', 'monument', 'historical_place'],
    nat: ['park', 'national_park', 'hiking_area', 'beach', 'campground', 'botanical_garden', 'garden', 'state_park', 'natural_feature', 'zoo', 'nature_preserve', 'mountain_peak', 'lake', 'river', 'waterfall', 'wildlife_park'],
    pass: ['tourist_attraction', 'plaza', 'observation_deck', 'amusement_park', 'aquarium', 'water_park', 'marina', 'visitor_center', 'market', 'farmers_market', 'neighborhood', 'sublocality'],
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

/* ---------- colunas da planilha ---------- */
const COLS = [['id', 'id'], ['nome', 'Nome'], ['cat', 'Categoria'], ['oferece', 'O que tem lá'], ['endereco', 'Endereço'], ['cidade', 'Cidade'], ['lat', 'Latitude'], ['lng', 'Longitude'],
  ['placeId', 'Place ID'], ['mapsUrl', 'Link do Maps'], ['dicaUrl', 'Link da dica'], ['tempo', 'Tempo'], ['custo', 'Custo'], ['epoca', 'Melhor época'], ['ate', 'Até quando'],
  ['obs', 'Observações'], ['fotos', 'Fotos'], ['status', 'Status'], ['nota', 'Nota'], ['visitadoEm', 'Visitado em'], ['criadoEm', 'Criado em'], ['atualizadoEm', 'Atualizado em'], ['mini', 'Miniatura']];
const HEAD = COLS.map(c => c[1]), KEYS = COLS.map(c => c[0]);
const colLetter = i => { let s = '', n = i + 1; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const keyOfHeader = h => COLS.find(c => fold(c[1]) === fold(h) || c[0] === str(h).trim())?.[0] || null;
const CELL = { cat: p => CAT[p.cat].s, tempo: p => p.tempo ? TEMPO[TI[p.tempo]].n : '', custo: p => p.custo == null ? '' : CUSTO[p.custo].s, fotos: p => p.fotos.join(' '),
  status: p => p.status === 'fui' ? 'Já fui' : 'Quero ir', lat: p => p.lat ?? '', lng: p => p.lng ?? '', nota: p => p.nota ?? '' };
const toRow = (p, keys) => keys.map(k => !k ? null : CELL[k] ? CELL[k](p) : str(p[k]));

function norm(d) {
  d = d || {}; let lat = num(d.lat), lng = num(d.lng);
  if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) lat = lng = null;
  const n = num(d.nota), mini = str(d.mini);
  return { id: str(d.id).trim(), nome: str(d.nome).trim() || 'Sem nome', cat: catFrom(d.cat) || 'pass', oferece: str(d.oferece), endereco: str(d.endereco), cidade: str(d.cidade),
    lat, lng, placeId: str(d.placeId), mapsUrl: httpsOnly(d.mapsUrl), dicaUrl: httpsOnly(d.dicaUrl), tempo: tempoFrom(d.tempo), custo: custoFrom(d.custo), epoca: str(d.epoca),
    ate: dateFrom(d.ate), obs: str(d.obs), fotos: (Array.isArray(d.fotos) ? d.fotos : str(d.fotos).split(/[\s,;]+/)).map(String).filter(x => /^[\w-]{6,}$/.test(x)).slice(0, 8),
    status: /fui|visit/.test(fold(d.status)) ? 'fui' : 'quero', nota: [1, 2, 3, 4, 5].includes(n) ? n : null, visitadoEm: dateFrom(d.visitadoEm),
    criadoEm: str(d.criadoEm), atualizadoEm: str(d.atualizadoEm), mini: /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(mini) ? mini : '' };
}
const plain = p => { const o = {}; for (const k of KEYS) o[k] = p[k]; return o; };

/* ---------- estado e cache no aparelho ---------- */
const cache = { get() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch { return {}; } }, set(o) { try { localStorage.setItem(LS, JSON.stringify(o)); } catch {} } };
const store = cache.get(); store.prefs = store.prefs || {};
let places = (store.places || []).map(norm).filter(p => p.id);
let F = { q: '', cat: '', st: 'quero', tempo: '', custo: '', ord: 'recente' };
let view = store.view === 'lista' ? 'lista' : 'mapa';
let myPos = null, lastPos = store.lastPos || null, selId = null;
let tok = store.tok && store.tok.exp > Date.now() ? store.tok : null;
const persist = () => { store.places = places.map(plain); cache.set(store); };

/* ---------- avisos ---------- */
let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3000); }
function showNote(m) { $('#noteTx').textContent = m; $('#note').hidden = false; }
const hideNote = () => { $('#note').hidden = true; };
function errMsg(e) {
  if (e?.code === 'popup_closed') return 'Login cancelado.';
  if (e?.code === 'popup_failed_to_open') return 'O navegador bloqueou a janela de login. Toque em "Entrar" de novo.';
  if (e?.code === 'scope') return 'Pra salvar, marque a permissão do Google Drive na tela de login.';
  if (e?.status === 403) return 'O Google recusou o acesso. Confira se as APIs do Sheets e do Drive estão ativadas (LEIA-ME).';
  if (e?.status === 429) return 'Muitos pedidos ao Google agora. Tente daqui a pouco.';
  if (!navigator.onLine) return 'Sem internet agora. Tente de novo quando conectar.';
  return 'Não consegui falar com o Google agora. Tente de novo.';
}

/* ---------- login Google (somente arquivos criados pelo app) ---------- */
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

/* ---------- planilha e pasta de fotos na conta Google ---------- */
const rng = (title, a1) => encodeURIComponent(`'${title.replace(/'/g, "''")}'!${a1}`);
async function findFile(kind, mime) {
  const q = `appProperties has { key='aindavou' and value='${kind}' } and trashed=false and mimeType='${mime}'`;
  const r = await gjson(`${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=5&spaces=drive`);
  return r.files?.[0]?.id || null;
}
async function ensureSheet(again = true) {
  try {
    let id = store.sheet?.id || await findFile('dados', 'application/vnd.google-apps.spreadsheet'), created = false;
    if (!id) { id = (await post(DRIVE + '?fields=id', { name: 'Ainda vou – meus lugares', mimeType: 'application/vnd.google-apps.spreadsheet', appProperties: { aindavou: 'dados' } })).id; created = true; }
    const meta = await gjson(`${SHEETS}/${id}?fields=sheets.properties(sheetId,title)`);
    const tabs = meta.sheets.map(s => s.properties);
    const tab = tabs.find(s => s.sheetId === store.sheet?.gid) || tabs.find(s => s.title === 'Lugares') || tabs[0];
    if (created) {
      await post(`${SHEETS}/${id}:batchUpdate`, { requests: [
        { updateSheetProperties: { properties: { sheetId: tab.sheetId, title: 'Lugares', gridProperties: { frozenRowCount: 1 } }, fields: 'title,gridProperties.frozenRowCount' } },
        { repeatCell: { range: { sheetId: tab.sheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } }] });
      tab.title = 'Lugares';
      await post(`${SHEETS}/${id}/values/${rng('Lugares', 'A1:' + colLetter(HEAD.length - 1) + '1')}?valueInputOption=RAW`, { values: [HEAD] }, 'PUT');
    }
    store.sheet = { id, gid: tab.sheetId, title: tab.title }; cache.set(store); return store.sheet;
  } catch (e) {
    if (again && store.sheet?.id && (e.status === 404 || e.status === 403)) { delete store.sheet; cache.set(store); return ensureSheet(false); }
    throw e;
  }
}
async function ensureFolder() {
  if (store.folderId) return store.folderId;
  let id = await findFile('fotos', 'application/vnd.google-apps.folder');
  if (!id) id = (await post(DRIVE + '?fields=id', { name: 'Ainda vou – fotos', mimeType: 'application/vnd.google-apps.folder', appProperties: { aindavou: 'fotos' } })).id;
  store.folderId = id; cache.set(store); return id;
}
async function readAll() {
  const s = await ensureSheet();
  const r = await gjson(`${SHEETS}/${s.id}/values/${rng(s.title, 'A1:ZZ')}?valueRenderOption=UNFORMATTED_VALUE`);
  const rows = r.values || [];
  let keys = (rows[0] || []).map(keyOfHeader);
  if (!keys.includes('nome')) {
    keys = KEYS.slice();
    await post(`${SHEETS}/${s.id}/values/${rng(s.title, 'A1:' + colLetter(HEAD.length - 1) + '1')}?valueInputOption=RAW`, { values: [HEAD] }, 'PUT');
  }
  s.keys = keys;
  const list = [], fix = [], idCol = keys.indexOf('id');
  rows.slice(1).forEach((row, i) => {
    const o = {}; keys.forEach((k, j) => { if (k) o[k] = row[j]; });
    if (!str(o.nome).trim() && !str(o.id).trim()) return;
    const p = norm(o);
    if (!p.id && idCol >= 0) { p.id = newId(); fix.push({ range: `'${s.title.replace(/'/g, "''")}'!${colLetter(idCol)}${i + 2}`, values: [[p.id]] }); }
    if (!p.id) return;
    p._row = i + 2; list.push(p);
  });
  if (fix.length) await post(`${SHEETS}/${s.id}/values:batchUpdate`, { valueInputOption: 'RAW', data: fix });
  return list;
}
async function writePlace(p) {
  const list = await readAll(), s = store.sheet, keys = s.keys, ex = list.find(x => x.id === p.id), row = toRow(p, keys);
  if (ex) await post(`${SHEETS}/${s.id}/values/${rng(s.title, `A${ex._row}:${colLetter(keys.length - 1)}${ex._row}`)}?valueInputOption=RAW`, { values: [row] }, 'PUT');
  else await post(`${SHEETS}/${s.id}/values/${rng(s.title, 'A1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: [row] });
}
async function eraseRow(id) {
  const list = await readAll(), ex = list.find(x => x.id === id), s = store.sheet; if (!ex) return;
  await post(`${SHEETS}/${s.id}:batchUpdate`, { requests: [{ deleteDimension: { range: { sheetId: s.gid, dimension: 'ROWS', startIndex: ex._row - 1, endIndex: ex._row } } }] });
}

/* ---------- salvar, apagar, sincronizar ---------- */
let syncing = 0, lastSync = 0;
async function savePlace(p) {
  const prev = places; places = places.filter(x => x.id !== p.id).concat(p); persist(); render();
  if (MODE !== 'google') return;
  syncing++; setSync();
  try { await writePlace(p); } catch (e) { places = prev; persist(); render(); throw e; } finally { syncing--; setSync(); }
  sync();
}
async function deletePlace(p) {
  const prev = places; places = places.filter(x => x.id !== p.id); persist(); render();
  if (MODE !== 'google') return;
  syncing++; setSync();
  try { await eraseRow(p.id); for (const f of p.fotos) await deletePhoto(f); } catch (e) { places = prev; persist(); render(); throw e; } finally { syncing--; setSync(); }
}
async function sync(loud) {
  if (MODE !== 'google' || !haveToken()) { setSync(); return; }
  syncing++; setSync();
  try { places = await readAll(); lastSync = Date.now(); persist(); render(); hideNote(); if (loud) toast('Tudo sincronizado.'); }
  catch (e) { console.error(e); if (loud) toast(errMsg(e)); }
  finally { syncing--; setSync(); }
}
function setSync() {
  const b = $('#sync'); if (MODE !== 'google') { b.hidden = true; return; }
  b.hidden = false; b.className = 'sync';
  if (!haveToken()) { b.classList.add('login'); b.textContent = 'Entrar'; b.setAttribute('aria-label', 'Entrar com a conta Google pra sincronizar'); }
  else if (syncing) { b.classList.add('busy'); b.innerHTML = '<i></i>Salvando…'; b.setAttribute('aria-label', 'Sincronizando'); }
  else { b.innerHTML = '<i></i>Na nuvem'; b.setAttribute('aria-label', 'Sincronizado. Toque pra atualizar'); }
}

/* ---------- fotos ---------- */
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
function hydrate(root) { for (const img of root.querySelectorAll('img[data-ph]')) photoURL(img.dataset.ph).then(u => { if (u) img.src = u; else img.closest('.needlogin')?.removeAttribute('hidden'); }); }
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

/* ---------- distância ---------- */
function distKm(p, from = myPos) {
  if (!from || p?.lat == null || p?.lng == null) return null;
  const R = 6371, k = Math.PI / 180, a = (p.lat - from.lat) * k, b = (p.lng - from.lng) * k;
  const h = Math.sin(a / 2) ** 2 + Math.cos(from.lat * k) * Math.cos(p.lat * k) * Math.sin(b / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
const fmtDist = d => d == null ? '' : d < 1 ? `${Math.max(10, Math.round(d * 100) * 10)} m` : d < 10 ? `${d.toFixed(1).replace('.', ',')} km` : `${Math.round(d).toLocaleString('pt-BR')} km`;

/* ---------- filtros e lista ---------- */
function visible(f = F) {
  const q = fold(f.q), big = 1e9;
  const r = places.filter(p => (f.st === 'todos' || p.status === f.st) && (!f.cat || p.cat === f.cat) &&
    (!f.tempo || (p.tempo && TI[p.tempo] <= TI[f.tempo])) && (f.custo === '' || (p.custo != null && p.custo <= +f.custo)) &&
    (!q || fold([p.nome, p.oferece, p.endereco, p.cidade, p.obs, p.epoca, CAT[p.cat].n].join(' ')).includes(q)));
  const by = { recente: (a, b) => b.criadoEm.localeCompare(a.criadoEm), az: (a, b) => a.nome.localeCompare(b.nome, 'pt-BR'),
    perto: (a, b) => (distKm(a) ?? big) - (distKm(b) ?? big),
    acaba: (a, b) => { const x = daysLeft(a.ate), y = daysLeft(b.ate); return (x == null || x < 0 ? big : x) - (y == null || y < 0 ? big : y); } };
  return r.sort(by[f.ord] || by.recente);
}
const withCoords = () => visible().filter(p => p.lat != null);
function tagsHTML(p) {
  const d = distKm(p), n = daysLeft(p.ate), at = ateTag(p), near = d != null && d * 1000 <= (store.prefs.near ?? 1000) && p.status === 'quero';
  return (near ? '<span class="close">perto de você</span>' : '') +
    [p.tempo && TEMPO[TI[p.tempo]].n, p.custo != null && CUSTO[p.custo].s, d != null && !near && fmtDist(d)].filter(Boolean).map(t => `<span>${esc(t)}</span>`).join('') +
    (at ? `<span class="${n != null && n >= 0 && n <= 14 ? 'warn' : ''}">${esc(at)}</span>` : '') +
    (p.status === 'fui' ? `<span class="star">${p.nota ? '★ ' + p.nota : 'já fui'}</span>` : '');
}
const initial = p => esc((p.nome.trim()[0] || '?').toUpperCase());
function cardHTML(p) {
  const c = CAT[p.cat], img = p.mini ? `<img src="${esc(p.mini)}" alt="">` : initial(p);
  return `<button class="card${p.status === 'fui' ? ' done' : ''}${p.id === selId ? ' sel' : ''}" data-act="open" data-id="${esc(p.id)}"><div class="thumb" style="--c:${c.c}">${img}</div>
  <div class="cb"><b class="cn">${esc(p.nome)}</b><span class="cm"><i class="dot" style="--c:${c.c}"></i>${esc(c.s)}${p.cidade ? ' · ' + esc(p.cidade) : ''}</span><span class="tags">${tagsHTML(p)}</span></div></button>`;
}
function buildCats() { $('#cats').innerHTML = [{ k: '', n: 'Tudo' }, ...CATS].map(c => `<button class="chip" data-act="cat" data-k="${c.k}">${c.k ? `<i class="dot" style="--c:${c.c}"></i>` : ''}${esc(c.n)}</button>`).join(''); }
function render() {
  const q = places.filter(p => p.status === 'quero').length, fu = places.length - q;
  $('#stats').textContent = places.length ? `${q} pra conhecer · ${fu} já fui` : 'Seus lugares pra conhecer';
  for (const b of document.querySelectorAll('#cats .chip')) { const on = b.dataset.k === F.cat; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
  const nf = (F.tempo ? 1 : 0) + (F.custo !== '' ? 1 : 0) + (F.ord !== 'recente' ? 1 : 0) + (F.st !== 'quero' ? 1 : 0); $('#fcount').textContent = nf || '';
  const L = visible(), noC = L.filter(p => p.lat == null).length;
  $('#lhead').textContent = L.length ? `${L.length} lugar${L.length === 1 ? '' : 'es'}${F.st === 'fui' ? ' já visitados' : F.st === 'todos' ? '' : ' pra conhecer'}${noC ? ` · ${noC} sem localização no mapa` : ''}` : '';
  $('#list').innerHTML = !places.length ? `<div class="empty"><b>Nenhum lugar salvo ainda</b><span>Comece por aquela dica que você salvou no Instagram ou no TikTok.</span><button class="btn" data-act="add">Adicionar o primeiro</button></div>` :
    !L.length ? `<div class="empty"><b>Nada por aqui</b><span>${F.st === 'fui' ? 'Quando você marcar um lugar como visitado, ele aparece aqui.' : 'Nenhum lugar bate com esses filtros.'}</span><button class="btn ghost" data-act="clearAll">Limpar filtros</button></div>` :
    L.map(cardHTML).join('');
  updateMarkers(); setSync(); checkNear();
  if (openId && !places.some(p => p.id === openId) && sheet.dataset.kind === 'detail' && !sheetBg.hidden) closeSheet();
}
let softT = 0; function renderSoft() { if (Date.now() - softT > 4000) { softT = Date.now(); render(); } }
function setView(v) { view = v; document.body.dataset.view = v; if (v === 'mapa' && map) setTimeout(() => map.resize(), 60); store.view = v; cache.set(store); for (const b of document.querySelectorAll('[data-act=view]')) { const on = b.dataset.k === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } }

/* ---------- mapa: Google Maps, com OpenStreetMap de reserva automática ---------- */
let map = null, markers = new Map(), sigs = new Map(), googleFailed = false;
function showMapMsg(t, m) { const el = $('#mapMsg'); el.innerHTML = `<div><b>${esc(t)}</b><span>${esc(m)}</span></div>`; el.hidden = false; }
const pinHTML = p => `<div class="pin${p.status === 'fui' ? ' done' : ''}${p.id === selId ? ' on' : ''}" style="--c:${CAT[p.cat].c}"><span>${initial(p)}</span></div>`;
const startPos = () => myPos || lastPos || centerOfPlaces() || { lat: -23.55, lng: -46.73 };
const onMapClick = () => { if (selId) { selId = null; render(); } };
function freshHost() { const host = document.createElement('div'); host.className = 'maphost'; $('#map').replaceChildren(host); return host; }
function bootMaps() {
  /* carregador oficial do Google Maps (importLibrary) */
  ((g) => { var h, a, k, p = 'The Google Maps JavaScript API', c = 'google', l = 'importLibrary', q = '__ib__', m = document, b = window; b = b[c] || (b[c] = {}); var d = b.maps || (b.maps = {}), r = new Set, e = new URLSearchParams, u = () => h || (h = new Promise(async (f, n) => { await (a = m.createElement('script')); e.set('libraries', [...r] + ''); for (k in g) e.set(k.replace(/[A-Z]/g, t => '_' + t[0].toLowerCase()), g[k]); e.set('callback', c + '.maps.' + q); a.src = `https://maps.${c}apis.com/maps/api/js?` + e; d[q] = f; a.onerror = () => h = n(Error(p + ' could not load.')); a.nonce = m.querySelector('script[nonce]')?.nonce || ''; m.head.append(a); })); d[l] ? console.warn(p + ' only loads once. Ignoring:', g) : d[l] = (f, ...n) => r.add(f) && u().then(() => d[l](f, ...n)); })({ key: CFG.MAPS_API_KEY, v: 'weekly', language: 'pt-BR', region: 'BR' });
}
async function googleEngine(start, zoom) {
  bootMaps();
  const [{ Map: GMap }, { AdvancedMarkerElement: AME }, { LatLngBounds, ControlPosition }] = await Promise.all([google.maps.importLibrary('maps'), google.maps.importLibrary('marker'), google.maps.importLibrary('core')]);
  if (googleFailed) throw new Error('chave recusada');
  const m = new GMap(freshHost(), { center: start, zoom, mapId: okKey(CFG.MAP_ID) ? CFG.MAP_ID : 'DEMO_MAP_ID', disableDefaultUI: true, zoomControl: true, zoomControlOptions: { position: ControlPosition?.LEFT_BOTTOM ?? 10 }, fullscreenControl: false, clickableIcons: false, gestureHandling: 'greedy', colorScheme: 'FOLLOW_SYSTEM' });
  m.addListener('click', onMapClick);
  const node = p => { const d = document.createElement('div'); d.innerHTML = pinHTML(p); return d.firstElementChild; };
  let me = null;
  return { kind: 'google',
    center(lat, lng, z) { m.panTo({ lat, lng }); if (z != null) m.setZoom(z); },
    zoom() { return m.getZoom() ?? 13; },
    fit(pts) { if (pts.length === 1) { m.setCenter(pts[0]); m.setZoom(15); return; } const b = new LatLngBounds(); pts.forEach(q => b.extend(q)); m.fitBounds(b, 60); google.maps.event.addListenerOnce(m, 'idle', () => { if (m.getZoom() > 16) m.setZoom(16); }); },
    marker(p, onClick) { const mk = new AME({ map: m, position: { lat: p.lat, lng: p.lng }, content: node(p), title: p.nome, gmpClickable: true }); if (mk.addEventListener) mk.addEventListener('gmp-click', onClick); else mk.addListener('click', onClick);
      return { update(q) { mk.position = { lat: q.lat, lng: q.lng }; mk.content = node(q); mk.title = q.nome; mk.zIndex = q.id === selId ? 999 : null; }, remove() { mk.map = null; } }; },
    me(pos) { if (!me) { const d = document.createElement('div'); d.className = 'me'; me = new AME({ map: m, position: pos, content: d, title: 'Você está aqui', zIndex: 1000 }); } else me.position = pos; },
    resize() {} };
}
function osmEngine(start, zoom) {
  const m = L.map(freshHost(), { zoomControl: false, attributionControl: true, worldCopyJump: true }).setView([start.lat, start.lng], zoom);
  L.control.zoom({ position: 'bottomleft', zoomInTitle: 'Aproximar', zoomOutTitle: 'Afastar' }).addTo(m);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
  m.on('click', onMapClick);
  const icon = p => L.divIcon({ className: 'pinwrap', html: pinHTML(p), iconSize: [32, 32], iconAnchor: [16, 38] });
  let me = null;
  return { kind: 'osm',
    center(lat, lng, z) { m.setView([lat, lng], z ?? m.getZoom()); },
    zoom() { return m.getZoom(); },
    fit(pts) { m.fitBounds(L.latLngBounds(pts.map(q => [q.lat, q.lng])), { padding: [50, 50], maxZoom: 15 }); },
    marker(p, onClick) { const mk = L.marker([p.lat, p.lng], { icon: icon(p), title: p.nome, keyboard: true }).addTo(m); mk.on('click', onClick);
      return { update(q) { mk.setLatLng([q.lat, q.lng]); mk.setIcon(icon(q)); mk.setZIndexOffset(q.id === selId ? 1000 : 0); }, remove() { mk.remove(); } }; },
    me(pos) { if (!me) me = L.marker([pos.lat, pos.lng], { icon: L.divIcon({ className: 'pinwrap', html: '<div class="me"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }), interactive: false, keyboard: false, zIndexOffset: 2000 }).addTo(m); else me.setLatLng([pos.lat, pos.lng]); },
    resize() { m.invalidateSize(); } };
}
function afterMap() { $('#mapMsg').hidden = true; markers.clear(); sigs.clear(); updateMarkers(); placeMe(); if (!myPos && !lastPos && withCoords().length) fitAll(); }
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
function centerOfPlaces() { const c = places.filter(p => p.lat != null); if (!c.length) return null; return { lat: c.reduce((s, p) => s + p.lat, 0) / c.length, lng: c.reduce((s, p) => s + p.lng, 0) / c.length }; }
function fitAll() { const pts = withCoords().map(p => ({ lat: p.lat, lng: p.lng })); if (!map || !pts.length) return; if (myPos) pts.push(myPos); map.fit(pts); }
function updateMarkers() {
  if (!map) return;
  const want = new Map(withCoords().map(p => [p.id, p]));
  for (const [id, h] of markers) if (!want.has(id)) { h.remove(); markers.delete(id); sigs.delete(id); }
  for (const [id, p] of want) {
    const sig = [p.lat, p.lng, p.cat, p.status, p.nome, id === selId].join('|'); if (sigs.get(id) === sig) continue;
    let h = markers.get(id);
    if (!h) { h = map.marker(p, () => { selId = id; render(); openDetail(id); }); markers.set(id, h); }
    h.update(p); sigs.set(id, sig);
  }
}
function focusPlace(p, zoom = true) {
  selId = p.id; render();
  if (!map || p.lat == null) return;
  if (view !== 'mapa' && innerWidth < 900) setView('mapa');
  map.center(p.lat, p.lng, zoom ? Math.max(map.zoom(), 15) : undefined);
}

/* ---------- localização ao vivo ---------- */
let watchId = null, centeredOnce = false, nearId = null; const nearShown = new Set();
function placeMe() {
  if (map && myPos) map.me(myPos);
}
function startGeo(ask) {
  if (!('geolocation' in navigator)) { if (ask) toast('Este aparelho não informa a localização.'); return; }
  if (watchId != null) { if (ask && myPos && map) map.center(myPos.lat, myPos.lng, 15); return; }
  watchId = navigator.geolocation.watchPosition(pos => {
    myPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    if (!lastPos || distKm(myPos, lastPos) > .3) { lastPos = myPos; store.lastPos = myPos; cache.set(store); }
    $('#locBtn').classList.add('on'); placeMe();
    if (map && (!centeredOnce || ask)) { centeredOnce = true; ask = false; if (!selId) map.center(myPos.lat, myPos.lng, Math.max(map.zoom(), 14)); }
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
  const msg = `Você está a ${fmtDist(d / 1000)} de ${p.nome}!`;
  $('#nearTx').textContent = msg; $('#near').hidden = false;
  if (view === 'lista' && innerWidth < 900) toast(msg);
  try { navigator.vibrate?.(80); } catch {}
}

/* ---------- folhas ---------- */
const sheetBg = $('#sheetBg'), sheet = $('#sheet'); let sticky = false, onClose = null, openId = null;
function openSheet(html, kind, isSticky = false) {
  const f = onClose; onClose = null; if (f) f(true);
  sheet.innerHTML = html; sheet.dataset.kind = kind; sticky = isSticky; sheet.onclick = sheet.onchange = sheet.oninput = null;
  sheetBg.hidden = false; requestAnimationFrame(() => sheetBg.classList.add('on')); sheet.scrollTop = 0;
  setTimeout(() => sheet.querySelector('.x')?.focus({ preventScroll: true }), 60);
}
function closeSheet() {
  const f = onClose; onClose = null; f && f(false); openId = null;
  sheetBg.classList.remove('on'); setTimeout(() => { if (!sheetBg.classList.contains('on')) { sheetBg.hidden = true; sheet.innerHTML = ''; sheet.dataset.kind = ''; } }, 220);
}
sheetBg.addEventListener('click', e => { if (e.target === sheetBg && !sticky) closeSheet(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheetBg.hidden && !sticky) closeSheet(); });
const head = (t, extra = '') => `<div class="sh">${t ? `<h2>${t}</h2>` : extra}<button class="x" data-s="close" aria-label="Fechar">×</button></div>`;
function optsHTML(name, items, val, toggle = true) {
  return `<div class="opts" data-name="${name}"${toggle ? ' data-toggle' : ''} role="group">${items.map(([v, l, c]) => { const on = String(v) === String(val ?? '');
    return `<button type="button" class="chip${on ? ' on' : ''}" data-v="${esc(v)}" aria-pressed="${on}">${c ? `<i class="dot" style="--c:${c}"></i>` : ''}${esc(l)}</button>`; }).join('')}</div>`;
}
const optVal = name => sheet.querySelector(`.opts[data-name="${name}"] .on`)?.dataset.v ?? '';
function setOpt(name, v) { const g = sheet.querySelector(`.opts[data-name="${name}"]`); if (!g) return; for (const b of g.children) { const on = b.dataset.v === String(v); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } }
sheet.addEventListener('click', e => {
  const b = e.target.closest('.opts button'); if (!b) return; const g = b.parentElement, was = b.classList.contains('on');
  for (const x of g.children) { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); }
  if (!(was && g.hasAttribute('data-toggle'))) { b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); }
  g.dispatchEvent(new Event('change', { bubbles: true }));
});
const mapsHref = p => p.mapsUrl || 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([p.nome, p.endereco, p.cidade].filter(Boolean).join(', ') || `${p.lat},${p.lng}`) + (p.placeId ? '&query_place_id=' + encodeURIComponent(p.placeId) : '');
const dirHref = p => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(p.lat != null ? `${p.lat},${p.lng}` : [p.nome, p.endereco, p.cidade].filter(Boolean).join(', ')) + (p.placeId ? '&destination_place_id=' + encodeURIComponent(p.placeId) : '');
const coverHTML = p => p.mini ? `<img class="cover" src="${esc(p.mini)}" alt="">` : `<div class="ph" style="--c:${CAT[p.cat].c}">${initial(p)}</div>`;
/* ações que mudam dados pedem login antes (no mesmo toque, pra janela do Google abrir) */
function needAuth(fn) { if (MODE !== 'google' || haveToken()) return fn(); ensureToken().then(() => { sync(); fn(); }, e => toast(errMsg(e))); }

/* ---------- sortear ---------- */
function pick(q) {
  const T = q.tempo ? TI[q.tempo] : 9, C = q.custo === '' ? 3 : +q.custo, D = +q.dist || 0;
  return places.filter(p => p.status === 'quero' && (!q.cat || p.cat === q.cat) && (!p.tempo || TI[p.tempo] <= T) && (p.custo == null || p.custo <= C) && !(daysLeft(p.ate) < 0) &&
      (!D || !myPos || (distKm(p) != null && distKm(p) <= D)))
    .map(p => { const n = daysLeft(p.ate), d = distKm(p); let w = 1; if (n != null && n <= 14) w *= 3; if (d != null) w *= d < 5 ? 1.8 : d < 20 ? 1.4 : 1; return [Math.random() ** (1 / w), p]; })
    .sort((a, b) => b[0] - a[0]).map(x => x[1]);
}
function openRandom() {
  const o = Object.assign({ dist: '', tempo: '', custo: '3' }, store.prefs.draw);
  let cat = F.cat, list = [], i = 0, timer = null;
  const scopeHTML = () => cat ? `<p class="scope"><i class="dot" style="--c:${CAT[cat].c}"></i>Só em ${esc(CAT[cat].n)} <button type="button" class="btn ghost sm" data-s="allcats">Sortear em tudo</button></p>` : '';
  openSheet(head('Seu próximo rolê') + `<div id="drawOut" aria-live="polite"></div><div id="scope">${scopeHTML()}</div>
    <details class="more"${o.dist || o.tempo || o.custo !== '3' ? ' open' : ''}><summary>Ajustar o sorteio</summary>
      <p class="lbl">Distância de você</p>${optsHTML('dist', [['', 'Tanto faz'], ['5', 'Até 5 km'], ['20', 'Até 20 km'], ['100', 'Até 100 km']], o.dist, false)}${myPos ? '' : '<p class="hint">Ligue a localização pra sortear pela distância.</p>'}
      <p class="lbl">Quanto tempo você tem</p>${optsHTML('tempo', [['', 'Tanto faz'], ...TEMPO.map(t => [t.k, t.n])], o.tempo, false)}
      <p class="lbl">Quanto quer gastar</p>${optsHTML('custo', [['0', 'Nada'], ['1', 'Pouco'], ['2', 'Médio'], ['3', 'Tanto faz']], o.custo, false)}
    </details>`, 'random');
  const card = p => { const c = CAT[p.cat]; return `<div class="draw">${coverHTML(p)}<div class="drawb"><span class="cm"><i class="dot" style="--c:${c.c}"></i>${esc(c.s)}${p.cidade ? ' · ' + esc(p.cidade) : ''}</span><b>${esc(p.nome)}</b>${p.oferece ? `<p>${esc(p.oferece)}</p>` : ''}<span class="tags">${tagsHTML(p)}</span></div>
    <div class="row"><button type="button" class="btn ghost" data-s="again">Sortear outro</button><button type="button" class="btn" data-s="see" data-id="${esc(p.id)}">Ver detalhes</button></div></div>`; };
  const show = spin => {
    clearInterval(timer); const out = $('#drawOut');
    if (!list.length) { out.innerHTML = `<div class="empty"><b>Nada da lista cabe nisso.</b><span>${places.some(p => p.status === 'quero') ? 'Tente com mais tempo, mais distância ou outra categoria.' : 'Adicione alguns lugares primeiro.'}</span></div>`; return; }
    const p = list[i];
    if (spin && list.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      let n = 0; out.innerHTML = `<div class="draw"><div class="ph" style="--c:var(--sun);color:var(--sunInk)">?</div><div class="drawb spin"><b id="drawName">…</b></div><div style="height:16px"></div></div>`;
      const nm = $('#drawName');
      timer = setInterval(() => { nm.textContent = list[Math.floor(Math.random() * list.length)].nome; if (++n > 10) { clearInterval(timer); out.innerHTML = card(p); focusPlace(p); } }, 70);
    } else { out.innerHTML = card(p); focusPlace(p); }
  };
  const roll = () => { const q = { dist: optVal('dist'), tempo: optVal('tempo'), custo: optVal('custo') || '3' }; store.prefs.draw = q; cache.set(store); list = pick({ ...q, cat }); i = 0; show(true); };
  onClose = () => clearInterval(timer);
  sheet.onchange = roll;
  sheet.onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close') closeSheet();
    if (s === 'again') { if (i + 1 < list.length) { i++; show(true); } else roll(); }
    if (s === 'see') openDetail(b.dataset.id);
    if (s === 'allcats') { cat = ''; $('#scope').innerHTML = ''; roll(); } };
  roll();
}

/* ---------- filtros ---------- */
function openFilters() {
  openSheet(head('Filtros') +
    `<p class="lbl">Mostrar</p>${optsHTML('st', [['quero', 'Pra conhecer'], ['fui', 'Já fui'], ['todos', 'Todos']], F.st, false)}
    <p class="lbl">Cabe em quanto tempo?</p>${optsHTML('tempo', TEMPO.map(t => [t.k, t.n]), F.tempo)}
    <p class="lbl">Custo máximo</p>${optsHTML('custo', CUSTO.map((c, i) => [String(i), c.n + (i ? ' (' + c.s + ')' : '')]), F.custo)}
    <p class="lbl">Ordenar a lista por</p>${optsHTML('ord', [['recente', 'Mais recentes'], ['perto', 'Mais perto de mim'], ['acaba', 'Acabam logo'], ['az', 'A a Z']], F.ord, false)}
    ${myPos ? '' : '<p class="hint">"Mais perto de mim" precisa da sua localização ligada.</p>'}
    <div class="row"><button type="button" class="btn ghost" data-s="clear">Limpar</button><button type="button" class="btn" data-s="apply" id="fApply">Ver lugares</button></div>`, 'filters');
  const cur = () => ({ ...F, st: optVal('st') || 'quero', tempo: optVal('tempo'), custo: optVal('custo'), ord: optVal('ord') || 'recente' });
  const upd = () => { const n = visible(cur()).length; $('#fApply').textContent = `Ver ${n} lugar${n === 1 ? '' : 'es'}`; }; upd();
  sheet.onchange = upd;
  sheet.onclick = e => { const s = e.target.closest('[data-s]')?.dataset.s; if (s === 'close') closeSheet();
    if (s === 'apply') { F = cur(); render(); closeSheet(); }
    if (s === 'clear') { F = { ...F, st: 'quero', tempo: '', custo: '', ord: 'recente' }; render(); closeSheet(); } };
}

/* ---------- detalhe de um lugar ---------- */
function openDetail(id) {
  const p = places.find(x => x.id === id); if (!p) return; openId = id; const c = CAT[p.cat], d = distKm(p);
  const gal = p.fotos.length ? `<div class="galw"><div class="gal" id="gal" tabindex="0" aria-label="Fotos">${p.fotos.map((f, i) => `<img data-ph="${esc(f)}"${i === 0 && p.mini ? ` src="${esc(p.mini)}"` : ''} alt="Foto ${i + 1} de ${esc(p.nome)}">`).join('')}</div>
      ${p.fotos.length > 1 ? '<button class="gnav p" data-s="gp" aria-label="Foto anterior">‹</button><button class="gnav n" data-s="gn" aria-label="Próxima foto">›</button>' : ''}</div>
      ${MODE === 'google' && !haveToken() ? '<p class="hint">Entre com a conta Google pra ver as fotos em tamanho grande.</p>' : ''}` : `<div class="ph" style="--c:${c.c}">${initial(p)}</div>`;
  const blk = (t, v, pre) => v ? `<div class="blk"><h3>${t}</h3><p${pre ? ' class="pre"' : ''}>${esc(v)}</p></div>` : '';
  openSheet(head('', `<span class="cm"><i class="dot" style="--c:${c.c}"></i>${esc(c.s)}</span>`) + gal +
    `<h2 class="dn">${esc(p.nome)}</h2><p class="dloc">${esc([p.endereco, p.cidade && !fold(p.endereco).includes(fold(p.cidade)) ? p.cidade : ''].filter(Boolean).join(' · '))}${d != null ? `${p.endereco || p.cidade ? ' — ' : ''}a ${esc(fmtDist(d))} de você` : ''}</p>
    <span class="tags">${tagsHTML(p)}</span>
    ${blk('O que tem lá', p.oferece)}${blk('Melhor época', p.epoca)}${p.ate ? blk('Até quando', fmtDate(p.ate) + ' — ' + ateTag(p)) : ''}${blk('Suas anotações', p.obs, true)}
    ${p.status === 'fui' ? blk('Você foi', (p.nota ? '★'.repeat(p.nota) + '☆'.repeat(5 - p.nota) + '  ' : '') + (p.visitadoEm ? 'em ' + fmtDate(p.visitadoEm) : '')) : ''}
    <div class="links">${p.lat != null && map ? '<button type="button" class="btn ghost" data-s="onmap">Ver no mapa</button>' : ''}
      <a class="btn ghost" href="${esc(dirHref(p))}" target="_blank" rel="noopener">Como chegar</a>
      <a class="btn ghost" href="${esc(mapsHref(p))}" target="_blank" rel="noopener">Abrir no Google Maps</a>
      ${p.dicaUrl ? `<a class="btn ghost" href="${esc(p.dicaUrl)}" target="_blank" rel="noopener">Ver a dica original</a>` : ''}</div>
    <div id="dAct"></div>`, 'detail');
  hydrate(sheet);
  const acts = () => { $('#dAct').innerHTML = `<div class="row">${p.status === 'quero' ? '<button type="button" class="btn sun" data-s="fui">Já fui!</button>' : '<button type="button" class="btn ghost" data-s="unfui">Quero ir de novo</button>'}
    <button type="button" class="btn ghost" data-s="edit">Editar</button><button type="button" class="btn ghost danger" data-s="del">Apagar</button></div>`; }; acts();
  const galEl = $('#gal'); galEl?.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); galEl.scrollBy({ left: (e.key === 'ArrowRight' ? 1 : -1) * galEl.clientWidth, behavior: 'smooth' }); } });
  const update = async (data, ok, btn) => { if (btn) btn.disabled = true; try { await savePlace(norm({ ...plain(p), ...data, atualizadoEm: stamp() })); toast(ok); openDetail(p.id); } catch (err) { if (btn) btn.disabled = false; toast(errMsg(err)); } };
  sheet.onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close') closeSheet();
    if (s === 'gp' || s === 'gn') galEl.scrollBy({ left: (s === 'gn' ? 1 : -1) * galEl.clientWidth, behavior: 'smooth' });
    if (s === 'onmap') { closeSheet(); focusPlace(p); }
    if (s === 'edit') needAuth(() => openForm(p));
    if (s === 'fui') needAuth(() => { $('#dAct').innerHTML = `<p class="lbl">Que nota você dá?</p><div class="stars" id="stars">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-s="star" data-n="${n}" aria-label="${n} estrela${n > 1 ? 's' : ''}">★</button>`).join('')}</div>
      <div class="row"><button type="button" class="btn ghost" data-s="back">Cancelar</button><button type="button" class="btn sun" data-s="savefui">Marcar como visitado</button></div>`; });
    if (s === 'star') { const n = +b.dataset.n; $('#stars').dataset.n = n; [...$('#stars').children].forEach((x, i) => x.classList.toggle('on', i < n)); }
    if (s === 'back') acts();
    if (s === 'savefui') update({ status: 'fui', nota: +($('#stars')?.dataset.n || 0) || null, visitadoEm: ymd() }, 'Boa! Mais um lugar conhecido.', b);
    if (s === 'unfui') needAuth(() => update({ status: 'quero' }, 'Voltou pra lista "pra conhecer".', b));
    if (s === 'del') needAuth(() => { $('#dAct').innerHTML = `<p class="lbl">Apagar "${esc(p.nome)}" de vez?</p><p class="hint">As fotos dele também saem do seu Google Drive.</p><div class="row"><button type="button" class="btn ghost" data-s="back">Cancelar</button><button type="button" class="btn" data-s="delok">Apagar</button></div>`; });
    if (s === 'delok') { b.disabled = true; deletePlace(p).then(() => { closeSheet(); toast('Lugar apagado.'); }, err => { b.disabled = false; toast(errMsg(err)); }); }
  };
}

/* ---------- adicionar / editar ---------- */
function openForm(p) {
  const ed = !!p, v = p || norm({ cat: F.cat });
  let fotos = [...v.fotos], added = [], removed = [], saved = false;
  let loc = v.lat != null ? { lat: v.lat, lng: v.lng } : null, placeId = v.placeId, mapsUrl = v.mapsUrl;
  const canPhoto = MODE === 'google';
  openSheet(head(ed ? 'Editar lugar' : 'Novo lugar') +
    `<div class="gbox"><p><b>Buscar o lugar:</b> ${map?.kind === 'google' ? 'digite o nome e escolha o lugar na lista' : 'digite o nome (e o bairro ou a cidade, se souber) e toque em Buscar'}. O endereço e a posição no mapa vêm sozinhos.</p>
      <div id="pacHost"></div><div class="srch" id="osmSrch"${map?.kind === 'google' ? ' hidden' : ''}><input id="f_q" placeholder="Ex.: Beco do Batman, São Paulo" autocomplete="off" enterkeyhint="search"><button type="button" class="btn sm" data-s="geo">Buscar</button></div>
      <div id="geoRes" aria-live="polite"></div><p class="found" id="found" hidden></p></div>
    <label class="lbl" for="f_nome">Nome do lugar *</label><input id="f_nome" value="${esc(ed ? v.nome : '')}" placeholder="Ex.: Livraria Megafauna" autocomplete="off"><p class="err" id="e_nome"></p>
    <p class="lbl">Categoria *</p>${optsHTML('cat', CATS.map(c => [c.k, c.s, c.c]), ed || F.cat ? v.cat : '')}<p class="hint" id="catHint"></p><p class="err" id="e_cat"></p>
    <label class="lbl" for="f_of">O que tem lá <small>(o prato, o serviço, a exposição…)</small></label><input id="f_of" value="${esc(v.oferece)}" placeholder="Ex.: rodízio de massas, exposição de fotografia">
    <div class="two"><div><label class="lbl" for="f_end">Endereço ou bairro</label><input id="f_end" value="${esc(v.endereco)}" placeholder="Ex.: Pinheiros"></div>
      <div><label class="lbl" for="f_cid">Cidade</label><input id="f_cid" value="${esc(v.cidade)}" placeholder="Ex.: São Paulo"></div></div>
    <details class="more"${!loc && ed ? ' open' : ''}><summary>Não achou na busca? Cole o link do Google Maps</summary>
      <input id="f_loc" value="" placeholder="Cole um link do Google Maps ou as coordenadas" autocomplete="off" style="margin-top:8px"><p class="hint" id="locSt"></p></details>
    <p class="lbl">Quanto tempo pede <small>(com a ida e a volta)</small></p>${optsHTML('tempo', TEMPO.map(t => [t.k, t.n]), v.tempo)}
    <p class="lbl">Quanto custa</p>${optsHTML('custo', CUSTO.map((c, i) => [String(i), c.n + (i ? ' (' + c.s + ')' : '')]), v.custo == null ? '' : String(v.custo))}
    <label class="lbl" for="f_ep">Melhor época ou horário</label><input id="f_ep" value="${esc(v.epoca)}" placeholder="Ex.: inverno, sábado de manhã, fugir de feriado">
    <label class="lbl" for="f_ate">Até quando? <small>(exposição ou evento com data pra acabar)</small></label><input id="f_ate" type="date" value="${esc(v.ate)}">
    <label class="lbl" for="f_dica">Link da dica <small>(o post onde você viu)</small></label><input id="f_dica" value="${esc(v.dicaUrl)}" placeholder="https://www.instagram.com/…" inputmode="url" autocomplete="off">
    <p class="lbl">Fotos</p><div class="thumbs" id="thumbs"></div><p class="hint" id="fotoSt"></p>
    <label class="lbl" for="f_obs">Observações</label><textarea id="f_obs" placeholder="Ex.: reservar antes, ir com fome, estacionamento difícil…">${esc(v.obs)}</textarea>
    <div class="row"><button type="button" class="btn ghost" data-s="close">Cancelar</button><button type="button" class="btn" data-s="save">${ed ? 'Salvar alterações' : 'Salvar lugar'}</button></div>`, 'form', true);
  const g = id => $('#' + id, sheet).value.trim();
  const catHint = () => { const c = CAT[optVal('cat')]; $('#catHint').textContent = c?.h ? 'Inclui: ' + c.h + '.' : ''; }; catHint();
  const showLoc = (how) => { const el = $('#found'); if (!loc) { el.hidden = true; return; } const d = distKm(loc); el.hidden = false; el.textContent = `${how || 'Localização marcada'}${d != null ? ` — a ${fmtDist(d)} de você` : ''}.`; };
  if (loc) showLoc(ed ? 'Já está no mapa' : '');
  const locSt = () => { const el = $('#locSt'), val = g('f_loc'); if (!val) { el.textContent = 'Links curtos do celular não trazem a posição. No Google Maps, segure o dedo no lugar e copie os números.'; el.className = 'hint'; return; }
    const c = parseCoords(val); if (c) { loc = c; placeId = ''; mapsUrl = /[a-z]/i.test(val) ? fixUrl(val) : ''; showLoc('Localização marcada pelo link'); el.textContent = ''; } else { el.textContent = 'Não achei a posição nesse link. Tente copiar os números (ex.: -23.56, -46.69).'; el.className = 'hint warn'; } }; locSt();
  const thumbs = () => { $('#thumbs').innerHTML = fotos.map(f => `<div class="tb"><img data-ph="${esc(f)}" alt=""><button type="button" data-s="rmf" data-f="${esc(f)}" aria-label="Remover foto">×</button></div>`).join('') +
    (canPhoto && fotos.length < 8 ? '<label class="tb add2" aria-label="Adicionar fotos">+<input type="file" id="fotoIn" accept="image/*" multiple></label>' : '');
    hydrate($('#thumbs')); if (!canPhoto) $('#fotoSt').textContent = 'As fotos funcionam depois de configurar a conta Google (LEIA-ME).'; }; thumbs();
  /* busca do Google (quando o mapa do Google está ligado) */
  (async () => {
    if (map?.kind !== 'google') return;
    if (!podeUsar('buscas')) { $('#osmSrch').hidden = false; return; }
    try {
      const { PlaceAutocompleteElement } = await google.maps.importLibrary('places');
      const pac = new PlaceAutocompleteElement({}); pac.setAttribute('placeholder', 'Buscar lugar no Google');
      if (myPos) try { pac.locationBias = { center: myPos, radius: 50000 }; } catch {}
      $('#pacHost', sheet)?.appendChild(pac);
      let contou = false; pac.addEventListener('focusin', () => { if (!contou) { contou = true; gastar('buscas'); } });
      const onPick = async place => {
        try {
          await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location', 'googleMapsURI', 'addressComponents', 'types', 'primaryType'] });
          const comps = place.addressComponents || [], comp = t => comps.find(c => (c.types || []).includes(t))?.longText || '';
          $('#f_nome').value = place.displayName || g('f_nome'); $('#f_end').value = place.formattedAddress || ''; $('#f_cid').value = comp('locality') || comp('administrative_area_level_2') || comp('administrative_area_level_1') || '';
          if (place.location) loc = { lat: place.location.lat(), lng: place.location.lng() };
          placeId = place.id || ''; mapsUrl = httpsOnly(place.googleMapsURI);
          if (!optVal('cat')) { const k = catFromTypes([place.primaryType, ...(place.types || [])].filter(Boolean)); if (k) { setOpt('cat', k); catHint(); } }
          showLoc('Achei no Google'); $('#e_nome').textContent = '';
        } catch (err) { console.error(err); toast('Não consegui buscar os dados desse lugar.'); }
      };
      pac.addEventListener('gmp-select', e => onPick(e.placePrediction.toPlace()));
      pac.addEventListener('gmp-placeselect', e => e.place && onPick(e.place));
      pac.addEventListener('gmp-error', () => { pac.remove(); $('#osmSrch').hidden = false; });
    } catch (err) { console.error(err); $('#osmSrch').hidden = false; }
  })();
  /* busca gratuita de lugares (OpenStreetMap / Nominatim): uma busca por toque */
  let geoList = [], lastGeo = 0;
  async function geoSearch() {
    const out = $('#geoRes'), q = g('f_q') || [g('f_nome'), g('f_cid')].filter(Boolean).join(', ');
    if (!q) { out.innerHTML = '<p class="hint">Digite o nome do lugar pra buscar.</p>'; $('#f_q').focus(); return; }
    if (Date.now() - lastGeo < 1200) return; lastGeo = Date.now();
    out.innerHTML = '<p class="hint">Buscando…</p>';
    const c = myPos || lastPos;
    let url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&accept-language=pt-BR&q=' + encodeURIComponent(q);
    if (c) url += `&viewbox=${c.lng - 1},${c.lat + 1},${c.lng + 1},${c.lat - 1}`;
    try {
      const r = await fetch(url, { headers: { Accept: 'application/json' } }); if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json(); geoList = Array.isArray(data) ? data.slice(0, 6) : [];
      if (!geoList.length) { out.innerHTML = '<p class="hint warn">Não achei esse lugar. Tente com o bairro ou a cidade junto, ou cole o link do Google Maps mais abaixo.</p>'; return; }
      out.innerHTML = geoList.map((x, i) => { const a = x.address || {}, d = c && distKm({ lat: +x.lat, lng: +x.lon }, c);
        return `<button type="button" class="res" data-s="pick" data-i="${i}"><b>${esc(x.name || str(x.display_name).split(',')[0])}</b><span>${esc(addrLine(a) || x.display_name)}${d != null ? ' · ' + esc(fmtDist(d)) : ''}</span></button>`; }).join('') +
        '<p class="hint">Não é nenhum desses? Abra o lugar no Google Maps, toque em Compartilhar, copie o link e cole em "Não achou na busca?", mais abaixo.</p>';
    } catch (err) { console.error(err); out.innerHTML = '<p class="hint warn">A busca não respondeu agora. Tente de novo em alguns segundos ou cole o link do Google Maps mais abaixo.</p>'; }
  }
  function pickGeo(i) {
    const x = geoList[i]; if (!x) return; const a = x.address || {};
    if (!g('f_nome')) $('#f_nome').value = x.name || str(x.display_name).split(',')[0];
    $('#f_end').value = [a.road && (a.road + (a.house_number ? ', ' + a.house_number : '')), a.suburb || a.neighbourhood || a.city_district].filter(Boolean).join(' – ');
    $('#f_cid').value = a.city || a.town || a.village || a.municipality || a.county || a.state || '';
    loc = { lat: +x.lat, lng: +x.lon }; placeId = ''; mapsUrl = '';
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
  sheet.addEventListener('keydown', e => { if (e.target.id === 'f_q' && e.key === 'Enter') { e.preventDefault(); geoSearch(); } });
  sheet.onchange = e => { if (e.target.id === 'fotoIn' && e.target.files.length) addFotos(e.target.files); if (e.target.closest?.('.opts[data-name=cat]')) catHint(); };
  sheet.onclick = async e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close') closeSheet();
    if (s === 'geo') geoSearch();
    if (s === 'pick') pickGeo(+b.dataset.i);
    if (s === 'rmf') { const f = b.dataset.f; fotos = fotos.filter(x => x !== f); if (added.includes(f)) { added = added.filter(x => x !== f); deletePhoto(f); } else removed.push(f); thumbs(); }
    if (s === 'save') {
      $('#e_nome').textContent = g('f_nome') ? '' : 'Dê um nome ao lugar.'; $('#e_cat').textContent = optVal('cat') ? '' : 'Escolha uma categoria.';
      if (!g('f_nome')) { $('#f_nome').focus(); return; } if (!optVal('cat')) { $('#e_cat').scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
      b.disabled = true; b.textContent = 'Salvando…';
      let mini = v.mini; if (fotos[0] !== v.fotos[0]) { const bl = fotos[0] ? await blobOf(fotos[0]) : null; mini = bl ? await miniFrom(bl) : ''; }
      const cv = optVal('custo');
      const np = norm({ ...plain(v), id: ed ? v.id : newId(), nome: g('f_nome'), cat: optVal('cat'), oferece: g('f_of'), endereco: g('f_end'), cidade: g('f_cid'),
        lat: loc?.lat ?? null, lng: loc?.lng ?? null, placeId, mapsUrl, dicaUrl: fixUrl(g('f_dica')), tempo: optVal('tempo'), custo: cv === '' ? null : +cv,
        epoca: g('f_ep'), ate: g('f_ate'), obs: $('#f_obs').value.trim(), fotos, mini, status: ed ? v.status : 'quero', criadoEm: ed ? v.criadoEm : stamp(), atualizadoEm: stamp() });
      try { await savePlace(np); saved = true; for (const f of removed) deletePhoto(f); toast(ed ? 'Alterações salvas.' : 'Lugar salvo!'); openDetail(np.id); if (np.lat != null) focusPlace(np, false); }
      catch (err) { console.error(err); b.disabled = false; b.textContent = ed ? 'Salvar alterações' : 'Salvar lugar'; toast(errMsg(err)); }
    }
  };
}

/* ---------- ajustes ---------- */
function openSettings() {
  const near = String(store.prefs.near ?? 1000), sh = store.sheet?.id;
  const conta = MODE !== 'google' ? `<p class="hint">Modo de teste: os lugares ficam só neste aparelho. Pra salvar na sua conta Google e usar em qualquer aparelho, siga o LEIA-ME.</p>` :
    haveToken() ? `<p class="hint">Conectado. Seus lugares ficam numa planilha e as fotos numa pasta do seu Google Drive.</p>
      <div class="row">${sh ? `<a class="btn ghost" href="https://docs.google.com/spreadsheets/d/${esc(encodeURIComponent(sh))}" target="_blank" rel="noopener">Abrir minha planilha</a>` : ''}<button type="button" class="btn ghost" data-s="sync">Sincronizar agora</button><button type="button" class="btn ghost danger" data-s="out">Sair</button></div>` :
    `<p class="hint">Entre pra salvar e sincronizar seus lugares. O app só mexe nos arquivos que ele mesmo cria no seu Drive.</p><div class="row"><button type="button" class="btn" data-s="in">Entrar com Google</button></div>`;
  openSheet(head('Ajustes') + `<p class="lbl">Conta Google</p>${conta}
    <p class="lbl">Avisar quando eu estiver perto de um lugar</p>${optsHTML('near', [['500', 'Até 500 m'], ['1000', 'Até 1 km'], ['2000', 'Até 2 km'], ['0', 'Não avisar']], near, false)}
    <p class="hint">O aviso aparece com o app aberto e a localização ligada.</p>
    ${HAS_MAPS ? (() => { const u = uso(); return `<p class="lbl">Uso do Google neste mês (neste aparelho)</p><p class="hint">Mapas abertos: ${u.mapas} de ${LIM.mapas} · Buscas: ${u.buscas} de ${LIM.buscas}. Passou disso, o app usa o mapa grátis até o mês virar, então não tem como gerar cobrança.</p>`; })() : ''}
    <p class="lbl">Backup</p><p class="hint">Copia todos os seus lugares como texto.</p><div class="row"><button type="button" class="btn ghost" data-s="copy">Copiar meus dados</button></div><textarea id="bk" readonly hidden></textarea>`, 'settings');
  sheet.onchange = () => { store.prefs.near = +optVal('near'); cache.set(store); nearShown.clear(); checkNear(); render(); };
  sheet.onclick = async e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (s === 'close') closeSheet();
    if (s === 'in') ensureToken().then(() => { sync(true); openSettings(); }, err => toast(errMsg(err)));
    if (s === 'out') { signOut(); toast('Você saiu. Os lugares continuam na sua planilha.'); openSettings(); }
    if (s === 'sync') sync(true);
    if (s === 'copy') { const txt = JSON.stringify(places.map(plain), null, 1); try { await navigator.clipboard.writeText(txt); toast('Copiado!'); } catch { const t = $('#bk'); t.hidden = false; t.value = txt; t.select(); } }
  };
}

/* ---------- eventos da tela ---------- */
let qt; $('#q').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => { F.q = e.target.value; render(); }, 120); });
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el || sheet.contains(el)) return; const a = el.dataset.act;
  if (a === 'cat') { F.cat = el.dataset.k; render(); }
  if (a === 'view') setView(el.dataset.k);
  if (a === 'open') { const p = places.find(x => x.id === el.dataset.id); if (p) { selId = p.id; render(); if (map && p.lat != null && innerWidth >= 900) map.center(p.lat, p.lng); openDetail(p.id); } }
  if (a === 'add') needAuth(() => openForm(null));
  if (a === 'random') openRandom();
  if (a === 'filters') openFilters();
  if (a === 'settings') openSettings();
  if (a === 'locate') startGeo(true);
  if (a === 'sync') { if (haveToken()) sync(true); else ensureToken().then(() => sync(true), err => toast(errMsg(err))); }
  if (a === 'hideNote') hideNote();
  if (a === 'nearOpen') { $('#near').hidden = true; const p = places.find(x => x.id === nearId); if (p) { focusPlace(p); openDetail(p.id); } }
  if (a === 'nearClose') $('#near').hidden = true;
  if (a === 'clearAll') { F = { ...F, q: '', cat: '', tempo: '', custo: '', ord: 'recente', st: 'quero' }; $('#q').value = ''; render(); }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && haveToken() && Date.now() - lastSync > 30000) sync(); });

/* ---------- início ---------- */
buildCats(); setView(view); render();
if (MODE === 'google') {
  loadGIS().then(() => { initTC(); setSync(); }).catch(() => {});
  if (haveToken()) sync();
  else if (!store.consented) showNote('Toque em "Entrar" (lá em cima) pra conectar sua conta Google e salvar seus lugares.');
} else showNote('Modo de teste: os lugares ficam só neste aparelho. Configure a conta Google (LEIA-ME) pra salvar na nuvem.');
initMap();
if (navigator.permissions?.query) navigator.permissions.query({ name: 'geolocation' }).then(s => { if (s.state !== 'denied') startGeo(false); }, () => startGeo(false)); else startGeo(false);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
