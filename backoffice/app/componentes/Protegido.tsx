'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useSessao } from '@/lib/sessao';
import { api, urlWs } from '@/lib/api';

// Itens de primeiro nível do menu. O restante vai para o submenu "Recursos".
const NAV = [
  { href: '/dashboard', rotulo: 'Dashboard' },
  { href: '/atendimento', rotulo: 'Atendimento' },
  { href: '/provas', rotulo: 'Provas' },
  { href: '/growth', rotulo: 'Growth' },
  { href: '/usuarios', rotulo: 'Usuários' },
];

type ItemMenu = { href: string; rotulo: string } | { sep: true };

// Submenu "Despachante" — a fila por etapa do processo + a gestão de status.
const DESPACHANTE_MENU: ItemMenu[] = [
  { href: '/despachante', rotulo: 'Todos os processos' },
  { href: '/despachante?papel=AGUARDANDO_DOC', rotulo: 'Aguardando documentação' },
  { href: '/despachante?papel=NORMAL', rotulo: 'Andamento interno' },
  { href: '/despachante?papel=EM_ANALISE', rotulo: 'Aguardando análise' },
  { sep: true },
  { href: '/despachante/catalogo', rotulo: 'Status' },
];

// Submenu "Configurações" — gestão do negócio e canais (ordem alfabética).
const CONFIG_MENU: ItemMenu[] = [
  { href: '/config', rotulo: 'Ajustes' },
  { href: '/automacoes', rotulo: 'Automações' },
  { href: '/reconquista', rotulo: 'Reconquista' },
  { href: '/despachante/catalogo', rotulo: 'Catálogo Despachante' },
  { href: '/cupons', rotulo: 'Cupons' },
  { href: '/entidades', rotulo: 'Entidades' },
  { href: '/modelos-alvo', rotulo: 'Modelos de alvo' },
  { href: '/push', rotulo: 'Push' },
  { href: '/whatsapp', rotulo: 'WhatsApp' },
];

// Submenu "Recursos" — menus menos frequentes (ordem alfabética).
const OUTROS: ItemMenu[] = [
  { href: '/notificacoes', rotulo: 'Auditoria' },
  { href: '/churn', rotulo: 'Churn' },
  { href: '/contatos', rotulo: 'Contatos' },
  { href: '/logs-email', rotulo: 'Envios de e-mail' },
  { href: '/leads', rotulo: 'Leads' },
  { href: '/filiacoes', rotulo: 'Liga' },
  { href: '/marketplace', rotulo: 'Marketplace' },
  { href: '/noticias', rotulo: 'Notícias' },
];

