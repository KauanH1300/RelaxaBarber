from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID, NAMESPACE_URL, uuid4, uuid5
from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator, model_validator
from sqlalchemy import select, text
from sqlalchemy.orm import Session
from app.api.deps import get_current_user, get_db
from app.models import PerfilEnum
from app.models.estoque import ProdutoEstoque, MovimentoEstoque, CategoriaEstoque, MarcaEstoque
from sqlalchemy.dialects.postgresql import insert
from app.schemas.valores import Comissao
from app.services import filiais, fotos_vitrine
from app.services.errors import SemPermissao, FilialObrigatoria
from app.services.persistencia import transacao_escrita, recarregar_confirmado
from app.services.precondicao import etag, verificar
from fastapi import Response

router = APIRouter(prefix='/estoque', tags=['Estoque'])
Quantidade = Decimal

class ProdutoDados(BaseModel):
    nome: str = Field(min_length=1, max_length=150)
    categoria_id: UUID | None = None
    marca_id: UUID | None = None
    unidade: str = Field(min_length=1, max_length=20)
    venda: bool
    consumo: bool
    custo: Decimal = Field(ge=0, max_digits=12, decimal_places=2, allow_inf_nan=False)
    preco_venda: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2, allow_inf_nan=False)
    comissao_padrao: Comissao | None = None
    estoque_minimo: Decimal = Field(ge=0, max_digits=14, decimal_places=3, allow_inf_nan=False)
    ativo: bool = True
    descricao_vitrine: str | None = Field(default=None, max_length=1000)
    visivel_vitrine: bool = False

    @field_validator('descricao_vitrine')
    @classmethod
    def limpar_descricao(cls, valor):
        return (valor.strip() or None) if valor else None

    @model_validator(mode='after')
    def validar(self):
        self.nome = self.nome.strip(); self.unidade = self.unidade.strip()
        if not self.nome or not self.unidade or not (self.venda or self.consumo):
            raise ValueError('Informe nome, unidade e pelo menos uma finalidade')
        if self.venda and self.preco_venda is None:
            raise ValueError('Informe o preço de venda')
        if self.visivel_vitrine and (not self.venda or self.consumo):
            raise ValueError('A vitrine aceita apenas produtos exclusivos de revenda')
        return self

class ProdutoOut(ProdutoDados):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    filial_id: UUID
    saldo: Decimal
    foto_vitrine: str | None = Field(default=None, exclude=True)

    @computed_field
    @property
    def foto_url(self) -> str | None:
        return fotos_vitrine.url_publica(self.foto_vitrine)

class MovimentoDados(BaseModel):
    tipo: Literal['entrada','baixa','ajuste']
    quantidade: Decimal = Field(max_digits=14, decimal_places=3, allow_inf_nan=False)
    motivo: str = Field(min_length=1, max_length=1000)
    @model_validator(mode='after')
    def validar(self):
        self.motivo = self.motivo.strip()
        if not self.motivo or not self.quantidade or (self.tipo != 'ajuste' and self.quantidade <= 0):
            raise ValueError('Informe quantidade válida e motivo')
        return self

class MovimentoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    produto_id: UUID
    filial_id: UUID
    tipo: str
    quantidade: Decimal
    saldo_apos: Decimal
    motivo: str
    registrado_por: UUID
    registrado_em: datetime
    chave_idempotencia: UUID


class AlertaEstoqueOut(BaseModel):
    id: UUID
    nome: str
    unidade: str
    saldo: Decimal
    estoque_minimo: Decimal

def contexto(db, usuario, filial_id, *, escrita=False):
    try:
        usuario = filiais.usuario_atual(db, usuario, bloquear=escrita)
        if usuario.perfil not in (PerfilEnum.ADMIN, PerfilEnum.RECEPCAO):
            raise SemPermissao('Sem permissão para estoque')
        filial = filiais.resolver_filial(db, usuario, filial_id, bloquear=escrita)
        return usuario, filial
    except SemPermissao as exc:
        raise HTTPException(403, str(exc)) from exc
    except FilialObrigatoria as exc:
        raise HTTPException(422, str(exc)) from exc

def produto(db, filial, id, bloquear=False):
    query = select(ProdutoEstoque).where(ProdutoEstoque.id == id, ProdutoEstoque.filial_id == filial.id).execution_options(populate_existing=True)
    if bloquear: query = query.with_for_update()
    item = db.scalar(query)
    if item is None: raise HTTPException(404, 'Produto não encontrado')
    return item

class NomeCatalogo(BaseModel):
    nome: str = Field(min_length=1, max_length=100)
    @field_validator('nome')
    @classmethod
    def validar_nome(cls, valor):
        valor = valor.strip()
        if not valor or any(ord(c) < 32 or ord(c) == 127 for c in valor):
            raise ValueError('Informe um nome válido')
        return valor

class CatalogoOut(NomeCatalogo):
    model_config = ConfigDict(from_attributes=True)
    id: UUID

def modelo_catalogo(tipo):
    if tipo == 'categorias': return CategoriaEstoque
    if tipo == 'marcas': return MarcaEstoque
    raise HTTPException(404, 'Catálogo não encontrado')

