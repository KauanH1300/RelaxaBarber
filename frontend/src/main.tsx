import { Filiais } from './pages/filiais/Filiais';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { RecuperarSenhaEquipe } from './pages/auth/RecuperarSenhaEquipe';
import { BrowserRouter, Routes, Route, Link, Navigate } from 'react-router-dom';
import App from './pages/auth/Login';
import { ListaServicos } from './pages/servicos/ListaServicos';
import { FormServico } from './pages/servicos/FormServico';
import { ModalInsumosServico } from './pages/servicos/ModalInsumosServico';
import { Layout } from './components/layout';
import  Agenda from './pages/agendamentos/Agenda';
import { NovoAgendamentoPagina, ReagendamentoPagina } from './pages/agendamentos/NovoAgendamentoPagina';
import { Perfil } from './pages/perfil/Perfil';
import { SomenteAdministrador } from './components/SomenteAdministrador';
import { ClientesUnidade } from './pages/unidade/ListasUnidade';
import { Comandas } from './pages/comandas/Comandas';
import { Estoque } from './pages/estoque/Estoque';
import { EditarProduto } from './pages/estoque/EditarProduto';
import { HorariosFilial } from './pages/horarios/HorariosFilial';
import { Funcionarios } from './pages/funcionarios/Funcionarios';
import './index.css';
import { AcessoCliente } from './pages/portal/PortalCliente';
import { TrocaEmailCliente } from './pages/portal/TrocaEmailCliente';
import { InicioPublico } from './pages/publico/InicioPublico';
import { AgendamentoPublico } from './pages/publico/AgendamentoPublico';
import { LayoutCliente } from './pages/portal/LayoutCliente';
import { DetalhesAgendamentoCliente, HistoricoCliente, ListaAgendamentosCliente, VisaoGeralCliente } from './pages/portal/PaginasAgendaCliente';
import { DadosCliente, SegurancaCliente } from './pages/portal/PaginasPerfilCliente';
import { Repasses } from './pages/repasses/Repasses';
import { MinhasComissoes } from './pages/repasses/MinhasComissoes';
import { Gerencial } from './pages/gerencial/GerencialLazy';

import { RedirecionarVitrine } from './pages/publico/RedirecionarVitrine';

const indisponivel = <main><p>Funcionalidade ainda indisponível.</p><Link to="/login">Voltar ao login</Link></main>;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<App />} />
        <Route path="/cliente/trocar-email" element={<TrocaEmailCliente />} />
        {(['entrar', 'cadastro', 'recuperar', 'ativar', 'redefinir'] as const).map(modo => <Route key={modo} path={`/cliente/${modo}`} element={<AcessoCliente key={modo} modo={modo} />} />)}
        <Route path="/cliente" element={<LayoutCliente />}>
          <Route index element={<Navigate to="conta" replace />} />
          <Route path="conta" element={<VisaoGeralCliente />} />
          <Route path="agendamentos" element={<ListaAgendamentosCliente />} />
          <Route path="agendamentos/:id" element={<DetalhesAgendamentoCliente />} />
          <Route path="historico" element={<HistoricoCliente />} />
          <Route path="dados" element={<DadosCliente />} />
          <Route path="seguranca" element={<SegurancaCliente />} />
        </Route>
        <Route path="/cadastro" element={indisponivel} />
        <Route path="/recuperar-senha" element={<RecuperarSenhaEquipe />} />
        <Route path="/nova-senha" element={indisponivel} />
        
       <Route element={<Layout />}>
        <Route path="/clientes" element={<ClientesUnidade />} />
        <Route path="/funcionarios" element={<Funcionarios />} />
        <Route path="/comandas" element={<Comandas />} />
        <Route path="/comissoes" element={<MinhasComissoes />} />
        <Route path="/repasses" element={<SomenteAdministrador mensagem="Sem permissão para acessar repasses." retorno="/agendamentos"><Repasses /></SomenteAdministrador>} />
        <Route path="/gerencial" element={<SomenteAdministrador mensagem="Sem permissão para acessar o Gerencial." retorno="/agendamentos"><React.Suspense fallback={<p role="status">Carregando Gerencial…</p>}><Gerencial /></React.Suspense></SomenteAdministrador>} />
        <Route path="/estoque" element={<Estoque />}>
          <Route path=":id/editar" element={<EditarProduto />} />
        </Route>
        <Route path="/filiais" element={<Filiais />} />
        <Route path="/expediente" element={<HorariosFilial />} />
        <Route path="/perfil" element={<Perfil />} />
        <Route path="/agendamentos" element={<Agenda />} />
        <Route path="/agendamentos/novo" element={<NovoAgendamentoPagina />} />
        <Route path="/agendamentos/:id/reagendar" element={<ReagendamentoPagina />} />
        <Route path="/servicos" element={<ListaServicos />}>
          <Route path="novo" element={<SomenteAdministrador><FormServico /></SomenteAdministrador>} />
          <Route path=":id/editar" element={<SomenteAdministrador><FormServico /></SomenteAdministrador>}>
            <Route path="insumos" element={<ModalInsumosServico />} />
          </Route>
        </Route>
      </Route>

<Route path="/" element={<InicioPublico />} />
<Route path="/agendar" element={<AgendamentoPublico />} />
<Route path="/vitrine" element={<RedirecionarVitrine />} />
<Route path="*" element={<main><p>Página não disponível.</p><Link to="/">Voltar ao início</Link></main>} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
);
