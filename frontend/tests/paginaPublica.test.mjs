import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { carregarTs } from './helpers/carregarTs.mjs';

const p=await carregarTs('services/agendamentoPublico.ts');
const {apiPortal}=await carregarTs('services/portalCliente.ts');
const {InicioPublico}=await carregarTs('pages/publico/InicioPublico.tsx');
const {AgendamentoPublico}=await carregarTs('pages/publico/AgendamentoPublico.tsx');
const {SelecaoBarbeiroAgendamento}=await carregarTs('pages/publico/SelecaoBarbeiroAgendamento.tsx');
const {AcessoCliente}=await carregarTs('pages/portal/PortalCliente.tsx');
function storage(){const map=new Map();globalThis.sessionStorage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};return map;}
const draft={filial:'33333333-3333-4333-8333-333333333333',servicos:['44444444-4444-4444-8444-444444444444'],barbeiro:'11111111-1111-4111-8111-111111111111',data:'2099-05-20',hora:'13:45'};

test('catalogo existente publico usa GET sem token, cookie ou filial e exclui inativos',async()=>{
  let request;
  p.apiPublica.defaults.adapter=async config=>{request=config;return {status:200,data:[{id:'s1',nome:'Corte',preco:40,tempo_estimado:30,ativo:true},{id:'s2',nome:'Inativo',preco:10,tempo_estimado:10,ativo:false}],config};};
  assert.equal((await p.catalogoPublico()).length,1);
  assert.equal(request.url,'/servicos/');assert.equal(request.method,'get');assert.equal(request.withCredentials,false);
  assert.equal(request.headers.Authorization,undefined);assert.equal(request.params,undefined);
});

test('preferencias sobrevivem ao retorno de autenticacao sem armazenar dados pessoais',()=>{
  const map=storage();assert.equal(p.guardarEscolhas({...draft,senha:'segredo',email:'pessoa@example.com',token:'privado'}),true);
  assert.deepEqual(p.lerEscolhas(),draft);
  const saved=[...map.values()][0];assert.ok(!saved.includes('segredo'));assert.ok(!saved.includes('pessoa@'));assert.ok(!saved.includes('privado'));
});

test('dados invalidos, expirados e falha de armazenamento nao quebram a pagina',()=>{
  const map=storage();map.set('rb_agendamento_publico_v1','{invalido');assert.deepEqual(p.lerEscolhas(),p.escolhasVazias);
  map.set('rb_agendamento_publico_v1',JSON.stringify({expira:Date.now()-1,escolhas:draft}));assert.deepEqual(p.lerEscolhas(),p.escolhasVazias);
  map.set('rb_agendamento_publico_v1',JSON.stringify({expira:Date.now()+60000,escolhas:draft}));assert.deepEqual(p.lerEscolhas(),p.escolhasVazias);
  assert.equal(p.guardarEscolhas({...draft,barbeiro:'id-administrativo-forjado'}),false);
  assert.equal(p.guardarEscolhas({...draft,hora:'99:99'}),false);
  globalThis.sessionStorage={getItem:()=>{throw Error('bloqueado');},setItem:()=>{throw Error('bloqueado');}};
  assert.deepEqual(p.lerEscolhas(),p.escolhasVazias);assert.equal(p.guardarEscolhas(draft),false);
});

test('rascunho vale cinco minutos e uma confirmação só limpa o próprio pedido', t => {
  storage();
  let agora = 1000000;
  t.mock.method(Date, 'now', () => agora);
  const pedido = '55555555-5555-4555-8555-555555555555';
  p.guardarEscolhas({...draft, chave:pedido});
  agora += 299999;
  assert.equal(p.lerEscolhas().chave,pedido);
  agora += 1;
  assert.deepEqual(p.lerEscolhas(),p.escolhasVazias);
  p.guardarEscolhas({...draft, chave:pedido});
  p.limparRascunhoConfirmado('66666666-6666-4666-8666-666666666666');
  assert.equal(p.lerEscolhas().chave,pedido);
  p.limparRascunhoConfirmado(pedido);
  assert.deepEqual(p.lerEscolhas(),p.escolhasVazias);
});

test('retorno aceita somente destino interno fixo e mantem login normal inalterado',()=>{
  assert.equal(p.destinoAposLogin('?retorno=agendamento'),'/agendar?etapa=confirmacao');
  assert.equal(p.destinoAposLogin('?retorno=https://hostil.example'),'/cliente');
  assert.equal(p.destinoAposLogin('?retorno=//hostil.example'),'/cliente');
  assert.equal(p.destinoAposLogin(''),'/cliente');
  assert.equal(p.sufixoRetorno('?retorno=agendamento'),'?retorno=agendamento');
});