/** Envolve páginas internas: redireciona para /login se não houver admin. */
export function Protegido({ children }: { children: React.ReactNode }) {
  const { admin, carregando, sair } = useSessao();
  const router = useRouter();
  const pathname = usePathname();
  const [buscaUsuario, setBuscaUsuario] = useState('');
  const [naoLidas, setNaoLidas] = useState(0);

  // Badge de mensagens de WhatsApp não lidas no menu "Atendimento".
  // Poll a cada 20s como rede de segurança + socket ao vivo (abaixo) para refletir
  // na hora, sem refresh, mensagens novas e conversas marcadas como lidas.
  useEffect(() => {
    if (!admin) return;
    let vivo = true;
    const buscar = () =>
      api<{ total: number }>('/api/admin/whatsapp/nao-lidas')
        .then((r) => vivo && setNaoLidas(r.total))
        .catch(() => {});
    buscar();
    const t = setInterval(buscar, 20000);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, [admin, pathname]);

  // Socket global: qualquer mensagem/conversa no stream reavalia o contador na
  // hora — em qualquer página do backoffice, inclusive ao abrir o Atendimento.
  useEffect(() => {
    if (!admin) return;
    let ws: WebSocket | null = null;
    let fechado = false;
    let tentativa = 0;
    let timer: ReturnType<typeof setTimeout>;
    let deb: ReturnType<typeof setTimeout>;
    const refetch = () =>
      api<{ total: number }>('/api/admin/whatsapp/nao-lidas')
        .then((r) => !fechado && setNaoLidas(r.total))
        .catch(() => {});
    function conectar() {
      try {
        ws = new WebSocket(urlWs('/api/admin/whatsapp/stream'));
      } catch {
        return;
      }
      ws.onmessage = (ev) => {
        try {
          const d = JSON.parse(ev.data as string);
          if (d.tipo === 'conversa' || d.tipo === 'mensagem') {
            clearTimeout(deb);
            deb = setTimeout(refetch, 300);
          }
        } catch {
          /* ignore */
        }
      };
      ws.onclose = () => {
        if (fechado) return;
        tentativa += 1;
        timer = setTimeout(conectar, Math.min(1000 * tentativa, 10000));
      };
      ws.onerror = () => ws?.close();
    }
    conectar();
    return () => {
      fechado = true;
      clearTimeout(timer);
      clearTimeout(deb);
      ws?.close();
    };
  }, [admin]);

  // Busca global de usuários: leva para /usuarios já filtrado (nome/e-mail/CPF).
  function buscarUsuario(e: React.FormEvent) {
    e.preventDefault();
    const q = buscaUsuario.trim();
    router.push(q ? `/usuarios?busca=${encodeURIComponent(q)}` : '/usuarios');
  }

  useEffect(() => {
    if (!carregando && !admin) router.replace('/login');
  }, [carregando, admin, router]);

  if (carregando) return <div className="centro-tela">Carregando…</div>;
  if (!admin) return null;

  const ehAtivo = (href: string) => pathname === href || pathname.startsWith(href + '/');

  // "Minha conta" para todo admin; gestão de admins e auditoria só p/ super admin.
  const configMenu: ItemMenu[] = [
    ...CONFIG_MENU,
    { href: '/conta', rotulo: 'Minha conta' },
    ...(admin.papel === 'SUPER_ADMIN'
      ? ([
          { sep: true },
          { href: '/admins', rotulo: 'Administradores' },
          { href: '/auditoria', rotulo: 'Auditoria do painel' },
        ] as ItemMenu[])
      : []),
  ];

  return (
    <>
      <header className="topo">
        <div className="linha-acoes" style={{ gap: 24 }}>
          <Link href="/dashboard" className="marca" style={{ textDecoration: 'none' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="Carteira CAC" />
            Carteira <span>CAC</span>
          </Link>
          <nav className="nav">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} className={ehAtivo(item.href) ? 'nav-ativo' : ''}>
                {item.rotulo}
                {item.href === '/atendimento' && naoLidas > 0 && (
                  <span
                    style={{
                      marginLeft: 6,
                      background: 'var(--acento)',
                      color: 'var(--sobre-acento)',
                      borderRadius: 999,
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '0 6px',
                      lineHeight: '17px',
                      display: 'inline-block',
                      verticalAlign: 'middle',
                    }}
                  >
                    {naoLidas}
                  </span>
                )}
              </Link>
            ))}

            <NavDropdown rotulo="Despachante" itens={DESPACHANTE_MENU} ativo={ehAtivo('/despachante')} />
            <NavDropdown rotulo="Configurações" itens={configMenu} ativo={configMenu.some((o) => 'href' in o && ehAtivo(o.href))} />
            <NavDropdown rotulo="Recursos" itens={OUTROS} ativo={OUTROS.some((o) => 'href' in o && ehAtivo(o.href))} />
          </nav>
        </div>
        <div className="linha-acoes">
          <form onSubmit={buscarUsuario} role="search">
            <input
              type="search"
              value={buscaUsuario}
              onChange={(e) => setBuscaUsuario(e.target.value)}
              placeholder="Buscar usuário…"
              aria-label="Buscar usuário por nome, e-mail ou CPF"
              style={{
                width: 220,
                maxWidth: '40vw',
                padding: '8px 12px',
                borderRadius: 'var(--raio-sm)',
                border: '1px solid var(--borda)',
                background: 'var(--superficie-2)',
                color: 'var(--texto)',
                font: 'inherit',
                fontSize: 13,
              }}
            />
          </form>
          <TemaToggle />
          <button className="secundario pequeno" onClick={sair}>
            Sair
          </button>
        </div>
      </header>
      <main className="conteudo">{children}</main>
    </>
  );
}

/** Alterna tema claro/escuro e persiste no navegador (bo-tema). */
function TemaToggle() {
  const [tema, setTema] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    const atual = (document.documentElement.dataset.theme as 'dark' | 'light') || 'dark';
    setTema(atual);
  }, []);

  function alternar() {
    const novo = tema === 'dark' ? 'light' : 'dark';
    setTema(novo);
    document.documentElement.dataset.theme = novo;
    try {
      localStorage.setItem('bo-tema', novo);
    } catch {
      /* localStorage indisponível */
    }
  }

  return (
    <button
      className="secundario pequeno"
      onClick={alternar}
      title={tema === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
      aria-label="Alternar tema claro/escuro"
      style={{ lineHeight: 1 }}
    >
      {tema === 'dark' ? '☀️' : '🌙'}
    </button>
  );
}

/** Dropdown de navegação (fecha ao clicar fora ou trocar de rota). */
function NavDropdown({ rotulo, itens, ativo }: { rotulo: string; itens: ItemMenu[]; ativo: boolean }) {
  const pathname = usePathname();
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setAberto(false), [pathname]);
  useEffect(() => {
    if (!aberto) return;
    function fora(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false);
    }
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);

  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        className={`nav-outro ${ativo ? 'nav-ativo' : ''}`}
        aria-haspopup="menu"
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
        style={{ background: aberto ? 'var(--superficie-2)' : 'none', border: 'none', fontFamily: 'inherit', cursor: 'pointer', boxShadow: 'none' }}
      >
        {rotulo} ▾
      </button>
      {aberto && (
        <div
          role="menu"
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            left: 0,
            minWidth: 208,
            background: 'var(--superficie)',
            border: '1px solid var(--borda)',
            borderRadius: 'var(--raio-sm)',
            boxShadow: 'var(--sombra-3)',
            padding: 6,
            zIndex: 50,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          {itens.map((o, i) =>
            'sep' in o ? (
              <div key={`sep-${i}`} style={{ height: 1, background: 'var(--borda)', margin: '4px 6px' }} />
            ) : (
              <Link key={o.href} href={o.href} role="menuitem" className="menu-item">
                {o.rotulo}
              </Link>
            )
          )}
        </div>
      )}
    </div>
  );
}
