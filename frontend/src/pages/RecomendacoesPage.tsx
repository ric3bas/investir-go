import { ExternalLink, Info, Layers3 } from 'lucide-react';
import { carteirasRecomendadas } from '../domain/recomendacoes/carteiras';

const cor: Record<string, string> = {
  itau: 'border-t-orange-400',
  genial: 'border-t-sky-400',
  xp: 'border-t-amber-400',
};

export function RecomendacoesPage() {
  return (
    <div className="space-y-6 pb-8">
      <header className="rounded-2xl border border-white/[0.07] bg-[#0d141b] px-5 py-6 sm:px-7">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-emerald-400">
          <Layers3 className="h-4 w-4" /> Mercado / Carteiras recomendadas
        </div>
        <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">Carteiras mensais, lado a lado</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300 sm:text-base">
          Ações recomendadas por Itaú, Genial e XP para dezembro de 2026. Consulte a fonte de cada casa antes de decidir investir.
        </p>
        <p className="mt-4 text-xs text-slate-400">Fontes públicas consultadas em 03/12/2026 · Os dados desta página são um retrato dessa data.</p>
      </header>

      <section aria-label="Comparação das carteiras" className="grid items-start gap-4 lg:grid-cols-3">
        {carteirasRecomendadas.map((carteira) => (
          <article key={carteira.id} className={`overflow-hidden rounded-2xl border border-white/[0.08] border-t-[3px] bg-[#0d141b] shadow-[0_12px_28px_rgba(0,0,0,0.12)] ${cor[carteira.id]}`}>
            <div className="border-b border-white/[0.07] px-5 py-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-400">{carteira.corretora}</p>
                  <h2 className="mt-1 text-xl font-extrabold text-white">{carteira.carteira}</h2>
                </div>
                <span className="shrink-0 rounded-lg bg-white/[0.06] px-2.5 py-1.5 font-mono text-xs text-slate-200">{carteira.acoes.length} {carteira.completa ? 'ações' : 'confirmadas'}</span>
              </div>
              <p className="mt-3 text-sm text-slate-300">{carteira.mes} <span className="text-slate-500">·</span> Publicada em {carteira.publicadaEm}</p>
            </div>

            <div className="divide-y divide-white/[0.055]">
              {carteira.acoes.map((acao) => (
                <div key={acao.ticker} className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-white/[0.025]">
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-bold tabular-nums text-slate-100">{acao.ticker}</p>
                    <p className="truncate text-sm text-slate-400">{acao.nome}{acao.observacao ? ` · ${acao.observacao}` : ''}</p>
                  </div>
                  {acao.peso !== undefined && <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-emerald-300">{acao.peso}%</span>}
                </div>
              ))}
            </div>

            {!carteira.completa && (
              <div className="mx-4 mt-4 flex gap-2 rounded-xl border border-amber-400/20 bg-amber-400/[0.07] p-3 text-sm leading-5 text-amber-100">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <span>A XP mostra a composição integral apenas para clientes. Estes são os papéis confirmados no resumo público; a lista acima é parcial.</span>
              </div>
            )}

            <div className="px-5 py-5">
              <a href={carteira.fonte} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg text-sm font-bold text-emerald-300 underline-offset-4 transition hover:text-emerald-200 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400">
                Ver publicação original <ExternalLink className="h-4 w-4" />
              </a>
            </div>
          </article>
        ))}
      </section>
      <p className="text-xs leading-5 text-slate-400">As carteiras usam critérios diferentes e podem mudar sem aviso. Esta página reúne informações publicadas pelas instituições; não representa recomendação do InvestirGo.</p>
    </div>
  );
}
