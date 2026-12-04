/** Chrome real com API simulada no loopback; sem banco ou credenciais reais. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const profile = await mkdtemp(join(tmpdir(), 'rb-gerencial-'));
const filial = { id: '10000000-0000-4000-8000-000000000001', nome: 'Unidade teste', fuso_horario: 'America/Recife' };
const admin = { id: '20000000-0000-4000-8000-000000000001', nome: 'Admin teste', email: 'admin@example.com', telefone: null, perfil: 'admin', ativo: true };
let origin;

let consultas=0;
const consultasFiltros=[];
const inicioMes = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(new Date()).slice(0, 8) + '01';
const dados={
 indicadores:{bruto:'150',faturado:'120',recebido:'100',estornos:'5',recebido_liquido:'95',concluidos:5,clientes:4,cancelados:1,agendamentos:7,faltas:1,taxa_cancelamento:'14.29',taxa_falta:'14.29',ticket_medio:'24',base_ticket:5},
 a_receber_clientes:null,comissoes_a_pagar:'12',comissoes_aguardando_cliente:'6',comandas_sem_verificacao:1,
 periodos:[{periodo:'2026-12-01',bruto:'50',faturado:'40',recebido:'40',estornos:'0',recebido_liquido:'40'},{periodo:'2026-12-02',bruto:'100',faturado:'80',recebido:'60',estornos:'5',recebido_liquido:'55'}],
 servicos:[{id:'corte',nome:'Corte',quantidade:4,faturado:'80'}],produtos:[{id:'cera',nome:'Cera',quantidade:1,faturado:'5'}, {id:'pomada',nome:'Pomada',quantidade:2,faturado:'35'}],composicao:{servicos:'80',produtos:'40'},
 formas_pagamento:[{forma:'pix',recebido:'70'},{forma:'dinheiro',recebido:'30'}],
 profissionais:[{id:admin.id,nome:'Carlos',concluidos:1,faturado:'70',recebido_liquido:'95',gerada:'24',paga:'6'}, {id:null,nome:'Sem profissional',concluidos:4,faturado:'50',recebido_liquido:'0',gerada:'0',paga:'0'}, {id:'sem',nome:'Sem movimento',concluidos:0,faturado:'0',recebido_liquido:'0',gerada:'0',paga:'0'}],
 dias:{'0':2,'1':3},horarios:{'9':3,'10':1,'20':1},comissoes:{gerada:'24',liberada:'18',elegivel:'10',paga:'6'}
};
const server=createServer((req,res)=>{
 const u=new URL(req.url,'http://local');res.setHeader('Content-Type','application/json');
 let data;
 if(u.pathname==='/auth/me')data=admin;
 else if(u.pathname==='/filiais')data=[filial];
 else if(u.pathname===`/filiais/${filial.id}/horarios`)data={filial_id:filial.id,configurado:true,dias:Array.from({length:7},(_,dia_semana)=>({dia_semana,fechado:false,hora_inicio:'09:00:00',hora_fim:'18:00:00'}))};
 else if(u.pathname==='/usuarios/barbeiros')data=[{id:admin.id,nome:'Carlos'}];
 else if(u.pathname==='/estoque/alertas')data=[];
 else if(u.pathname==='/gerencial/historico')data={total:0,tamanho:25,itens:[]};
 else if(u.pathname==='/gerencial/resumo'){
   consultas++;consultasFiltros.push(Object.fromEntries(u.searchParams));data=dados;
   if(u.searchParams.get('fim') < inicioMes) data={...dados,indicadores:{...dados.indicadores,faturado:'60',recebido_liquido:'0',ticket_medio:null,taxa_cancelamento:'7'}};
 }
 else {res.statusCode=404;data={};}
 res.end(JSON.stringify(data));
});
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
async function freePort() { const s = createServer(); const p = await listen(s); await new Promise(r => s.close(r)); return p; }
async function waitFor(check, label) { const end = Date.now() + 20000; while (Date.now() < end) { if (await check().catch(() => false)) return; await new Promise(r => setTimeout(r, 100)); } throw new Error(`Timeout: ${label}`); }
let vite, chrome, ws;
try {
  const apiPort = await listen(server), port = process.env.GERENCIAL_PORT ? Number(process.env.GERENCIAL_PORT) : await freePort(), debug = await freePort();
  origin = process.env.GERENCIAL_ORIGIN || `http://127.0.0.1:${port}`;
  if (!process.env.GERENCIAL_ORIGIN) vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, env: { ...process.env, VITE_API_URL: `http://127.0.0.1:${apiPort}` }, stdio: 'ignore' });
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
  if (process.env.GERENCIAL_ORIGIN) await command('Fetch.enable', { patterns: [{ urlPattern: origin + '/api/*' }] });
  async function evaluate(expression) {
    const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
  const viewport = (width, height = 1000) => command('Emulation.setDeviceMetricsOverride',
    { width, height, deviceScaleFactor: 1, mobile: false });

 const texto=v=>waitFor(()=>evaluate('document.body.textContent.includes('+JSON.stringify(v)+')'),v);
 const botao=v=>evaluate('[...document.querySelectorAll("main button")].find(b=>b.textContent.trim()==='+JSON.stringify(v)+').click()');
 await viewport(1440,1000);
 await command('Page.navigate',{url:origin+'/gerencial'});
 await texto('Comiss'+String.fromCharCode(245)+'es a pagar');
 await waitFor(()=>evaluate('document.querySelectorAll(".recharts-surface").length>=2'),'graficos');
 await waitFor(()=>evaluate('document.querySelectorAll(".gerencial-comparacao").length===5'),'comparacao com periodo anterior');
 assert.ok(await evaluate('document.querySelector(".gerencial-indicadores > div:first-child .gerencial-comparacao").textContent.includes("+100%")'));
 assert.ok(await evaluate('document.querySelector(".gerencial-indicadores > div:nth-child(2)").textContent.includes("Sem base anterior para comparar")'));
 assert.equal(await evaluate('document.querySelector(".gerencial-indicadores > div:nth-child(7) .gerencial-comparacao")'),null);
 assert.ok(await evaluate('document.querySelector(".gerencial-indicadores > div:nth-child(8) .gerencial-comparacao").textContent.includes("+7,3 p.p.")'));
 assert.equal(await evaluate('[...document.querySelectorAll(".gerencial-ranking")].find(e=>e.textContent.includes("Profissionais em destaque")).textContent.includes("Sem movimento")'),false);
 assert.equal(await evaluate('[...document.querySelectorAll(".gerencial-ranking")].find(e=>e.textContent.includes("Profissionais em destaque")).textContent.includes("Sem profissional")'),false);
 assert.ok(await evaluate('[...document.querySelectorAll(".gerencial-ranking")].find(e=>e.textContent.includes("Profissionais em destaque")).textContent.includes("1 atendimento")'));
 assert.ok(await evaluate('document.querySelector(".gerencial-indicadores").textContent.includes("1 comanda aguarda verificação")'));
 const produtos=await evaluate('[...document.querySelectorAll(".gerencial-ranking")].find(e=>e.textContent.includes("Produtos mais vendidos")).textContent');
 assert.ok(produtos.indexOf('Pomada')<produtos.indexOf('Cera'));
 assert.ok(produtos.includes('1 unidade'));
 assert.equal(await evaluate('[...document.querySelectorAll(".gerencial-ranking")].find(e=>e.textContent.includes("Produtos mais vendidos")).querySelectorAll(".gerencial-trilho > span")[1].style.width'),'50%');
 const alinhados=await evaluate('[document.querySelector(".gerencial-periodo-seletor summary"),document.querySelector(".gerencial-filtros-linha select"),document.querySelector(".gerencial-filtros-linha > button")].map(e=>e.getBoundingClientRect().bottom)');
 if (process.env.GERENCIAL_SCREENSHOT) { const r=await command('Page.captureScreenshot',{format:'png'}); await writeFile(process.env.GERENCIAL_SCREENSHOT,Buffer.from(r.data,'base64')); }
 assert.ok(Math.max(...alinhados)-Math.min(...alinhados)<=1,'campos e botao alinhados: '+JSON.stringify(alinhados));
 assert.equal(await evaluate('document.querySelectorAll(".gerencial-atalhos button[aria-pressed=true]").length'),1);
 const periodos=consultasFiltros.filter(f=>f.inicio&&f.fim);
 const atual=periodos.reduce((a,b)=>a.inicio>b.inicio?a:b);
 const anterior=periodos.find(p=>p.fim<atual.inicio);
 assert.ok(anterior,'consulta real do periodo anterior');
 assert.equal(Date.parse(atual.fim)-Date.parse(atual.inicio),Date.parse(anterior.fim)-Date.parse(anterior.inicio));
 assert.equal(Date.parse(atual.inicio)-Date.parse(anterior.fim),86400000);
 assert.equal(atual.profissional_id,anterior.profissional_id);
 assert.equal(atual.filial_id,anterior.filial_id);
 await waitFor(()=>evaluate('document.querySelectorAll(".gerencial-horas > div").length===10'),'horarios do expediente');
 assert.ok(await evaluate('document.querySelector(".gerencial-hora-extra").title.includes("20h: 1 atendimento")'));
 assert.equal(await evaluate('document.querySelectorAll(".gerencial-dias > div").length'),7);
 assert.ok(await evaluate('!!document.querySelector(".gerencial-rosca-centro strong")'));
 assert.ok(await evaluate('document.querySelectorAll(".recharts-bar").length>=2'));
 await botao('Linhas');
 await waitFor(()=>evaluate('!!document.querySelector(".recharts-area")'),'linhas com gradiente');
 assert.equal(await evaluate('document.querySelectorAll(".gerencial-indicadores > div").length'),8);
 assert.equal(await evaluate('[...document.querySelectorAll("main button")].filter(b=>b.textContent.includes("Exportar")).length'),1);
 assert.equal(await evaluate('document.querySelectorAll("main table").length'),0);
 const antes=consultas;
 await botao('Financeiro');
 await texto('Composi'+String.fromCharCode(231,227)+'o do faturamento');
 await botao('Barras');
 await waitFor(()=>evaluate('document.querySelectorAll(".recharts-bar").length>=2'),'barras financeiras');
 await botao('Desempenho');
 await texto('Produtos mais vendidos');
 assert.ok(await evaluate('document.querySelector("main").textContent.includes("Sem profissional")'));
 assert.ok(await evaluate('!!document.querySelector("input[type=search]")'));
 assert.equal(consultas,antes);
 await botao('Hist'+String.fromCharCode(243)+'rico');
 await texto('Nenhum evento nesta p'+String.fromCharCode(225)+'gina.');
 await botao('Vis'+String.fromCharCode(227)+'o geral');
 if(process.env.GERENCIAL_SCREENSHOT){const m=await command('Page.getLayoutMetrics'); const r=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:1440,height:m.cssContentSize.height,scale:1}});await writeFile(process.env.GERENCIAL_SCREENSHOT,Buffer.from(r.data,'base64'));}
 await viewport(390,844);
 await waitFor(()=>evaluate('document.documentElement.scrollWidth<=innerWidth'),'layout mobile');
 await botao('Personalizado');
 assert.ok(await evaluate('document.querySelector(".gerencial-periodo-seletor").open'));
 console.log('PASS: 8 cards, graficos Recharts, abas, filtros, exportacao unica e responsividade.');
} finally {ws?.close();chrome?.kill();vite?.kill();server.closeAllConnections();await new Promise(r=>server.close(r));await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:150});}
