import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { isAxiosError } from 'axios';
import api from '../../services/api';
import { mensagemErro } from '../../services/erros';
import { obterToken } from '../../services/sessao';
import { useUsuario } from '../../services/usuario';
import type { FilialGerenciada } from './Filiais';

export type OperacaoFilial = { tipo: 'nova' } | {
  tipo: 'editar' | 'desativar' | 'reativar';
  filial: FilialGerenciada;
};

const titulos = { nova: 'Nova filial', editar: 'Editar filial', desativar: 'Desativar filial', reativar: 'Reativar filial' };
const sucessos = { nova: 'Filial cadastrada. Selecione a unidade ou configure o expediente.', editar: 'Filial atualizada.',
  desativar: 'Filial desativada.', reativar: 'Filial reativada. Confira o expediente antes de habilitar o agendamento online.' };

interface CadastroPendente { chave: string; nome: string; endereco: string }

function recuperarCadastro(chave: string): CadastroPendente | null {
  try { return JSON.parse(sessionStorage.getItem(chave) ?? 'null') as CadastroPendente | null; }
  catch { return null; }
}

function guardarCadastro(chave: string, cadastro: CadastroPendente | null) {
  try {
    if (cadastro) sessionStorage.setItem(chave, JSON.stringify(cadastro));
    else sessionStorage.removeItem(chave);
  } catch { /* A mesma chave ainda é mantida enquanto o modal estiver aberto. */ }
}

export function ModalFilial({ operacao, fechar, salvar, atualizar }: {
  operacao: OperacaoFilial;
  fechar: () => void;
  salvar: (mensagem: string) => void;
  atualizar: () => void;
}) {
  const filial = 'filial' in operacao ? operacao.filial : undefined;
  const { id: usuarioId } = useUsuario();
  const chaveRascunho = `relaxabarber:cadastro-filial:${usuarioId}`;
  const [recuperado] = useState(() => operacao.tipo === 'nova' ? recuperarCadastro(chaveRascunho) : null);
  const [nome, setNome] = useState(recuperado?.nome ?? filial?.nome ?? '');
  const [endereco, setEndereco] = useState(recuperado?.endereco ?? filial?.endereco ?? '');
  const [online, setOnline] = useState(filial?.ativa && filial.agenda_publica || false);
  const [chave] = useState(() => recuperado?.chave ?? crypto.randomUUID());
  const [erro, setErro] = useState(recuperado ? 'Há um cadastro com resultado pendente. Tente novamente para confirmá-lo.' : '');
  const [incerto, setIncerto] = useState(Boolean(recuperado));
  const [enviando, setEnviando] = useState(false);
  const trava = useRef(false);
  const dialogo = useRef<HTMLDialogElement>(null);
  const formulario = operacao.tipo === 'nova' || operacao.tipo === 'editar';

  useEffect(() => {
    const elemento = dialogo.current;
    elemento?.showModal();
    return () => elemento?.close();
  }, []);

  async function confirmar(evento: FormEvent) {
    evento.preventDefault();
    if (trava.current) return;
    if (formulario && !nome.trim()) { setErro('Informe o nome da filial.'); return; }
    trava.current = true;
    setEnviando(true);
    setErro('');
    const sessao = obterToken();
    try {
      const cadastro = { nome: nome.trim(), endereco: endereco.trim() || null };
      if (operacao.tipo === 'nova') {
        guardarCadastro(chaveRascunho, { chave, nome, endereco });
        await api.post('/filiais', { ...cadastro, chave_idempotencia: chave });
        guardarCadastro(chaveRascunho, null);
      }
      else {
        const rota = `/filiais/${operacao.filial.id}`;
        const versao = { atualizado_em_esperado: operacao.filial.atualizado_em };
        if (operacao.tipo === 'editar') await api.put(rota, { ...cadastro, ...versao, agenda_publica: online });
        else if (operacao.tipo === 'desativar') await api.delete(rota, { params: versao });
        else await api.put(`${rota}/reativacao`, versao);
      }
      if (obterToken() === sessao) salvar(sucessos[operacao.tipo]);
    } catch (falha) {
      if (obterToken() !== sessao) return;
      const status = isAxiosError(falha) ? falha.response?.status : undefined;
      const resultadoIncerto = !status || status >= 500;
      if (operacao.tipo === 'nova' && !incerto && !resultadoIncerto) guardarCadastro(chaveRascunho, null);
      setIncerto(operacao.tipo === 'nova' && (incerto || resultadoIncerto));
      setErro(resultadoIncerto ? 'Não foi possível confirmar o resultado. Tente novamente para conferir a operação.'
        : mensagemErro(falha, 'Não foi possível salvar a filial.'));
      if (resultadoIncerto || status === 409) atualizar();
    } finally {
      trava.current = false;
      setEnviando(false);
    }
  }

  return <dialog ref={dialogo} className="gestao-filiais-dialogo" aria-labelledby="gestao-filial-dialogo-titulo"
    onCancel={evento => { evento.preventDefault(); if (!trava.current) fechar(); }}>
    <form onSubmit={confirmar} aria-busy={enviando}>
      <h2 id="gestao-filial-dialogo-titulo">{titulos[operacao.tipo]}</h2>
      {formulario ? <fieldset disabled={enviando || incerto}>
        <label>Nome da filial<input value={nome} onChange={evento => setNome(evento.target.value)} maxLength={150} required /></label>
        <label>Endereço<input value={endereco} onChange={evento => setEndereco(evento.target.value)} maxLength={300} required={online} /></label>
        {operacao.tipo === 'editar' && filial?.ativa
          ? <label className="gestao-filiais-checkbox"><input type="checkbox" checked={online} onChange={evento => setOnline(evento.target.checked)} />Habilitar agendamento online</label>
          : <p>Agendamento online desabilitado. Configure o expediente de uma filial ativa para habilitá-lo.</p>}
      </fieldset> : <p>
        <strong>{filial?.nome}</strong>{operacao.tipo === 'desativar'
          ? ' sairá do seletor e ficará indisponível para novas operações e reservas. O histórico e os vínculos serão preservados.'
          : ' voltará ao seletor com os vínculos e o histórico anteriores. O agendamento online permanecerá desabilitado.'}
      </p>}
      {erro && <p role="alert" className="gestao-filiais-erro">{erro}</p>}
      <footer>
        <button type="button" onClick={fechar} disabled={enviando}>Cancelar</button>
        <button type="submit" className="gestao-filiais-primario" disabled={enviando}>
          {enviando ? 'Aguarde…' : formulario ? 'Salvar filial' : titulos[operacao.tipo]}
        </button>
      </footer>
    </form>
  </dialog>;
}
