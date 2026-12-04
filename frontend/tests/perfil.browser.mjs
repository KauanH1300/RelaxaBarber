/** Chrome real com API simulada no loopback; sem banco ou credenciais reais. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const profile = await mkdtemp(join(tmpdir(), 'rb-meu-perfil-'));
const filial = { id: '10000000-0000-4000-8000-000000000001', nome: 'Unidade teste', fuso_horario: 'America/Recife' };
const admin = { id: '20000000-0000-4000-8000-000000000001', nome: 'Admin teste', email: 'admin@example.com', telefone: null, perfil: 'admin', ativo: true };
let origin;


admin.data_cadastro='2026-01-15T10:00:00Z';admin.email_confirmado_em='2026-01-15T11:00:00Z';
filial.endereco='Rua de teste, 10';filial.agenda_publica=true;
const outra={...filial,id:'10000000-0000-4000-8000-000000000002',nome:'Segunda unidade'};
let dispositivos=[{id:'30000000-0000-4000-8000-000000000001',atual:true,criado_em:'2026-12-01T10:00:00Z',expira_em:'2026-12-31T10:00:00Z'},{id:'30000000-0000-4000-8000-000000000002',atual:false,criado_em:'2026-11-29T10:00:00Z',expira_em:'2026-12-29T10:00:00Z'}];
const writes=[];let falharConsulta=false,falharRevogacao=false,falharSenha=false,falharSaida=false;let consultas=0;
const server=createServer((req,res)=>{const u=new URL(req.url,'http://local');res.setHeader('Content-Type','application/json');
if(u.pathname==='/auth/me'){res.end(JSON.stringify(admin));return;}
if(u.pathname==='/auth/csrf'){res.end(JSON.stringify({csrf:'csrf-fixture'}));return;}
if(u.pathname==='/filiais'){res.end(JSON.stringify([filial,outra]));return;}
if(u.pathname==='/estoque/alertas'){res.end('[]');return;}
if(u.pathname.endsWith('/horarios')){res.end(JSON.stringify({filial_id:filial.id,configurado:true,dias:Array.from({length:7},(_,dia_semana)=>({dia_semana,fechado:false,hora_inicio:'09:00',hora_fim:'18:00'}))}));return;}
if(u.pathname.endsWith('/antecedencia')){res.end(JSON.stringify({antecedencia_reserva_horas:0,antecedencia_maxima_reserva_dias:null,antecedencia_cancelamento_horas:0}));return;}
if(u.pathname==='/auth/dispositivos-confiaveis'&&req.method==='GET'){consultas++;res.statusCode=falharConsulta?503:200;res.end(JSON.stringify(falharConsulta?{detail:'Falha controlada na consulta'}:dispositivos));return;}
if(req.method!=='GET'){let body='';req.on('data',c=>body+=c);req.on('end',()=>{writes.push({path:u.pathname,method:req.method,headers:req.headers,body:body?JSON.parse(body):null});if(u.pathname.startsWith('/auth/dispositivos-confiaveis')){if(falharRevogacao){res.statusCode=503;res.end(JSON.stringify({detail:'Falha controlada na revogacao'}));return;}dispositivos=u.pathname==='/auth/dispositivos-confiaveis'?[]:dispositivos.filter(d=>!u.pathname.endsWith(d.id));}
if(u.pathname==='/auth/trocar-senha'&&falharSenha){res.statusCode=400;res.end(JSON.stringify({detail:'Senha atual incorreta'}));return;}if(u.pathname==='/auth/logout'&&falharSaida){res.statusCode=503;res.end(JSON.stringify({detail:'Falha controlada na saida'}));return;}res.statusCode=204;res.end();});return;}
res.statusCode=404;res.end('{}');});
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
async function freePort() { const s = createServer(); const p = await listen(s); await new Promise(r => s.close(r)); return p; }
async function waitFor(check, label) { const end = Date.now() + 20000; while (Date.now() < end) { if (await check().catch(() => false)) return; await new Promise(r => setTimeout(r, 100)); } throw new Error(`Timeout: ${label}`); }
let vite, chrome, ws;
try {
  const apiPort = await listen(server), port = process.env.PERFIL_PORT ? Number(process.env.PERFIL_PORT) : await freePort(), debug = await freePort();
  origin = process.env.PERFIL_ORIGIN || `http://127.0.0.1:${port}`;
  if (!process.env.PERFIL_ORIGIN) vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, env: { ...process.env, VITE_API_URL: '/api' }, stdio: 'ignore' });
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

  const click=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const input=(selector,value)=>evaluate(`{const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));}`);
  await viewport(1440);
  await command('Page.navigate',{url:origin+'/perfil'});
  await waitFor(()=>evaluate('!!document.querySelector(".perfil-identificacao")'),'profile');
  assert.equal(await evaluate('!!document.querySelector(".app-sidebar>nav a[href=\\"/perfil\\"]")'),false);
  assert.equal(await evaluate('!!document.querySelector(".app-sidebar details a[href=\\"/perfil\\"]")'),false);
  assert.equal(await evaluate('document.querySelectorAll(".perfil-dados>div").length'),4);
  assert.deepEqual(await evaluate('[...document.querySelectorAll(".perfil-dados dt")].map(e=>e.textContent)'),['Nome','E-mail','Telefone','Data de cadastro']);
  assert.ok(await evaluate('document.querySelector(".perfil-nota").textContent.includes("página Funcionários")'));
  assert.equal(await evaluate('document.querySelectorAll("#perfil-conta input").length'),0);
  await waitFor(()=>evaluate('!!document.querySelector(".sidebar-filial-gatilho")'),'branch selector');
  await click('.sidebar-filial-gatilho');
  await waitFor(()=>evaluate('document.querySelectorAll(".sidebar-filial-opcoes button").length===2'),'available branches');
  await evaluate(`[...document.querySelectorAll('.sidebar-filial-opcoes button')].find(b=>b.textContent.includes(${JSON.stringify(filial.nome)})).click()`);
  await waitFor(()=>evaluate('document.querySelector(".perfil-identificacao").textContent.includes("Unidade teste")'),'selected branch');
  await click('.sidebar-usuario-card');
  await waitFor(()=>evaluate('!!document.querySelector("[role=menu]")'),'account menu');
  let captura=await command('Page.captureScreenshot',{format:'png'});await writeFile('../../perfil-menu.png',Buffer.from(captura.data,'base64'));
  assert.ok(await evaluate('document.activeElement.getAttribute("role")==="menuitem"'));
  await command('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown'});
  assert.ok(await evaluate('document.activeElement.textContent.includes("Sair")'));
  await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await waitFor(()=>evaluate('!document.querySelector("[role=menu]")'),'escape closes account menu');
  assert.equal(await evaluate('document.activeElement.className'),'sidebar-usuario-card');
  await click('.sidebar-usuario-card');
  await evaluate('document.querySelector(".perfil-identificacao").dispatchEvent(new PointerEvent("pointerdown",{bubbles:true}))');
  await waitFor(()=>evaluate('!document.querySelector("[role=menu]")'),'outside closes account menu');
  await click('.sidebar-usuario-card');
  await click('.sidebar-usuario-menu a');
  await waitFor(()=>evaluate('!document.querySelector("[role=menu]")'),'selection closes account menu');
  await click('#perfil-aba-seguranca');
  await waitFor(()=>evaluate('document.querySelectorAll(".perfil-dispositivos>li").length===2'),'trusted devices');
  for(const width of [1440,390]){
    await viewport(width);
    assert.ok(await evaluate('{const itens=[...document.querySelectorAll(".perfil-dispositivos>li")].map(e=>e.getBoundingClientRect()); const lista=document.querySelector(".perfil-dispositivos").getBoundingClientRect(); itens.every(r=>Math.abs(r.width-lista.width)<2)&&itens[1].top>=itens[0].bottom}'));
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));
    await evaluate('document.querySelector("#perfil-dispositivos").scrollIntoView({block:"start"})');
    const shot=await command('Page.captureScreenshot',{format:'png'});await writeFile(`../../perfil-dispositivos-${width}.png`,Buffer.from(shot.data,'base64'));
  }
  await viewport(1440);
  assert.equal(await evaluate('getComputedStyle(document.querySelector("#perfil-aba-conta")).color'),'rgb(174, 180, 190)');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".perfil-senha-card button")).backgroundColor'),'rgb(36, 40, 45)');
  const baseConsultas=consultas;
  await click('#perfil-aba-conta');await click('#perfil-aba-seguranca');
  assert.equal(consultas,baseConsultas);
  assert.ok(await evaluate('document.querySelector("#perfil-2fa-titulo").closest("section").textContent.includes("Obrigatória")'));
  assert.ok(await evaluate('document.querySelector("#perfil-email-titulo").closest("section").textContent.includes("Confirmado")'));
  assert.ok(await evaluate('document.querySelector(".perfil-dispositivos>li").textContent.includes("Este dispositivo")'));
  await click('.perfil-dispositivos>li button');
  await waitFor(()=>evaluate('!!document.querySelector("dialog[open]")'),'revoke modal');
  assert.equal(writes.length,0);
  assert.ok(await evaluate('document.querySelector("dialog").textContent.includes("dispositivo que você está usando")'));
  captura=await command('Page.captureScreenshot',{format:'png'});await writeFile('../../perfil-revogar.png',Buffer.from(captura.data,'base64'));
  await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await waitFor(()=>evaluate('!document.querySelector("dialog[open]")'),'escape closes confirmation');
  await click('.perfil-dispositivos>li button');falharRevogacao=true;
  await click('dialog .perfil-perigo');
  await waitFor(()=>evaluate('!!document.querySelector("dialog [role=alert]")'),'revoke error');
  assert.equal(await evaluate('document.querySelectorAll(".perfil-dispositivos>li").length'),2);
  falharRevogacao=false;await click('dialog .perfil-perigo');
  await waitFor(()=>evaluate('!document.querySelector("dialog[open]")'),'revoke success');
  assert.equal(await evaluate('document.querySelectorAll(".perfil-dispositivos>li").length'),1);
  assert.ok(writes.at(-1).headers['x-equipe-csrf']);
  await click('.perfil-senha-card button');
  await waitFor(()=>evaluate('!!document.querySelector("dialog[open] input[name=senhaAtual]")'),'password modal');
  await input('input[name=senhaAtual]','Senha atual de teste');
  await input('input[autocomplete=new-password]','curta');
  assert.equal(await evaluate('document.querySelector("dialog form").checkValidity()'),false);
  await input('input[autocomplete=new-password]','Uma frase longa e segura de teste 123!');
  await waitFor(()=>evaluate('!!document.querySelector("dialog meter")'),'password strength');
  assert.equal(await evaluate('document.querySelector("dialog form").checkValidity()'),true);
  falharSenha=true;await evaluate('document.querySelector("dialog form").requestSubmit()');
  await waitFor(()=>evaluate('!!document.querySelector("dialog [role=alert]")'),'password error');
  assert.equal(await evaluate('document.querySelector("input[name=senhaAtual]").value'),'Senha atual de teste');
  assert.equal(await evaluate('document.querySelector("input[autocomplete=new-password]").value'),'Uma frase longa e segura de teste 123!');
  captura=await command('Page.captureScreenshot',{format:'png'});await writeFile('../../perfil-senha.png',Buffer.from(captura.data,'base64'));
  await click('dialog .perfil-modal-fechar');
  for(const width of [1440,390]){
    await viewport(width);await click('#perfil-aba-conta');
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));
    await evaluate('document.querySelector(".meu-perfil").scrollIntoView({block:"start"})');
    let shot=await command('Page.captureScreenshot',{format:'png'});await writeFile(`../../perfil-conta-${width}.png`,Buffer.from(shot.data,'base64'));
    await click('#perfil-aba-seguranca');assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));
    shot=await command('Page.captureScreenshot',{format:'png'});await writeFile(`../../perfil-seguranca-${width}.png`,Buffer.from(shot.data,'base64'));
    if(width===390){
      await click('.perfil-senha-card button');
      assert.ok(await evaluate('document.querySelector("dialog").scrollWidth<=document.querySelector("dialog").clientWidth+1'));
      shot=await command('Page.captureScreenshot',{format:'png'});await writeFile('../../perfil-senha-390.png',Buffer.from(shot.data,'base64'));
      await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
      await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
      await waitFor(()=>evaluate('!document.querySelector("dialog[open]")'),'mobile modal closes');
    }
  }
  // Revogação de todas as autorizações usa o contrato existente sem ID.
  await click('.perfil-seguranca>section:last-child .perfil-secao-topo>button');
  await click('dialog .perfil-perigo');
  await waitFor(()=>evaluate('!!document.querySelector(".perfil-vazio")'),'no trusted devices');
  assert.equal(writes.at(-1).path,'/auth/dispositivos-confiaveis');
  falharConsulta=true;
  await command('Page.reload');
  await waitFor(()=>evaluate('!!document.querySelector(".perfil-erro button")'),'trusted device query failure');
  falharConsulta=false;await click('.perfil-erro button');
  await waitFor(()=>evaluate('!!document.querySelector(".perfil-vazio")'),'trusted device query recovery');
  // Somente administradores consultam e revogam dispositivos.
  for(const perfil of ['recepcao','barbeiro','barbeiro_chefe']){
    admin.perfil=perfil;admin.email_confirmado_em=null;
    const antes=consultas;
    await evaluate(`localStorage.setItem('equipe:confirmacao-adiada',${JSON.stringify(admin.id)})`);
    await command('Page.reload');
    await waitFor(()=>evaluate('!!document.querySelector(".perfil-identificacao")'),'other profile');
    await click('#perfil-aba-seguranca');
    assert.equal(await evaluate('!!document.querySelector("#perfil-dispositivos")'),false);
    assert.equal(consultas,antes);
    assert.ok(await evaluate('document.querySelector("#perfil-2fa-titulo").closest("section").textContent.includes("Não exigida")'));
    assert.ok(await evaluate('document.querySelector("#perfil-email-titulo").closest("section").textContent.includes("Pendente")'));
    assert.ok(await evaluate('document.querySelector(".perfil-nota").textContent.includes("entre em contato com a administração")'));
    await click('.perfil-confirmar-email');
    await waitFor(()=>evaluate('!!document.querySelector("#confirmacao-email-titulo")'),'existing email confirmation');
    await evaluate('[...document.querySelectorAll("dialog button")].find(b=>b.textContent.includes("mais tarde")).click()');
  }
  // Administrador não confirmado continua bloqueado pelo fluxo obrigatório.
  admin.perfil='admin';admin.email_confirmado_em=null;
  await command('Page.reload');
  await waitFor(()=>evaluate('!!document.querySelector("#confirmacao-email-titulo")'),'admin mandatory confirmation');
  assert.equal(await evaluate('!!document.querySelector(".meu-perfil")'),false);
  admin.email_confirmado_em='2026-01-15T11:00:00Z';
  await command('Page.reload');await waitFor(()=>evaluate('!!document.querySelector(".meu-perfil")'),'confirmed admin');
  await click('#perfil-aba-seguranca');await click('.perfil-senha-card button');
  await input('input[name=senhaAtual]','Senha atual de teste');await input('input[autocomplete=new-password]','Uma frase longa e segura de teste 123!');
  falharSenha=false;await evaluate('document.querySelector("dialog form").requestSubmit()');
  await waitFor(()=>evaluate('location.pathname==="/login"'),'password change signs out');
  assert.equal(writes.at(-1).path,'/auth/trocar-senha');assert.ok(writes.at(-1).headers['x-equipe-csrf']);
  await command('Page.navigate',{url:origin+'/perfil'});await waitFor(()=>evaluate('!!document.querySelector(".meu-perfil")'),'new fixture session');
  falharSaida=true;
  await click('.sidebar-usuario-card');await click('.sidebar-usuario-sair');
  await waitFor(()=>evaluate('!!document.querySelector(".app-sidebar [role=alert]")'),'logout error preserves session');
  assert.equal(await evaluate('location.pathname'),'/perfil');
  // A opção do menu continua acionando as proteções reais de rascunho.
  falharSaida=false;
  await command('Page.navigate',{url:origin+'/expediente'});
  await waitFor(()=>evaluate('!!document.querySelector(".expediente-semana input")'),'weekly page');
  await click('.expediente-semana input[role=switch]');
  await evaluate('window.confirm=()=>false');
  const anteriores=writes.length;
  await click('.sidebar-usuario-card');await click('.sidebar-usuario-sair');
  assert.equal(writes.length,anteriores);
  assert.equal(await evaluate('location.pathname'),'/expediente');
  await evaluate('window.confirm=()=>true');
  // O menu permanece aberto quando a saída é cancelada pela proteção.
  await click('.sidebar-usuario-sair');
  await waitFor(()=>evaluate('location.pathname==="/login"'),'logout');
  assert.equal(writes.at(-1).path,'/auth/logout');
  assert.ok(writes.at(-1).headers['x-equipe-csrf']);
  console.log('PASS perfil: sidebar, keyboard, read-only fields, role security, trusted-device confirmation and recovery, password validation and preservation, responsive and logout');
} finally {ws?.close();chrome?.kill();vite?.kill();server.closeAllConnections();await new Promise(r=>server.close(r));await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:150});}
