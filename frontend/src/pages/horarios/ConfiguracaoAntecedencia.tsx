import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import api from '../../services/api';
import { contextoAtual, contextoValido } from '../../services/filialAtiva';
import { mensagemErro } from '../../services/erros';
import { Icone } from '../../components/Icone';

interface Antecedencia {
  antecedencia_reserva_horas: number;
  antecedencia_maxima_reserva_dias: number | null;
  antecedencia_cancelamento_horas: number;
}

export function ConfiguracaoAntecedencia({ filialId }: { filialId: string }) {
  const [valores, setValores] = useState<Antecedencia | null>(null);
  const [salvos, setSalvos] = useState<Antecedencia | null>(null);
  const pendente = !!valores && !!salvos && (Object.keys(salvos) as (keyof Antecedencia)[]).some(campo => !Object.is(valores[campo], salvos[campo]));
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');
  const [revisao, setRevisao] = useState(0);
  const [salvando, setSalvando] = useState(false);
  const enviando = useRef(false);
  const caminho = '/filiais/' + filialId + '/antecedencia';

  useEffect(() => {
    const controller = new AbortController();
    api.get<Antecedencia>(caminho, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) { setValores(data); setSalvos(data); setErro(''); } })
      .catch(e => { if (!controller.signal.aborted) setErro(mensagemErro(e, 'Não foi possível carregar a antecedência.')); });
    return () => controller.abort();
  }, [caminho, revisao]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!valores || !pendente || enviando.current) return;
    const marca = contextoAtual();
    enviando.current = true;
    setSalvando(true);
    setErro('');
    setSucesso('');
    try {
      const { data } = await api.put<Antecedencia>(caminho, valores);
      if (contextoValido(marca)) { setValores(data); setSalvos(data); setSucesso('Antecedência salva.'); }
    } catch (e: unknown) {
      if (contextoValido(marca)) setErro(mensagemErro(e, 'Não foi possível salvar a antecedência.'));
    } finally {
      enviando.current = false;
      setSalvando(false);
    }
  }

  return <section className="expediente-card" aria-labelledby="antecedencia-titulo">
    <header className="expediente-card-cabecalho"><Icone nome="schedule" /><div><h2 id="antecedencia-titulo">Regras de agendamento</h2><p>Defina os prazos para agendar e cancelar pelo portal.</p></div></header>
    {erro && <p role="alert">{erro}</p>}
    {!valores && !erro && <p role="status">Carregando antecedência…</p>}
    {!valores && erro && <button type="button" onClick={() => { setErro(''); setRevisao(n => n + 1); }}>Tentar novamente</button>}
    {valores && <form onSubmit={salvar}>
      <fieldset disabled={salvando}>
        <div className="expediente-regras"><label className="expediente-campo">Antecedência mínima para agendar
          <span className="expediente-unidade">
          <input type="number" min={0} max={87600} step={1} required value={Number.isNaN(valores.antecedencia_reserva_horas) ? '' : valores.antecedencia_reserva_horas}
            onChange={e => setValores({ ...valores, antecedencia_reserva_horas: e.target.valueAsNumber })} />
          <span>horas</span></span><small>Zero: sem prazo mínimo.</small></label>
        <label className="expediente-campo">Antecedência máxima para agendar
          <span className="expediente-unidade">
          <input type="number" min={1} max={3650} step={1} placeholder="Sem limite" value={valores.antecedencia_maxima_reserva_dias ?? ''}
            onChange={e => setValores({ ...valores, antecedencia_maxima_reserva_dias: e.target.value === '' ? null : e.target.valueAsNumber })} />
          <span>dias</span></span><small>Em branco: sem limite de dias.</small></label>
        <label className="expediente-campo">Antecedência mínima para cancelar
          <span className="expediente-unidade">
          <input type="number" min={0} max={87600} step={1} required value={Number.isNaN(valores.antecedencia_cancelamento_horas) ? '' : valores.antecedencia_cancelamento_horas}
            onChange={e => setValores({ ...valores, antecedencia_cancelamento_horas: e.target.valueAsNumber })} />
          <span>horas</span></span><small>Zero: sem prazo mínimo.</small></label></div>
        <footer className="expediente-acoes"><p role="status" className={`expediente-status ${pendente || salvando ? 'expediente-status-pendente' : 'expediente-status-salvo'}`}><Icone nome={salvando ? 'refresh' : pendente ? 'edit' : 'check_circle'} />{salvando ? 'Salvando regras…' : pendente ? 'Alterações pendentes' : 'Alterações salvas'}</p>
          {pendente && <button type="button" onClick={() => { if (window.confirm('Descartar as alterações nas regras de agendamento?')) { setValores(salvos); setErro(''); setSucesso(''); } }}>Descartar alterações</button>}
          <button className="expediente-salvar" type="submit" disabled={!pendente}>{salvando ? 'Salvando…' : 'Salvar regras'}</button></footer>
      </fieldset>
    </form>}
    {sucesso && <p role="status">{sucesso}</p>}
  </section>;
}
