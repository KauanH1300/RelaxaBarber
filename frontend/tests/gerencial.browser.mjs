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
let testarLacunas=false;
let testarRelatorios=false;
let testarMapaIndisponivel=false;
let testarHistorico=false;
let falharHistorico=false;
const consultasHistorico=[];
const eventosHistorico=Array.from({length:10},(_,i)=>({id:`30000000-0000-4000-8000-${String(i+1).padStart(12,'0')}`,tipo:i===0?'fechamento':i===1?'estoque':i===2?'repasse_pagamento':'recebimento',referencia:'40000000-0000-4000-8000-000000000001',registrado_em:`2026-12-04T14:${String(59-i).padStart(2,'0')}:00Z`,autor:i===4?null:admin.id,autor_cliente:false,autor_nome:i===4?null:admin.nome,autor_perfil:i===4?null:'admin',autor_categoria:i===4?'nao_identificado':'usuario',motivo:i===1?'Compra de reposição':null,referencia_nome:i===1?'Pomada':i===2?'Repasse · Carlos':'Atendimento RB-ABC123',referencia_descricao:i===1?'un':'Cliente teste · Carlos',contexto:i===0?{total:'30.50',comanda_id:'40000000-0000-4000-8000-000000000001',execucao_automatica:true}:i===1?{tipo:'entrada',quantidade:'2.000',saldo_apos:'12.000'}:{valor:'10.00'},produto_unidade:i===1?'un':null}));
const consultasFiltros=[];
const inicioMes = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(new Date()).slice(0, 8) + '01';
const dados={
 indicadores:{bruto:'150',faturado:'120',recebido:'100',estornos:'5',recebido_liquido:'95',concluidos:5,clientes:4,cancelados:1,agendamentos:8,faltas:1,taxa_cancelamento:'12.5',taxa_falta:'12.5',ticket_medio:'70',base_ticket:1},
 a_receber_clientes:null,comissoes_a_pagar:'12',comissoes_aguardando_cliente:'6',comandas_sem_verificacao:1,
 periodos:[{periodo:'2026-12-01',bruto:'50',faturado:'40',recebido:'40',estornos:'0',recebido_liquido:'40'},{periodo:'2026-12-02',bruto:'100',faturado:'80',recebido:'60',estornos:'5',recebido_liquido:'55'}],
 servicos:[{id:'corte',nome:'Corte',quantidade:4,faturado:'80'}],produtos:[{id:'cera',nome:'Cera',quantidade:1,faturado:'5'}, {id:'pomada',nome:'Pomada',quantidade:2,faturado:'35'}],composicao:{servicos:'80',produtos:'40'},
 formas_pagamento:[{forma:'pix',recebido:'70'},{forma:'dinheiro',recebido:'30'}],
 profissionais:[{id:admin.id,nome:'Carlos',concluidos:1,faturado:'70',recebido_liquido:'95',gerada:'24',paga:'6',ticket_medio:'70',base_ticket:1}, {id:'beatriz',nome:'Beatriz',concluidos:4,faturado:'0',recebido_liquido:'0',gerada:'0',paga:'0',ticket_medio:null,base_ticket:0}, {id:null,nome:'Sem profissional',concluidos:0,faturado:'50',recebido_liquido:'0',gerada:'0',paga:'0',ticket_medio:null,base_ticket:0}, {id:'sem',nome:'Sem movimento',concluidos:0,faturado:'0',recebido_liquido:'0',gerada:'0',paga:'0',ticket_medio:null,base_ticket:0}],
 dias:{'1':2,'2':3},horarios:{'9':3,'10':1,'20':1},comissoes:{gerada:'24',liberada:'18',elegivel:'10',paga:'6'}
};
dados.desempenho={servicos_realizados:8,produtos_vendidos:3,atendimentos_sem_base_servicos:0,movimento:[{dia_semana:1,hora:9,quantidade:2},{dia_semana:2,hora:9,quantidade:1},{dia_semana:2,hora:10,quantidade:1},{dia_semana:2,hora:20,quantidade:1}],estados_agenda:{concluido:5,cancelado:1,nao_compareceu:1,pendente:1}};
dados.financeiro={bruto:'150',descontos_cortesias:'30',faturado:'120',recebido:'100',estornos:'5',recebido_liquido:'95',comissoes_vendas:'30',receita_apos_comissoes:'90',comandas_comissao_indisponivel:0};
dados.financeiro_periodos=dados.periodos.map((p,i)=>({...p,descontos_cortesias:String(Number(p.bruto)-Number(p.faturado)),comissoes_vendas:i?'20':'10',receita_apos_comissoes:i?'60':'30',comandas_comissao_indisponivel:0}));
const zerado={bruto:'0.00',descontos_cortesias:'0.00',faturado:'0.00',recebido:'0.00',estornos:'0.00',recebido_liquido:'0.00',comissoes_vendas:'0.00',receita_apos_comissoes:'0.00',comandas_comissao_indisponivel:0};
dados.financeiro_periodos.push(...Array.from({length:12},(_,i)=>({...zerado,periodo:`2026-12-${String(i+3).padStart(2,'0')}`})));
const server=createServer((req,res)=>{
 const u=new URL(req.url,'http://local');res.setHeader('Content-Type','application/json');
 let data;
 if(u.pathname==='/auth/me')data=admin;
 else if(u.pathname==='/filiais')data=[filial];
 else if(u.pathname===`/filiais/${filial.id}/horarios`)data={filial_id:filial.id,configurado:true,dias:Array.from({length:7},(_,dia_semana)=>({dia_semana,fechado:false,hora_inicio:'09:00:00',hora_fim:'18:00:00'}))};
 else if(u.pathname==='/usuarios/barbeiros')data=[{id:admin.id,nome:'Carlos'}];
 else if(u.pathname==='/estoque/alertas')data=[];
 else if(u.pathname==='/gerencial/historico'){
   consultasHistorico.push(Object.fromEntries(u.searchParams));
   if(falharHistorico){res.statusCode=503;data={detail:'Consulta temporariamente indisponível'};}
   else {
    const pagina=Number(u.searchParams.get('pagina')||1), tamanho=Number(u.searchParams.get('tamanho')||7);
    const busca=(u.searchParams.get('busca')||'').toLowerCase(),tipo=u.searchParams.get('tipo'),responsavel=u.searchParams.get('responsavel');
    const linhas=testarHistorico?eventosHistorico.filter(e=>(!tipo||e.tipo===tipo)&&(!busca||JSON.stringify(e).toLowerCase().includes(busca))&&(!responsavel||(e.autor?`usuario:${e.autor}`:'nao_identificado')===responsavel)):[];
    data={total:linhas.length,pagina,tamanho,itens:linhas.slice((pagina-1)*tamanho,pagina*tamanho),responsaveis:testarHistorico?[{valor:`usuario:${admin.id}`,nome:admin.nome,perfil:'admin'},{valor:'nao_identificado',nome:'Responsável não identificado',perfil:null}]:[]};
   }
 }
 else if(u.pathname==='/gerencial/resumo'){
   consultas++;consultasFiltros.push(Object.fromEntries(u.searchParams));data=dados;
   if(testarLacunas) data={...dados,financeiro:{...dados.financeiro,recebido:'105',estornos:'10',comissoes_vendas:null,receita_apos_comissoes:null,comandas_comissao_indisponivel:1},financeiro_periodos:[...dados.financeiro_periodos,{...zerado,periodo:'2026-12-15',comissoes_vendas:null,receita_apos_comissoes:null,comandas_comissao_indisponivel:1},{...zerado,periodo:'2026-12-16',recebido:'5',estornos:'5'}]};
   if(testarRelatorios) data={...data,servicos:[...data.servicos,...Array.from({length:8},(_,i)=>({id:`s${i}`,nome:`Cortesia ${i}`,quantidade:1,faturado:'0'}))],produtos:[...data.produtos,...Array.from({length:7},(_,i)=>({id:`p${i}`,nome:`Brinde ${i}`,quantidade:1,faturado:'0'}))],profissionais:[...data.profissionais,...Array.from({length:8},(_,i)=>({id:`u${i}`,nome:`Profissional ${i}`,concluidos:0,faturado:'0',recebido_liquido:'0',gerada:'0',paga:'0',base_ticket:0,ticket_medio:null}))],desempenho:{...data.desempenho,produtos_vendidos:10}};
   if(testarMapaIndisponivel) data={...data,desempenho:undefined};
   if(testarRelatorios&&!testarMapaIndisponivel) data={...data,indicadores:{...data.indicadores,agendamentos:10,taxa_cancelamento:'10',taxa_falta:'10'},desempenho:{...data.desempenho,estados_agenda:{...data.desempenho.estados_agenda,aguardando:1,em_atendimento:1}}};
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
 assert.ok(await evaluate('document.querySelector(".gerencial-indicadores > div:nth-child(8) .gerencial-comparacao").textContent.includes("+5,5 p.p.")'));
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
 assert.equal(await evaluate('document.querySelectorAll(".gerencial-financeiro .gerencial-indicadores-resumo > div").length'),8);
 assert.equal(await evaluate('document.querySelectorAll(".gerencial-demonstrativo thead th").length'),9);
 assert.ok(await evaluate('document.querySelector(".gerencial-demonstrativo tfoot td:nth-of-type(7)").textContent.includes("30,00")'));
 assert.ok(await evaluate('document.querySelector(".gerencial-demonstrativo tfoot td:nth-of-type(8)").textContent.includes("90,00")'));
 assert.equal(await evaluate('document.querySelector("main a.gerencial-link").getAttribute("href")'),'/repasses');
 assert.equal(await evaluate('document.querySelectorAll(".gerencial-chart-controles select").length'),1);
 await botao('Receita da barbearia');
 assert.equal(await evaluate('[...document.querySelectorAll(".gerencial-legenda button")].find(b=>b.textContent.includes("Receita")).getAttribute("aria-pressed")'),'false');
 await botao('Receita da barbearia');
 assert.equal(await evaluate('document.querySelectorAll(".gerencial-bases-financeiras").length'),0);
 await evaluate('document.querySelector(".gerencial-ajuda-financeira button").focus()');
 await botao('Como ler os valores');
 assert.ok(await evaluate('document.querySelector(".gerencial-financeiro-popover").matches(":popover-open")'));
 assert.equal(await evaluate('document.querySelectorAll(".gerencial-financeiro-popover p").length'),4);
 await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 assert.equal(await evaluate('document.querySelector(".gerencial-financeiro-popover").matches(":popover-open")'),false);
 assert.ok(await evaluate('document.activeElement===document.querySelector(".gerencial-ajuda-financeira button")'));
 await botao('Barras');
 await waitFor(()=>evaluate('document.querySelectorAll(".recharts-bar").length===3'),'tres series financeiras');
 if(process.env.GERENCIAL_FINANCEIRO_SCREENSHOT){const m=await command('Page.getLayoutMetrics'); const r=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:1440,height:m.cssContentSize.height,scale:1}});await writeFile(process.env.GERENCIAL_FINANCEIRO_SCREENSHOT,Buffer.from(r.data,'base64'));}
 await botao('Desempenho');
 await texto('Ranking de produtos');
 assert.ok(await evaluate('!!document.querySelector(".gerencial-sem-profissional")'));
 assert.ok(await evaluate('!!document.querySelector(".gerencial-sem-profissional").closest(".gerencial-ranking")'));
 assert.equal(await evaluate('document.querySelectorAll(".gerencial-desempenho .gerencial-indicadores-resumo > div").length'),4);
 assert.ok(await evaluate('document.querySelector(".gerencial-desempenho .gerencial-ranking").textContent.includes("Carlos")'));
 assert.equal(await evaluate('document.querySelector(".gerencial-desempenho .gerencial-ranking").textContent.includes("Sem profissional")'),false);
 assert.equal(await evaluate('document.querySelectorAll(".gerencial-mapa tbody tr").length'),7);
 assert.equal(await evaluate('document.querySelector(".gerencial-mapa tbody tr:first-child td:nth-of-type(2)").getAttribute("data-quantidade")'),'0');
 assert.ok(await evaluate('document.querySelector(".gerencial-mapa .gerencial-hora-extra").title.includes("20h: 1 atendimento")'));
 assert.ok(await evaluate('document.querySelector(".gerencial-ocorrencias-legenda").textContent.includes("Pendentes: 1")'));
 assert.equal(await evaluate('document.querySelectorAll(".gerencial-ocorrencias-indicadores > div").length'),5);
 assert.deepEqual(await evaluate('[...document.querySelectorAll(".gerencial-ocorrencias-indicadores small")].map(e=>e.textContent)'),['100%','62,5%','12,5%','12,5%','12,5%']);
 assert.ok(await evaluate('[...document.querySelectorAll(".gerencial-mapa td[data-faixa=fora]")].some(c=>c.dataset.quantidade==="0")'));
 assert.ok(await evaluate('[...document.querySelectorAll(".gerencial-mapa td[data-faixa=disponivel]")].some(c=>c.dataset.quantidade==="0")'));
 assert.ok(await evaluate('document.querySelector(".gerencial-mapa-legenda").textContent.includes("Maior volume")'));
 await evaluate('document.querySelector(".gerencial-desempenho .gerencial-dica button").focus()');
 assert.ok(await evaluate('!!document.querySelector(".gerencial-desempenho [role=tooltip]:popover-open")'));
 await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 assert.equal(await evaluate('document.querySelector(".gerencial-desempenho [role=tooltip]:popover-open")'),null);
 if(process.env.GERENCIAL_DESEMPENHO_SCREENSHOT){const m=await command('Page.getLayoutMetrics'); const r=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:1440,height:m.cssContentSize.height,scale:1}});await writeFile(process.env.GERENCIAL_DESEMPENHO_SCREENSHOT,Buffer.from(r.data,'base64'));}
 assert.ok(await evaluate('!!document.querySelector("input[type=search]")'));
 assert.equal(consultas,antes);
 await botao('Hist'+String.fromCharCode(243)+'rico');
 await texto('Nenhum registro encontrado');
 await botao('Vis'+String.fromCharCode(227)+'o geral');
 if(process.env.GERENCIAL_SCREENSHOT){const m=await command('Page.getLayoutMetrics'); const r=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:1440,height:m.cssContentSize.height,scale:1}});await writeFile(process.env.GERENCIAL_SCREENSHOT,Buffer.from(r.data,'base64'));}
 await viewport(390,844);
 await waitFor(()=>evaluate('document.documentElement.scrollWidth<=innerWidth'),'layout mobile');
 await botao('Financeiro');
 await waitFor(()=>evaluate('document.documentElement.scrollWidth<=innerWidth'),'financeiro mobile');
 assert.ok(await evaluate('document.querySelector(".gerencial-demonstrativo .gerencial-tabela").scrollWidth > document.querySelector(".gerencial-demonstrativo .gerencial-tabela").clientWidth'));
 const receitaFixa=await evaluate('(()=>{const tabela=document.querySelector(".gerencial-demonstrativo .gerencial-tabela");const receita=tabela.querySelector("tbody td:last-child");const antes=receita.getBoundingClientRect().right;tabela.scrollLeft=300;return Math.abs(antes-receita.getBoundingClientRect().right)<1})()');
 assert.ok(receitaFixa,'receita visivel durante rolagem horizontal');
 await evaluate('document.querySelector(".gerencial-ajuda-financeira button").scrollIntoView({block:"center"})');
 await botao('Como ler os valores');
 assert.ok(await evaluate('document.querySelector(".gerencial-financeiro-popover").matches(":popover-open")'));
 await waitFor(()=>evaluate('(()=>{const r=document.querySelector(".gerencial-financeiro-popover").getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight})()'),'popover legivel no celular');
 await evaluate('document.querySelector(".gerencial-financeiro-popover header button").click()');
 assert.equal(await evaluate('document.querySelector(".gerencial-financeiro-popover").matches(":popover-open")'),false);
 await botao('Personalizado');
 assert.ok(await evaluate('document.querySelector(".gerencial-periodo-seletor").open'));
 await viewport(1440,1000);
 const navDemonstrativo='.gerencial-demonstrativo nav';
 const paginaDemonstrativo=()=>evaluate('document.querySelector("'+navDemonstrativo+' button[aria-current=page]").textContent');
 const linhasDemonstrativo=()=>evaluate('document.querySelectorAll(".gerencial-demonstrativo tbody tr").length');
 const proximaDemonstrativo=()=>evaluate('document.querySelector("'+navDemonstrativo+' button:last-child").click()');
 const ocultarPeriodos=()=>evaluate('document.querySelector(".gerencial-ocultar-periodos input").click()');
 assert.equal(await evaluate('document.querySelector(".gerencial-ocultar-periodos input").checked'),false);
 assert.equal(await linhasDemonstrativo(),7);
 const antesPaginar=consultas;
 await proximaDemonstrativo();
 assert.equal(await paginaDemonstrativo(),'2');
 assert.equal(await linhasDemonstrativo(),7);
 assert.ok(await evaluate('document.querySelector(".gerencial-demonstrativo tfoot").textContent.includes("90,00")'));
 await ocultarPeriodos();
 assert.equal(await paginaDemonstrativo(),'1');
 assert.equal(await linhasDemonstrativo(),2);
 assert.ok(await evaluate('document.querySelector(".gerencial-demonstrativo footer").textContent.includes("12 períodos ocultos")'));
 assert.ok(await evaluate('document.querySelector(".gerencial-demonstrativo tfoot").textContent.includes("90,00")'));
 await ocultarPeriodos();
 assert.equal(consultas,antesPaginar,'paginacao e ocultacao exclusivamente locais');
 await proximaDemonstrativo();
 await evaluate('(()=>{const s=document.querySelector(".gerencial-chart-controles select");s.value="semana";s.dispatchEvent(new Event("change",{bubbles:true}))})()');
 await waitFor(async()=>await paginaDemonstrativo()==='1','reinicio ao agrupar');
 await waitFor(()=>Promise.resolve(consultas>antesPaginar),'consulta agrupada');
 await proximaDemonstrativo();
 await evaluate('(()=>{const s=document.querySelector(".gerencial-filtros-linha select");s.value='+JSON.stringify(admin.id)+';s.dispatchEvent(new Event("change",{bubbles:true}))})()');
 await botao('Aplicar filtros');
 await waitFor(async()=>await paginaDemonstrativo()==='1','reinicio ao filtrar profissional');
 testarLacunas=true;
 await proximaDemonstrativo();
 await botao('Hoje');
 await waitFor(()=>evaluate('document.querySelector(".gerencial-demonstrativo footer").textContent.includes("16 registros")'),'consulta com lacunas e estornos');
 assert.equal(await paginaDemonstrativo(),'1');
 await ocultarPeriodos();
 assert.equal(await linhasDemonstrativo(),4);
 const linhasFinanceiras=await evaluate('document.querySelector(".gerencial-demonstrativo tbody").textContent');
 assert.ok(linhasFinanceiras.includes('15/12/2026')&&linhasFinanceiras.includes('Indisponível'),'periodo desconhecido preservado');
 assert.ok(linhasFinanceiras.includes('16/12/2026'),'recebimento e estorno com liquido zero preservados');
 await command('Browser.setDownloadBehavior',{behavior:'deny'});
 await botao('Exportar relatório');
 await waitFor(()=>Promise.resolve(consultasFiltros.some(f=>f.formato==='csv')),'exportacao completa');
 const exportacao=consultasFiltros.findLast(f=>f.formato==='csv');
 assert.equal(exportacao.pagina,undefined);
 assert.equal(exportacao.tamanho,undefined);
 assert.equal(exportacao.ocultarSemMovimento,undefined);
 await botao('Desempenho');
 testarRelatorios=true;
 const antesRelatorios=consultas;
 await botao('Aplicar filtros');
 await waitFor(()=>evaluate('document.querySelectorAll("[data-relatorio=profissionais] tbody tr").length===7'),'relatorio de profissionais com 7 linhas');
 assert.equal(await evaluate('document.querySelectorAll("[data-relatorio=produtos] tbody tr").length'),7);
 assert.equal(await evaluate('document.querySelectorAll("[data-relatorio] .listagem-paginacao").length'),3);
 await evaluate('document.querySelector("[data-relatorio=produtos] nav button:last-child").click()');
 assert.equal(await evaluate('document.querySelectorAll("[data-relatorio=produtos] tbody tr").length'),2);
 await evaluate('(()=>{const s=document.querySelector(".gerencial-ordem-profissionais select");s.value="concluidos";s.dispatchEvent(new Event("change",{bubbles:true}))})()');
 await waitFor(()=>evaluate('document.querySelector(".gerencial-desempenho .gerencial-ranking li strong").textContent==="Beatriz"'),'ordenacao por atendimentos');
 assert.equal(await evaluate('document.querySelector(".gerencial-desempenho .gerencial-ranking li:nth-child(2) .gerencial-trilho span").style.width'),'25%');
 await evaluate('(()=>{const s=document.querySelectorAll(".gerencial-rankings-duplos select")[1];s.value="faturado";s.dispatchEvent(new Event("change",{bubbles:true}))})()');
 const barraPendente=await evaluate('document.querySelector(".gerencial-rankings-duplos > div:nth-child(2) .gerencial-ranking li:nth-child(2) .gerencial-trilho span").style.width');
 assert.equal(barraPendente,'50%','ordenacao de produtos aguarda Aplicar');
 await evaluate('document.querySelectorAll(".gerencial-filtros-locais")[1].requestSubmit()');
 const barraCera=await evaluate('[...document.querySelectorAll(".gerencial-rankings-duplos > div:nth-child(2) .gerencial-ranking li")].find(e=>e.textContent.includes("Cera")).querySelector(".gerencial-trilho span").style.width');
 assert.ok(Math.abs(parseFloat(barraCera)-5/35*100)<0.01,'barra usa faturamento quando selecionado');
 const antesAplicarServicos=consultas;
 await evaluate('(()=>{const s=document.querySelectorAll(".gerencial-rankings-duplos select")[0];s.value="faturado";s.dispatchEvent(new Event("change",{bubbles:true}))})()');
 assert.equal(consultas,antesAplicarServicos,'ordenacao de servicos aguarda Aplicar');
 assert.equal(await evaluate('document.querySelector(".gerencial-rankings-duplos .gerencial-ranking li:nth-child(2) .gerencial-trilho span").style.width'),'25%');
 await evaluate('document.querySelectorAll(".gerencial-filtros-locais")[0].requestSubmit()');
 await waitFor(()=>Promise.resolve(consultas>antesAplicarServicos),'aplicacao conjunta de filtros de servicos');
 assert.equal(await evaluate('document.querySelector(".gerencial-rankings-duplos .gerencial-ranking li:nth-child(2) .gerencial-trilho span").style.width'),'0%');
 assert.ok(await evaluate('[...document.querySelectorAll(".gerencial-desempenho .gerencial-ranking ol")].every(e=>e.children.length<=5)'));
 assert.equal(await evaluate('document.querySelectorAll(".gerencial-rankings-duplos .gerencial-ranking ol")[0].children.length'),5);
 assert.equal(await evaluate('document.querySelectorAll(".gerencial-rankings-duplos .gerencial-ranking ol")[1].children.length'),5);
 assert.equal(await evaluate('document.querySelectorAll("[data-relatorio=profissionais] tbody tr").length'),7);
 assert.equal(await evaluate('document.querySelector(".gerencial-ocorrencias-indicadores > div:nth-child(3) dd").firstChild.textContent'),'1');
 assert.ok(await evaluate('document.querySelector(".gerencial-ocorrencias-legenda").textContent.includes("Aguardando: 1")'));
 assert.ok(await evaluate('document.querySelector(".gerencial-ocorrencias-legenda").textContent.includes("Em atendimento: 1")'));
 await evaluate('document.querySelectorAll("[data-relatorio]").forEach(d=>d.open=true)');
 assert.equal(await evaluate('document.querySelectorAll("[data-relatorio=profissionais] thead th").length'),7);
 assert.ok(await evaluate('document.querySelector("[data-relatorio=profissionais]").textContent.includes("Sem base")'));
 await viewport(390,844);
 await waitFor(()=>evaluate('document.documentElement.scrollWidth<=innerWidth'),'desempenho responsivo com relatorios abertos');
 assert.ok(consultas>antesRelatorios);
 testarMapaIndisponivel=true;
 await botao('Aplicar filtros');
 await texto('Cruzamento entre dias e horários indisponível nesta consulta.');
 assert.equal(await evaluate('document.querySelector(".gerencial-mapa")'),null,'nao simula mapa a partir dos totais');
 testarHistorico=true;
 await viewport(1440,1000);
 await botao('Histórico');
 await evaluate('document.querySelector(".gerencial-historico-filtros").requestSubmit()');
 await waitFor(()=>evaluate('document.querySelectorAll(".gerencial-historico tbody tr").length===7'),'historico sete registros');
 assert.equal(await evaluate('document.querySelector(".gerencial-historico tbody").textContent.includes("40000000-0000")'),false);
 assert.ok(await evaluate('document.querySelector(".gerencial-historico tbody").textContent.includes("Admin teste")'));
 assert.ok(await evaluate('document.querySelector(".gerencial-historico tbody").textContent.includes("Responsável não identificado")'));
 if(process.env.GERENCIAL_HISTORICO_SCREENSHOT){const m=await command('Page.getLayoutMetrics');const r=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:1440,height:m.cssContentSize.height,scale:1}});await writeFile(process.env.GERENCIAL_HISTORICO_SCREENSHOT.replace('.png','-desktop.png'),Buffer.from(r.data,'base64'));}
 await evaluate('document.querySelector(".gerencial-historico-detalhar").click()');
 await waitFor(()=>evaluate('!!document.querySelector("dialog[open] .gerencial-historico-detalhe")'),'modal historico');
 assert.ok(await evaluate('document.querySelector(".gerencial-historico-detalhe").textContent.includes("30,50")'));
 assert.ok(await evaluate('document.querySelector(".gerencial-historico-detalhe").textContent.includes("iniciou a operação")'));
 if(process.env.GERENCIAL_HISTORICO_SCREENSHOT){const r=await command('Page.captureScreenshot',{format:'png'});await writeFile(process.env.GERENCIAL_HISTORICO_SCREENSHOT.replace('.png','-modal.png'),Buffer.from(r.data,'base64'));}
 await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await waitFor(()=>evaluate('!document.querySelector("dialog[open]")'),'fechar modal pelo teclado');
 await evaluate('document.querySelector(".gerencial-historico nav button:last-child").click()');
 await waitFor(()=>evaluate('document.querySelectorAll(".gerencial-historico tbody tr").length===3'),'historico pagina dois');
 await evaluate('(()=>{const input=document.querySelector(".gerencial-historico-filtros input");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"Pomada");input.dispatchEvent(new Event("input",{bubbles:true}))})()');
 await evaluate('document.querySelector(".gerencial-historico-filtros").requestSubmit()');
 await waitFor(()=>evaluate('document.querySelectorAll(".gerencial-historico tbody tr").length===1'),'busca por referencia');
 assert.ok(await evaluate('document.querySelector(".gerencial-historico tbody").textContent.includes("Pomada")'));
 falharHistorico=true;
 await evaluate('document.querySelector(".gerencial-historico-filtros").requestSubmit()');
 await waitFor(()=>evaluate('!!document.querySelector(".gerencial-historico [role=alert]")'),'falha preserva conteudo');
 assert.equal(await evaluate('document.querySelectorAll(".gerencial-historico tbody tr").length'),1);
 falharHistorico=false;
 await botao('Tentar novamente');
 await waitFor(()=>evaluate('!document.querySelector(".gerencial-historico [role=alert]")'),'recuperacao do historico');
 await viewport(390,844);
 await waitFor(()=>evaluate('document.documentElement.scrollWidth<=innerWidth'),'historico responsivo');
 assert.ok(consultasHistorico.every(c=>c.tamanho==='7'));
 if(process.env.GERENCIAL_HISTORICO_SCREENSHOT){await evaluate('document.querySelector(".gerencial-historico").scrollIntoView({block:"start"})');const r=await command('Page.captureScreenshot',{format:'png'});await writeFile(process.env.GERENCIAL_HISTORICO_SCREENSHOT,Buffer.from(r.data,'base64'));}
 console.log('PASS: 8 cards, graficos Recharts, abas, filtros, exportacao unica e responsividade.');
} finally {ws?.close();chrome?.kill();vite?.kill();server.closeAllConnections();await new Promise(r=>server.close(r));await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:150});}
