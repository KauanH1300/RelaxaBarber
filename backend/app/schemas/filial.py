from datetime import datetime, timezone
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, AwareDatetime, model_validator


class FilialOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    nome: str
    fuso_horario: str
    endereco: str | None = None
    agenda_publica: bool = False
    atualizado_em: datetime

    @model_validator(mode="after")
    def normalizar_versao(self):
        if self.atualizado_em.tzinfo is None:
            self.atualizado_em = self.atualizado_em.replace(tzinfo=timezone.utc)
        return self


class ConfiguracaoAgendaFilial(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    endereco: str | None = Field(default=None, max_length=300)
    agenda_publica: bool
    atualizado_em_esperado: AwareDatetime | None = None

    @model_validator(mode='after')
    def exigir_endereco(self):
        if self.agenda_publica and not self.endereco:
            raise ValueError('Informe o endereço antes de habilitar a agenda pública')
        return self


class FilialGestaoOut(FilialOut):
    ativa: bool


class CadastroFilial(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    chave_idempotencia: UUID
    nome: str = Field(min_length=1, max_length=150)
    endereco: str | None = Field(default=None, max_length=300)


class EdicaoFilial(ConfiguracaoAgendaFilial):
    nome: str = Field(min_length=1, max_length=150)
    atualizado_em_esperado: AwareDatetime


class ReativacaoFilial(BaseModel):
    model_config = ConfigDict(extra='forbid')
    atualizado_em_esperado: AwareDatetime


class VinculoUpdate(BaseModel):
    model_config = ConfigDict(extra='forbid')
    ativo: bool


class UsuarioFilialOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    usuario_id: UUID
    filial_id: UUID
    ativo: bool
