/** Chrome real + API fictícia. Nenhum acesso ao Supabase.
 * Servir Vite na porta indicada por CLIENTES_WEB_PORT, usando /api como base.
 * Executar com Node 22+ e Chrome instalado: node tests/clientes.browser.mjs.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const origin = `http://127.0.0.1:${process.env.CLIENTES_WEB_PORT || 15173}`;
const apiPort = Number(process.env.CLIENTES_API_PORT || 18081);
const a = '10000000-0000-4000-8000-000000000001', b = '10000000-0000-4000-8000-000000000002';
const uid = '20000000-0000-4000-8000-000000000001';
const clienteId = '30000000-0000-4000-8000-000000000001';
const clientes = [{ id: clienteId, nome: 'Ana de teste', telefone: '81999999999', email: 'ana@example.test', ativo: true, conta_ativada: false, data_cadastro: '2026-11-01T12:00:00Z' }];
let role = 'admin', writeStatus = 200, listStatus = 200, detailStatus = 200, delay = 0;
let ocultarCadastro = false, visual = [];
let decisaoDuplicidade;
const cadastros = new Map();
const requests = [], checks = [];
const server = createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type,Idempotency-Key');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS');
  if (req.method === 'OPTIONS') return res.writeHead(204).end();
  const url = new URL(req.url, origin);
  requests.push({ method: req.method, path: url.pathname, params: Object.fromEntries(url.searchParams) });
  const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (url.pathname === '/auth/me') return send(200, { id: uid, nome: 'Operador QA', email: 'qa@example.test', perfil: role, ativo: true });
  if (url.pathname === '/auth/csrf') return send(200, { csrf: 'csrf-fixture' });
  if (url.pathname === '/estoque/alertas') return send(200, []);
  if (url.pathname === '/filiais') return send(200, [{ id: a, nome: 'Unidade QA A', fuso_horario: 'America/Recife' }, { id: b, nome: 'Unidade QA B', fuso_horario: 'America/Recife' }]);
  if (url.pathname.endsWith('/atendimentos')) {
    assert.equal(url.searchParams.get('filial_id'), a);
    const concluido = { id: 'atendimento', data: '2026-11-04', hora_inicio: '12:00:00', profissional: 'Profissional QA',
      status: 'concluido', servicos: [{ nome: 'Corte', quantidade: 1 }], produtos: [{ nome: 'Pomada QA', quantidade: 1 }],
      insumos: [{ nome: 'Creme QA', unidade: 'ml', quantidade: '1.50' }], observacoes: 'Prefere tesoura' };
    if (url.searchParams.get('pagina') === '2') {
      return send(200, { atendimentos: [{ ...concluido, id: 'antigo', observacoes: 'Atendimento anterior' }], proxima_pagina: null });
    }
    if (url.searchParams.get('incluir_ocorrencias') === 'true') {
      return send(200, { atendimentos: [{ ...concluido, id: 'falta', status: 'nao_compareceu' }], proxima_pagina: null });
    }
    return send(200, { atendimentos: [concluido], proxima_pagina: 2 });
  }
  if (/\/resumo(-financeiro)?$/.test(url.pathname)) {
    const financeiro = url.pathname.endsWith('/resumo-financeiro');
    return send(200, { cliente_id: clienteId, escopo_filiais: financeiro ? 'filial' : 'filiais_autorizadas',
      escopo_profissional: 'todos', parcial: !financeiro, atendimentos_concluidos: 0, filiais: [],
      ...(financeiro ? { financeiro_disponivel: true, total_gasto: '12.00', movimentacoes: [{
        comanda_id: 'comanda-teste', filial_id: a, filial_nome: 'Unidade QA A', tipo: 'agendada',
        ultima_movimentacao_em: '2026-11-01T12:00:00Z', recebido: '15.00', estornado: '3.00', total_gasto: '12.00',
      }] } : {}) });
  }
  if (url.pathname === '/clientes' && req.method === 'GET') {
    const status = listStatus;
    if (status === 401 || status === 403) listStatus = 200;
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    if (status !== 200) return send(status, { detail: `Falha simulada ${status}` });
    const busca = (url.searchParams.get('busca') || '').toLocaleLowerCase();
    return send(200, url.searchParams.get('filial_id') === b ? [] : [...clientes, ...visual].filter((c) => `${c.nome} ${c.telefone}`.toLocaleLowerCase().includes(busca)));
  }
  if (url.pathname === '/clientes/coincidencias') {
    const pertence = url.searchParams.get('filial_id') === a && url.searchParams.get('telefone') === clientes[0].telefone;
    return send(200, pertence ? [{ id: clienteId, nome: clientes[0].nome, telefone: clientes[0].telefone }] : []);
  }
  if (url.pathname === '/clientes/duplicidades') {
    return send(200, url.searchParams.get('filial_id') === a && !decisaoDuplicidade ? [{
      telefone_normalizado: '5581999999999', inclui_presencial_e_online: true,
      clientes: [clientes[0], { ...clientes[0], id: 'conta-online-teste', nome: 'Conta online QA', conta_ativada: true }],
    }] : []);
  }
  if (url.pathname === '/clientes/duplicidades/revisoes') {
    assert.equal(url.searchParams.get('filial_id'), a);
    if (req.method === 'GET') return send(200, decisaoDuplicidade ? [decisaoDuplicidade] : []);
    let raw = ''; for await (const chunk of req) raw += chunk;
    const dados = JSON.parse(raw);
    assert.equal(dados.acao, 'diferentes');
    assert.equal(dados.identidade_confirmada, true);
    assert.equal(dados.metodo, 'presencial_e_atendimentos');
    assert.equal(dados.justificativa, 'Conferência presencial');
    decisaoDuplicidade = { cliente_a: dados.cliente_a, cliente_b: dados.cliente_b,
      nome_a: 'Ana de teste', nome_b: 'Conta online QA', estado: 'diferentes', versao: dados.chave, principal_id: null };
    return send(200, decisaoDuplicidade);
  }
  if (url.pathname.startsWith('/clientes/cadastros/') && req.method === 'GET') {
    const cadastro = cadastros.get(url.pathname.split('/').at(-1));
    return cadastro && !ocultarCadastro ? send(200, cadastro) : send(404, {});
  }
  if (url.pathname.startsWith('/clientes/') && req.method === 'GET') {
    return send(detailStatus, detailStatus === 200 ? clientes.find((c) => c.id === url.pathname.split('/').at(-1)) : { detail: `Falha simulada ${detailStatus}` });
  }
  if (url.pathname.startsWith('/clientes') && ['POST', 'PATCH'].includes(req.method)) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    if (![200, 408].includes(writeStatus)) return send(writeStatus, { detail: writeStatus === 409 ? 'DADO PRIVADO DE OUTRA FILIAL' : [{ msg: `Validação simulada ${writeStatus}` }] });
    assert.equal(url.searchParams.get('filial_id'), a);
    if (req.method === 'POST') {
      assert.equal(body.filial_id, a);
      const novo = { ...clientes[0], id: '30000000-0000-4000-8000-000000000002', ...body };
      assert.ok(req.headers['idempotency-key']);
      cadastros.set(req.headers['idempotency-key'], novo);
      clientes.push(novo); return send(writeStatus === 408 ? 408 : 201, novo);
    }
    const cliente = clientes.find((c) => c.id === url.pathname.split('/').at(-1));
    assert.deepEqual(Object.keys(body).sort(), ['data_nascimento', 'email', 'nome', 'preferencias', 'telefone']);
    Object.assign(cliente, body); return send(writeStatus, cliente);
  }
  return send(404, {});
});
const qaDir = await mkdtemp(join(tmpdir(), 'rb-clientes-browser-'));
const screenshotsDir = process.env.CLIENTES_SCREENSHOT_DIR || qaDir;
await mkdir(screenshotsDir, { recursive: true });
const profile = join(qaDir, 'profile'); await mkdir(profile);
const portServer = createServer();
await new Promise((resolve) => portServer.listen(0, '127.0.0.1', resolve));
const debug = portServer.address().port; await new Promise((resolve) => portServer.close(resolve));
let chrome, ws;
async function waitFor(fn, label) {
  const end = Date.now() + 15000;
  while (Date.now() < end) { try { if (await fn()) return; } catch { /* aguarda renderização */ } await new Promise((resolve) => setTimeout(resolve, 100)); }
  throw new Error(`Tempo excedido: ${label}`);
}
try {
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(apiPort, '127.0.0.1', resolve); });
  await waitFor(async () => (await fetch(origin)).ok, 'Vite');
  chrome = spawn(process.env.CHROME_BIN || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome'), ['--headless=new', '--no-first-run', '--disable-background-networking', `--remote-debugging-port=${debug}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
  let tabs;
  await waitFor(async () => { tabs = await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json(); return tabs.some((t) => t.type === 'page'); }, 'Chrome');
  ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let sequence = 0; const pending = new Map();
  function command(method, params = {}) {
    return new Promise((resolve, reject) => { const id = ++sequence; const timer = setTimeout(() => { pending.delete(id); reject(new Error(method)); }, 15000); pending.set(id, { resolve, reject, timer }); ws.send(JSON.stringify({ id, method, params })); });
  }
  ws.onmessage = ({ data }) => {
    const body = JSON.parse(data);
    if (body.method === 'Fetch.requestPaused') {
      const { request, requestId } = body.params;
      const url = new URL(request.url);
      void fetch(`http://127.0.0.1:${apiPort}${url.pathname.slice(4)}${url.search}`, {
        method: request.method, headers: request.headers, body: request.postData,
      }).then(async response => command('Fetch.fulfillRequest', {
        requestId, responseCode: response.status,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        body: Buffer.from(await response.arrayBuffer()).toString('base64'),
      })).catch(async (erro) => {
        if (erro.message !== 'Invalid InterceptionId.') {
          await command('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
        }
      });
      return;
    }
    if (body.method === 'Page.javascriptDialogOpening') { void command('Page.handleJavaScriptDialog', { accept: true }); return; }
    const p = pending.get(body.id);
    if (p) { clearTimeout(p.timer); pending.delete(body.id); body.error ? p.reject(new Error(body.error.message)) : p.resolve(body.result); }
  };
  async function evaluate(expression) {
    const result = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
  const text = (value) => waitFor(() => evaluate(`document.body.textContent.includes(${JSON.stringify(value)})`), value);
  const click = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const button = (label) => evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent===${JSON.stringify(label)}).click()`);
  const input = (selector, value) => evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(e instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await command('Page.enable');
  await command('Fetch.enable', { patterns: [{ urlPattern: '*://*/api/*' }] });
  await command('Page.navigate', { url: `${origin}/login` });
  await waitFor(() => evaluate('!!document.querySelector("input")'), 'login');
  await evaluate(`localStorage.setItem('relaxabarber:filial:${uid}','${a}')`);
  async function load() { await command('Page.navigate', { url: `${origin}/clientes` }); await text('Ana de teste'); }
  delay = 800; await command('Page.navigate', { url: `${origin}/clientes` }); await text('Carregando clientes…'); await text('Ana de teste'); delay = 0;
  checks.push('carregamento e lista da filial');
  const nomes = ['Bruno Almeida', 'Camila Rocha', 'Diego Nascimento', 'Elisa Fernandes', 'Felipe Costa', 'Gabriela Martins', 'Henrique Oliveira', 'Isabela Souza', 'João Ricardo Albuquerque Vasconcelos'];
  visual = nomes.map((nome, i) => ({
    ...clientes[0], id: `visual-${i}`, nome, conta_ativada: i % 3 !== 1,
    telefone: i === 6 ? '' : `8197654321${i}`,
    email: i % 3 === 1 ? null : i === 8 ? 'joao.ricardo.albuquerque.vasconcelos@example.test' : `${nome.split(' ')[0].toLowerCase()}@example.test`,
  }));
  await click('[aria-label="Atualizar clientes"]');
  await text('João Ricardo Albuquerque Vasconcelos');
  assert.equal(await evaluate('document.querySelectorAll(".clientes-tabela tbody tr").length'), clientes.length + visual.length);
  const dimensoes = [[1920, 1080], [1440, 900], [1366, 768], [1280, 720], [768, 900], [390, 844]];
  for (const [width, height] of dimensoes) {
    await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));
    assert.ok(await evaluate('[...document.querySelectorAll(".clientes-linha-acoes button")].every(b=>b.getBoundingClientRect().right<=innerWidth)'));
    const shot = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(join(screenshotsDir, `clientes-${width}.png`), Buffer.from(shot.data, 'base64'));
  }
  checks.push('responsividade 1920/1440/1366/1280/768/390 e campos longos ou ausentes');
  visual = [];
  await command('Emulation.clearDeviceMetricsOverride');
  await click('[aria-label="Atualizar clientes"]');
  await waitFor(() => evaluate('document.querySelectorAll(".clientes-tabela tbody tr").length===1'), 'restaurar fixtures');
  const antesBusca = requests.filter(r => r.path === '/clientes').length;
  await input('#busca-clientes', 'nin');
  await input('#busca-clientes', '  ninguém  ');
  await text('Nenhum resultado para esta busca');
  assert.equal(requests.filter(r => r.path === '/clientes').length, antesBusca + 1);
  assert.ok(requests.some((r) => r.params.busca === 'ninguém' && r.params.filial_id === a));
  await click('.clientes-estado button'); await text('Ana de teste'); checks.push('busca com debounce, vazio filtrado e limpar');
  delay = 1200;
  await input('#busca-clientes', 'consulta antiga');
  await waitFor(() => requests.some(r => r.params.busca === 'consulta antiga'), 'requisição anterior em andamento');
  delay = 0;
  await input('#busca-clientes', '81999999999');
  await waitFor(() => evaluate('document.querySelector(".clientes-rodape").textContent === "1 cliente encontrado"'), 'busca por telefone');
  delay = 500;
  await click('[aria-label="Atualizar clientes"]');
  await text('Atualizando clientes…');
  assert.ok(await evaluate('document.querySelector(".clientes-nome")?.textContent === "Ana de teste"'));
  await waitFor(() => evaluate('document.querySelector(".clientes-rodape").textContent === "1 cliente encontrado"'), 'atualização sem desmontar lista');
  assert.equal(requests.filter(r => r.path === '/clientes').at(-1).params.busca, '81999999999');
  delay = 0;
  await click('[aria-label="Limpar busca"]');
  await waitFor(() => evaluate('document.querySelector(".clientes-rodape").textContent === "1 cliente encontrado"'), 'lista sem filtro');
  checks.push('telefone, cancelamento de busca antiga e atualização mantendo filtro e linhas');
  await click('[aria-label="Ver cadastro de Ana de teste"]');
  await waitFor(() => evaluate('document.activeElement.textContent === "Dados cadastrais"'), 'foco nos dados cadastrais');
  assert.equal(await evaluate('document.querySelector(".cliente-detalhe input")===null'), true);
  assert.equal(await evaluate('document.activeElement.textContent'), 'Dados cadastrais');
  await button('Fechar perfil'); checks.push('consulta em leitura e foco');
  await click('[aria-label="Ver possíveis duplicidades"]'); await text('Cadastro presencial e conta online');
  const painel = 'section.cliente-detalhe';
  assert.equal(await evaluate('document.querySelectorAll("section.cliente-detalhe > details").length'), 1);
  await click(`${painel} > details > summary`);
  await click(`${painel} > details > details > summary`);
  async function selectOption(selector, valor) {
    await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(valor)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  }
  await selectOption(`${painel} select`, 'diferentes');
  await input(`${painel} form input[type=text], ${painel} form input:not([type])`, 'Conferência presencial');
  await selectOption(`${painel} form select[required]`, 'presencial_e_atendimentos');
  await click(`${painel} form input[type=checkbox]`);
  await button('Marcar como pessoas diferentes'); await text('Decisão registrada.');
  await text('Revisões registradas');
  await click('[aria-label="Ocultar possíveis duplicidades"]');
  await button('Novo cliente'); await input('[name=telefone]', '81999999999');
  await text('Abrir cadastro de Ana de teste');
  await input('[name=nome]', 'Outro cliente com o mesmo telefone');
  assert.equal(await evaluate('document.querySelector(".cliente-form button[type=submit]").disabled'), false);
  await evaluate('window.confirm=()=>true'); await button('Abrir cadastro de Ana de teste');
  await text('ana@example.test');
  assert.equal(await evaluate('!!document.querySelector(".cliente-form")'), false);
  assert.equal(requests.filter(r => r.method === 'POST' && r.path === '/clientes').length, 0);
  await button('Fechar perfil'); checks.push('grupo de duplicidade e escolha sem gravação');
  await button('Novo cliente'); await input('[name=nome]', 'Rascunho QA'); await input('[name=telefone]', '81988887777');
  await evaluate('window.confirm=()=>false'); await button('Cancelar'); assert.ok(await evaluate('!!document.querySelector(".cliente-form")'));
  await click('a[href="/perfil"]'); assert.equal(await evaluate('location.pathname'), '/clientes');
  async function trocar(id) { await evaluate(`(()=>{const e=document.querySelector('[aria-label="Filial ativa"]');e.value='${id}';e.dispatchEvent(new Event('change',{bubbles:true}));})()`); }
  await trocar(b); assert.equal(await evaluate('document.querySelector("[name=nome]").value'), 'Rascunho QA');
  await evaluate('window.confirm=()=>true'); await trocar(b); await text('Nenhum cliente cadastrado nesta unidade'); await button('Novo cliente');
  assert.equal(await evaluate('document.querySelector("[name=nome]").value'), ''); await button('Cancelar');
  await trocar(a); await text('Ana de teste'); await button('Novo cliente'); await text('Rascunho recuperado');
  assert.equal(await evaluate('document.querySelector("[name=nome]").value'), 'Rascunho QA');
  await click('a[href="/perfil"]'); await waitFor(() => evaluate('location.pathname==="/perfil"'), 'perfil');
  await click('a[href="/clientes"]'); await text('Ana de teste'); await button('Novo cliente'); await text('Rascunho recuperado');
  await evaluate('history.back()'); await waitFor(() => evaluate('location.pathname==="/perfil"'), 'voltar');
  await evaluate('history.forward()'); await text('Ana de teste'); await button('Novo cliente'); await text('Rascunho recuperado');
  await command('Page.reload');
  await waitFor(() => evaluate('!!document.querySelector(".clientes-tabela tbody tr:not(.clientes-esqueleto)") && !document.querySelector(".cliente-form")'), 'recarregar página');
  await button('Novo cliente'); await text('Rascunho recuperado');
  assert.equal(await evaluate('document.querySelector("[name=nome]").value'), 'Rascunho QA');
  checks.push('cancelar/navegar/trocar de filial e rascunhos isolados');
  checks.push('rascunho preservado ao voltar, avançar e recarregar');
  writeStatus = 409; await button('Salvar cliente'); await text('Já existe um cadastro');
  assert.equal(await evaluate('document.body.textContent.includes("DADO PRIVADO")'), false);
  assert.equal(await evaluate('document.querySelector("[name=nome]").value'), 'Rascunho QA');
  writeStatus = 422; await button('Salvar cliente'); await text('Validação simulada 422');
  checks.push('409 seguro e 422 mantêm formulário');
  await input('[name=nome]', 'Novo QA'); await input('[name=telefone]', '81977776666');
  writeStatus = 408; ocultarCadastro = true;
  await button('Salvar cliente'); await text('Há um salvamento a conferir');
  const escritas = requests.filter(r => r.method === 'POST').length;
  await button('Conferir resultado'); await text('A operação ainda não foi localizada.');
  assert.equal(await evaluate('document.querySelector("[name=nome]").value'), 'Novo QA');
  assert.equal(await evaluate('document.body.textContent.includes("Alterações não salvas")'), false);
  await button('Fechar e manter pendência'); await text('Ana de teste'); await button('Novo cliente'); await text('Há um salvamento a conferir');
  assert.ok(await evaluate('document.querySelector(".cliente-form button[type=submit]").disabled'));
  ocultarCadastro = false;
  await button('Conferir resultado'); await text('Cliente cadastrado com sucesso.'); await text('Novo QA');
  assert.equal(requests.filter(r => r.method === 'POST').length, escritas);
  checks.push('404 mantém bloqueio e chave sobrevive à reabertura; conferência confirma sem outro POST');
  await click('[aria-label="Editar Ana de teste"]'); await waitFor(() => evaluate('document.querySelector("[name=nome]")?.value==="Ana de teste"'), 'carregamento edição');
  assert.equal(await evaluate('document.querySelector(".cliente-form button[type=submit]").disabled'), true);
  await input('[name=email]', '');
  await input('[name=data_nascimento]', '2000-02-29');
  await input('[name=preferencias]', 'Prefere tesoura');
  await button('Salvar cliente'); await text('Há um salvamento a conferir');
  await button('Conferir resultado'); await text('Cliente atualizado com sucesso.'); writeStatus = 200;
  assert.equal(clientes[0].data_nascimento, '2000-02-29');
  assert.equal(clientes[0].preferencias, 'Prefere tesoura');
  assert.equal(clientes[0].email, null); checks.push('criar, editar, remover e-mail e atualizar lista');
  detailStatus = 404; await click('[aria-label="Ver cadastro de Ana de teste"]'); await text('Falha simulada 404'); detailStatus = 200;
  await button('Tentar consultar novamente'); await text('Não informado'); await text('Prefere tesoura');
  await text('Total pago líquido de estornos'); await text('Histórico financeiro');
  await text('Linha do tempo de atendimentos'); await text('Pomada QA'); await text('Creme QA');
  await button('Próxima'); await text('Atendimento anterior');
  await click('section[aria-label="Linha do tempo de atendimentos"] input[type=checkbox]'); await text('Não compareceu');
  checks.push('linha do tempo, insumos, produtos, paginação e filtro de faltas'); checks.push('erro de consulta e nova tentativa');
  await button('Fechar perfil');
  listStatus = 503; await click('[aria-label="Atualizar clientes"]'); await text('Não foi possível carregar os clientes da unidade.');
  assert.equal(await evaluate('document.body.textContent.includes("Falha simulada 503")'), false);
  listStatus = 200;
  await button('Tentar novamente'); await text('Ana de teste');
  await waitFor(() => evaluate(`document.querySelector('[aria-label="Atualizar clientes"]')?.disabled === false`), 'listagem pronta');
  checks.push('erro de listagem e nova tentativa');
  const antes403 = requests.filter((r) => r.path === '/filiais').length;
  listStatus = 403; await click('[aria-label="Atualizar clientes"]');
  await waitFor(() => requests.filter((r) => r.path === '/filiais').length > antes403, '403 revalida filiais');
  await waitFor(() => evaluate('!!document.querySelector(".clientes-estado [role=alert], .clientes-nome")'), 'resultado após revalidar filial');
  if (await evaluate('!!document.querySelector(".clientes-estado [role=alert]")')) await button('Tentar novamente');
  await text('Ana de teste'); assert.equal(await evaluate('location.pathname'), '/clientes');
  checks.push('403 revalida acesso sem encerrar a sessão');
  for (const perfil of ['recepcao', 'barbeiro_chefe', 'barbeiro']) { role = perfil; await load(); await button('Novo cliente'); assert.ok(await evaluate('!document.querySelector(".cliente-form fieldset").disabled')); await button('Cancelar'); }
  checks.push('perfis autorizados mantêm cadastro e edição');
  role = 'recepcao'; await load();
  assert.equal(await evaluate('!!document.querySelector(\'a[href="/repasses"]\')'), false);
  await command('Page.navigate', { url: `${origin}/repasses` });
  await text('Sem permissão para acessar repasses.');
  assert.ok(await evaluate('!!document.querySelector(\'a[href="/comandas"]\')'));
  checks.push('Recepção preserva Comandas e recebe bloqueio de Repasses');
  role = 'invalido'; await load(); assert.ok(await evaluate('!Array.from(document.querySelectorAll("button")).some(b=>b.textContent==="Novo cliente")')); checks.push('perfil desconhecido não oferece escrita');
  role = 'admin'; listStatus = 401; await command('Page.navigate', { url: `${origin}/clientes` });
  await waitFor(() => evaluate('location.pathname==="/login"'), '401'); assert.equal(await evaluate('localStorage.getItem("token")'), null); checks.push('401 encerra sessão');
  console.log(JSON.stringify({ browser: 'Chrome real', api: 'fictícia local', checks, screenshots: dimensoes.map(([w]) => join(screenshotsDir, `clientes-${w}.png`)) }));
} catch (error) { console.error(JSON.stringify({ error: error.message, passed: checks })); process.exitCode = 1; }
finally {
  if (ws?.readyState === 1) { ws.send(JSON.stringify({ id: 999999, method: 'Browser.close' })); await new Promise((resolve) => setTimeout(resolve, 300)); ws.close(); }
  chrome?.kill(); server.closeAllConnections(); await new Promise((resolve) => server.close(resolve));
}
