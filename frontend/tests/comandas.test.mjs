import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import axios from 'axios';
import { carregarTs } from './helpers/carregarTs.mjs';

const storage = new Map([['token', 'jwt-ficticio']]);
globalThis.localStorage = { getItem: (key) => storage.get(key) ?? null, removeItem: (key) => storage.delete(key), setItem: (key, val) => storage.set(key, val) };
globalThis.window = new EventTarget();
const service = await carregarTs('services/comandas.ts');
const { default: api } = await carregarTs('services/api.ts');
const contexto = await carregarTs('services/filialAtiva.ts');
const { obterToken } = await carregarTs('services/sessao.ts');
const operacoes = await carregarTs('services/operacaoProduto.ts');
const { CardComanda, Indicadores } = await carregarTs('pages/comandas/ComponentesComanda.tsx');
const { ConteudoDetalhe } = await carregarTs('pages/comandas/DetalheComanda.tsx');
const render = (component, props) => renderToStaticMarkup(createElement(component, props));
const comanda = {
  id: '12345678-0000-4000-8000-123456789abc', agendamento_id: 'agendamento-ficticio',
  cliente: { id: 'cliente', nome: 'Cliente de teste' }, profissional: { id: 'profissional', nome: 'Profissional de teste' },
  filial: { id: 'filial-a', nome: 'Unidade A' }, status: 'fechada',
  atendimento: { id: 'agendamento-ficticio', data: '2099-01-02', hora_inicio: '09:00:00', hora_fim: '09:30:00', status: 'concluido' },
  data_abertura: '2099-01-02T12:00:00Z', data_fechamento: '2099-01-02T12:30:00Z',
  total: '25.00', itens: [{ id: 'item', tipo: 'servico', descricao: 'Serviço histórico', quantidade: 2, preco_unitario: '12.50', subtotal: '25.00' }],
};

test('produto mantém chave, quantidade e versão quando a recuperação da escrita é recusada', async () => {
  contexto.mudarContexto(obterToken(), 'filial-a');
  const op = { chave: '12345678-0000-4000-8000-123456789abc', metodo: 'post',
    caminho: `/comandas/${comanda.id}/produtos`, dados: { quantidade: 2 }, versao: 3 };
  const chamadas = [];
  const chave = 'operacao-teste';
  api.defaults.adapter = async config => {
    if (config.url === '/auth/csrf') return { status: 200, data: { csrf: 'fixture' }, config };
    chamadas.push([config.headers.get('Idempotency-Key'), config.params.versao, config.data]);
    if (chamadas.length < 3) throw new axios.AxiosError('fixture', undefined, config, undefined, { status: chamadas.length === 1 ? 408 : 403 });
    return { status: 200, data: { id: 'produto' }, config };
  };
  try {
    await assert.rejects(operacoes.enviar(chave, 'filial-a', op));
    await assert.rejects(operacoes.enviar(chave, 'filial-a', op));
    assert.deepEqual(operacoes.lerPendente(chave), op);
    await operacoes.enviar(chave, 'filial-a', op);
    assert.equal(operacoes.lerPendente(chave), null);
    assert.deepEqual(chamadas, Array(3).fill([op.chave, 3, JSON.stringify(op.dados)]));
  } finally { storage.delete(chave); contexto.mudarContexto(null, null); }
});

test('card usa dados, quantidade, unitário, subtotal e classificação financeira sem presumir quitação', () => {
  const html = render(CardComanda, { comanda, aoDetalhar() {} });
  for (const text of ['Cliente de teste', 'Profissional de teste', 'Serviço histórico', '2×', '12,50', '25,00', '02/01/2099', '09:00–09:30', 'Pagamento não verificado', 'Concluído']) assert.ok(html.includes(text), text);
  assert.ok(!html.includes('Pago') && !html.includes('Cobrar'));
  assert.ok(html.includes('CMD · 12345678…9abc'));
  assert.ok(html.includes(`title="${comanda.id}"`));
  assert.ok(html.includes(`aria-label="Ver comanda de Cliente de teste, ${comanda.id}"`));
});

test('card sem itens não inventa serviços', () => {
  assert.match(render(CardComanda, { comanda: { ...comanda, itens: [], total: '0.00' }, aoDetalhar() {} }), /Nenhum item registrado/);
});