@router.get('/catalogos/{tipo}', response_model=list[CatalogoOut])
def listar_catalogo(tipo: str, filial_id: UUID | None = None, db: Session = Depends(get_db), usuario=Depends(get_current_user)):
    _, filial = contexto(db, usuario, filial_id)
    modelo = modelo_catalogo(tipo)
    return db.scalars(select(modelo).where(modelo.filial_id == filial.id).order_by(modelo.nome)).all()

@router.post('/catalogos/{tipo}', response_model=CatalogoOut, status_code=201)
def criar_catalogo(tipo: str, dados: NomeCatalogo, filial_id: UUID | None = None, db: Session = Depends(get_db), usuario=Depends(get_current_user)):
    modelo = modelo_catalogo(tipo)
    with transacao_escrita(db):
        ator, filial = contexto(db, usuario, filial_id, escrita=True)
        if ator.perfil != PerfilEnum.ADMIN: raise HTTPException(403, 'Somente administrador pode cadastrar')
        ident = uuid4()
        criado = db.execute(insert(modelo).values(id=ident, filial_id=filial.id, nome=dados.nome).on_conflict_do_nothing().returning(modelo.id)).scalar_one_or_none()
        if criado is None: raise HTTPException(409, 'Nome já cadastrado nesta filial')
        item = db.get(modelo, criado)
    recarregar_confirmado(db, item)
    return item

@router.put('/catalogos/{tipo}/{id}', response_model=CatalogoOut)
def renomear_catalogo(tipo: str, id: UUID, dados: NomeCatalogo, filial_id: UUID | None = None, db: Session = Depends(get_db), usuario=Depends(get_current_user)):
    modelo = modelo_catalogo(tipo)
    with transacao_escrita(db):
        ator, filial = contexto(db, usuario, filial_id, escrita=True)
        if ator.perfil != PerfilEnum.ADMIN: raise HTTPException(403, 'Somente administrador pode editar')
        item = db.scalar(select(modelo).where(modelo.id == id, modelo.filial_id == filial.id).with_for_update())
        if item is None: raise HTTPException(404, 'Classificação não encontrada nesta filial')
        item.nome = dados.nome
        db.flush()
    recarregar_confirmado(db, item)
    return item

def validar_catalogos(db, filial, dados):
    for modelo, ident in ((CategoriaEstoque, dados.categoria_id), (MarcaEstoque, dados.marca_id)):
        if ident is not None and not db.scalar(select(modelo.id).where(modelo.id == ident, modelo.filial_id == filial.id)):
            raise HTTPException(404, 'Classificação não encontrada nesta filial')


@router.get('/alertas', response_model=list[AlertaEstoqueOut])
def listar_alertas(response: Response, filial_id: UUID | None = None,
                   db: Session = Depends(get_db), usuario=Depends(get_current_user)):
    _, filial = contexto(db, usuario, filial_id)
    p = ProdutoEstoque
    consulta = select(p.id, p.nome, p.unidade, p.saldo, p.estoque_minimo).where(
        p.filial_id == filial.id, p.ativo.is_(True), p.saldo <= p.estoque_minimo,
    ).order_by(p.saldo, p.nome, p.id)
    response.headers['Cache-Control'] = 'no-store'
    return db.execute(consulta).mappings().all()

@router.get('/produtos', response_model=list[ProdutoOut])
def listar(filial_id: UUID | None = None, db: Session = Depends(get_db), usuario=Depends(get_current_user)):
    ator, filial = contexto(db, usuario, filial_id)
    produtos = db.scalars(select(ProdutoEstoque).where(ProdutoEstoque.filial_id == filial.id).order_by(ProdutoEstoque.nome, ProdutoEstoque.id)).all()
    if ator.perfil != PerfilEnum.ADMIN:
        return JSONResponse(jsonable_encoder([ProdutoOut.model_validate(p).model_dump(exclude={'comissao_padrao'}) for p in produtos]))
    return produtos

@router.post('/produtos', response_model=ProdutoOut, status_code=201)
def criar(dados: ProdutoDados, filial_id: UUID | None = None, db: Session = Depends(get_db),
          usuario=Depends(get_current_user), chave: Annotated[UUID | None, Header(alias='Idempotency-Key')] = None):
    with transacao_escrita(db):
        usuario, filial = contexto(db, usuario, filial_id, escrita=True)
        if usuario.perfil != PerfilEnum.ADMIN: raise HTTPException(403, 'Somente administrador pode cadastrar produtos')
        ident = None
        if chave is not None:
            ident = uuid5(NAMESPACE_URL, f'relaxabarber:estoque:produto:{filial.id}:{usuario.id}:{chave}')
            if db.get_bind().dialect.name == 'postgresql':
                lock = int.from_bytes(ident.bytes[:8], 'big', signed=True)
                db.execute(text('SELECT pg_advisory_xact_lock(:chave)'), {'chave': lock})
            anterior = db.get(ProdutoEstoque, ident)
            if anterior is not None:
                if anterior.filial_id != filial.id:
                    raise HTTPException(409, 'Chave de cadastro indisponível')
                return anterior
        validar_catalogos(db, filial, dados)
        payload = dados.model_dump()
        if payload['comissao_padrao'] is None: payload['comissao_padrao'] = Decimal('0')
        item = ProdutoEstoque(id=ident, filial_id=filial.id, **payload)
        db.add(item); db.flush()
    recarregar_confirmado(db, item)
    return item

