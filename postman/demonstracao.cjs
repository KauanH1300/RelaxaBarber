// Executa uma seleção não destrutiva da coleção acadêmica em uma pilha descartável.
const newman = require('newman');
const collection = require('./relaxabarber.postman_collection.json');

const { QA_BASE_URL, QA_MAILPIT_URL, QA_ADMIN_PASSWORD, QA_FILIAL_ID } = process.env;
function local(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(url.hostname)
      || !url.port || url.port === '5173' || url.pathname !== '/' || url.search || url.hash
      || url.username || url.password) {
    throw new Error('Use a URL loopback do Compose descartável.');
  }
  return url.origin;
}
const base = local(QA_BASE_URL);
const mail = local(QA_MAILPIT_URL);
if (!QA_ADMIN_PASSWORD || !QA_FILIAL_ID) throw new Error('Informe a conta fictícia e a filial de ensaio.');

function pasta(name) {
  const group = collection.item.find(item => item.name === name);
  if (!group) throw new Error('Pasta ausente: ' + name);
  return group.item;
}
function evento(listen, ...exec) {
  return { listen, script: { type: 'text/javascript', exec } };
}
const auth = pasta('Autenticação da equipe');
const fluxo = pasta('Fluxo · Cadastro idempotente');
const clientes = pasta('Clientes');
const requisicao = (items, name) => {
  const item = items.find(entry => entry.name === name);
  if (!item) throw new Error('Requisição ausente: ' + name);
  return structuredClone(item);
};
function teste(item, ...exec) {
  item.event.push(evento('test', ...exec));
  return item;
}
const login = teste(requisicao(auth, 'POST /auth/login'),
  "pm.test('ADMIN exige verificação por e-mail', () => pm.response.to.have.status(202));");
const confirmar = requisicao(auth, 'POST /auth/login/email/verificar · apenas se login 202');
confirmar.event.push(evento('prerequest',
  "const mail = pm.environment.get('mailpit');",
  "const anterior = pm.environment.get('mensagem_anterior');",
  "  pm.sendRequest(mail + '/api/v1/messages', (erro, resp) => {",
  "    const mensagem = !erro && resp.json().messages[0];",
  "    if (!mensagem || mensagem.ID === anterior || !mensagem.To.some(t => t.Address === pm.environment.get('equipe_email'))) throw new Error('Código do Mailpit indisponível');",
  "    pm.sendRequest(mail + '/api/v1/message/' + mensagem.ID, (falha, email) => {",
  "      const codigo = !falha && email.json().Text.match(/\\b[0-9]{6}\\b/);",
  "      if (!codigo) throw new Error('Mensagem sem código');",
  "      pm.environment.set('codigo_admin', codigo[0]);",
  "    });",
  "  });"));
const invalido = requisicao(clientes, 'POST /clientes');
invalido.name = 'POST /clientes · entrada inválida';
invalido.request.body.raw = '{"nome":"","telefone":"x","filial_id":"{{filial_id}}"}';
invalido.event = [evento('test', "pm.test('Entrada inválida retorna 422', () => pm.response.to.have.status(422));")];
const semCsrf = structuredClone(invalido);
semCsrf.name = 'POST /clientes · CSRF ausente';
semCsrf.event = [
  evento('prerequest', "pm.request.headers.remove('X-Equipe-CSRF');"),
  evento('test', "pm.test('Escrita sem CSRF retorna 403', () => pm.response.to.have.status(403));"),
];
const editar = requisicao(clientes, 'PATCH /clientes/{cliente_id}');
editar.request.body.raw = '{"nome":"Cliente acadêmico atualizado"}';
editar.request.url.query = [{ key: 'filial_id', value: '{{filial_id}}' }];
editar.request.url.raw += '?filial_id={{filial_id}}';
const ler = teste(requisicao(fluxo, '4. Consultar o mesmo cliente'),
  "pm.test('Alteração persistida em nova leitura', () => pm.expect(pm.response.json().nome).to.equal('Cliente acadêmico atualizado'));");
ler.name = 'GET /clientes/{cliente_id} · conferir alteração';
const itens = [
  ...pasta('Disponibilidade'),
  requisicao(auth, 'POST /auth/csrf'),
  login,
  requisicao(auth, 'POST /auth/csrf · renovar após login 200/202'),
  confirmar,
  requisicao(auth, 'POST /auth/csrf · renovar após validar o código'),
  requisicao(auth, 'GET /auth/me'),
  semCsrf, invalido, ...fluxo, editar, ler, requisicao(auth, 'POST /auth/logout'),
];

async function main() {
  const inbox = await fetch(mail + '/api/v1/messages');
  if (!inbox.ok) throw new Error('Mailpit HTTP ' + inbox.status);
  const anterior = (await inbox.json()).messages[0]?.ID ?? '';
  const valores = {
    base_url: base, origin: base, mailpit: mail, mensagem_anterior: anterior,
    equipe_email: 'admin@relaxabarber.example', equipe_senha: QA_ADMIN_PASSWORD,
    filial_id: QA_FILIAL_ID, executar_escrita: 'true',
  };
  newman.run({
    collection: { ...collection, item: itens },
    environment: { values: Object.entries(valores).map(([key, value]) => ({ key, value, enabled: true })) },
    reporters: [],
    ignoreRedirects: true,
    timeoutRequest: 60000,
    timeoutScript: 30000,
    bail: true,
  }, (error, summary) => {
    if (error) {
      console.error('O Newman não concluiu a execução.');
      process.exitCode = 1;
      return;
    }
    // O Newman associa as chamadas auxiliares do sandbox ao mesmo item da coleção.
    const execucoes = [...new Map(summary.run.executions.map(exec => [exec.item.name, exec])).values()];
    for (const exec of execucoes) {
      console.log(exec.item.name + ' · ' + (exec.response?.code ?? 'sem resposta'));
    }
    const { assertions } = summary.run.stats;
    const executadas = execucoes.filter(exec => exec.response).length;
    console.log(`${executadas}/${itens.length} requisições, ${assertions.total} asserções, ${summary.run.failures.length} falhas`);
    for (const failure of summary.run.failures) {
      console.error(failure.source?.name + ' · ' + (failure.error?.test ?? failure.error?.name));
    }
    if (summary.run.failures.length || executadas !== itens.length) process.exitCode = 1;
  });
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