test('card resume quatro itens e mantém saldo separado do total', () => {
  const itens = Array.from({ length: 6 }, (_, i) => ({ ...comanda.itens[0], id: String(i), descricao: `Item ${i + 1}` }));
  const atual = { ...comanda, itens, saldo_financeiro: '7.10', status_apresentacao: 'pagamento_pendente' };
  const html = render(CardComanda, { comanda: atual, aoDetalhar() {} });
  assert.match(html, /Item 4/);
  assert.doesNotMatch(html, /Item 5/);
  assert.match(html, /\+2 itens nos detalhes/);
  assert.match(html, /Saldo pendente: R\$\s*7,10/);
  assert.match(html, /Total dos itens<\/span><strong>R\$\s*25,00/);
  assert.doesNotMatch(render(CardComanda, { comanda: { ...atual, status_apresentacao: 'restrito' }, aoDetalhar() {} }), /7,10/);
});

test('indicadores usam agregado financeiro verificado do servidor', () => {
  const dados = { contagens: { aberta: 9, pendente: 2, fechada: 7, cancelada: 1 }, valor_abertas: '1200.50', recebido_no_periodo: '425.75', pagamentos_disponiveis: true, abertas_verificadas:9, fechadas_periodo:7, aguardando_pagamento:2 };
  const html = render(Indicadores, { dados, carregando: false });
  assert.deepEqual([...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map(match => match[1]), [
    'Comandas abertas', 'Aguardando pagamento', 'Saldo a receber', 'Recebido no período',
  ]);
  for (const text of ['>9<', '>2<', '1.200,50', '425,75']) assert.ok(html.includes(text), text);
  const loading = render(Indicadores, { dados: null, carregando: true });
  assert.match(loading, /aria-busy="true"/);
  assert.ok(loading.includes('—') && !loading.includes('>0<'));
});

test('status histórico fechado nunca presume quitação e classificação vem do servidor', () => {
  assert.equal(service.classificacaoComanda(comanda), 'nao_verificado');
  for (const [estado, texto] of Object.entries(service.statusApresentacao)) {
    const atual = { ...comanda, status_apresentacao: estado };
    assert.equal(service.classificacaoComanda(atual), estado);
    assert.ok(render(CardComanda, { comanda: atual, aoDetalhar() {} }).includes(texto));
  }
  assert.equal(service.classificacaoComanda({ ...comanda, status: 'cancelada' }), 'cancelada');
});

test('indicadores não usam contagens históricas como comprovação financeira', () => {
  const html = render(Indicadores, { dados: { contagens: { fechada: 999 }, valor_abertas: '999.00', pagamentos_disponiveis: false }, carregando: false });
  assert.ok(!html.includes('999') && html.includes('Indisponível'));
});

test('detalhe exibe filial, datas Recife, itens e UUID inteiro sem ações financeiras', () => {
  const html = render(ConteudoDetalhe, { comanda });
  for (const text of ['Unidade A', '09:00', comanda.id, 'agendamento-ficticio', 'Serviço histórico']) assert.ok(html.includes(text), text);
  assert.ok(!html.includes('Cobrar') && !html.includes('Ir para caixa'));
  assert.equal(service.instanteRecife(null), 'Não registrada');
});

test('formatação usa data civil e fuso Recife', () => {
  assert.equal(service.diaRecife(new Date('2026-10-23T01:00:00Z')), '2026-10-22');
  assert.equal(service.dataAtendimento('2099-01-02'), '02/01/2099');
  assert.match(service.moeda('0.00'), /0,00/);
  assert.match(service.instanteRecife('2026-10-22T12:30:00Z'), /09:30/);
});

test('intervalos da paginação incluem páginas finais e vazias', () => {
  assert.equal(service.intervaloPagina(1, 6, 13), '1–6');
  assert.equal(service.intervaloPagina(2, 6, 13), '7–12');
  assert.equal(service.intervaloPagina(3, 6, 13), '13–13');
  assert.equal(service.intervaloPagina(1, 6, 0), '0');
  assert.equal(service.intervaloPagina(4, 6, 13), '0');
});

test('filtros e página são enviados ao servidor com filial autorizada', async () => {
  contexto.mudarContexto(obterToken(), 'filial-a');
  api.defaults.adapter = async (config) => {
    assert.equal(config.url, '/comandas/painel');
    assert.deepEqual(config.params, { busca: 'cliente', profissional_id: 'profissional', data_inicio: '2099-01-01', data_fim: '2099-01-31', status_financeiro: 'aberta', pagina: 2, tamanho: 6, filial_id: 'filial-a' });
    return { status: 200, data: { total: 12, itens: [comanda] }, headers: {}, config };
  };
  const result = await service.consultarComandas({ busca: 'cliente', profissional_id: 'profissional', data_inicio: '2099-01-01', data_fim: '2099-01-31', status: 'aberta' }, 2);
  assert.equal(result.total, 12);
});

test('detalhe usa UUID inteiro e descarta resposta antiga após troca de filial', async () => {
  contexto.mudarContexto(obterToken(), 'filial-a');
  let liberar, iniciou;
  const pronto = new Promise((resolve) => { iniciou = resolve; });
  api.defaults.adapter = (config) => new Promise((resolve) => {
    assert.equal(config.url, `/comandas/${comanda.id}`);
    liberar = () => resolve({ status: 200, data: comanda, headers: {}, config }); iniciou();
  });
  const pending = service.detalharComanda(comanda.id);
  await pronto;
  contexto.mudarContexto(obterToken(), 'filial-b'); liberar();
  await assert.rejects(pending, axios.isCancel);
});

test('erros de acesso, inexistência, sessão e indisponibilidade são tratados', () => {
  const erro = (status) => new axios.AxiosError('interno', undefined, { url: '/comandas/painel' }, {}, { status, data: {}, headers: {} });
  assert.match(service.erroConsultaComanda(erro(404), true), /não encontrada/);
  assert.match(service.erroConsultaComanda(erro(403)), /acesso a esta unidade/);
  assert.match(service.erroConsultaComanda(erro(503)), /Não foi possível carregar/);
  assert.match(service.erroConsultaComanda(erro(401)), /Sessão expirada/);
});

test('detalhe mantém pessoas no cabeçalho sem repetição nem aviso longo', () => {
  const html = render(ConteudoDetalhe, { comanda });
  assert.equal(html.split('Profissional de teste').length - 1, 1);
  assert.equal(html.split('Cliente de teste').length - 1, 1);
  assert.ok(!html.includes('estados distintos'));
  assert.ok(!html.includes('Consulte o financeiro verificado.'));
  assert.equal(html.split('Unidade A').length - 1, 1);
  assert.ok(!html.includes('America/Recife'));
  assert.match(html, /<dt>Atendimento<\/dt><dd>Concluído<\/dd>/);
  assert.match(html, /<th scope="col">Descrição<\/th><th scope="col">Qtd\.<\/th><th scope="col">Valor<\/th>/);
  const principal = html.split('<details class="comanda-identificadores">')[0];
  for (const campo of ['Estado operacional histórico', 'Fechamento operacional histórico', 'Fechamento financeiro comprovado', 'Pagamento não verificado']) assert.ok(!principal.includes(campo), campo);
  assert.ok(html.includes('<summary>Histórico e identificação</summary>'));
  assert.ok(html.includes('Fechamento financeiro comprovado'));
});
test('identificador completo acessível por teclado em todos os estados', () => {
  for (const estado of Object.keys(service.statusApresentacao)) {
    const html = render(CardComanda, { comanda: { ...comanda, status_apresentacao: estado }, aoDetalhar() {} });
    assert.ok(html.includes('tabindex="0"'));
    assert.ok(html.includes('Identificador completo da comanda: ' + comanda.id));
    assert.ok(html.includes('comanda-id-completo'));
  }
});

test('abertura só aparece quando registrada e atendimento não presume quitação', () => {
  const html = render(ConteudoDetalhe, { comanda: { ...comanda, data_abertura: null, status_apresentacao: 'pagamento_pendente' } });
  assert.ok(!html.includes('<dt>Abertura</dt>'));
  assert.ok(html.includes('Concluído'));
  assert.ok(!html.includes('Pagamento pendente'));
});
