import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { Icone } from '../../components/Icone';
import { escritaIncerta, mensagemErro } from '../../services/erros';
import { conferirCadastroServico, criarServico } from '../../services/servico';
import type { ServicoAdministrativo } from '../../services/servico';
import { useConferencia } from '../../services/useConferencia';
import { useUsuario } from '../../services/usuario';
import { ClienteOverlay } from '../unidade/ClienteOverlay';
import { CategoriasServico } from './CategoriasServico';
import '../unidade/ClienteOverlay.css';
import './NovoServico.css';

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const decimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function precoEmCentavos(texto: string) {
  const valor = texto.trim();
  const decimalComPonto = /^\d{1,8}\.\d{1,2}$/.test(valor);
  const formatoBrasileiro = /^(?:\d{1,8}|\d{1,3}\.\d{3}|\d{1,2}\.\d{3}\.\d{3})(?:,\d{0,2})?$/.test(valor);
  if (!decimalComPonto && !formatoBrasileiro) return undefined;
  const numero = decimalComPonto ? valor : valor.replaceAll('.', '').replace(',', '.');
  return Math.round(Number(numero) * 100);
}

export function NovoServico() {
  const { id } = useUsuario();
  const { confirmarCadastro } = useOutletContext<{ confirmarCadastro: (servico: ServicoAdministrativo) => void }>();
  const navigate = useNavigate();
  const storage = `relaxabarber:servico:cadastro:${id}`;
  const [nome, setNome] = useState('');
  const [preco, setPreco] = useState('0,00');
  const [duracao, setDuracao] = useState('');
  const [comissao, setComissao] = useState('0');
  const [categorias, setCategorias] = useState<string[]>([]);
  const [criandoCategoria, setCriandoCategoria] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [chaveInicial] = useState(() => {
    try { return sessionStorage.getItem(storage); } catch { return null; }
  });
  const chaveCadastro = useRef(chaveInicial ?? undefined);
  const enviando = useRef(false);
  const montado = useRef(false);
  const [incerto, setIncerto] = useState(Boolean(chaveInicial));
  const { conferir, consultando, aviso } = useConferencia();

  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);

  const centavos = precoEmCentavos(preco);
  const percentual = Number(comissao);
  const estimavel = centavos !== undefined && comissao !== '' && percentual >= 0 && percentual <= 100;
  const comissaoCentavos = estimavel ? Math.round(centavos * Math.round(percentual * 100) / 10_000) : 0;
  const bloqueado = salvando || incerto;

  function fechar() {
    if (!enviando.current && !criandoCategoria && !consultando) navigate('/servicos', { replace: true });
  }

  function confirmar(servico: ServicoAdministrativo) {
    if (!montado.current) return;
    try { sessionStorage.removeItem(storage); } catch { /* A chave continua consultável. */ }
    confirmarCadastro(servico);
    navigate('/servicos', { replace: true });
  }

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando.current || incerto || criandoCategoria) return;
    if (centavos === undefined) return;
    enviando.current = true;
    setSalvando(true);
    setErro('');
    try {
      chaveCadastro.current = crypto.randomUUID();
      sessionStorage.setItem(storage, chaveCadastro.current);
      const { data } = await criarServico({
        nome, preco: centavos / 100, tempo_estimado: Number(duracao),
        comissao_padrao: percentual, categorias_ids: categorias,
      }, chaveCadastro.current);
      confirmar(data);
    } catch (falha) {
      const resultadoIncerto = escritaIncerta(falha);
      setIncerto(resultadoIncerto);
      if (!resultadoIncerto) {
        try { sessionStorage.removeItem(storage); } catch { /* Nenhum reenvio automático. */ }
        setErro(mensagemErro(falha, 'Não foi possível cadastrar o serviço'));
      }
    } finally {
      enviando.current = false;
      setSalvando(false);
    }
  }

  function conferirResultado() {
    const chave = chaveCadastro.current;
    if (!chave) return;
    void conferir(async () => (await conferirCadastroServico(chave)).data, servico => {
      if (!servico.id) return false;
      confirmar(servico);
      return true;
    });
  }

  return <ClienteOverlay rotulo="Novo serviço" fechar={fechar}>
    <form className="novo-servico-form" onSubmit={salvar}>
      <header className="cliente-modal-cabecalho novo-servico-cabecalho">
        <div>
          <h2>Novo serviço</h2>
          <p>Cadastre um serviço, seu preço e a comissão padrão.</p>
        </div>
        <button className="novo-servico-fechar" type="button" aria-label="Fechar" onClick={fechar}
          disabled={salvando || criandoCategoria || consultando}><Icone nome="close" /></button>
      </header>
      <div className="novo-servico-conteudo">
        {erro && <p className="novo-servico-erro" role="alert">{erro}</p>}
        {incerto && <div className="novo-servico-recuperar">
          <p role="status">Resultado não confirmado. Confira sem reenviar.</p>
          <button type="button" onClick={conferirResultado} disabled={consultando}>
            {consultando ? 'Conferindo…' : 'Conferir resultado'}
          </button>
          {aviso && <p role="status">{aviso}</p>}
        </div>}
        <section className="novo-servico-secao" aria-labelledby="novo-servico-dados">
          <h3 id="novo-servico-dados">Dados gerais</h3>
          <label>Nome do serviço
            <input name="nome" required placeholder="Ex: Corte de cabelo" value={nome} disabled={bloqueado}
              onChange={e => setNome(e.target.value)} />
          </label>
          <CategoriasServico compacto selecionadas={categorias} alterar={setCategorias}
            informarCriacao={setCriandoCategoria} bloqueado={bloqueado} />
        </section>

        <section className="novo-servico-secao" aria-labelledby="novo-servico-precos">
          <h3 id="novo-servico-precos">Precificação e duração</h3>
          <div className="novo-servico-precos">
            <label>Preço
              <span className="novo-servico-moeda"><span aria-hidden="true">R$</span>
                <input name="preco" aria-label="Preço (R$)" inputMode="decimal" required value={preco} disabled={bloqueado}
                  onFocus={e => e.target.select()}
                  onChange={e => {
                    const valor = e.target.value;
                    e.target.setCustomValidity(valor && precoEmCentavos(valor) === undefined
                      ? 'Informe um preço entre R$ 0,00 e R$ 99.999.999,99, com até duas casas decimais.' : '');
                    setPreco(valor);
                  }}
                  onBlur={() => { if (centavos !== undefined) setPreco(decimal.format(centavos / 100)); }} />
              </span>
            </label>
            <label>Duração (min)
              <input name="duracao" type="number" min={1} max={480} step={1} required placeholder="Ex: 30"
                value={duracao} onChange={e => setDuracao(e.target.value)} disabled={bloqueado} />
            </label>
            <label>Comissão padrão (%)
              <input name="comissao" type="number" min={0} max={100} step="0.01" required placeholder="Ex: 40"
                value={comissao} onChange={e => setComissao(e.target.value)} disabled={bloqueado} />
            </label>
          </div>
          <div className="novo-servico-estimativa">
            <h4><Icone nome="payments" />Estimativa financeira</h4>
            <dl>
              <div><dt>Comissão do profissional</dt><dd>{estimavel ? moeda.format(comissaoCentavos / 100) : '—'}</dd></div>
              <div><dt>Receita da barbearia após comissão</dt><dd>{estimavel ? moeda.format((centavos - comissaoCentavos) / 100) : '—'}</dd></div>
            </dl>
            <div className="novo-servico-divisao" aria-hidden="true" data-estimavel={estimavel && centavos > 0}>
              <span style={{ width: estimavel && centavos > 0 ? `${comissaoCentavos * 100 / centavos}%` : '0%' }} />
            </div>
            <p>Os valores não consideram insumos, descontos ou outras despesas.</p>
          </div>
        </section>
      </div>
      <footer className="novo-servico-rodape">
        <button type="button" onClick={fechar} disabled={salvando || criandoCategoria || consultando}>Cancelar</button>
        <button className="novo-servico-cadastrar" type="submit" disabled={bloqueado || criandoCategoria}>
          {salvando ? 'Cadastrando…' : 'Cadastrar serviço'}
        </button>
      </footer>
    </form>
  </ClienteOverlay>;
}
