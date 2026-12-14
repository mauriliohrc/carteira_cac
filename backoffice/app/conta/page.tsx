'use client';

import { useState } from 'react';
import { api, ErroApi } from '@/lib/api';
import { useSessao } from '@/lib/sessao';
import { Protegido } from '../componentes/Protegido';

export default function PaginaConta() {
  return (
    <Protegido>
      <Conta />
    </Protegido>
  );
}

function Conta() {
  const { admin } = useSessao();
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [confirma, setConfirma] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState(false);

  async function trocar() {
    setErro('');
    setOk(false);
    if (nova.length < 6) {
      setErro('A nova senha deve ter ao menos 6 caracteres.');
      return;
    }
    if (nova !== confirma) {
      setErro('A confirmação não bate com a nova senha.');
      return;
    }
    setSalvando(true);
    try {
      await api('/api/admin/auth/senha', {
        metodo: 'PATCH',
        corpo: { senhaAtual: atual, novaSenha: nova },
      });
      setOk(true);
      setAtual('');
      setNova('');
      setConfirma('');
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Falha ao trocar a senha');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <>
      <h2 style={{ marginTop: 0 }}>Minha conta</h2>
      <p className="subtitulo">
        {admin?.nome} · {admin?.email}
      </p>

      <div className="cartao" style={{ maxWidth: 440, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <strong style={{ fontSize: 15 }}>Trocar minha senha</strong>

        <div>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Senha atual</div>
          <input type="password" value={atual} onChange={(e) => setAtual(e.target.value)} autoComplete="current-password" style={{ width: '100%' }} />
        </div>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Nova senha</div>
          <input type="password" value={nova} onChange={(e) => setNova(e.target.value)} autoComplete="new-password" placeholder="mín. 6 caracteres" style={{ width: '100%' }} />
        </div>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Confirmar nova senha</div>
          <input type="password" value={confirma} onChange={(e) => setConfirma(e.target.value)} autoComplete="new-password" style={{ width: '100%' }} />
        </div>

        {ok && <div className="resultado-ok">Senha trocada com sucesso.</div>}
        {erro && <p className="erro" style={{ margin: 0 }}>{erro}</p>}

        <div>
          <button onClick={trocar} disabled={salvando || !atual || !nova || !confirma}>
            {salvando ? 'Salvando…' : 'Trocar senha'}
          </button>
        </div>
      </div>
    </>
  );
}
