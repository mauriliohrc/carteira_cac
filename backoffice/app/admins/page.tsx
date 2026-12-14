'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ErroApi } from '@/lib/api';
import { dataHora } from '@/lib/formato';
import { useSessao } from '@/lib/sessao';
import { Protegido } from '../componentes/Protegido';

/** Administrador do backoffice (resposta de /api/admin/admins). */
interface AdminItem {
  id: string;
  nome: string;
  email: string;
  papel: string;
  ativo: boolean;
  criadoEm: string;
}

const PAPEIS: { valor: string; rotulo: string; dica: string }[] = [
  { valor: 'SUPER_ADMIN', rotulo: 'Super admin (acesso total)', dica: 'Pode tudo, inclusive gerenciar administradores.' },
  { valor: 'SUPORTE', rotulo: 'Suporte', dica: 'Opera o sistema, mas não gerencia administradores.' },
];

/** Gera uma senha temporária forte e legível (sem caracteres ambíguos). */
function gerarSenhaTemp(): string {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const n = 12;
  const buf = new Uint32Array(n);
  crypto.getRandomValues(buf);
  let s = '';
  for (let i = 0; i < n; i++) s += alfabeto[buf[i] % alfabeto.length];
  return s;
}

export default function PaginaAdmins() {
  return (
    <Protegido>
      <Admins />
    </Protegido>
  );
}

