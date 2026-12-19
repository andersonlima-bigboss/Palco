/* ------------------------------------------------------------------ */
/*  Google: login (Google Identity Services) + Drive + Picker          */
/*                                                                     */
/*  Escopo único: drive.file — o app só enxerga arquivos que ele mesmo */
/*  criou ou que a pessoa escolheu no seletor. Nunca o resto do Drive. */
/*  Os 3 valores abaixo vêm do projeto "MyStage" no Google Cloud do    */
/*  dono. Não são segredos (todo app web os expõe no código).          */
/* ------------------------------------------------------------------ */

export const GOOGLE = {
  clientId: "505329034622-o2k3tpjb9htcu98h1vj7o5jv10u97tqb.apps.googleusercontent.com",
  apiKey: "AIzaSyAGNd8MpGEmzPFzEWeNNuv23ujAiEkZGAg",
  appId: "505329034622",      // número do projeto
};

export const googleConfigured = () => !!(GOOGLE.clientId && GOOGLE.apiKey && GOOGLE.appId);

const SCOPE = "https://www.googleapis.com/auth/drive.file";
const TOKEN_KEY = "palco:gtoken";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";

const scripts = {};
function loadScript(src) {
  if (!scripts[src]) {
    scripts[src] = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = src; s.async = true; s.onload = res;
      s.onerror = () => { delete scripts[src]; rej(new Error("Sem internet para falar com o Google.")); };
      document.head.appendChild(s);
    });
  }
  return scripts[src];
}

/* ---------------------------- token -------------------------------- */
export function savedToken() {
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || "null");
    return t && t.exp > Date.now() + 60000 ? t.token : null;
  } catch (e) { return null; }
}
export function forgetToken() {
  const t = savedToken();
  try { localStorage.removeItem(TOKEN_KEY); } catch (e) {}
  try { if (t && window.google && google.accounts) google.accounts.oauth2.revoke(t, () => {}); } catch (e) {}
}

let tokenClient = null;
// abre o login do Google (precisa vir de um toque do usuário)
export async function signIn({ hint } = {}) {
  if (!googleConfigured()) throw new Error("O login com Google ainda não foi configurado.");
  await loadScript("https://accounts.google.com/gsi/client");
  return new Promise((resolve, reject) => {
    const cb = (r) => {
      if (r && r.access_token) {
        try { localStorage.setItem(TOKEN_KEY, JSON.stringify({ token: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 })); } catch (e) {}
        resolve(r.access_token);
      } else reject(new Error((r && (r.error_description || r.error)) || "Login cancelado."));
    };
    if (!tokenClient) tokenClient = google.accounts.oauth2.initTokenClient({ client_id: GOOGLE.clientId, scope: SCOPE, callback: cb, error_callback: (e) => reject(new Error(e && e.type === "popup_closed" ? "Login cancelado." : "Não deu para abrir o login do Google.")) });
    else { tokenClient.callback = cb; }
    tokenClient.requestAccessToken({ prompt: "", login_hint: hint || undefined });
  });
}

/* ---------------------------- Drive -------------------------------- */
async function gfetch(token, url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { Authorization: `Bearer ${token}`, ...(opts.headers || {}) } });
  if (r.status === 401) { try { localStorage.removeItem(TOKEN_KEY); } catch (e) {} throw Object.assign(new Error("Sessão do Google expirou — entre de novo."), { code: 401 }); }
  if (r.status === 404) throw Object.assign(new Error("Arquivo não encontrado (o dono pode ter apagado ou parado de compartilhar)."), { code: 404 });
  if (!r.ok) { let m = ""; try { m = (await r.json()).error.message; } catch (e) {} throw new Error("Google Drive: " + (m || r.status)); }
  return r;
}

export async function whoAmI(token) {
  const r = await gfetch(token, `${API}/about?fields=user(displayName,emailAddress)`);
  const u = (await r.json()).user || {};
  return { name: u.displayName || "", email: u.emailAddress || "" };
}

const q = (s) => encodeURIComponent(s);

// pasta "MyStage" no Drive do dono (criada pelo app se não existir)
export async function ensureFolder(token, name = "MyStage") {
  const r = await gfetch(token, `${API}/files?q=${q(`name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}&fields=files(id)&spaces=drive`);
  const f = (await r.json()).files || [];
  if (f.length) return f[0].id;
  const c = await gfetch(token, `${API}/files?fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder" }) });
  return (await c.json()).id;
}

// grava (cria ou atualiza) um JSON; devolve {id, modifiedTime}
export async function saveJson(token, { fileId, folderId, name, data }) {
  const body = JSON.stringify(data);
  if (fileId) {
    try {
      const r = await gfetch(token, `${UPLOAD}/files/${fileId}?uploadType=media&fields=id,modifiedTime`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body });
      return await r.json();
    } catch (e) { if (e.code !== 404) throw e; } // apagado no Drive → cria de novo
  }
  const boundary = "mystage" + Date.now();
  const meta = { name, mimeType: "application/json", ...(folderId ? { parents: [folderId] } : {}) };
  const multipart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
  const r = await gfetch(token, `${UPLOAD}/files?uploadType=multipart&fields=id,modifiedTime`, { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body: multipart });
  return await r.json();
}

export async function fileMeta(token, fileId) {
  const r = await gfetch(token, `${API}/files/${fileId}?fields=id,name,modifiedTime,owners(displayName)`);
  return await r.json();
}
export async function readJson(token, fileId) {
  const r = await gfetch(token, `${API}/files/${fileId}?alt=media`);
  return await r.json();
}

// dá acesso de leitura (o Google avisa a pessoa por e-mail)
export async function shareWith(token, fileId, email) {
  await gfetch(token, `${API}/files/${fileId}/permissions?sendNotificationEmail=true&fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: "reader", type: "user", emailAddress: email }) });
}
export async function listReaders(token, fileId) {
  const r = await gfetch(token, `${API}/files/${fileId}/permissions?fields=permissions(id,emailAddress,role,displayName)`);
  return ((await r.json()).permissions || []).filter((p) => p.role === "reader");
}
export async function unshare(token, fileId, permId) {
  await gfetch(token, `${API}/files/${fileId}/permissions/${permId}`, { method: "DELETE" });
}

/* ---------------------------- Picker ------------------------------- */
// quem é da banda escolhe o arquivo do acervo uma vez (dá acesso a ele)
export async function pickAcervo(token) {
  await loadScript("https://apis.google.com/js/api.js");
  await new Promise((res) => gapi.load("picker", res));
  return new Promise((resolve) => {
    // integrante: abre direto nos arquivos compartilhados com ele (sem busca, que escondia o arquivo)
    const shared = new google.picker.DocsView(google.picker.ViewId.DOCS).setMimeTypes("application/json").setOwnedByMe(false).setMode(google.picker.DocsViewMode.LIST);
    const mine = new google.picker.DocsView(google.picker.ViewId.DOCS).setMimeTypes("application/json").setIncludeFolders(true).setMode(google.picker.DocsViewMode.LIST);
    const picker = new google.picker.PickerBuilder()
      .addView(shared).addView(mine)
      .setOAuthToken(token).setDeveloperKey(GOOGLE.apiKey).setAppId(GOOGLE.appId)
      .setLocale("pt-BR").setTitle("Escolha o acervo da banda (mystage-acervo.json)")
      .setCallback((d) => {
        if (d.action === google.picker.Action.PICKED) resolve(d.docs && d.docs[0] ? { id: d.docs[0].id, name: d.docs[0].name } : null);
        else if (d.action === google.picker.Action.CANCEL) resolve(null);
      }).build();
    picker.setVisible(true);
  });
}
