/** Chrome real com API simulada no loopback; sem banco ou credenciais reais. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const profile = await mkdtemp(join(tmpdir(), 'rb-expediente-'));
const filial = { id: '10000000-0000-4000-8000-000000000001', nome: 'Unidade teste', fuso_horario: 'America/Recife' };
const admin = { id: '20000000-0000-4000-8000-000000000001', nome: 'Admin teste', email: 'admin@example.com', telefone: null, perfil: 'admin', ativo: true };
let origin;

filial.endereco='Rua de teste, 10';filial.agenda_publica=true;
const writes=[]; let fail=false;
const server=createServer((req,res)=>{const u=new URL(req.url,'http://local');res.setHeader('Content-Type','application/json');
let data;
if(req.method==='PUT'){let body='';req.on('data',c=>body+=c);req.on('end',()=>{writes.push({path:u.pathname,body:JSON.parse(body)});res.statusCode=fail?503:200;res.end(JSON.stringify(fail?{detail:'Falha de teste'}:u.pathname.endsWith('/horarios')?{filial_id:filial.id,configurado:true,dias:JSON.parse(body).dias}:JSON.parse(body)));});return;}
if(u.pathname==='/auth/csrf')data={csrf:'test-only'};
else if(u.pathname==='/auth/me')data=admin;
else if(u.pathname==='/filiais')data=[filial];
else if(u.pathname.endsWith('/horarios'))data={filial_id:filial.id,configurado:true,dias:Array.from({length:7},(_,dia_semana)=>({dia_semana,fechado:dia_semana===6,hora_inicio:dia_semana===6?null:'09:00:00',hora_fim:dia_semana===6?null:'18:00:00'}))};
else if(u.pathname.endsWith('/antecedencia'))data={antecedencia_reserva_horas:0,antecedencia_maxima_reserva_dias:null,antecedencia_cancelamento_horas:0};
else if(u.pathname==='/estoque/alertas')data=[];
else {res.statusCode=404;data={};}res.end(JSON.stringify(data));});
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
async function freePort() { const s = createServer(); const p = await listen(s); await new Promise(r => s.close(r)); return p; }
async function waitFor(check, label) { const end = Date.now() + 20000; while (Date.now() < end) { if (await check().catch(() => false)) return; await new Promise(r => setTimeout(r, 100)); } throw new Error(`Timeout: ${label}`); }
let vite, chrome, ws;
try {
  const apiPort = await listen(server), port = process.env.EXPEDIENTE_PORT ? Number(process.env.EXPEDIENTE_PORT) : await freePort(), debug = await freePort();
  origin = process.env.EXPEDIENTE_ORIGIN || `http://127.0.0.1:${port}`;
  if (!process.env.EXPEDIENTE_ORIGIN) vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, env: { ...process.env, VITE_API_URL: '/api' }, stdio: 'ignore' });
  await waitFor(async () => (await fetch(origin)).ok, 'Vite');

  const chromeBin = process.env.CHROME_BIN || (process.platform === 'win32'
    ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
  chrome = spawn(chromeBin, ['--headless=new', '--no-first-run', '--disable-background-networking',
    '--remote-debugging-port=' + debug, '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore', windowsHide: true });
  let tabs;
  await waitFor(async () => { tabs = await (await fetch('http://127.0.0.1:' + debug + '/json/list')).json(); return tabs.some(tab => tab.type === 'page'); }, 'Chrome');
  ws = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  function command(method, params = {}) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(method)); }, 20000);
      pending.set(id, { resolve, reject, timer, method });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  ws.onmessage = async ({ data }) => {
    const body = JSON.parse(data);
    if (body.method === 'Fetch.requestPaused') {
      const { request, requestId } = body.params;
      try {
        const url = new URL(request.url);
        const response = await fetch('http://127.0.0.1:' + apiPort + url.pathname.slice(4) + url.search,
          { method: request.method, headers: request.headers, body: request.postData });
        const responseHeaders = [...response.headers].map(([name, value]) => ({ name, value }));
        await command('Fetch.fulfillRequest', { requestId, responseCode: response.status, responseHeaders,
          body: Buffer.from(await response.arrayBuffer()).toString('base64') });
      } catch {
        await command('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
      }
      return;
    }
    const item = pending.get(body.id);
    if (!item) return;
    clearTimeout(item.timer);
    pending.delete(body.id);
    if (body.error) item.reject(new Error(item.method + ': ' + body.error.message));
    else item.resolve(body.result);
  };
  await command('Page.enable');
  await command('Fetch.enable', { patterns: [{ urlPattern: origin + '/api/*' }] });
  async function evaluate(expression) {
    const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
  const viewport = (width, height = 1000) => command('Emulation.setDeviceMetricsOverride',
    { width, height, deviceScaleFactor: 1, mobile: false });


await viewport(1440,1000);
await command('Page.navigate',{url:origin+'/expediente'});
await waitFor(()=>evaluate('document.querySelectorAll(".expediente-semana tbody tr").length===7'),'week');
assert.equal(await evaluate('document.querySelectorAll(".expediente-semana input[type=time]:disabled").length'),2);
assert.equal(await evaluate('document.querySelector(".expediente-comparacao").open'),false);
assert.ok(await evaluate('document.querySelector(".expediente-acoes .expediente-status-salvo").textContent.includes("salvas")'));
assert.ok(await evaluate('document.querySelector(".expediente-semana input[type=time]").getBoundingClientRect().width>=140 && document.querySelector(".expediente-semana input[type=time]").getBoundingClientRect().width<=160'));
await evaluate('document.querySelector(".expediente-semana input[role=switch]").click()');
await evaluate('document.querySelector("#aba-online").click()');
await waitFor(()=>evaluate('document.querySelectorAll(".expediente-regras input").length===3'),'rules');
assert.deepEqual(await evaluate('[...document.querySelectorAll(".expediente-regras input")].map(e=>e.value)'),['0','','0']);
assert.equal(writes.length,0);
assert.ok(await evaluate('[...document.querySelectorAll("#painel-online button[type=submit]")].every(b=>b.disabled)'));
assert.equal(await evaluate('document.querySelector(".expediente-regras input[placeholder]").placeholder'),'Sem limite');
await evaluate('document.querySelector(".expediente-online-disponibilidade input").click()');
assert.ok(await evaluate('document.querySelector(".expediente-online-disponibilidade").textContent.includes("Desabilitado")'));
assert.equal(await evaluate('document.querySelector(".expediente-regras").closest("form").querySelector("button[type=submit]").disabled'),true);
await evaluate('window.confirm=()=>true; document.querySelector(".expediente-online-disponibilidade").closest("form").querySelector(".expediente-acoes button[type=button]").click()');
assert.equal(await evaluate('document.querySelector(".expediente-online-disponibilidade input").checked'),true);
await evaluate('{const input=document.querySelectorAll(".expediente-regras input")[2]; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"1"); input.dispatchEvent(new Event("input",{bubbles:true}));}');
await evaluate('document.querySelector(".expediente-regras").closest("form").requestSubmit()');
await waitFor(()=>Promise.resolve(writes.length===1),'rules save');
assert.equal(writes[0].body.antecedencia_maxima_reserva_dias,null);
assert.equal(writes[0].body.antecedencia_reserva_horas,0);
await waitFor(()=>evaluate('document.querySelector(".expediente-regras").closest("form").querySelector("button[type=submit]").disabled'),'saved rules state');
await evaluate('{const input=document.querySelectorAll(".expediente-regras input")[2]; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,""); input.dispatchEvent(new Event("input",{bubbles:true}));}');
assert.ok(await evaluate('document.querySelector(".expediente-regras").closest("form").querySelector(".expediente-status-pendente")!==null'));
await evaluate('document.querySelector(".expediente-regras").closest("form").querySelector("button[type=button]").click()');
assert.equal(await evaluate('document.querySelectorAll(".expediente-regras input")[2].value'),'1');
await evaluate('document.querySelector(".expediente-online-disponibilidade input").click()');
fail=true;
await evaluate('document.querySelector(".expediente-online-disponibilidade").closest("form").requestSubmit()');
await waitFor(()=>evaluate('document.querySelector("#painel-online .expediente-aviso")?.textContent.includes("salvar")'),'public save failure');
assert.equal(await evaluate('document.querySelector(".expediente-online-disponibilidade input").checked'),false);
assert.ok(await evaluate('document.querySelector(".expediente-online-disponibilidade").closest("form").querySelector(".expediente-status-pendente")!==null'));
assert.equal(await evaluate('document.querySelectorAll(".expediente-regras input")[2].value'),'1');
fail=false;
await evaluate('document.querySelector(".expediente-online-disponibilidade").closest("form").requestSubmit()');
await waitFor(()=>evaluate('document.querySelector(".expediente-online-disponibilidade").closest("form").querySelector("button[type=submit]").disabled'),'public saved state');
// Reativação e endereço pertencem somente ao formulário de disponibilidade.
await evaluate('document.querySelector(".expediente-online-disponibilidade input").click()');
await evaluate('{const input=document.querySelector(".expediente-online-disponibilidade").closest("form").querySelector("input:not([type=checkbox])");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"Rua atualizada, 20");input.dispatchEvent(new Event("input",{bubbles:true}));}');
await evaluate('document.querySelector(".expediente-online-disponibilidade").closest("form").requestSubmit()');
await waitFor(()=>evaluate('document.querySelector(".expediente-online-disponibilidade").closest("form").querySelector("button[type=submit]").disabled'),'address and online saved');
assert.deepEqual(writes.at(-1).body,{endereco:'Rua atualizada, 20',agenda_publica:true});
assert.equal(await evaluate('document.querySelectorAll(".expediente-regras input")[2].value'),'1');
await evaluate('document.querySelector("#aba-horarios").click()');
assert.equal(await evaluate('document.querySelector(".expediente-semana input[role=switch]").checked'),false);
assert.ok(await evaluate('!!document.querySelector(".expediente-acoes .expediente-status-pendente")'));
await evaluate('document.querySelector(".expediente-comparacao summary").click()');
assert.equal(await evaluate('document.querySelectorAll(".expediente-vigente li").length'),7);
assert.equal(await evaluate('document.querySelector(".expediente-comparacao").closest(".expediente")'),null);
assert.ok(await evaluate('document.querySelector(".expediente-vigente-topo time").dateTime.length>0'));
assert.ok(await evaluate('document.querySelector(".expediente-conflitos").nextElementSibling.classList.contains("expediente-acoes")'));
assert.ok(await evaluate('document.querySelector(".expediente-vigente").textContent.includes("09:00") && !document.querySelector(".expediente-vigente").textContent.includes("09:00:00")'));
await evaluate('document.querySelector(".expediente-vigente-topo button").click()');
await waitFor(()=>evaluate('document.querySelector(".expediente-aviso")?.textContent.includes("Consulta atualizada")'),'refresh saved schedule');
assert.equal(await evaluate('document.querySelector(".expediente-semana input[role=switch]").checked'),false);
await evaluate('document.querySelector(".expediente-comparacao summary").click()');
fail=true;
await evaluate('document.querySelector(".expediente form").requestSubmit()');
await waitFor(()=>evaluate('!!document.querySelector(".expediente-erro")'),'save error');
assert.equal(await evaluate('document.querySelector(".expediente-semana input[role=switch]").checked'),false);
await evaluate('window.confirm=()=>true; [...document.querySelectorAll(".expediente-acoes button")].find(b=>b.type==="button").click()');
assert.equal(await evaluate('document.querySelector(".expediente-semana input[role=switch]").checked'),true);
assert.ok(await evaluate('!!document.querySelector(".expediente-acoes .expediente-status-salvo")'));
// Os sete controles desabilitam horários ao fechar e permitem editar ao abrir.
fail=false;
for(let dia=0;dia<7;dia++){
  if(await evaluate(`document.querySelectorAll('.expediente-semana input[role=switch]')[${dia}].checked`)) await evaluate(`document.querySelectorAll('.expediente-semana input[role=switch]')[${dia}].click()`);
  assert.equal(await evaluate(`document.querySelectorAll('.expediente-semana tbody tr')[${dia}].querySelectorAll('input[type=time]:disabled').length`),2);
  await evaluate(`document.querySelectorAll('.expediente-semana input[role=switch]')[${dia}].click()`);
  for(const [campo,valor] of [[0,'08:30'],[1,'17:30']]) await evaluate(`{const input=document.querySelectorAll('.expediente-semana tbody tr')[${dia}].querySelectorAll('input[type=time]')[${campo}];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'${valor}');input.dispatchEvent(new Event('input',{bubbles:true}));}`);
}
await evaluate('document.querySelector(".expediente form").requestSubmit()');
await waitFor(()=>evaluate('document.querySelector(".expediente-sucesso")?.textContent.includes("sucesso")'),'weekly save');
assert.equal(writes.at(-1).body.dias.length,7);
assert.ok(writes.at(-1).body.dias.every(d=>!d.fechado&&d.hora_inicio==='08:30'&&d.hora_fim==='17:30'));
assert.equal(await evaluate('document.querySelectorAll(".expediente-semana input[type=time]")[0].value'),'08:30');
await evaluate('document.querySelector(".expediente-comparacao summary").click()');
for(const width of [1440,390]){await viewport(width,1000);assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));const shot=await command('Page.captureScreenshot',{format:'png'});await writeFile('../../expediente-'+width+'.png',Buffer.from(shot.data,'base64'));await evaluate('document.querySelector("#aba-online").click()');assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));await evaluate('document.querySelector("#painel-online").scrollIntoView({block:"start"})');const online=await command("Page.captureScreenshot",{format:"png"});await writeFile("../../expediente-online-"+width+".png",Buffer.from(online.data,"base64"));await evaluate('document.querySelector("#aba-horarios").click()');}
for(const perfil of ['recepcao','barbeiro','barbeiro_chefe']){
  admin.perfil=perfil;
  await command('Page.reload');
  await waitFor(()=>evaluate('document.querySelectorAll(".expediente-semana input:disabled").length===21'),'read only '+perfil);
  assert.equal(await evaluate('document.querySelector("#aba-online")'),null);
  assert.equal(await evaluate('document.querySelector(".expediente form button[type=submit]")'),null);
}
console.log('PASS expediente: weekly edit/save, all seven switches, public address and availability, independent rules, zero/null, recovery, read-only permissions and responsive');
} finally {ws?.close();chrome?.kill();vite?.kill();server.closeAllConnections();await new Promise(r=>server.close(r));await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:150});}
