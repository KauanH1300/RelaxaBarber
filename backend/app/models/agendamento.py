import uuid
from secrets import choice
from sqlalchemy import FetchedValue, event
from sqlalchemy import Column, String, Date, Time, Text, Integer, Numeric, ForeignKey, DateTime, func, CheckConstraint, ForeignKeyConstraint, UniqueConstraint, Index, text
from sqlalchemy.dialects.postgresql import UUID, ExcludeConstraint
from sqlalchemy.orm import relationship
from app.db.database import Base


class Agendamento(Base):
    __tablename__ = "agendamentos"
    __table_args__ = (
        CheckConstraint('cancelado_por IS NULL OR cancelado_por_cliente IS NULL', name='ck_agendamento_autor_cancelamento'),
        CheckConstraint("""(status = 'nao_compareceu' AND falta_registrada_em IS NOT NULL
            AND falta_registrada_por IS NOT NULL AND falta_motivo IS NOT NULL
            AND length(trim(falta_motivo)) BETWEEN 1 AND 1000)
            OR (status <> 'nao_compareceu' AND falta_registrada_em IS NULL
            AND falta_registrada_por IS NULL AND falta_motivo IS NULL)""", name='ck_agendamento_auditoria_falta'),
        UniqueConstraint("id", "filial_id", name="uq_agendamentos_id_filial"),
        UniqueConstraint("codigo_publico", name="uq_agendamentos_codigo_publico"),
        UniqueConstraint("id", "filial_id", "cliente_id", "barbeiro_id", name="uq_agendamentos_contexto"),
        ForeignKeyConstraint(["barbeiro_id", "filial_id"], ["usuario_filiais.usuario_id", "usuario_filiais.filial_id"], name="fk_agendamentos_profissional_filial"),
        Index("ix_agendamentos_filial_data_inicio", "filial_id", "data", "hora_inicio"),
        CheckConstraint("hora_fim > hora_inicio", name="ck_agendamentos_intervalo_valido"),
        ExcludeConstraint(
            ("barbeiro_id", "="),
            (text("tsrange(data + hora_inicio, data + hora_fim, '[)')"), "&&"),
            name="ex_agendamentos_profissional_periodo",
            using="gist",
            where=text("status NOT IN ('cancelado', 'nao_compareceu')"),
            deferrable=False,
        ).ddl_if(dialect="postgresql"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    codigo_publico = Column(String(9), nullable=False, server_default=FetchedValue())
    filial_id = Column(UUID(as_uuid=True), ForeignKey("filiais.id", name="fk_agendamentos_filial"), nullable=False)
    filial = relationship("Filial")
    cliente_id = Column(UUID(as_uuid=True), ForeignKey("clientes.id"), nullable=False)
    barbeiro_id = Column(UUID(as_uuid=True), ForeignKey("usuarios.id"), nullable=False)
    data = Column(Date, nullable=False)
    hora_inicio = Column(Time, nullable=False)
    hora_fim = Column(Time, nullable=False)
    status = Column(String(20), nullable=False, default="pendente")
    origem = Column(String(20), nullable=False)
    observacoes = Column(Text, nullable=True)
    cancelado_em = Column(DateTime(timezone=True), nullable=True)
    cancelado_por = Column(UUID(as_uuid=True), ForeignKey("usuarios.id", name="agendamentos_cancelado_por_fkey"), nullable=True)
    cancelado_por_cliente = Column(UUID(as_uuid=True), ForeignKey('clientes.id', ondelete='RESTRICT'), nullable=True)
    motivo_cancelamento = Column(Text, nullable=True)
    falta_registrada_em = Column(DateTime(timezone=True))
    falta_registrada_por = Column(UUID(as_uuid=True), ForeignKey('usuarios.id', name='fk_agendamento_falta_autor', ondelete='RESTRICT'))
    falta_motivo = Column(Text)
    criado_por = Column(UUID(as_uuid=True), ForeignKey("usuarios.id"), nullable=True)
    data_cadastro = Column(DateTime(timezone=True), server_default=func.now())
    atualizado_em = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    servicos = relationship("AgendamentoServico", back_populates="agendamento", cascade="all, delete-orphan")
    divergencias_insumos = relationship(
        "ConsumoAtendimento",
        primaryjoin="and_(Agendamento.id == ConsumoAtendimento.agendamento_id, "
                    "Agendamento.filial_id == ConsumoAtendimento.filial_id, "
                    "ConsumoAtendimento.prevista > ConsumoAtendimento.baixada)",
        order_by="ConsumoAtendimento.produto_id", viewonly=True,
    )
    cliente = relationship("Cliente", foreign_keys=[cliente_id])
    barbeiro = relationship("Usuario", foreign_keys=[barbeiro_id])

@event.listens_for(Agendamento, 'before_insert')
def atribuir_codigo_sqlite(_mapper, connection, agendamento):
    if connection.dialect.name == 'sqlite' and not agendamento.codigo_publico:
        alfabeto = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
        agendamento.codigo_publico = 'RB-' + ''.join(choice(alfabeto) for _ in range(6))


class AgendamentoServico(Base):
    __tablename__ = "agendamento_servicos"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    agendamento_id = Column(UUID(as_uuid=True), ForeignKey("agendamentos.id"), nullable=False)
    servico_id = Column(UUID(as_uuid=True), ForeignKey("servicos.id"), nullable=False)
    preco = Column(Numeric(10, 2), nullable=False)
    tempo_estimado = Column(Integer, nullable=False)  # minutos

    agendamento = relationship("Agendamento", back_populates="servicos")
    servico = relationship("Servico")