def versao_produto(item):
    return etag({campo: getattr(item, campo) for campo in ProdutoDados.model_fields})


@router.get('/produtos/{id}', response_model=ProdutoOut)
def consultar_produto(id: UUID, response: Response, filial_id: UUID | None = None,
                     db: Session = Depends(get_db), usuario=Depends(get_current_user)):
    ator, filial = contexto(db, usuario, filial_id)
    if ator.perfil != PerfilEnum.ADMIN:
        raise HTTPException(403, 'Somente administrador pode consultar a edição')
    item = produto(db, filial, id)
    response.headers.update({'ETag': versao_produto(item), 'Cache-Control': 'no-store'})
    return item


@router.put('/produtos/{id}', response_model=ProdutoOut)
def atualizar(id: UUID, dados: ProdutoDados, filial_id: UUID | None = None, db: Session = Depends(get_db),
              usuario=Depends(get_current_user), versao: Annotated[str | None, Header(alias='If-Match')] = None):
    with transacao_escrita(db):
        usuario, filial = contexto(db, usuario, filial_id, escrita=True)
        if usuario.perfil != PerfilEnum.ADMIN: raise HTTPException(403, 'Somente administrador pode editar produtos')
        item = produto(db, filial, id, True)
        verificar(versao, versao_produto(item))
        validar_catalogos(db, filial, dados)
        if item.unidade != dados.unidade:
            from app.models.insumos_servico import InsumoServico
            movimentado = select(MovimentoEstoque.id).where(MovimentoEstoque.produto_id == id).exists()
            configurado = select(InsumoServico.produto_id).where(InsumoServico.produto_id == id).exists()
            if db.scalar(select(movimentado | configurado)):
                raise HTTPException(409, 'Unidade não pode mudar após movimentação ou enquanto o insumo estiver configurado em um serviço')
        payload = dados.model_dump()
        for campo in ('categoria_id', 'marca_id', 'descricao_vitrine', 'visivel_vitrine'):
            if campo not in dados.model_fields_set: payload.pop(campo)
        if not dados.venda or dados.consumo:
            payload['visivel_vitrine'] = False
        if payload['comissao_padrao'] is None: payload.pop('comissao_padrao')
        for campo, valor in payload.items(): setattr(item, campo, valor)
        db.flush()
    recarregar_confirmado(db, item)
    return item

@router.get('/produtos/{id}/movimentos', response_model=list[MovimentoOut])
def historico(id: UUID, filial_id: UUID | None = None, db: Session = Depends(get_db), usuario=Depends(get_current_user)):
    _, filial = contexto(db, usuario, filial_id); produto(db, filial, id)
    return db.scalars(select(MovimentoEstoque).where(MovimentoEstoque.produto_id == id, MovimentoEstoque.filial_id == filial.id).order_by(MovimentoEstoque.registrado_em.desc(), MovimentoEstoque.id.desc())).all()

@router.post('/produtos/{id}/movimentos', response_model=MovimentoOut)
def movimentar(id: UUID, dados: MovimentoDados, chave: UUID = Header(alias='Idempotency-Key'), filial_id: UUID | None = None, db: Session = Depends(get_db), usuario=Depends(get_current_user)):
    with transacao_escrita(db):
        usuario, filial = contexto(db, usuario, filial_id, escrita=True)
        item = produto(db, filial, id, True)
        anterior = db.scalar(select(MovimentoEstoque).where(MovimentoEstoque.produto_id == id, MovimentoEstoque.filial_id == filial.id, MovimentoEstoque.chave_idempotencia == chave))
        delta = -dados.quantidade if dados.tipo == 'baixa' else dados.quantidade
        if anterior:
            if (anterior.produto_id, anterior.tipo, anterior.quantidade, anterior.motivo) != (id, dados.tipo, delta, dados.motivo):
                raise HTTPException(409, 'Chave já utilizada com outros dados')
            resultado = anterior
        else:
            if not item.ativo: raise HTTPException(409, 'Produto inativo')
            if dados.tipo == 'baixa' and not item.consumo: raise HTTPException(409, 'Produto não permite consumo interno')
            saldo = item.saldo + delta
            if saldo < 0: raise HTTPException(409, 'Saldo insuficiente')
            if saldo > Decimal('99999999999.999'): raise HTTPException(409, 'Saldo excede o limite')
            item.saldo = saldo
            resultado = MovimentoEstoque(produto_id=id, filial_id=filial.id, tipo=dados.tipo, quantidade=delta, saldo_apos=saldo, motivo=dados.motivo, registrado_por=usuario.id, chave_idempotencia=chave)
            db.add(resultado); db.flush()
    recarregar_confirmado(db, resultado)
    return resultado
