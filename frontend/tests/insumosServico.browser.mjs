/** Firefox com API simulada em portas locais efêmeras. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const profile = await mkdtemp(join(tmpdir(), 'rb-insumos-'));
const filial = '10000000-0000-4000-8000-000000000001';
const servico = '20000000-0000-4000-8000-000000000001';
const creme = { id: 'creme', nome: 'Creme', unidade: 'ml', saldo: '12.750', ativo: true, consumo: true };
const chamadas = [];
let receita = [];
let cadastro, escritas = 0, rejeitarCadastro = true, rejeitarEdicao = true;
const categorias = [{ id: 'cabelo', nome: 'Cabelo' }];
const servicosIniciais = Array.from({ length: 10 }, (_, i) => ({
  id: 'outro-' + i, nome: 'A Corte ' + i, preco: 70, comissao_padrao: 20, tempo_estimado: 30, ativo: true,
}));
const fisico = createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Idempotency-Key, If-Match, X-Equipe-CSRF');
  res.setHeader('Access-Control-Expose-Headers', 'ETag');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  if (req.method === 'OPTIONS') return res.writeHead(204).end();
  const url = new URL(req.url, 'http://local');
  const reply = data => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
  if (url.pathname === '/auth/csrf') return reply({ csrf: 'csrf-fixture' });
  if (url.pathname === '/servicos/administracao') return reply(cadastro ? [...servicosIniciais, cadastro.dados] : servicosIniciais);
  if (url.pathname === '/estoque/alertas') return reply([]);
  if (url.pathname === '/servicos/categorias') {
    if (req.method === 'GET') return reply(categorias);
    let raw = ''; for await (const chunk of req) raw += chunk;
    const criada = { id: 'barba', ...JSON.parse(raw) };
    categorias.push(criada);
    return reply(criada);
  }
  if (url.pathname === '/auth/me') return reply({ id: 'admin', nome: 'ADMIN QA', email: 'qa@example.com', perfil: 'admin', ativo: true });
  if (url.pathname === '/filiais') return reply([{ id: filial, nome: 'QA', fuso_horario: 'America/Recife' }]);
  if (url.pathname === '/estoque/produtos') return reply([creme, { ...creme, id: 'revenda', nome: 'Revenda', consumo: false }]);
  if (url.pathname.startsWith('/servicos/cadastros/')) {
    if (cadastro?.chave === url.pathname.split('/').at(-1)) return reply(cadastro.dados);
    return res.writeHead(404).end();
  }
  if ((url.pathname === '/servicos/' && req.method === 'POST') || (url.pathname === '/servicos/' + servico && req.method === 'PUT')) {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const payload = JSON.parse(raw);
    if (req.method === 'POST') {
      assert.ok(req.headers['idempotency-key']);
      assert.deepEqual(payload, { nome: 'Corte', preco: 120.5, tempo_estimado: 30, comissao_padrao: 25, categorias_ids: ['cabelo', 'barba'] });
      if (rejeitarCadastro) {
        rejeitarCadastro = false;
        res.statusCode = 422;
        return reply({ detail: 'Revise os campos do cadastro.' });
      }
    } else {
      assert.deepEqual(payload, { nome: 'Corte atualizado', preco: 200, tempo_estimado: 30, comissao_padrao: 30, categorias_ids: ['cabelo'] });
      if (rejeitarEdicao) {
        rejeitarEdicao = false;
        res.statusCode = 422;
        return reply({ detail: 'Revise os campos da edição.' });
      }
    }
    const dados = { ...payload, id: servico, ativo: true, categorias: categorias.filter(item => payload.categorias_ids.includes(item.id)) };
    cadastro = { chave: req.headers['idempotency-key'], dados };
    escritas++;
    res.statusCode = 504; return reply({});
  }
  if (url.pathname === '/servicos/' + servico) return reply(cadastro?.dados ?? {});
  if (url.pathname === '/servicos/' + servico + '/insumos') {
    const versao = n => '"' + String(n + 1).repeat(64) + '"';
    if (req.method === 'PUT') {
      assert.equal(req.headers['if-match'], versao(chamadas.length));
      let body = ''; for await (const chunk of req) body += chunk;
      receita = JSON.parse(body);
      chamadas.push({ filial: url.searchParams.get('filial_id'), receita });
      if (chamadas.length === 1) { res.statusCode = 504; return reply({}); }
    }
    res.setHeader('ETag', versao(chamadas.length));
    return reply(receita);
  }
  res.writeHead(404).end();
});
const listen = server => new Promise(r => server.listen(0, '127.0.0.1', () => r(server.address().port)));
async function porta() { const s = createServer(); const p = await listen(s); await new Promise(r => s.close(r)); return p; }
async function espera(verificar, nome) {
  const limite = Date.now() + 15000;
  while (Date.now() < limite) {
    if (await verificar().catch(() => false)) return;
    await new Promise(r => setTimeout(r, 100));
  }
  throw Error('Tempo excedido: ' + nome);
}
let vite, firefox, ws;
try {
  const api = await listen(fisico), site = await porta(), debug = await porta(), origem = 'http://127.0.0.1:' + site;
  vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(site), '--strictPort'],
    { cwd: root, env: { ...process.env, VITE_API_URL: 'http://127.0.0.1:' + api }, stdio: 'ignore' });
  await espera(async () => (await fetch(origem)).ok, 'Vite');
  firefox = spawn(process.env.FIREFOX_BIN || 'firefox', ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', String(debug)], { stdio: 'ignore' });
  await espera(async () => { await fetch('http://127.0.0.1:' + debug); return true; }, 'Firefox');
  ws = new WebSocket('ws://127.0.0.1:' + debug + '/session');
  await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
  const pendentes = new Map(); let seq = 0;
  ws.addEventListener('message', ({ data }) => {
    const m = JSON.parse(data), p = pendentes.get(m.id);
    if (p) { clearTimeout(p.timer); pendentes.delete(m.id); m.type === 'error' ? p.reject(Error(m.error)) : p.resolve(m.result); }
  });
  const comando = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq, timer = setTimeout(() => reject(Error(method)), 15000);
    pendentes.set(id, { resolve, reject, timer }); ws.send(JSON.stringify({ id, method, params }));
  });
  await comando('session.new', { capabilities: { alwaysMatch: {} } });
  const { context } = await comando('browsingContext.create', { type: 'tab' });
  const ir = path => comando('browsingContext.navigate', { context, url: origem + path, wait: 'interactive' });
  async function avaliar(expression) {
    const r = await comando('script.evaluate', { expression, target: { context }, awaitPromise: true });
    if (r.type === 'exception') throw Error(r.exceptionDetails.text);
    return r.result.value;
  }
  const form = 'form[aria-label="Insumos do serviço"]';
  const buscar = seletor => `document.querySelector(${JSON.stringify(form + ' ' + seletor)})`;
  const botao = texto => `[...document.querySelectorAll(${JSON.stringify(form + ' button')})].find(e=>e.textContent.trim()===${JSON.stringify(texto)})`;
  await comando('browsingContext.navigate', { context, url: origem + '/login', wait: 'none' });
  await espera(() => avaliar(`location.origin === ${JSON.stringify(origem)} && document.readyState !== 'loading'`), 'login');
  await ir('/servicos/novo');
  const campo = (seletor, valor) => avaliar(`(()=>{const e=document.querySelector(${JSON.stringify('form:not([aria-label]) ' + seletor)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(valor)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  const mensagem = async texto => {
    try { await espera(() => avaliar(`document.body.textContent.includes(${JSON.stringify(texto)})`), texto); }
    catch (erro) { throw new Error(`${erro.message}. ${await avaliar("location.pathname + ' ' + (document.querySelector('main')?.innerText ?? document.body.innerText)")}`); }
  };
  const acao = texto => avaliar(`[...document.querySelectorAll('form:not([aria-label]) button')].find(b=>b.textContent.trim()===${JSON.stringify(texto)}).click()`);
  await mensagem('Novo serviço');
  await espera(() => avaliar('!!document.querySelector("dialog[open]")'), 'modal aberto sobre a lista');
  assert.equal(await avaliar('!!document.querySelector(".listagem-servicos")'), true);
  await comando('browsingContext.setViewport', { context, viewport: { width: 390, height: 650 } });
  assert.ok(await avaliar('document.querySelector("dialog[open]").getBoundingClientRect().width < innerWidth'));
  await comando('browsingContext.setViewport', { context, viewport: { width: 1440, height: 900 } });
  assert.ok(await avaliar('document.querySelector("dialog[open]").getBoundingClientRect().width >= 600'));
  assert.equal(await avaliar('!!document.querySelector(".novo-servico-nova-categoria")'), false);
  await campo('input[name=nome]', 'Corte');
  await campo('input[name=preco]', '120,50');
  await campo('input[name=duracao]', '30');
  assert.ok(await avaliar('document.querySelector("input[name=comissao]").value === "0"'));
  assert.ok(await avaliar('["0", "100", "0.01"].every((valor, i) => document.querySelector("input[name=comissao]")[["min", "max", "step"][i]] === valor)'));
  await campo('input[name=comissao]', '25');
  assert.deepEqual(JSON.parse(await avaliar('JSON.stringify(Array.from(document.querySelectorAll(".novo-servico-estimativa dd"), e=>e.textContent.replace(/\\s/g,"")))')), ['R$30,13', 'R$90,37']);
  await avaliar('document.querySelector(".novo-servico-categorias summary").click()');
  await espera(() => avaliar('!!document.querySelector(".novo-servico-categorias input[type=checkbox]")'), 'categorias');
  await avaliar('document.querySelector(".novo-servico-categorias input[type=checkbox]").click()');
  await acao('Nova categoria');
  await campo('input[placeholder="Ex: Barba"]', 'Barba');
  await acao('Criar categoria');
  await espera(() => avaliar('document.querySelectorAll(".novo-servico-categorias input:checked").length === 2'), 'categoria criada e vinculada');
  await acao('Cadastrar serviço'); await mensagem('Revise os campos do cadastro.');
  assert.equal(await avaliar('document.querySelector("input[name=nome]").value'), 'Corte');
  assert.equal(await avaliar('document.querySelector("input[name=preco]").value'), '120,50');
  await acao('Cadastrar serviço'); await mensagem('Resultado não confirmado.');
  assert.ok(await avaliar('document.querySelector(".novo-servico-form button[type=submit]").disabled'));
  await acao('Conferir resultado'); await mensagem('Serviço cadastrado com sucesso.');
  await espera(() => avaliar('location.pathname === "/servicos" && !document.querySelector("dialog[open]")'), 'retorno para a lista');
  assert.equal(chamadas.length, 0);
  await avaliar('document.querySelector(".servicos-link-insumos").click()');
  await espera(() => avaliar('location.pathname.endsWith("/editar/insumos") && !!document.querySelector(' + JSON.stringify(form) + ')'), 'atalho para configurar insumos');
  assert.equal(await avaliar('document.activeElement.closest("dialog").getAttribute("aria-label")'), 'Configurar insumos');
  await espera(() => avaliar('!!' + buscar('option[value=creme]')), 'opcoes de uso interno');
  assert.equal(await avaliar('!!' + buscar('option[value=revenda]')), false);
  await espera(() => avaliar(buscar('.insumos-contexto strong') + '?.textContent === "Corte"'), 'nome do servico');
  assert.ok((await avaliar(buscar('.insumos-contexto') + '.textContent')).includes('QA'));
  await mensagem('Nenhum insumo vinculado');
  const preencherInsumo = (seletor, valor) => avaliar(
    '(()=>{const e=' + buscar(seletor) + ';Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,' +
    JSON.stringify(valor) + ');e.dispatchEvent(new Event("input",{bubbles:true}));})()');
  await preencherInsumo('input[type=search]', 'inexistente');
  await mensagem('Nenhum insumo encontrado');
  await preencherInsumo('input[type=search]', 'Creme');
  await avaliar('(()=>{const e=' + buscar('select') + ';e.value="creme";e.dispatchEvent(new Event("change",{bubbles:true}));})()');
  const adicionar = botao('Adicionar insumo');
  await preencherInsumo('input[name=consumo]', '0.0001');
  assert.equal(await avaliar(adicionar + '.disabled'), true);
  await preencherInsumo('input[name=consumo]', '1');
  await avaliar(adicionar + '.click()');
  await espera(() => avaliar('!!' + buscar('tbody tr')), 'insumo vinculado');
  assert.equal(await avaliar(buscar('tbody td:nth-child(3)') + '.textContent'), '12,75 ml');
  await comando('browsingContext.setViewport', { context, viewport: { width: 390, height: 650 } });
  assert.ok(await avaliar('document.querySelector(".servicos-modal-insumos").getBoundingClientRect().width < innerWidth'));
  const regiao = buscar('.insumos-tabela-scroll');
  assert.ok(await avaliar(regiao + '.scrollWidth > ' + regiao + '.clientWidth'));
  await comando('browsingContext.setViewport', { context, viewport: { width: 1440, height: 900 } });
  assert.equal(await avaliar('!!' + buscar('option[value=creme]')), false);
  await avaliar(buscar('button[title="Editar quantidade"]') + '.click()');
  await preencherInsumo('tbody input[type=number]', '0');
  assert.equal(await avaliar(botao('Salvar insumos') + '.disabled'), true);
  await preencherInsumo('tbody input[type=number]', '1.257');
  await avaliar(botao('Salvar insumos') + '.click()');
  await mensagem('Resultado incerto. Compare com os insumos');
  assert.equal(await avaliar(buscar('tbody input[type=number]') + '.value'), '1.257');
  await avaliar(`${botao('Conferir insumos')}.click()`);
  await mensagem('Os insumos registrados correspondem');
  assert.deepEqual(chamadas[0], { filial, receita: [{ produto_id: 'creme', quantidade: '1.257' }] });
  await avaliar(buscar('button[title=Remover]') + '.click()');
  await espera(() => avaliar('!' + buscar('tbody tr')), 'remoção na interface');
  await avaliar(`${botao('Salvar insumos')}.click()`);
  await espera(() => Promise.resolve(chamadas.length === 2), 'remoção');
  assert.deepEqual(chamadas[1], { filial, receita: [] });
  await avaliar('document.querySelector(".servicos-modal-insumos button[aria-label=Fechar]").click()');
  await espera(() => avaliar('location.pathname.endsWith("/editar") && !document.querySelector(".servicos-modal-insumos")'), 'retorno para a edição');
  await acao('Cancelar');
  await espera(() => avaliar('location.pathname === "/servicos"'), 'retorno para a lista');
  await avaliar(`(() => {
    const campo = document.querySelector('.clientes-pesquisa input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(campo, 'Corte');
    campo.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await avaliar('document.querySelector(".servicos-filtros .agenda-seletor-controle").click()');
  await espera(() => avaliar('document.querySelectorAll(".servicos-filtros [data-fechar-seletor]").length === 3'), 'opcoes do filtro');
  await avaliar('document.querySelectorAll(".servicos-filtros [data-fechar-seletor]")[1].click()');
  await avaliar('document.querySelector(".servicos-paginacao nav button:last-child").click()');
  await mensagem('Página 2 de 2');
  await avaliar('document.querySelector(".servicos-editar").click()');
  await mensagem('Atualize os dados e a precificação do serviço');
  await espera(() => avaliar('document.querySelector("input[name=nome]")?.value === "Corte"'), 'dados reais da edição');
  assert.equal(await avaliar('document.querySelector("input[name=preco]").value'), '120,50');
  assert.equal(await avaliar('document.querySelector("input[name=comissao]").value'), '25');
  await avaliar('document.querySelector(".novo-servico-categorias summary").click()');
  await espera(() => avaliar('document.querySelectorAll(".novo-servico-categorias input:checked").length === 2'), 'vínculos na edição');
  await avaliar(`[...document.querySelectorAll('.novo-servico-categorias label')].find(e=>e.textContent.trim()==='Barba').querySelector('input').click()`);
  await campo('input[name=nome]', 'Corte atualizado');
  await campo('input[name=preco]', '200,00');
  await campo('input[name=comissao]', '30');
  await mensagem('60,00');
  await acao('Salvar alterações'); await mensagem('Revise os campos da edição.');
  assert.equal(await avaliar('document.querySelector("input[name=nome]").value'), 'Corte atualizado');
  assert.equal(await avaliar('document.querySelectorAll(".novo-servico-categorias input:checked").length'), 1);
  await acao('Salvar alterações'); await mensagem('Resultado não confirmado.');
  await acao('Conferir resultado'); await mensagem('Serviço atualizado com sucesso.');
  assert.equal(escritas, 2);
  assert.equal(await avaliar('!!document.querySelector("dialog[open]")'), false);
  assert.equal(await avaliar('document.querySelector(".clientes-pesquisa input").value'), 'Corte');
  assert.equal(await avaliar('document.querySelector(".servicos-filtros .agenda-seletor-controle").textContent.trim()'), 'Ativos');
  assert.ok(await avaliar('document.querySelector(".servicos-paginacao nav").textContent.includes("Página 2 de 2")'));
  assert.equal(await avaliar('document.querySelector("tbody th").textContent.trim()'), 'Corte atualizado');
  await comando('session.end');
  console.log('PASS Firefox: cadastro e remoção de insumos na filial selecionada.');
} finally {
  ws?.close(); vite?.kill(); firefox?.kill(); fisico.closeAllConnections();
  await new Promise(r => fisico.close(r));
  await rm(profile, { recursive: true, force: true, maxRetries: 12, retryDelay: 250 });
}
