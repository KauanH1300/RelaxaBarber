import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)); const profile=await mkdtemp(join(tmpdir(),'estoque-browser-'));
const filial='10000000-0000-4000-8000-000000000001', usuario='20000000-0000-4000-8000-000000000001';
let produtos=Array.from({length:11},(_,i)=>({id:String(i+1),nome:`Item ${i+1}`,unidade:'un',venda:true,consumo:i===0,custo:'2.00',preco_venda:'5.00',estoque_minimo:'2.000',saldo:i===0?'0.000':i===1?'2.000':'5.000',ativo:true}));
let movimentos=[];const chamadas=[];let perfil='admin';const catalogos={categorias:[],marcas:[]};
const cadastros=new Map(), chavesCadastro=[]; let falharLista=false;
const versoes=process.argv.includes('--versoes');
const rascunho=process.argv.includes('--rascunho');
const etapas=process.argv.includes('--cadastro-completo');
const falhasParciais=!process.argv.includes('--sem-falhas');
const chavesEntrada=[], chavesFoto=[];
const etag=n=>'"'+String(n).repeat(64)+'"';
let versao=1, fotoChave, enviosFoto=0;
if(versoes || rascunho) produtos.unshift({...produtos[0],id:'novo',nome:'Produto QA'});
const server=createServer(async(req,res)=>{
 res.setHeader('Access-Control-Allow-Origin',req.headers.origin ?? 'http://127.0.0.1');res.setHeader('Access-Control-Allow-Credentials','true');res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type, Idempotency-Key, If-Match, X-Foto-Esperada, X-Equipe-CSRF');res.setHeader('Access-Control-Expose-Headers','ETag');res.setHeader('Access-Control-Allow-Methods','GET, POST, PUT, DELETE, OPTIONS');if(req.method==='OPTIONS')return res.writeHead(204).end();
 const url=new URL(req.url,'http://localhost');let raw='';for await(const chunk of req)raw+=chunk;const body=raw&&!url.pathname.endsWith('/foto')?JSON.parse(raw):null;chamadas.push([req.method,url.pathname,url.searchParams.get('filial_id')]);
 const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
 if(url.pathname==='/auth/csrf')return reply(200,{csrf:'estoque-teste'});
 if(url.pathname==='/auth/me')return reply(200,{id:usuario,nome:'Teste',email:'teste@example.test',perfil,ativo:true});
 if(url.pathname==='/filiais')return reply(200,[{id:filial,nome:'Unidade teste',fuso_horario:'America/Recife'}]);
 const catalogo=url.pathname.match(/^\/estoque\/catalogos\/(categorias|marcas)$/);
 if(catalogo && req.method==='GET')return reply(200,catalogos[catalogo[1]]);
 if(catalogo && req.method==='POST'){const item={id:`${catalogo[1]}-${catalogos[catalogo[1]].length}`,nome:body.nome};catalogos[catalogo[1]].push(item);return reply(201,item);}
 const edicaoCatalogo=url.pathname.match(/^\/estoque\/catalogos\/(categorias|marcas)\/([^/]+)$/);
 if(edicaoCatalogo && req.method==='PUT'){const item=catalogos[edicaoCatalogo[1]].find(x=>x.id===edicaoCatalogo[2]);if(!item)return reply(404,{});item.nome=body.nome;return reply(200,item);}
 if(url.pathname==='/estoque/alertas'){
  assert.equal(url.searchParams.get('filial_id'),filial);
  return reply(200,produtos.filter(p=>p.ativo && Number(p.saldo)<=Number(p.estoque_minimo)));
 }
 if(url.pathname==='/estoque/produtos' && req.method==='GET'){
  if(falharLista){falharLista=false;return reply(503,{});}
  return reply(200,produtos);
 }
 if(url.pathname==='/estoque/produtos' && req.method==='POST'){
  const chave=req.headers['idempotency-key']; chavesCadastro.push(chave);
  if(chavesCadastro.length===2)return reply(504,{});
  if(cadastros.has(chave)){falharLista=true;return reply(201,cadastros.get(chave));}
  const p={...body,id:'novo',saldo:'0.000',filial_id:filial};
  produtos=[p,...produtos];cadastros.set(chave,p);return etapas ? reply(201,p) : reply(408,{});
 }
 if(url.pathname==='/estoque/produtos/novo' && req.method==='GET'){res.setHeader('ETag',etag(versao));return reply(200,produtos.find(p=>p.id==='novo'));}
 if(url.pathname==='/estoque/produtos/novo/foto' && req.method==='PUT'){
  enviosFoto++; fotoChave=req.headers['idempotency-key']; assert.ok(fotoChave);
  if(etapas){chavesFoto.push(fotoChave);if(falhasParciais && chavesFoto.length===1)return reply(503,{});}
  const produto=produtos.find(p=>p.id==='novo');
  assert.equal(req.headers['x-foto-esperada'],produto.foto_url ?? '-');
  if(versoes)return reply(504,{});
  produto.foto_url='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aM2cAAAAASUVORK5CYII=';
  return reply(200,{confirmado:true,vigente:true,foto_url:produto.foto_url});
 }
 if(url.pathname==='/estoque/produtos/novo/foto' && req.method==='DELETE'){
  const produto=produtos.find(p=>p.id==='novo');
  assert.equal(req.headers['x-foto-esperada'],produto.foto_url);
  produto.foto_url=null;
  return reply(200,{});
 }
 if(url.pathname==='/estoque/produtos/novo/foto/operacao'){
  assert.equal(req.headers['idempotency-key'],fotoChave);
  return reply(200,{confirmado:true,vigente:true,foto_url:null});
 }
 if(url.pathname==='/estoque/produtos/novo' && req.method==='PUT'){
  const p=produtos.find(p=>p.id==='novo');
  if(versoes && versao===1){versao=2;p.nome='Atualizado por outro operador';}
  if(req.headers['if-match']!==etag(versao))return reply(409,{detail:{codigo:'versao_desatualizada'}});
  Object.assign(p,body);return reply(200,p);
 }
 if(etapas && url.pathname==='/estoque/produtos/novo/movimentos' && req.method==='POST'){
  const chave=req.headers['idempotency-key'];
  assert.ok(chave);
  assert.equal(url.searchParams.get('filial_id'),filial);
  chavesEntrada.push(chave);
  if(movimentos.length)return reply(200,movimentos[0]);
  assert.equal(body.tipo,'entrada');
  assert.equal(body.quantidade,'2.5');
  assert.ok(body.motivo);
  const p=produtos.find(p=>p.id==='novo');
  p.saldo='2.500';
  movimentos=[{...body,id:'entrada-inicial',saldo_apos:p.saldo,registrado_por:usuario,registrado_em:'2026-01-01T12:00:00Z'}];
  return falhasParciais ? reply(504,{}) : reply(200,movimentos[0]);
 }
 if(req.method==='GET' && /^\/estoque\/produtos\/[^/]+$/.test(url.pathname))return reply(404,{detail:'Item não encontrado nesta filial.'});
 if(url.pathname==='/estoque/produtos/novo/movimentos' && req.method==='GET')return reply(200,movimentos);
 if(url.pathname==='/estoque/produtos/novo/movimentos' && req.method==='POST'){const p=produtos.find(p=>p.id==='novo');const delta=body.tipo==='baixa'?-Number(body.quantidade):Number(body.quantidade);p.saldo=(Number(p.saldo)+delta).toFixed(3);const m={...body,id:String(movimentos.length+1),quantidade:String(delta),saldo_apos:p.saldo,registrado_por:usuario,registrado_em:'2026-01-01T12:00:00Z'};movimentos=[m,...movimentos];return reply(200,m);}
 return reply(404,{detail:'não encontrado'});
});
const listen=s=>new Promise(resolve=>s.listen(0,'127.0.0.1',()=>resolve(s.address().port)));async function freePort(){const s=createServer(),p=await listen(s);await new Promise(r=>s.close(r));return p;}
async function waitFor(fn,label){const limite=Date.now()+30000;while(Date.now()<limite){try{if(await fn())return;}catch{}await new Promise(r=>setTimeout(r,100));}throw new Error('Timeout: '+label);}
let vite,firefox,ws;
try{
 const apiPort=await listen(server),port=await freePort(),debug=await freePort();vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:root,env:{...process.env,VITE_API_URL:`http://127.0.0.1:${apiPort}`},stdio:'ignore'});const origin=`http://127.0.0.1:${port}`;await waitFor(async()=>(await fetch(origin)).ok,'vite');
 firefox=spawn(process.env.FIREFOX_BIN || 'firefox',['--headless','--no-remote','--profile',profile,'--remote-debugging-port',String(debug)],{stdio:'ignore'});await waitFor(async()=>{await fetch(`http://127.0.0.1:${debug}/`);return true;},'firefox');ws=new WebSocket(`ws://127.0.0.1:${debug}/session`);await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});let seq=0;const pending=new Map();ws.addEventListener('message',({data})=>{const b=JSON.parse(data),p=pending.get(b.id);if(p){clearTimeout(p.timer);pending.delete(b.id);b.type==='error'?p.reject(new Error(b.message)):p.resolve(b.result);}});
 function command(method,params={}){const id=++seq;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error(method)),15000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));});}
 await command('session.new',{capabilities:{alwaysMatch:{}}});const {context}=await command('browsingContext.create',{type:'tab'});
 async function evaluate(expression){const r=await command('script.evaluate',{expression,target:{context},awaitPromise:true});if(r.type==='exception')throw new Error(r.exceptionDetails.text);return r.result.value;}
 const click=async selector=>{
  const local=`document.querySelector(${JSON.stringify(selector)})`;
  await waitFor(()=>evaluate(`!!(${local}) && !(${local}).matches(':disabled')`),selector);
  return evaluate(`(${local}).click()`);
 };
 const aba = nome => click('[role="tab"][id$="-tab-' + nome + '"]');
 const capturaFormulario = async nome => {
  if (!process.env.QA_ESTOQUE_CAPTURAS) return;
  for (const [largura,altura,modo] of [[1440,1000,'desktop'],[390,844,'mobile']]) {
   await command('browsingContext.setViewport',{context,viewport:{width:largura,height:altura}});
   assert.ok(await evaluate('(()=>{const d=document.querySelector("dialog[open]");const r=d.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight;})()'));
   await writeFile(join(process.env.QA_ESTOQUE_CAPTURAS,nome+'-'+modo+'.png'),Buffer.from((await command('browsingContext.captureScreenshot',{context})).data,'base64'));
  }
  await command('browsingContext.setViewport',{context,viewport:{width:1440,height:1000}});
 };
 const waitText=t=>waitFor(()=>evaluate(`document.body.textContent.includes(${JSON.stringify(t)})`),t);
 const fill=(selector,value)=>evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(e instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
 await command('browsingContext.navigate',{context,url:origin+'/login',wait:'none'});await waitFor(()=>evaluate(`location.origin === ${JSON.stringify(origin)} && document.readyState !== 'loading'`),'login');await evaluate(`localStorage.setItem('token','ficticio');localStorage.setItem('relaxabarber:filial:${usuario}','${filial}')`);
 if(rascunho){
  await command('browsingContext.navigate',{context,url:origin+'/estoque',wait:'interactive'});
  await click('.clientes-topo .clientes-primario');
  await aba('precos');
  await evaluate('(()=>{const campo=document.querySelector("input[name=custo]");campo.focus();campo.blur();})()');
  await fill('input[name=custo]','0.00');
  await click('.produto-rodape button[type=button]');
  await waitFor(()=>evaluate('!document.querySelector("dialog[open]")'),'fechar cadastro intacto');
  await click('.clientes-topo .clientes-primario');
  await fill('input[name=nome]','Rascunho');
  await click('.produto-fechar');
  await waitText('Descartar alterações?');
  await click('.produto-modal-confirmacao button:first-child');
  assert.equal(await evaluate('document.querySelector("input[name=nome]").value'),'Rascunho');
  await click('.produto-fechar');
  await click('.produto-modal-confirmacao button:last-child');
  await waitFor(()=>evaluate('!document.querySelector("dialog[open]")'),'descartar rascunho');
  await click('button[aria-label="Editar Produto QA"]');
  await waitText('Editar item: Produto QA');
  await aba('estoque');
  assert.equal(await evaluate('document.querySelector("input[name=estoque_minimo]").value'),'2');
  await aba('precos');
  await evaluate('(()=>{const campo=document.querySelector("input[name=custo]");campo.focus();campo.blur();})()');
  await click('.produto-fechar');
  await waitFor(()=>evaluate('!document.querySelector("dialog[open]")'),'fechar edição intacta');
  console.log('PASS: formatação não cria rascunho, confirmação personalizada preserva ou descarta a alteração.');
  await command('session.end');
 } else if(etapas){
  await command('browsingContext.setViewport',{context,viewport:{width:1440,height:1000}});
  await command('browsingContext.navigate',{context,url:origin+'/estoque',wait:'interactive'});
  await click('.clientes-topo .clientes-primario');
  await fill('.produto-form input[name=nome]','Kit com estoque inicial');
  const tamanhoModal=await evaluate('document.querySelector("dialog[open]").getBoundingClientRect().height');
  await aba('precos');
  assert.equal(await evaluate('document.querySelector("dialog[open]").getBoundingClientRect().height'),tamanhoModal);
  await fill('.produto-form input[name=custo]','25');
  await fill('.produto-form input[name=preco_venda]','0');
  await waitFor(()=>evaluate('document.querySelector(".produto-estimativas").textContent.includes("25,00") && !document.querySelector(".produto-composicao")'),'preço zero mantém o resultado negativo sem margem percentual');
  await fill('.produto-form input[name=preco_venda]','50');
  await fill('.produto-form input[name=comissao_padrao]','10');
  await waitFor(()=>evaluate('!!document.querySelector(".produto-composicao")'),'composição com margem positiva');
  await aba('estoque');
  await waitFor(()=>evaluate('!!document.querySelector(".produto-estoque-resumo [data-estoque=esgotado]")'),'estoque inicial esgotado');
  await fill('.produto-form input[name=quantidade_inicial]','2.5');
  await fill('.produto-form input[name=estoque_minimo]','2.5');
  await waitFor(()=>evaluate('document.querySelector(".produto-estoque-resumo").textContent.includes("62,50") && !!document.querySelector("[data-estoque=baixo]")'),'valor inicial e estoque no mínimo');
  await fill('.produto-form input[name=estoque_minimo]','1');
  await waitFor(()=>evaluate('!!document.querySelector("[data-estoque=normal]")'),'estoque adequado');
  await capturaFormulario('estoque-aba-estoque');
  await aba('gerais');
  await click('.produto-form input[name=consumo]');
  await aba('vitrine');
  await waitFor(()=>evaluate('document.querySelector("[role=switch]").matches(":disabled")'),'switch bloqueado para uso interno');
  await waitText('Itens de uso interno não podem ser publicados.');
  await aba('gerais');
  await click('.produto-form input[name=consumo]');
  await aba('vitrine');
  await click('.produto-form [role=switch]');
  await fill('textarea[name=descricao_vitrine]','Descrição de teste da vitrine');
  await waitFor(()=>evaluate('document.querySelector(".produto-vitrine-card").textContent.includes("Kit com estoque inicial") && document.querySelector(".produto-vitrine-card").textContent.includes("50,00") && document.querySelector(".produto-vitrine-card").textContent.includes("Descrição de teste da vitrine")'),'prévia de nome, preço e descrição');

  const selecionarFoto = () => evaluate(`(()=>{const entrada=document.querySelector('dialog input[type=file]');const dados=new DataTransfer();const canvas=document.createElement('canvas');canvas.width=180;canvas.height=112;const ctx=canvas.getContext('2d');ctx.fillStyle='#2d3940';ctx.fillRect(0,0,180,112);ctx.fillStyle='#e2c56d';ctx.fillRect(60,35,60,42);const png=Uint8Array.from(atob(canvas.toDataURL().split(',')[1]),c=>c.charCodeAt(0));dados.items.add(new File([png],'fixture.png',{type:'image/png'}));entrada.files=dados.files;entrada.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await selecionarFoto();
  await waitFor(()=>evaluate('document.querySelector(".produto-vitrine-foto img")?.naturalWidth > 0'),'prévia antes do cadastro');
  await waitFor(()=>evaluate('document.querySelector(".produto-switch").getBoundingClientRect().width === 36'),'dimens?es do switch');
  await capturaFormulario('estoque-cadastro-completo');
  await command('browsingContext.setViewport',{context,viewport:{width:390,height:844}});
  await evaluate('document.querySelector(".produto-vitrine-card").scrollIntoView({ block: "nearest" })');
  if(process.env.QA_ESTOQUE_CAPTURAS) await writeFile(join(process.env.QA_ESTOQUE_CAPTURAS,'estoque-vitrine-previa-mobile.png'),
    Buffer.from((await command('browsingContext.captureScreenshot',{context})).data,'base64'));
  await command('browsingContext.setViewport',{context,viewport:{width:1440,height:1000}});

  assert.equal(chavesCadastro.length,0);
  assert.equal(chavesFoto.length,0);
  await click('.produto-rodape button[type=submit]');
  if(falhasParciais){
   await waitText('O item já foi criado.');
   await waitText('Não foi possível confirmar o envio da foto.');
   assert.equal(chavesCadastro.length,1);
   assert.equal(chavesEntrada.length,1);
   assert.equal(chavesFoto.length,1);
   await command('browsingContext.navigate',{context,url:origin+'/login',wait:'interactive'});
   await command('browsingContext.navigate',{context,url:origin+'/estoque',wait:'interactive'});
   await click('.clientes-topo .clientes-primario');
   await waitText('O item já foi criado.');
   await click('.produto-mensagem:first-of-type button');
   await waitText('Entrada confirmada.');
   assert.equal(chavesFoto.length,1);
   await selecionarFoto();
   await click('.produto-mensagem:last-of-type button');
  }
  await waitText('Cadastro confirmado: Kit com estoque inicial.');
  assert.equal(chavesCadastro.length,1);
  assert.equal(new Set(chavesEntrada).size,1);
  assert.equal(new Set(chavesFoto).size,1);
  assert.equal(chavesEntrada.length,falhasParciais ? 2 : 1);
  assert.equal(chavesFoto.length,falhasParciais ? 2 : 1);
  assert.equal(movimentos.length,1);
  assert.equal(produtos.find(p=>p.id==='novo').saldo,'2.500');
  console.log('PASS: retomada após recarregar, entrada única, foto e cadastro sem duplicação.');
  await command('session.end');
 } else if(versoes){
  await command('browsingContext.navigate',{context,url:origin+'/estoque/novo/editar',wait:'interactive'});
  await waitText('Editar item: Produto QA');
  await aba('vitrine');
  await evaluate(`(()=>{const entrada=document.querySelector('.produto-upload input[type=file]');const dados=new DataTransfer();dados.items.add(new File(['imagem simulada'],'fixture.png',{type:'image/png'}));entrada.files=dados.files;entrada.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await waitText('O resultado da alteração ainda é incerto.');
  await command('browsingContext.navigate',{context,url:origin+'/estoque/novo/editar',wait:'interactive'});
  await waitText('Selecione o mesmo arquivo para repetir o upload');
  await evaluate(`(()=>{const entrada=document.querySelector('input[type=file]:not(:disabled)');const dados=new DataTransfer();dados.items.add(new File(['outro conteúdo'],'fixture.png',{type:'image/png'}));entrada.files=dados.files;entrada.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await waitText('Selecione o mesmo arquivo original');
  assert.equal(enviosFoto,1);
  const acao=async texto=>{
   const buscar=`[...document.querySelectorAll('button')].find(b=>b.textContent===${JSON.stringify(texto)}&&!b.disabled)`;
   await waitFor(()=>evaluate(`!!(${buscar})`),texto);await evaluate(`(${buscar}).click()`);
  };
  await acao('Conferir upload');await waitText('Upload confirmado.');
  assert.equal(enviosFoto,1);
  assert.equal(await evaluate(`sessionStorage.getItem('relaxabarber:foto:${usuario}:${filial}:novo')`),null);
  await aba('gerais');
  await fill('.produto-form input[name=nome]','Meu rascunho');
  await click('.produto-rodape button[type=submit]');await waitText('O produto mudou desde a leitura.');
  assert.equal(await evaluate('document.querySelector(".produto-form input[name=nome]").value'),'Meu rascunho');
  await acao('Comparar com o produto atual');await waitText('Atualizado por outro operador');
  await acao('Usar versão atual para revisar meu rascunho');
  assert.equal(await evaluate('document.querySelector(".produto-form input[name=nome]").value'),'Meu rascunho');
  await click('.produto-rodape button[type=submit]');await waitText('Alterações do produto salvas.');
  await command('session.end');
  console.log('PASS: chave de foto consultada após timeout; conflito preservou rascunho e exigiu revisão para salvar.');
 } else {
 await command('browsingContext.setViewport',{context,viewport:{width:1440,height:1000}});await command('browsingContext.navigate',{context,url:origin+'/estoque',wait:'interactive'});await waitText('Item 1');assert.equal(await evaluate('document.querySelectorAll("tbody tr").length'),10);await click('.listagem-paginacao button:last-child');await waitFor(()=>evaluate('document.querySelector(".listagem-paginacao [aria-current=page]")?.textContent === "2"'),'pagina 2 selecionada');
 await fill('.clientes-pesquisa input','Item 11');await waitFor(()=>evaluate('document.querySelectorAll("tbody tr").length===1'),'busca');await click('.estoque-limpar');
 assert.equal(await evaluate('document.querySelectorAll(".estoque-finalidades button").length'),3);
 assert.ok(await evaluate('[...document.querySelectorAll(".estoque-filtrar-indicador")].every(botao => getComputedStyle(botao).backgroundColor === "rgba(0, 0, 0, 0)")'));
 await click('.estoque-filtrar-indicador[aria-label="Filtrar por estoque baixo"]');
 await waitFor(()=>evaluate('document.querySelectorAll("tbody tr").length===1 && document.querySelector("tbody").textContent.includes("Item 2")'),'somente estoque baixo');
 await click('.estoque-filtrar-indicador[aria-label="Filtrar por itens esgotados"]');
 await waitFor(()=>evaluate('document.querySelectorAll("tbody tr").length===1 && document.querySelector("tbody").textContent.includes("Esgotado")'),'somente itens esgotados');
 await click('.estoque-limpar');
 await click('.estoque-finalidades button:last-child');
 await waitFor(()=>evaluate('document.querySelectorAll("tbody tr").length===1 && document.querySelector("tbody").textContent.includes("Para venda")'),'item com ambas as finalidades');
 await click('.estoque-limpar');
 const capturarEstoque = async nome => {
  if (process.env.QA_ESTOQUE_CAPTURAS) await writeFile(join(process.env.QA_ESTOQUE_CAPTURAS, nome), Buffer.from((await command('browsingContext.captureScreenshot',{context})).data,'base64'));
 };
 await capturarEstoque('estoque-desktop.png');
 await command('browsingContext.setViewport',{context,viewport:{width:390,height:844}});
 assert.ok(await evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'));
 await evaluate('document.querySelector(".estoque .clientes-painel").scrollIntoView()');
 await capturarEstoque('estoque-mobile.png');
 await command('browsingContext.setViewport',{context,viewport:{width:1440,height:1000}});
 if(process.argv.includes('--listagem')){
  await click('.agenda-seletor-controle');
  await waitFor(()=>evaluate('document.querySelector(".agenda-seletor-painel").textContent.includes("Inativo")'),'opções de situação');
  await evaluate('[...document.querySelectorAll(".agenda-seletor-painel button")].find(b=>b.textContent.trim()==="Inativo").click()');
  await waitText('Nenhum item encontrado para os filtros selecionados.');
  await command('session.end');
  console.log('PASS: listagem de estoque, paginação, busca, finalidades, situação e atalhos de reposição em desktop e mobile.');
 } else {
 await click('.clientes-topo .clientes-primario');
 await waitFor(()=>evaluate('!!document.querySelector("dialog[open] .produto-form")'),'cadastro sobre a listagem');
 await aba('vitrine');
 await click('.produto-rodape button[type=submit]');
 await waitFor(()=>evaluate('document.activeElement?.getAttribute("name")==="nome"'),'foco no primeiro campo inválido');
 await fill('.produto-form input[name=nome]','Produto teste');
 await aba('precos');
 await fill('.produto-form input[name=custo]','20');
 await fill('.produto-form input[name=preco_venda]','50');
 await fill('.produto-form input[name=comissao_padrao]','15');
 await aba('estoque');
 await fill('.produto-form input[name=estoque_minimo]','0');
 await aba('gerais');
 assert.equal(await evaluate('document.querySelector("input[name=nome]").value'),'Produto teste');
 await capturaFormulario('estoque-cadastro');

 await click('.produto-catalogo:nth-child(1) > button');await fill('.produto-catalogo-novo input','Categoria teste');await click('.produto-catalogo-novo button:first-of-type');await waitFor(()=>evaluate('document.querySelector(".produto-catalogo .agenda-seletor-controle").textContent.includes("Categoria teste")'),'categoria');
 await click('.produto-catalogo:nth-child(2) > button');await fill('.produto-catalogo-novo input','Marca teste');await click('.produto-catalogo-novo button:first-of-type');await waitFor(()=>evaluate('document.querySelectorAll(".produto-catalogo .agenda-seletor-controle")[1].textContent.includes("Marca teste")'),'marca');
 const salvar='.produto-rodape button[type=submit]';
 await click(salvar);await waitText('O resultado do cadastro ainda não foi confirmado.');
 assert.equal(await evaluate('document.querySelector(".produto-form input[name=nome]").value'),'Produto teste');
 for(let repeticao=0;repeticao<2;repeticao++){
  const anterior=chavesCadastro.length;
  await click(salvar);
  await waitFor(async()=>chavesCadastro.length>anterior && await evaluate('!document.querySelector(".produto-rodape button[type=submit]")?.disabled'),'resultado da nova tentativa');
  if(await evaluate('!document.querySelector("dialog[open]")')) break;
  await waitText('O resultado do cadastro ainda não foi confirmado.');
 }
 await waitText('Cadastro confirmado: Produto teste.');await waitText('Não foi possível atualizar a lista do estoque.');
 assert.equal(cadastros.size,1);assert.ok(chavesCadastro.length>=2);assert.equal(new Set(chavesCadastro).size,1);assert.ok(chavesCadastro[0]);
 const tentativasCadastro=chavesCadastro.length;
 await click('.estoque-listagem > [role="alert"] button');
 await waitFor(()=>evaluate('!!document.querySelector(\'button[aria-label="Movimentar e ver histórico de Produto teste"]\')'),'lista atualizada');
 assert.equal(chavesCadastro.length,tentativasCadastro);
 const painelAlertas = 'details[aria-label="Alertas de estoque"]';
 await evaluate(`document.querySelector('${painelAlertas}').open = true`);
 await waitFor(()=>evaluate(`Array.from(document.querySelectorAll('${painelAlertas} li')).filter(li=>li.textContent.includes('Produto teste') && li.textContent.includes('Saldo atual 0') && li.textContent.includes('Mínimo 0')).length===1`),'um aviso para o produto recém-cadastrado');
 await click('button[aria-label="Movimentar e ver histórico de Produto teste"]');await waitText('Histórico de movimentações');await fill('.est-modal input[type=number]','3');await fill('.est-modal input[maxlength="1000"]','Entrada de teste');await click('.est-modal form .est-dourado');await waitText('Movimentação registrada.');await click('.est-notificacao button');assert.ok(await evaluate('!document.querySelector(".est-notificacao")'));await waitText('Entrada de teste');
 await waitFor(()=>evaluate(`!document.querySelector('${painelAlertas} ul')?.textContent.includes('Produto teste')`),'aviso desaparece após reposição');
 for (const [tipo,quantia,motivo] of [['baixa','1','Consumo de teste'],['ajuste','-1','Ajuste de teste']]) {
  await evaluate(`(()=>{const e=document.querySelector('.est-modal select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,${JSON.stringify(tipo)});e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await fill('.est-modal input[type=number]',quantia);await fill('.est-modal input[maxlength="1000"]',motivo);await click('.est-modal form .est-dourado');await waitText(motivo);
 }
 assert.equal(await evaluate('document.querySelectorAll(".est-historico li").length'),3);
 await click('.est-fechar');await click('button[aria-label="Editar Produto teste"]');await waitText('Editar item: Produto teste');
 assert.ok(await evaluate('location.pathname === "/estoque/novo/editar"'));
 assert.equal(await evaluate('document.querySelectorAll(".est-historico li").length'),0);
 assert.equal(await evaluate('document.querySelectorAll(".produto-finalidades input:checked").length'),1);
 await waitFor(()=>evaluate('document.querySelector(".produto-catalogo .agenda-seletor-controle").textContent.includes("Categoria teste") && document.querySelectorAll(".produto-catalogo .agenda-seletor-controle")[1].textContent.includes("Marca teste")'),'categoria e marca da edi??o');
 for (const [rotulo, nome] of [['categoria','Categoria renomeada'], ['marca','Marca renomeada']]) {
  await evaluate("[...document.querySelectorAll('.produto-catalogo button')].find(botao=>botao.textContent.trim()===" + JSON.stringify('Renomear '+rotulo) + ").click()");
  await fill('.produto-catalogo-novo input',nome);
  await evaluate('Array.from(document.querySelectorAll(".produto-catalogo-novo button")).find(botao=>botao.textContent==="Salvar nome").click()');
  await waitText(nome);
 }
 await aba('vitrine');
 await click('.produto-form input[name=visivel_vitrine]');
 await capturaFormulario('estoque-edicao');
 const enviarFoto = () => evaluate(`(()=>{const entrada=document.querySelector('.produto-upload input[type=file]');const dados=new DataTransfer();dados.items.add(new File(['imagem simulada'],'fixture.png',{type:'image/png'}));entrada.files=dados.files;entrada.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await enviarFoto();
 await waitFor(()=>evaluate('!!document.querySelector(".produto-vitrine-foto img") && !document.querySelector(".produto-upload input").matches(":disabled")'),'foto atualizada');
 await enviarFoto();
 await waitFor(async()=>enviosFoto===2 && await evaluate('!document.querySelector(".produto-upload input").matches(":disabled")'),'foto substituída');
 await click('.produto-upload > button');
 await waitText('Foto removida.');
 assert.ok(await evaluate('!document.querySelector(".produto-vitrine-foto img") && document.querySelector("input[name=visivel_vitrine]").checked'));

 await aba('gerais');
 await click('.produto-finalidades label:nth-child(2)');
 assert.equal(await evaluate('document.querySelectorAll(".produto-finalidades input:checked").length'),2);
 await fill('.produto-form input[name=nome]','Produto editado');
 await aba('estoque');
 assert.equal(await evaluate('document.querySelectorAll(".produto-saldo input").length'),0);
 await fill('.produto-form input[name=estoque_minimo]','1');
 await aba('precos');
 await fill('.produto-form input[name=custo]','20');await fill('.produto-form input[name=preco_venda]','50');await fill('.produto-form input[name=comissao_padrao]','15');
 assert.ok(await evaluate('document.querySelector(".produto-estimativas strong").textContent.includes("60")'));
 await command('browsingContext.setViewport',{context,viewport:{width:390,height:844}});
 assert.ok(await evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'));
 await click('.produto-rodape button[type=submit]');await waitText('Alterações do produto salvas.');await waitText('Produto editado');
 assert.equal(produtos.find(p=>p.id==='novo').visivel_vitrine,false);
 await waitFor(()=>evaluate(`Array.from(document.querySelectorAll('${painelAlertas} li')).filter(li=>li.textContent.includes('Produto editado') && li.textContent.includes('Saldo atual 1') && li.textContent.includes('Mínimo 1')).length===1`),'novo mínimo ativa o aviso na igualdade');
 assert.ok(chamadas.some(([m,p,f])=>m==='PUT'&&p==='/estoque/produtos/novo'&&f===filial));
 await click('button[aria-label="Editar Produto editado"]');await waitText('Editar item: Produto editado');await aba('estoque');await click('.produto-mover');await waitText('Histórico de movimentações');
 assert.equal(await evaluate('document.querySelector(".est-modal select").value'),'ajuste');
 await command('browsingContext.navigate',{context,url:origin+'/estoque/inexistente/editar',wait:'complete'});await waitText('Item não encontrado nesta filial.');
 perfil='recepcao';await command('browsingContext.navigate',{context,url:origin+'/estoque/novo/editar',wait:'complete'});await waitText('Sem permissão para editar produtos.');
 await waitFor(()=>evaluate(`document.querySelector('${painelAlertas}')?.textContent.includes('Produto editado')`),'recepção visualiza o alerta');
 assert.ok(chamadas.some(([m,p,f])=>m==='POST'&&p.endsWith('/movimentos')&&f===filial));await command('browsingContext.setViewport',{context,viewport:{width:390,height:844}});assert.ok(await evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'));
 console.log('PASS: cadastro e edição sobre a listagem, recuperação por chave, movimentações e permissões.');
 await command('session.end');
 }
 }
}finally{ws?.close();vite?.kill('SIGTERM');firefox?.kill('SIGTERM');server.closeAllConnections();await new Promise(r=>server.close(r));await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:150});}
