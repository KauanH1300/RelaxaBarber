/** Firefox real, apenas API simulada no loopback; nenhuma reserva ou conta real. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const profile=await mkdtemp(join(tmpdir(),'rb-publico-'));
let sessao=false,ativada=false,catalogoFalha=false,horarioIndisponivel=false;
const barbeiro='11111111-1111-4111-8111-111111111111';
const filial='22222222-2222-4222-8222-222222222222';
const outraFilial='33333333-3333-4333-8333-333333333333';
const corte='44444444-4444-4444-8444-444444444444';
const barba='55555555-5555-4555-8555-555555555555';
const servicos=[
  {id:corte,nome:'Corte clássico',preco:40,tempo_estimado:30,ativo:true},
  {id:barba,nome:'Barba',preco:25,tempo_estimado:20,ativo:true},
];
let tentativas=0,chaveIncerta,chaveConfirmada,reservaConfirmada,recibo,consultasConfirmadas=0;
const calls=[];
const server=createServer(async(req,res)=>{
  res.setHeader('Access-Control-Allow-Origin',req.headers.origin||'http://127.0.0.1');
  res.setHeader('Access-Control-Allow-Credentials','true');
  res.setHeader('Access-Control-Allow-Headers','Content-Type');
  res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
  if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
  const path=new URL(req.url,'http://local').pathname;
  calls.push({path,method:req.method,authorization:req.headers.authorization});
  const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
  let raw='';for await(const chunk of req)raw+=chunk;const data=raw?JSON.parse(raw):{};
  if(path==='/publico/filiais')return reply(200,[{id:filial,nome:'Unidade Centro',endereco:'Rua Um'},{id:outraFilial,nome:'Unidade Norte',endereco:'Rua Dois'}]);
  if(path===`/publico/filiais/${filial}/servicos`)return catalogoFalha?reply(503,{detail:'Indisponível'}):reply(200,servicos);
  if(path===`/publico/filiais/${outraFilial}/servicos`)return reply(200,[]);
  if(path==='/publico/barbeiros')return reply(200,[{id:barbeiro,nome:'Rodrigo Relaxa'},{id:'66666666-6666-4666-8666-666666666666',nome:'Segundo profissional'}]);
  if(path==='/publico/horarios'){
    const data=new URL(req.url,'http://local').searchParams.get('data');
    const horarios=data!=='2099-05-20'?[]:(tentativas||horarioIndisponivel)?['14:15']:['09:00','13:45','14:15','18:00'];
    return reply(200,{data,duracao:30,fuso:'America/Recife',horarios,recomendados:horarios.includes('13:45')?['13:45']:[]});
  }
  if(path==='/portal-clientes/reservas'&&req.method==='POST'){
    assert.ok(sessao&&req.headers.cookie?.includes('rb_cliente_sessao='));
    assert.deepEqual(Object.keys(data).sort(),['barbeiro_id','chave','data','filial_id','hora_inicio','servicos_ids']);
    const qualquer=tentativas===3;
    assert.equal(data.barbeiro_id,qualquer?null:barbeiro);
    assert.equal(data.filial_id,filial);
    assert.deepEqual(data.servicos_ids,qualquer?[corte,barba]:[corte]);
    tentativas++;
    if(tentativas===1)return reply(409,{detail:'Horário ocupado. Escolha outro horário.'});
    if(tentativas===2){chaveIncerta=data.chave;return reply(503,{detail:'Confirmação indisponível.'});}
    if(!qualquer)assert.equal(data.chave,chaveIncerta);
    chaveConfirmada=data.chave;
    reservaConfirmada={id:qualquer?'reserva-simulada-equipe':'reserva-simulada',codigo_publico:qualquer?'RB-FGHJK2':'RB-ABCDEF',status:'PENDENTE',data:data.data,hora_inicio:data.hora_inicio,
      hora_fim:qualquer?'15:05':'14:45',barbeiro:qualquer?{id:'66666666-6666-4666-8666-666666666666',nome:'Segundo profissional'}:{id:barbeiro,nome:'Rodrigo Relaxa'},
      servico:qualquer?'Corte clássico, Barba':'Corte clássico',fuso:'America/Recife'};
    recibo={...reservaConfirmada,filial:'Unidade Centro',servicos:servicos.filter(s=>data.servicos_ids.includes(s.id)).map(s=>({nome:s.nome,duracao:s.tempo_estimado,valor:String(s.preco)})),
      duracao:qualquer?50:30,valor:qualquer?'67.00':'42.00',proximo:true,pode_cancelar:false,pode_remarcar:false};
    return reply(201,reservaConfirmada);
  }
  if(path.startsWith('/portal-clientes/reservas/')){
    if(path===`/portal-clientes/reservas/${chaveConfirmada}`&&sessao){
      consultasConfirmadas++;
      return reply(200,reservaConfirmada);
    }
    return reply(404,{detail:'Não encontrada.'});
  }
  if(path===`/portal-clientes/agendamentos/${recibo?.id}`)return reply(200,recibo);
  if(path==='/portal-clientes/agendamentos')return reply(200,recibo?[recibo]:[]);
  if(path==='/servicos/')return reply(200,servicos.map((servico,i)=>({...servico,categorias:[{id:String(i),nome:i?'Barba e cuidados':'Cabelo'}]})));
  if(path==='/portal-clientes/me')return sessao&&req.headers.cookie?.includes('rb_cliente_sessao=')?reply(200,{id:'cliente-teste',nome:'Cliente teste',email:'cliente@example.com',telefone:'5511999991234'}):reply(401,{detail:'Entre na sua conta de cliente.'});
  if(path==='/portal-clientes/cadastro')return data.email==='ocupado@example.com'
    ?reply(409,{detail:'Já existe uma conta com este e-mail. Entre na sua conta ou recupere sua senha.'})
    :reply(202,{solicitacao_id:'cadastro-teste',mensagem:'Confira seu e-mail.'});
  if(path==='/portal-clientes/ativar'){
    assert.equal(data.solicitacao_id,'cadastro-teste');
    if(data.codigo!=='123456')return reply(400,{detail:'Código inválido.'});
    ativada=true;return reply(200,{mensagem:'Conta ativada. Entre com seu e-mail e senha.'});
  }
  if(path==='/portal-clientes/login'){
    if(!ativada||data.senha!=='Senha-ficticia-longa-123')return reply(401,{detail:'Credenciais inválidas.'});
    sessao=true;res.setHeader('Set-Cookie','rb_cliente_sessao=sessao-ficticia; HttpOnly; Path=/portal-clientes; SameSite=Strict');return reply(200,{mensagem:'Login realizado.'});
  }
  return reply(404,{detail:'Endpoint nao previsto no teste'});
});
const listen=s=>new Promise(r=>s.listen(0,'127.0.0.1',()=>r(s.address().port)));
async function freePort(){const s=createServer();const p=await listen(s);await new Promise(r=>s.close(r));return p;}
async function waitFor(check,label){const end=Date.now()+20000;while(Date.now()<end){if(await check().catch(()=>false))return;await new Promise(r=>setTimeout(r,100));}throw Error('Timeout: '+label);}
let vite,firefox,ws;
try{
  const apiPort=await listen(server),port=await freePort(),debug=await freePort(),origin=`http://127.0.0.1:${port}`;
  vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:root,env:{...process.env,VITE_API_URL:`http://127.0.0.1:${apiPort}`},stdio:'ignore'});
  await waitFor(async()=> (await fetch(origin)).ok,'Vite');
  firefox=spawn(process.env.FIREFOX_BIN||'firefox',['--headless','--no-remote','--profile',profile,'--remote-debugging-port',String(debug)],{stdio:'ignore'});
  await waitFor(async()=>{await fetch(`http://127.0.0.1:${debug}`);return true;},'Firefox');
  ws=new WebSocket(`ws://127.0.0.1:${debug}/session`);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true});});
  let seq=0;const pending=new Map();
  ws.addEventListener('message',({data})=>{const m=JSON.parse(data),p=pending.get(m.id);if(p){clearTimeout(p.timer);pending.delete(m.id);m.type==='error'?p.reject(Error(m.error)):p.resolve(m.result);}});
  function cmd(method,params={}){return new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error(method));},20000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));});}
  await cmd('session.new',{capabilities:{alwaysMatch:{}}});const {context}=await cmd('browsingContext.create',{type:'tab'});
  async function evaluate(expression){const r=await cmd('script.evaluate',{expression,target:{context},awaitPromise:true});if(r.type==='exception')throw Error(r.exceptionDetails.text);return r.result.value;}
  const text=t=>waitFor(()=>evaluate(`document.body.textContent.includes(${JSON.stringify(t)})`),t);
  const click=async selector=>{await waitFor(()=>evaluate(`!!document.querySelector(${JSON.stringify(selector)})`),selector);return evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);};
  async function fill(selector,value){await waitFor(()=>evaluate(`!!document.querySelector(${JSON.stringify(selector)})`),selector);await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);}
  const navigate=path=>cmd('browsingContext.navigate',{context,url:origin+path,wait:'none'});
  await navigate('/');await text('Corte clássico');
  await evaluate("localStorage.setItem('token','token-funcionario-nao-usar')");
  for(const width of [1440,768,320]){
    await cmd('browsingContext.setViewport',{context,viewport:{width,height:1000}});
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),`inicio sem overflow ${width}`);
    if(process.env.QA_SCREENSHOTS){const shot=await cmd('browsingContext.captureScreenshot',{context,origin:'viewport'});await writeFile(join(process.env.QA_SCREENSHOTS,`inicio-${width}.png`),Buffer.from(shot.data,'base64'));}
  }
  assert.equal(calls.some(c=>c.path.startsWith('/portal-clientes')),false,'exploracao sem consulta de autenticacao');
  await click('a[aria-label="Agendar Corte clássico"]');await text('Escolha seus serviços');
  const escolherUnidade=async id=>{
    await waitFor(()=>evaluate("!!document.querySelector('select[aria-label=Unidade]')"),'seletor de unidade');
    await evaluate(`(()=>{const e=document.querySelector('select[aria-label="Unidade"]'); e.value=${JSON.stringify(id)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  };
  assert.ok(await evaluate("document.querySelector('.agendar-barra button').disabled"));
  await escolherUnidade(filial);await text('30 min');
  await waitFor(()=>evaluate("document.querySelector('input[aria-label=\"Corte clássico\"]')?.checked"),'servico selecionado pelo link');
  await text('Cabelo');
  await evaluate("[...document.querySelectorAll('.agendar-filtros button')].find(b=>b.textContent==='Barba e cuidados').click()");
  assert.equal(await evaluate("document.querySelectorAll('.agendar-servico').length"),1);
  await click('.agendar-servico');
  assert.match(await evaluate("document.querySelector('.agendar-resumo-total').textContent"),/65,00/);
  assert.match(await evaluate("document.querySelector('.agendar-resumo-totais').textContent"),/50 min/);
  await click('button[aria-label="Remover Barba"]');
  assert.match(await evaluate("document.querySelector('.agendar-resumo-total').textContent"),/40,00/);
  for (const width of [1440, 768, 320]) {
    await cmd('browsingContext.setViewport',{context,viewport:{width,height:720}});
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),`seleção sem overflow ${width}`);
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.agendar-resumo')).position"),width===1440?'sticky':'static');
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.agendar-barra')).display"),width===1440?'none':'flex');
  }
  await click('.agendar-barra button');await text('Escolha seu barbeiro');
  assert.ok(await evaluate("document.querySelector('[aria-current=step]').textContent.includes('Barbeiro') && document.querySelector('li[data-estado=concluida]').textContent.includes('Serviços')"));
  await text('Qualquer barbeiro');
  assert.ok(await evaluate("document.querySelector('.agendar-barra button').disabled"));
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.agendar-barbeiros-lista')).gridTemplateColumns.split(' ').length"),1);
  await cmd('browsingContext.setViewport',{context,viewport:{width:1440,height:720}});
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.agendar-barbeiros-lista')).gridTemplateColumns.split(' ').length"),2);
  await cmd('browsingContext.setViewport',{context,viewport:{width:320,height:720}});
  assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));
  await click('.agendar-barbeiro-qualquer');
  assert.ok(await evaluate("document.querySelector('.agendar-resumo-totais').textContent.includes('Qualquer barbeiro') && !document.querySelector('.agendar-barra button').disabled"));
  await click('.agendar-voltar');await text('Escolha seus serviços');
  assert.ok(await evaluate("document.querySelector('input[aria-label=\"Corte clássico\"]').checked"));
  await click('.agendar-barra button');await text('Escolha seu barbeiro');
  assert.ok(await evaluate("document.querySelector('.agendar-barbeiro-qualquer input').checked"));
  await text('Rodrigo Relaxa');
  await click('.agendar-barbeiros-lista label');
  assert.ok(await evaluate("document.querySelector('.agendar-resumo-totais').textContent.includes('Rodrigo Relaxa')"));
  await click('.agendar-barra button');await text('Escolha a data e o horário');
  assert.ok(await evaluate("document.querySelectorAll('li[data-estado=concluida]').length===2 && document.querySelector('.agendar-barra button').disabled"));
  await click('button[aria-label="Próximo período"]');
  await click('.agendar-data-dias button');
  await text('Nenhum horário disponível nesta data.');
  assert.ok(await evaluate("document.querySelector('.agendar-data-dias [aria-disabled=true]') && document.querySelector('.agendar-barra button').disabled"));
  await click('.agendar-data-calendario summary');
  await fill('input[type=date]','2099-05-20');await text('13:45');
  assert.ok(await evaluate("document.querySelector('.agendar-horario-recomendado')?.textContent.includes('Recomendado')"));
  assert.equal(await evaluate("[...document.querySelectorAll('.agendar-horarios-turno h3')].map(e=>e.textContent).join(',')"),'Manhã,Tarde,Noite');
  const horaDaTarde='.agendar-horarios-turno:nth-of-type(2) input';
  await click(horaDaTarde);
  assert.match(await evaluate("document.querySelector('.agendar-resumo-horario').textContent"),/Horário selecionado.*13:45/);
  await click('.agendar-voltar');await text('Escolha seu barbeiro');await click('.agendar-barra button');await text('Escolha a data e o horário');
  await waitFor(()=>evaluate(`document.querySelector(${JSON.stringify(horaDaTarde)})?.checked`),'horario preservado');
  assert.equal(calls.some(c=>c.path.startsWith('/portal-clientes')),false,'sem login antes da confirmacao');
  horarioIndisponivel=true;
  await click('.agendar-barra button');await text('Identificação do cliente');await text('Já tenho conta');
  assert.ok(await evaluate("document.querySelectorAll('li[data-estado=concluida]').length===3 && document.querySelector('.agendar-barra button').disabled"));
  await text('Este horário não está mais disponível.');
  horarioIndisponivel=false;
  await click('.agendar-identificacao-aviso button');await text('Escolha a data e o horário');
  await text('13:45');
  assert.ok(await evaluate("!document.querySelector('input[name=horario]:checked')"),'horário indisponível foi limpo');
  await click(horaDaTarde);
  await click('.agendar-barra button');await text('Já tenho conta');
  await click('a[href="/cliente/recuperar?retorno=identificacao"]');
  await click('a[href="/agendar?etapa=autenticacao"]');
  await text('Já tenho conta');
  assert.match(await evaluate("document.querySelector('.agendar-resumo-horario').textContent"),/13:45/);
  await click('.agendar-identificacao-opcoes button:last-child');await text('Nome completo');
  await fill('input[autocomplete=name]','Cliente teste');await fill('input[type=tel]','11999991234');
  await fill('input[type=email]','ocupado@example.com');await fill('#cadastro-senha','Senha-ficticia-longa-123');
  await fill('#cadastro-confirmacao','Senha-ficticia-longa-123');await click('button[type=submit]');
  await text('Já existe uma conta com este e-mail.');
  assert.ok(await evaluate("!document.querySelector('input[autocomplete=one-time-code]')"));
  await fill('input[type=email]','cliente@example.com');await click('button[type=submit]');await text('Confirme seu e-mail');
  assert.ok(await evaluate("location.search.includes('etapa=autenticacao')"));
  assert.ok(await evaluate("!document.querySelector('.agendar-ativacao').textContent.includes('Identificador do pedido') && document.querySelectorAll('.agendar-ativacao input').length===1"));
  await fill('input[autocomplete=one-time-code]','000000');await click('.agendar-ativacao button[type=submit]');
  await text('Código inválido.');await text('recupere sua senha');
  await fill('input[autocomplete=one-time-code]','123456');await click('button[type=submit]');await text('Conta ativada.');
  await fill('input[type=email]','cliente@example.com');await fill('input[type=password]','Senha-ficticia-longa-123');await click('button[type=submit]');
  await text('Confira seus dados');
  assert.match(await evaluate("document.querySelector('.agendar-identificacao-dados').textContent"),/Cliente teste.*cliente@example.com.*5511999991234/);
  assert.ok(await evaluate("document.querySelector('.agendar-identificacao-editar').pathname==='/cliente/conta'"));
  assert.equal(tentativas,0,'identificação não cria reserva');
  for(const width of [1440,768,320]){
    await cmd('browsingContext.setViewport',{context,viewport:{width,height:850}});
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),`identificação sem overflow ${width}`);
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.agendar-resumo')).position"),width===1440?'sticky':'static');
  }
  await waitFor(()=>evaluate("!document.querySelector('.agendar-barra button').disabled"),'revisão habilitada');
  await click('.agendar-barra button');await text('Revise seu agendamento');await text('Dados do cliente');
  assert.ok(await evaluate("location.pathname==='/agendar' && location.search.includes('confirmacao')"));
  assert.ok(await evaluate("document.querySelectorAll('li[data-estado=concluida]').length===4 && document.querySelector('[aria-current=step]').textContent.includes('Confirmação')"));
  assert.match(await evaluate("document.querySelector('.agendar-revisao-cliente').textContent"),/Cliente teste.*cliente@example.com.*5511999991234/);
  assert.match(await evaluate("document.querySelector('.agendar-revisao').textContent"),/Corte clássico.*Rodrigo Relaxa.*20 de maio de 2099.*13:45.*Unidade Centro/);
  assert.match(await evaluate("document.querySelector('.agendar-resumo').textContent"),/Corte clássico.*30 min.*40,00/);
  await click('.agendar-revisao-grade section:nth-child(2) button');await text('Escolha seu barbeiro');
  assert.ok(await evaluate("document.querySelector('.agendar-barbeiros-lista input').checked"));
  await click('[aria-label="5. Confirmação"]');await text('Revise seu agendamento');
  await waitFor(()=>evaluate("[...document.querySelectorAll('button')].some(b=>!b.disabled&&b.textContent==='Confirmar agendamento')"),'confirmacao habilitada');
  for(const width of [1440,768,320]){
    await cmd('browsingContext.setViewport',{context,viewport:{width,height:1000}});
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),`agendamento sem overflow ${width}`);
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.agendar-resumo')).position"),width===1440?'sticky':'static');
  }
  await navigate('/agendar?etapa=confirmacao');await text('Dados do cliente');await text('13:45');
  assert.ok(await evaluate("!sessionStorage.getItem('rb_agendamento_publico_v1').includes('Senha-ficticia') && !sessionStorage.getItem('rb_agendamento_publico_v1').includes('cliente@example.com') && localStorage.getItem('token')===null"));
  const confirmar=async()=>{
    await waitFor(()=>evaluate("!!document.querySelector('.agendar-barra button:not(:disabled)')"),'confirmação habilitada');
    await click('.agendar-barra button');
  };
  await waitFor(()=>evaluate("[...document.querySelectorAll('button')].some(b=>!b.disabled&&b.textContent==='Confirmar agendamento')"),'confirmacao apos recarga');
  await confirmar();await text('Horário ocupado.');await text('14:15');
  await waitFor(()=>evaluate("document.querySelectorAll('input[name=horario]').length===1"),'vagas atualizadas');
  await click('input[name=horario]');await click('.agendar-barra button');
  await text('Confira seus dados');await waitFor(()=>evaluate("!document.querySelector('.agendar-barra button').disabled"),'revisão após conflito');
  await click('.agendar-barra button');await text('Confirmar agendamento');
  await confirmar();await text('Verificar confirmação');
  assert.ok(await evaluate("!document.querySelector('.agendar-sucesso')"));
  assert.ok(await evaluate("document.querySelector('.agendar-barra button').disabled && [...document.querySelectorAll('.agendar-revisao-card button')].every(b=>b.disabled)"));
  assert.equal(tentativas,2,'sem repeticao automatica apos resposta incerta');
  await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Verificar confirmação').click()");
  await text('Nenhuma reserva confirmada para este pedido.');
  await evaluate("(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent==='Confirmar agendamento');b.click();b.click();})()");
  await text('Agendamento confirmado!');await text('RB-ABCDEF');
  assert.ok(await evaluate("sessionStorage.getItem('rb_agendamento_publico_v1')===null"));
  assert.ok(await evaluate("!document.querySelector('.agendar-sucesso-protocolo').textContent.includes('reserva-simulada')"));
  assert.equal(tentativas,3,'clique duplo produz somente um pedido');
  await text('Valor estimado');
  assert.match(await evaluate("document.querySelector('.agendar-sucesso-dados').textContent"),/Corte clássico.*Rodrigo Relaxa.*Unidade Centro.*14:15.*14:45.*30 min.*42,00/);
  assert.ok(await evaluate("document.querySelectorAll('li[data-estado=concluida]').length===5 && !document.querySelector('[aria-current=step], .agendar-resumo, .agendar-barra')"));
  for(const width of [1440,768,320]){
    await cmd('browsingContext.setViewport',{context,viewport:{width,height:900}});
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),`sucesso sem overflow ${width}`);
  }
  const consultasAntesDaRecarga=consultasConfirmadas;
  await evaluate('location.reload()').catch(()=>{});
  await waitFor(async()=>consultasConfirmadas>consultasAntesDaRecarga,'consulta após recarregar');
  await text('Agendamento confirmado!');
  await click('.agendar-sucesso-acoes a[href="/cliente/agendamentos"]');await text('Meus agendamentos');
  const consultasAntesDeVoltar=consultasConfirmadas;
  await evaluate('history.back()');
  await waitFor(async()=>consultasConfirmadas>consultasAntesDeVoltar,'consulta ao voltar do portal');
  await text('Agendamento confirmado!');
  assert.equal(tentativas,3,'recarregar ou voltar não envia nova confirmação');
  await navigate('/agendar');await text('Escolha seus serviços');await escolherUnidade(filial);await text('Corte clássico');
  assert.equal(await evaluate("document.querySelectorAll('.agendar-servico input:checked').length"),0);
  await click('.agendar-servico input[aria-label="Corte clássico"]');
  await click('.agendar-servico input[aria-label="Barba"]');
  await navigate('/');
  await navigate('/agendar');await text('Escolha seus serviços');await text('Corte clássico');
  assert.equal(await evaluate("document.querySelectorAll('.agendar-servico input:checked').length"),2);
  await navigate('/');
  await waitFor(()=>evaluate("location.pathname==='/' && !!document.querySelector('.landing')"),'fora do agendamento');
  await evaluate("(()=>{const k='rb_agendamento_publico_v1';const r=JSON.parse(sessionStorage.getItem(k));r.expira=Date.now()-1;sessionStorage.setItem(k,JSON.stringify(r));})()");
  await navigate('/agendar');await text('Escolha seus serviços');await escolherUnidade(filial);await text('Corte clássico');
  assert.equal(await evaluate("document.querySelectorAll('.agendar-servico input:checked').length"),0);
  await click('.agendar-servico input[aria-label="Corte clássico"]');
  await click('.agendar-servico input[aria-label="Barba"]');
  await click('.agendar-barra button');await text('Escolha seu barbeiro');
  await click('.agendar-barbeiro-qualquer');
  await waitFor(()=>evaluate("!document.querySelector('.agendar-barra button').disabled"),'qualquer barbeiro disponível');
  await click('.agendar-barra button');await text('Escolha a data e o horário');
  assert.ok(await evaluate("document.querySelector('.agendar-data-dias button[aria-pressed=true]').textContent.startsWith('Hoje')"));
  await click('.agendar-data-calendario summary');await fill('input[type=date]','2099-05-20');await text('14:15');
  await click('input[name=horario]');
  await click('.agendar-barra button');await text('Confira seus dados');
  await waitFor(()=>evaluate("!document.querySelector('.agendar-barra button').disabled"),'revisão do novo agendamento');
  const rascunhoParaLogin=await evaluate("sessionStorage.getItem('rb_agendamento_publico_v1')");
  await click('.agendar-barra button');await text('Dados do cliente');
  assert.match(await evaluate("document.querySelector('.agendar-revisao').textContent"),/Corte clássico.*Barba.*Qualquer barbeiro/);
  assert.match(await evaluate("document.querySelector('.agendar-resumo').textContent"),/50 min.*65,00/);
  await confirmar();
  await text('RB-FGHJK2');await text('Valor estimado');
  assert.match(await evaluate("document.querySelector('.agendar-sucesso-dados').textContent"),/Corte clássico.*Barba.*Segundo profissional.*50 min.*67,00/);
  await navigate('/');
  await waitFor(()=>evaluate("location.pathname==='/' && !!document.querySelector('.landing')"),'início após novo agendamento');
  await evaluate(`sessionStorage.setItem('rb_agendamento_publico_v1',${JSON.stringify(rascunhoParaLogin)})`);
  sessao=false;await navigate('/agendar?etapa=confirmacao');await text('Suas escolhas estão guardadas');
  await navigate('/agendar');await text('Escolha seus serviços');
  await escolherUnidade(outraFilial);await text('Nenhum serviço disponível nesta unidade.');
  catalogoFalha=true;await escolherUnidade(filial);await text('Não foi possível carregar os serviços');
  assert.ok(calls.every(c=>c.authorization===undefined),'nenhum token da equipe');
  assert.ok(calls.every(c=>!c.path.startsWith('/agendamentos')&&!c.path.startsWith('/usuarios')&&!c.path.startsWith('/filiais')),'sem APIs privadas ou reservas');
  console.log('PASS Firefox publico: responsividade, catalogos, cadastro/ativacao/login e retorno, conflito e novas vagas, resultado incerto e consulta manual, idempotencia e clique duplo; somente reservas simuladas.');
  await cmd('session.end');
}finally{
  ws?.close();vite?.kill('SIGTERM');firefox?.kill('SIGTERM');server.closeAllConnections();await new Promise(r=>server.close(r));
  await new Promise(r=>setTimeout(r,300));await rm(profile,{recursive:true,force:true,maxRetries:8,retryDelay:250});
}