function Admins() {
  const { admin: eu } = useSessao();
  const [admins, setAdmins] = useState<AdminItem[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  // Formulário de criação.
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [papel, setPapel] = useState('SUPER_ADMIN');
  const [criando, setCriando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const souSuper = eu?.papel === 'SUPER_ADMIN';

  const carregar = useCallback(async () => {
    try {
      const r = await api<{ admins: AdminItem[] }>('/api/admin/admins');
      setAdmins(r.admins);
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Falha ao carregar');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (souSuper) carregar();
    else setCarregando(false);
  }, [souSuper, carregar]);

  async function criar() {
    setErro('');
    setAviso(null);
    if (!nome.trim() || !email.trim() || senha.length < 6) {
      setErro('Preencha nome, e-mail e uma senha de ao menos 6 caracteres.');
      return;
    }
    setCriando(true);
    try {
      await api('/api/admin/admins', {
        metodo: 'POST',
        corpo: { nome, email, senha, papel },
      });
      setAviso(
        `Administrador "${nome}" criado. Senha temporária: ${senha} — copie e repasse; ele pode trocar depois.`
      );
      setNome('');
      setEmail('');
      setSenha('');
      setPapel('SUPER_ADMIN');
      await carregar();
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Falha ao criar administrador');
    } finally {
      setCriando(false);
    }
  }

  async function alternarAtivo(a: AdminItem) {
    setErro('');
    try {
      await api(`/api/admin/admins/${a.id}`, { metodo: 'PATCH', corpo: { ativo: !a.ativo } });
      await carregar();
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Falha ao atualizar');
    }
  }

  async function resetarSenha(a: AdminItem) {
    const nova = gerarSenhaTemp();
    if (!confirm(`Gerar nova senha temporária para ${a.nome}?\n\n${nova}\n\nAnote antes de confirmar — ela substitui a senha atual.`))
      return;
    setErro('');
    try {
      await api(`/api/admin/admins/${a.id}`, { metodo: 'PATCH', corpo: { senha: nova } });
      setAviso(`Nova senha temporária de ${a.nome}: ${nova} — copie e repasse.`);
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Falha ao resetar senha');
    }
  }

  async function excluir(a: AdminItem) {
    if (!confirm(`Excluir o administrador "${a.nome}" (${a.email})? Ele perde o acesso imediatamente.`)) return;
    setErro('');
    try {
      await api(`/api/admin/admins/${a.id}`, { metodo: 'DELETE' });
      await carregar();
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Falha ao excluir');
    }
  }

  if (!souSuper) {
    return (
      <div className="cartao">
        <div className="vazio">
          Esta área é restrita ao <strong>super admin</strong>. Peça a quem tem acesso total para
          gerenciar os administradores.
        </div>
      </div>
    );
  }

  return (
    <>
      <h2 style={{ marginTop: 0 }}>Administradores</h2>
      <p className="subtitulo">
        Quem pode acessar o backoffice. <strong>Super admin</strong> tem acesso total (inclusive a
        esta tela); <strong>suporte</strong> opera o sistema mas não gerencia administradores.
      </p>

      {/* ---------------- Criar novo administrador ---------------- */}
      <div className="cartao" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <strong style={{ fontSize: 15 }}>Novo administrador</strong>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 180px' }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Nome</div>
            <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do sócio" style={{ width: '100%' }} />
          </div>
          <div style={{ flex: '1 1 220px' }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>E-mail (login)</div>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="socio@exemplo.com" style={{ width: '100%' }} />
          </div>
          <div style={{ flex: '1 1 200px' }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Papel</div>
            <select value={papel} onChange={(e) => setPapel(e.target.value)} style={{ width: '100%' }}>
              {PAPEIS.map((p) => (
                <option key={p.valor} value={p.valor}>{p.rotulo}</option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 240px' }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Senha temporária</div>
            <input
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              placeholder="mín. 6 caracteres"
              style={{ width: '100%' }}
            />
          </div>
          <button type="button" className="secundario" onClick={() => setSenha(gerarSenhaTemp())}>
            Gerar senha
          </button>
        </div>
        <span style={{ color: 'var(--texto-suave)', fontSize: 12 }}>
          {PAPEIS.find((p) => p.valor === papel)?.dica} A senha fica visível para você copiar e repassar.
        </span>

        <div>
          <button onClick={criar} disabled={criando}>
            {criando ? 'Criando…' : 'Criar administrador'}
          </button>
        </div>
      </div>

      {aviso && (
        <div className="resultado-ok" style={{ marginTop: 12 }}>
          {aviso}
        </div>
      )}
      {erro && <p className="erro">{erro}</p>}

      {/* ---------------- Lista de administradores ---------------- */}
      {carregando ? (
        <div className="cartao"><div className="vazio">Carregando…</div></div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 16 }}>
          {admins.map((a) => {
            const souEu = eu?.id === a.id;
            return (
              <div key={a.id} className="cartao" style={{ opacity: a.ativo ? 1 : 0.6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 15 }}>{a.nome}</strong>
                      {souEu && (
                        <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: 'var(--acento-fraco)', color: 'var(--acento, var(--texto))' }}>
                          VOCÊ
                        </span>
                      )}
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: 'var(--superficie-2)', color: 'var(--texto-suave)' }}>
                        {a.papel === 'SUPER_ADMIN' ? 'Super admin' : 'Suporte'}
                      </span>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: a.ativo ? 'var(--acento-fraco)' : 'var(--superficie-2)', color: a.ativo ? 'var(--acento, var(--texto))' : 'var(--texto-suave)' }}>
                        {a.ativo ? 'ATIVO' : 'DESATIVADO'}
                      </span>
                    </div>
                    <div style={{ color: 'var(--texto-suave)', fontSize: 13, marginTop: 4 }}>
                      {a.email} · desde {dataHora(a.criadoEm)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
                    <button className="secundario pequeno" onClick={() => resetarSenha(a)}>
                      Resetar senha
                    </button>
                    <button
                      className="secundario pequeno"
                      onClick={() => alternarAtivo(a)}
                      disabled={souEu}
                      title={souEu ? 'Você não pode desativar a própria conta' : ''}
                    >
                      {a.ativo ? 'Desativar' : 'Ativar'}
                    </button>
                    <button
                      className="secundario pequeno"
                      onClick={() => excluir(a)}
                      disabled={souEu}
                      title={souEu ? 'Você não pode excluir a própria conta' : ''}
                    >
                      Excluir
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
