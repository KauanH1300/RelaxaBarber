import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const { carregarTs } = await import('./helpers/carregarTs.mjs');
const { NovoAgendamentoModal } = await carregarTs('pages/agendamentos/NovoAgendamentoModal.tsx');
function render(date, open = true) {
  return renderToStaticMarkup(createElement(NovoAgendamentoModal, {
    aberto: open, dataInicial: date, barbeiros: [], onFechar() {}, onSalvo() {},
  }));
}

test('modal recebe a data escolhida na agenda, inclusive em outro mês/ano', () => {
  for (const date of ['2030-05-02', '2030-12-31', '2031-01-01']) {
    assert.ok(render(date).includes(date.split('-').reverse().join('/')));
  }
});

test('nova montagem usa o novo dia em vez da data anterior', () => {
  assert.ok(render('2030-05-02').includes('02/05/2030'));
  assert.equal(render('2030-05-02', false), '');
  assert.ok(render('2030-05-03').includes('03/05/2030'));
});

test('página dedicada exibe unidade e horário recebidos da grade', () => {
  const html = renderToStaticMarkup(createElement(NovoAgendamentoModal, {
    aberto: true, dataInicial: '2030-05-02', barbeiros: [{ id: 'profissional', nome: 'Barbeiro teste' }],
    pagina: { unidade: 'Unidade teste', usuario: { id: 'admin', ativo: true, perfil: 'admin' } },
    horarioGrade: { barbeiroId: 'profissional', hora: '14:15', unidade: 'Unidade teste' },
    onFechar() {}, onSalvo() {},
  }));
  assert.ok(html.includes('Unidade teste'));
  assert.match(html, /<dd>14:15<\/dd>/);
  assert.match(html, /aria-pressed="true"[^>]*>/);
});