test('inicio tem apresentacao, servicos, equipe e acesso secundario separado para funcionarios',()=>{
  const html=renderToStaticMarkup(createElement(MemoryRouter,null,createElement(InicioPublico)));
  assert.ok(html.includes('Seu estilo merece'));assert.ok(html.includes('id="servicos"'));assert.ok(html.includes('id="equipe"')); assert.ok(html.includes('id="sobre"')); assert.ok(html.includes('id="localizacao"'));
  assert.ok(html.includes('href="/agendar"'));assert.ok(html.includes('Área dos funcionários'));assert.ok(html.includes('href="/login"'));
  assert.ok(html.includes('08:00 às 19:00'));
  assert.ok(html.includes('08:00 às 18:00'));
  assert.ok(html.includes('<dt>Domingo</dt><dd>Fechado</dd>'));
  assert.ok(html.includes('href="tel:+5581995662041"'));
  assert.ok(html.includes('href="https://www.instagram.com/barbeariarelaxaobigode/"'));
  assert.ok(html.includes('Entre na sua conta apenas para confirmar'));assert.ok(!html.includes('R$')); assert.ok(html.includes('href="#sobre"')); assert.ok(html.includes('href="#vitrine"')); assert.ok(html.indexOf('id="servicos"') < html.indexOf('id="vitrine"')); assert.ok(html.indexOf('id="vitrine"') < html.indexOf('id="equipe"')); assert.ok(html.includes('aria-controls="landing-menu"'));
});

test('agendamento publico apresenta as cinco etapas sem exigir login no inicio',()=>{
  storage();const html=renderToStaticMarkup(createElement(MemoryRouter,{initialEntries:['/agendar']},createElement(AgendamentoPublico)));
  for(const label of ['Serviços','Barbeiro','Data e hora','Identificação','Confirmação'])assert.ok(html.includes(label));
  assert.ok(html.includes('Escolha seus serviços'));
  assert.ok(html.includes('Seu agendamento'));
  assert.ok(html.includes('Escolher barbeiro'));
  assert.ok(!html.includes('Entrar para revisar') && !html.includes('#vitrine'));
});

test('consulta publica de equipe e horarios nao envia cookie ou credencial de funcionario',async()=>{
  const calls=[];p.apiPublica.defaults.adapter=async config=>{calls.push(config);return {status:200,data:[],config};};
  await p.barbeirosPublicos(draft.filial,draft.servicos);await p.horariosPublicos(draft.filial,draft.servicos,draft.data,'qualquer');
  assert.equal(calls[0].url,'/publico/barbeiros');assert.equal(calls[1].url,'/publico/horarios');
  assert.equal(calls[1].params.get('barbeiro_id'),null);
  for(const c of calls){assert.equal(c.withCredentials,false);assert.equal(c.headers.Authorization,undefined);}
});

test('selecao de barbeiro preserva estados de consulta, erro e equipe vazia',()=>{
  const render=equipe=>renderToStaticMarkup(createElement(SelecaoBarbeiroAgendamento,{equipe,escolhido:'',selecionar:()=>{}}));
  assert.match(render(null),/role="status".*Consultando profissionais/);
  assert.match(render({itens:[],erro:'Consulta indisponível.'}),/role="alert".*Consulta indisponível/);
  assert.match(render({itens:[]}),/Nenhum profissional habilitado/);
  assert.doesNotMatch(render({itens:[]}),/Qualquer barbeiro/);
});

test('confirmacao usa sessao do cliente sem aceitar cliente_id, preco ou duracao',async()=>{
  let request;apiPortal.defaults.adapter=async config=>{request=config;return {status:201,data:{id:'reserva'},config};};
  await p.confirmarReserva({...draft,barbeiro:'qualquer',chave:'22222222-2222-4222-8222-222222222222',cliente_id:'forjado',preco:0});
  const body=JSON.parse(request.data);
  assert.deepEqual(Object.keys(body).sort(),['barbeiro_id','chave','data','filial_id','hora_inicio','servicos_ids']);
  assert.equal(body.barbeiro_id,null);assert.equal(request.withCredentials,true);assert.equal(request.headers.Authorization,undefined);
});

test('chave de idempotencia e escolhas sobrevivem a autenticacao sem dados pessoais',()=>{
  storage();const e={...draft,chave:'22222222-2222-4222-8222-222222222222'};
  assert.ok(p.guardarEscolhas(e));assert.deepEqual(p.lerEscolhas(),e);
});

for(const modo of ['entrar','cadastro','recuperar','ativar','redefinir'])test(`autenticacao ${modo} preserva contexto e oferece retorno as escolhas`,()=>{
  const html=renderToStaticMarkup(createElement(MemoryRouter,{initialEntries:[`/cliente/${modo}?retorno=agendamento`]},createElement(AcessoCliente,{modo})));
  if (modo === 'entrar') {
    for (const secao of ['inicio', 'sobre', 'servicos', 'vitrine', 'equipe', 'localizacao']) assert.ok(html.includes('href="/#' + secao + '"'));
    assert.ok(html.includes('aria-controls="landing-menu"'));
  }
  assert.ok(html.includes('/cliente/entrar?retorno=agendamento'));
  if (modo !== 'cadastro') assert.ok(html.includes('/cliente/cadastro?retorno=agendamento'));
  if (modo === 'recuperar' || modo === 'redefinir') {
    assert.match(html, /class="recuperacao-voltar"/);
    assert.doesNotMatch(html, /Iniciar recuperação|Alterar código/);
  } else if (modo !== 'cadastro') {
    assert.ok(html.includes('/cliente/recuperar?retorno=agendamento'));
  }
  assert.ok(html.includes('/agendar?etapa=horario'));
});
