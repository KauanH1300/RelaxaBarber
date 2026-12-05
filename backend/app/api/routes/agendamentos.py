from datetime import date
from typing import Annotated, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.schemas.agendamento import AgendamentoCreate, AgendamentoOut, AgendamentoStatusUpdate, AtendimentoImediatoCreate, ObservacoesAgendamentoUpdate
from app.services import agendamento as agendamento_service
from app.services import reagendamento, sugestoes_agenda
from app.services.errors import ConflitoGestaoFilial
from app.schemas.reagendamento import ReagendamentoUpdate, ReagendamentoOut
from app.services.errors import FilialObrigatoria, AgendamentoInvalido, HorarioOcupado, RecursoNaoEncontrado, SemPermissao, HorarioAgendamentoInvalido, ValoresAgendamentoInvalidos, ClienteInativo, ConflitoEstadoAgendamento

router = APIRouter(prefix="/agendamentos", tags=["Agendamentos"])


@router.patch('/{agendamento_id}/reagendamento', response_model=AgendamentoOut)
def reagendar(agendamento_id: UUID, dados: ReagendamentoUpdate,
              db: Session = Depends(get_db), usuario=Depends(get_current_user), filial_id: UUID | None = None):
    try:
        return reagendamento.reagendar(agendamento_id, dados, db, usuario, filial_id)
    except SemPermissao as exc:
        raise HTTPException(403, str(exc)) from exc
    except RecursoNaoEncontrado as exc:
        raise HTTPException(404, str(exc)) from exc
    except (ConflitoEstadoAgendamento, HorarioOcupado) as exc:
        raise HTTPException(409, str(exc)) from exc
    except (HorarioAgendamentoInvalido, ValoresAgendamentoInvalidos) as exc:
        raise HTTPException(422, str(exc)) from exc


@router.get('/{agendamento_id}/reagendamentos', response_model=list[ReagendamentoOut])
def historico_reagendamentos(agendamento_id: UUID, db: Session = Depends(get_db),
                             usuario=Depends(get_current_user), filial_id: UUID | None = None):
    try:
        return reagendamento.historico(agendamento_id, db, usuario, filial_id)
    except RecursoNaoEncontrado as exc:
        raise HTTPException(404, str(exc)) from exc
    except SemPermissao as exc:
        raise HTTPException(403, str(exc)) from exc


@router.post("", response_model=AgendamentoOut, status_code=status.HTTP_201_CREATED)
def criar_agendamento(
    dados: AgendamentoCreate,
    db: Session = Depends(get_db),
    usuario=Depends(get_current_user),
):
    return _criar(dados, db, usuario)


@router.post('/encaixes', response_model=AgendamentoOut, status_code=status.HTTP_201_CREATED)
def iniciar_encaixe(dados: AtendimentoImediatoCreate, db: Session = Depends(get_db),
                    usuario=Depends(get_current_user)):
    return _criar(dados, db, usuario, imediato=True)


def _criar(dados, db, usuario, *, imediato=False):
    try:
        if imediato:
            return agendamento_service.iniciar_encaixe(dados, db, usuario)
        return agendamento_service.criar_agendamento(dados, db, usuario)
    except FilialObrigatoria as exc:
        raise HTTPException(422, str(exc)) from exc
    except SemPermissao as exc:
        raise HTTPException(403, str(exc)) from exc
    except (ClienteInativo, ConflitoEstadoAgendamento) as exc:
        raise HTTPException(409, str(exc)) from exc
    except (HorarioAgendamentoInvalido, ValoresAgendamentoInvalidos) as exc:
        raise HTTPException(422, str(exc)) from exc
    except AgendamentoInvalido as exc:
        raise HTTPException(400, str(exc)) from exc
    except RecursoNaoEncontrado as exc:
        raise HTTPException(404, str(exc)) from exc
    except HorarioOcupado as exc:
        raise HTTPException(409, str(exc)) from exc


@router.get("", response_model=list[AgendamentoOut])
def listar_agenda(
    data: date,
    barbeiro_id: Optional[UUID] = None,
    db: Session = Depends(get_db),
    usuario=Depends(get_current_user),
    filial_id: UUID | None = None,
    incluir_cancelados: bool = False,
    codigo_publico: Annotated[str | None, Query(pattern=r'^RB-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$')] = None,
):
    try:
        return agendamento_service.listar_agenda(data, barbeiro_id, db, usuario, filial_id, incluir_cancelados, codigo_publico)
    except FilialObrigatoria as exc:
        raise HTTPException(422, str(exc)) from exc
    except SemPermissao as exc:
        raise HTTPException(403, str(exc)) from exc


@router.patch("/{agendamento_id}/status", response_model=AgendamentoOut)
def atualizar_status(
    agendamento_id: UUID,
    dados: AgendamentoStatusUpdate,
    db: Session = Depends(get_db),
    usuario=Depends(get_current_user),
    filial_id: UUID | None = None,
):
    try:
        return agendamento_service.atualizar_status(agendamento_id, dados, db, usuario, filial_id)
    except ConflitoEstadoAgendamento as exc:
        raise HTTPException(409, str(exc)) from exc
    except FilialObrigatoria as exc:
        raise HTTPException(422, str(exc)) from exc
    except SemPermissao as exc:
        raise HTTPException(403, str(exc)) from exc
    except AgendamentoInvalido as exc:
        raise HTTPException(400, str(exc)) from exc
    except RecursoNaoEncontrado as exc:
        raise HTTPException(404, str(exc)) from exc


@router.patch('/{agendamento_id}/observacoes', response_model=AgendamentoOut)
def atualizar_observacoes(agendamento_id: UUID, filial_id: UUID, dados: ObservacoesAgendamentoUpdate,
                         db: Session = Depends(get_db), usuario=Depends(get_current_user)):
    try:
        return agendamento_service.atualizar_observacoes(db, usuario, agendamento_id, filial_id, dados)
    except RecursoNaoEncontrado as exc:
        raise HTTPException(404, str(exc)) from exc
    except (SemPermissao, FilialObrigatoria) as exc:
        raise HTTPException(403, str(exc)) from exc
    except ConflitoEstadoAgendamento as exc:
        raise HTTPException(409, str(exc)) from exc


@router.get('/sugestoes')
def sugerir_horarios(
    data: date, filial_id: UUID,
    servicos_ids: list[UUID] | None = Query(default=None),
    duracao_min: int | None = Query(default=None, ge=1, le=480),
    agendamento_id: UUID | None = None,
    db: Session = Depends(get_db), usuario=Depends(get_current_user),
):
    try:
        return sugestoes_agenda.consultar(db, usuario, filial_id, data, servicos_ids, duracao_min, agendamento_id)
    except SemPermissao as exc:
        raise HTTPException(403, str(exc)) from exc
    except RecursoNaoEncontrado as exc:
        raise HTTPException(404, str(exc)) from exc
    except (ConflitoGestaoFilial, ConflitoEstadoAgendamento) as exc:
        raise HTTPException(409, str(exc)) from exc
    except (FilialObrigatoria, ValoresAgendamentoInvalidos) as exc:
        raise HTTPException(422, str(exc)) from exc


@router.get("/{agendamento_id}", response_model=AgendamentoOut)
def buscar_agendamento(agendamento_id: UUID, db: Session = Depends(get_db), usuario=Depends(get_current_user), filial_id: UUID | None = None):
    try:
        return agendamento_service.buscar_agendamento(agendamento_id, db, usuario, filial_id)
    except RecursoNaoEncontrado as exc:
        raise HTTPException(404, str(exc)) from exc
    except SemPermissao as exc:
        raise HTTPException(403, str(exc)) from exc
