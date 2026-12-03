import { useEffect, useId, useRef, useState } from 'react';
import axios from 'axios';
import { consultarCliente, erroCliente } from '../../services/clientes';
import type { Cliente } from '../../services/clientes';
import { iniciaisAgenda } from '../../services/agenda';
import type { ReactNode } from 'react';

export function DadosCadastraisCliente({ cliente }: { cliente: Cliente }) {
  return <dl className="cliente-dados"><dt>Nome</dt><dd>{cliente.nome}</dd><dt>Telefone</dt><dd>{cliente.telefone}</dd>
    <dt>Data de nascimento</dt><dd>{cliente.data_nascimento?.split('-').reverse().join('/') || 'Não informada'}</dd>
    <dt>Observações e preferências</dt><dd className="cliente-preferencias">{cliente.preferencias || 'Não informadas'}</dd>
    <dt>E-mail</dt><dd>{cliente.email || 'Não informado'}</dd><dt>Situação</dt><dd>{cliente.ativo ? 'Ativo' : 'Inativo'}</dd></dl>;
}
export function DetalheCliente({ id, filialId, identificacao = false, acao }: { id: string; filialId: string; identificacao?: boolean; acao?: ReactNode }) {
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [tentativa, setTentativa] = useState(0);
  const tituloId = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    consultarCliente(id, filialId, controller.signal).then((data) => {
      if (!controller.signal.aborted) { setCliente(data); setErro(''); }
    }).catch((falha) => {
      if (!controller.signal.aborted && !axios.isCancel(falha)) { setErro(erroCliente(falha, 'Não foi possível consultar o cadastro')); setCliente(null); }
    }).finally(() => { if (!controller.signal.aborted) setCarregando(false); });
    return () => controller.abort();
  }, [id, filialId, tentativa]);
  useEffect(() => { titulo.current?.focus(); }, []);
  return <section className={identificacao ? "cliente-detalhe cliente-identificacao-bloco" : "cliente-detalhe cliente-visao-dados"} aria-labelledby={tituloId} aria-busy={carregando}>
    <h3 id={tituloId} ref={titulo} tabIndex={-1} className={identificacao ? 'cliente-titulo-identificacao' : undefined}>{identificacao ? 'Identificação do cliente' : 'Dados cadastrais'}</h3>
    {carregando ? <p role="status">Carregando cadastro...</p> : erro ? <><p role="alert">{erro}</p><button type="button" onClick={() => { setCarregando(true); setTentativa((n) => n + 1); }}>Tentar consultar novamente</button></> : cliente && <>{identificacao && <div className="cliente-identidade"><span className="clientes-avatar">{iniciaisAgenda(cliente.nome)}</span><div><strong>{cliente.nome}</strong><p>{cliente.ativo ? 'Ativo' : 'Inativo'} · {cliente.conta_ativada ? 'Conta online vinculada' : 'Conta online não vinculada'}</p>{cliente.data_cadastro && <p>Cadastrado em {new Date(cliente.data_cadastro).toLocaleDateString('pt-BR', { timeZone: 'America/Recife' })}</p>}</div>{acao}</div>}{!identificacao && <><dl className="cliente-cadastro-grid"><div><dt>Telefone</dt><dd>{cliente.telefone || 'Não informado'}</dd></div><div><dt>Data de nascimento</dt><dd>{cliente.data_nascimento?.split('-').reverse().join('/') || 'Não informada'}</dd></div><div><dt>E-mail</dt><dd>{cliente.email || 'Não informado'}</dd></div></dl><section className="cliente-observacoes"><h3>Observações e preferências</h3><p>{cliente.preferencias || 'Não informadas'}</p></section></>}</>}
  </section>;
}
