from uuid import UUID
from datetime import date
from fastapi import Query
from pydantic import AwareDatetime
from app.services import jornada
from app.schemas.jornada import JornadaUpdate

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, exigir_perfil
from app.db.database import get_db
from app.models import PerfilEnum, Usuario
from app.schemas.filial import (
    FilialOut, VinculoUpdate, UsuarioFilialOut, ConfiguracaoAgendaFilial,
    CadastroFilial, EdicaoFilial, FilialGestaoOut, ReativacaoFilial,
)
from app.services import gestao_filiais
from app.services import horarios_filial, bloqueios_agenda
from app.schemas.complementos_agenda import AntecedenciaAgenda
from app.schemas.horario_filial import HorariosFilialOut, HorariosFilialUpdate
from app.services.filiais import listar_filiais
from app.services.errors import SemPermissao, RecursoNaoEncontrado, ConflitoGestaoFilial

router = APIRouter(prefix="/filiais", tags=["Filiais"])


@router.get('/{filial_id}/antecedencia', response_model=AntecedenciaAgenda)
def consultar_antecedencia(filial_id: UUID, db: Session = Depends(get_db),
                           usuario=Depends(exigir_perfil(PerfilEnum.ADMIN))):
    return _executar_gestao(bloqueios_agenda.consultar_antecedencia, db, usuario, filial_id)


@router.put('/{filial_id}/antecedencia', response_model=AntecedenciaAgenda)
def configurar_antecedencia(filial_id: UUID, dados: AntecedenciaAgenda, db: Session = Depends(get_db),
                            usuario=Depends(exigir_perfil(PerfilEnum.ADMIN))):
    return _executar_gestao(bloqueios_agenda.configurar_antecedencia, db, usuario, filial_id, dados)


@router.put('/{filial_id}/agenda-publica', response_model=FilialOut)
def configurar_agenda_publica(filial_id: UUID, dados: ConfiguracaoAgendaFilial,
                              db: Session = Depends(get_db), usuario=Depends(exigir_perfil(PerfilEnum.ADMIN))):
    return _executar_gestao(gestao_filiais.configurar_agenda_publica, db, usuario, filial_id, dados)


@router.get('/{filial_id}/barbeiros/{barbeiro_id}/jornada')
def consultar_jornada(filial_id: UUID, barbeiro_id: UUID, db: Session = Depends(get_db),
                      usuario: Usuario = Depends(exigir_perfil(PerfilEnum.ADMIN))):
    return _executar_gestao(jornada.consultar, db, usuario, filial_id, barbeiro_id)


@router.put('/{filial_id}/barbeiros/{barbeiro_id}/jornada')
def atualizar_jornada(filial_id: UUID, barbeiro_id: UUID, dados: JornadaUpdate,
                      db: Session = Depends(get_db),
                      usuario: Usuario = Depends(exigir_perfil(PerfilEnum.ADMIN))):
    return _executar_gestao(jornada.atualizar, db, usuario, filial_id, barbeiro_id, dados)


@router.get('/{filial_id}/barbeiros/{barbeiro_id}/disponibilidade')
def consultar_disponibilidade(filial_id: UUID, barbeiro_id: UUID, data: date,
                              duracao: int = Query(ge=1, le=480),
                              db: Session = Depends(get_db), usuario=Depends(get_current_user),
                              incluir_fins: bool = False):
    return _executar_gestao(jornada.disponibilidade, db, usuario, filial_id, barbeiro_id, data, duracao, incluir_fins)


@router.get("", response_model=list[FilialOut])
def consultar_filiais(db: Session = Depends(get_db), usuario=Depends(get_current_user)):
    try:
        return listar_filiais(db, usuario)
    except SemPermissao as exc:
        raise HTTPException(403, str(exc)) from exc


def _executar_gestao(function, *args):
    try:
        return function(*args)
    except SemPermissao as exc:
        raise HTTPException(403, str(exc)) from exc
    except RecursoNaoEncontrado as exc:
        raise HTTPException(404, str(exc)) from exc
    except ConflitoGestaoFilial as exc:
        raise HTTPException(409, str(exc)) from exc


@router.get('/gestao', response_model=list[FilialGestaoOut])
def listar_gestao(db: Session = Depends(get_db), usuario=Depends(exigir_perfil(PerfilEnum.ADMIN))):
    return _executar_gestao(gestao_filiais.listar_gestao, db, usuario)


@router.post('', response_model=FilialGestaoOut, status_code=status.HTTP_201_CREATED)
def cadastrar_filial(dados: CadastroFilial, db: Session = Depends(get_db),
                      usuario=Depends(exigir_perfil(PerfilEnum.ADMIN))):
    return _executar_gestao(gestao_filiais.cadastrar_filial, db, usuario, dados)


@router.put('/{filial_id}', response_model=FilialGestaoOut)
def editar_filial(filial_id: UUID, dados: EdicaoFilial, db: Session = Depends(get_db),
                  usuario=Depends(exigir_perfil(PerfilEnum.ADMIN))):
    return _executar_gestao(gestao_filiais.editar_filial, db, usuario, filial_id, dados)


@router.put('/{filial_id}/reativacao', response_model=FilialGestaoOut)
def reativar_filial(filial_id: UUID, dados: ReativacaoFilial, db: Session = Depends(get_db),
                    usuario=Depends(exigir_perfil(PerfilEnum.ADMIN))):
    return _executar_gestao(gestao_filiais.reativar_filial, db, usuario, filial_id, dados)


@router.get('/{filial_id}/usuarios', response_model=list[UsuarioFilialOut])
def consultar_vinculos(filial_id: UUID, db: Session = Depends(get_db),
                       usuario: Usuario = Depends(exigir_perfil(PerfilEnum.ADMIN))):
    return _executar_gestao(gestao_filiais.consultar_vinculos, db, usuario, filial_id)


@router.put('/{filial_id}/usuarios/{usuario_id}', response_model=UsuarioFilialOut)
def definir_vinculo(filial_id: UUID, usuario_id: UUID, dados: VinculoUpdate,
                     db: Session = Depends(get_db), usuario: Usuario = Depends(exigir_perfil(PerfilEnum.ADMIN))):
    return _executar_gestao(gestao_filiais.definir_vinculo, db, usuario, filial_id, usuario_id, dados.ativo)


@router.delete('/{filial_id}', status_code=status.HTTP_204_NO_CONTENT)
def desativar_filial(filial_id: UUID, db: Session = Depends(get_db),
                      usuario: Usuario = Depends(exigir_perfil(PerfilEnum.ADMIN)),
                      atualizado_em_esperado: AwareDatetime | None = None):
    _executar_gestao(gestao_filiais.desativar_filial, db, usuario, filial_id, atualizado_em_esperado)


@router.get('/{filial_id}/horarios', response_model=HorariosFilialOut)
def consultar_horarios(filial_id: UUID, db: Session = Depends(get_db),
                      usuario: Usuario = Depends(get_current_user)):
    return _executar_gestao(horarios_filial.consultar, db, usuario, filial_id)


@router.put('/{filial_id}/horarios', response_model=HorariosFilialOut)
def atualizar_horarios(filial_id: UUID, dados: HorariosFilialUpdate,
                      db: Session = Depends(get_db),
                      usuario: Usuario = Depends(exigir_perfil(PerfilEnum.ADMIN))):
    return _executar_gestao(horarios_filial.atualizar, db, usuario, filial_id, dados)
