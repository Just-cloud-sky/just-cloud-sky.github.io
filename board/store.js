// 감상을 저장하고 불러온다. 공유 모드 = Firestore REST, 시험 모드 = localStorage
const B = window.BOARD || {}, SHARED = !!(B.project && B.key);
const FS = B.host || 'https://firestore.googleapis.com', AUTH = B.auth || 'https://identitytoolkit.googleapis.com';
const DB = `projects/${B.project}/databases/(default)/documents`, KEEP = 40, ADMIN = 'justcloud@example.com';
let token = '';
async function call(url, body) {
  const r = await fetch(url, {method:'POST', headers:{'Content-Type':'application/json', ...(token ? {Authorization:'Bearer '+token} : {})}, body:JSON.stringify(body)});
  const j = await r.json().catch(()=>({})); if (!r.ok) { const e = Error((j.error||j[0]?.error)?.message || r.status); e.status = r.status; throw e; } return j;
}
const query = (from, since, limit) => call(`${FS}/v1/${DB}:runQuery?key=${B.key}`, {structuredQuery:{from:[{collectionId:from}],
  ...(since ? {where:{fieldFilter:{field:{fieldPath:'at'},op:'GREATER_THAN',value:{timestampValue:since}}}} : {}), orderBy:[{field:{fieldPath:'at'},direction:'DESCENDING'}], limit}}).then(a=>a.filter(x=>x.document).map(x=>x.document));
const commit = writes => call(`${FS}/v1/${DB}:commit?key=${B.key}`, {writes});
const stamp = [{fieldPath:'at', setToServerValue:'REQUEST_TIME'}];
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(15)), b=>(b%36).toString(36)).join('');
const read = d => ({id:d.name.split('/').pop(), t:d.fields.t.stringValue, n:d.fields.n.stringValue, c:+d.fields.c.integerValue, at:d.fields.at.timestampValue});

const LS = 'just-cloud-board', local = () => { try { return JSON.parse(localStorage.getItem(LS)) || []; } catch { return []; } };
const save = a => localStorage.setItem(LS, JSON.stringify(a.slice(0, 200)));

export const shared = SHARED;
export async function add(m) {   // {t 감상, n 이름, c 색}
  if (!SHARED) { save([{id:newId(), ...m, at:new Date().toISOString()}, ...local()]); return; }
  await commit([{update:{name:`${DB}/board/${newId()}`, fields:{t:{stringValue:m.t}, n:{stringValue:m.n}, c:{integerValue:m.c}}}, updateTransforms:stamp, currentDocument:{exists:false}}]);
}
export async function list(limit = KEEP) { return SHARED ? (await query('board', null, limit)).map(read) : local().slice(0, limit); }
// 새 글과 지워진 글을 지켜본다. 한 번 확인에 문서 두어 개만 읽어 무료 한도를 아낀다
export function watch(onChange, onState = ()=>{}) {
  let items = [], seen = '', gone = '', timer, stop = false, first = true;
  const emit = fresh => onChange(items, fresh);
  async function tick() {
    if (stop) return;
    if (!document.hidden) try {
      if (!SHARED) { const a = local().slice(0, KEEP), had = new Set(items.map(m=>m.id)), fresh = first ? [] : a.filter(m=>!had.has(m.id)); if (first || fresh.length || a.length !== items.length || a.some((m,i)=>m.id!==items[i].id)) { items = a; emit(fresh); } }
      else if (first) { const g = await query('gone', null, 1); gone = g[0]?.fields.at.timestampValue || '1970-01-01T00:00:00Z'; items = await list(); seen = items[0]?.at || '1970-01-01T00:00:00Z'; emit([]); }
      else {
        const [n, g] = await Promise.all([query('board', seen, KEEP), query('gone', gone, KEEP)]);
        if (g.length) gone = g[0].fields.at.timestampValue;
        const dead = new Set(g.map(d=>d.name.split('/').pop())), fresh = n.map(read).filter(m=>!dead.has(m.id)); if (n.length) seen = read(n[0]).at;
        if (fresh.length || dead.size) { items = [...fresh, ...items.filter(m=>!dead.has(m.id))].slice(0, KEEP); emit(fresh); }
      }
      first = false; onState(true);
    } catch (e) { console.warn(e); onState(false); }
    timer = setTimeout(tick, SHARED ? 10000 : 1500);
  }
  addEventListener('storage', () => { if (!SHARED) { clearTimeout(timer); tick(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { clearTimeout(timer); tick(); } });
  tick(); return () => { stop = true; clearTimeout(timer); };
}
export async function login(password) { if (!SHARED) return; token = ''; token = (await call(`${AUTH}/v1/accounts:signInWithPassword?key=${B.key}`, {email:ADMIN, password, returnSecureToken:true})).idToken; }
export async function remove(id) {
  if (!SHARED) return save(local().filter(m=>m.id!==id));
  await commit([{delete:`${DB}/board/${id}`}, {update:{name:`${DB}/gone/${id}`, fields:{}}, updateTransforms:stamp}]);
}
// 욕설, 링크, 연락처 거르기. "곱씹다", "다시 발견", "두 개 새로" 같은 말은 걸리지 않게 한다
const BAD = /씨발|씨바|ㅅㅂ|ㅆㅂ|씹[새할]|병신|ㅂㅅ|개새[끼기ㄲ]|개색[끼기]|좆|존나|지랄|느금|니애미|창녀|섹스|(^|[^가-힣])시발(?!점|역|택시|하|했|한|된|되)|fuck|shit|bitch|cunt|nigg|faggot/i, HARD = /씨발|개새끼|좆/;
export function problem(t) {
  if (/https?:|www\.|\.(com|net|kr|io|org)\b/i.test(t)) return '링크는 올릴 수 없어요.';
  if (/01\d[- .]?\d{3,4}[- .]?\d{4}|\S+@\S+\.\S+/.test(t)) return '전화번호나 이메일은 올릴 수 없어요.';
  if (BAD.test(t) || HARD.test(t.replace(/[^\p{L}]/gu,''))) return '모두가 보는 곳이에요. 다른 말로 적어 주세요.';
  return '';
}
