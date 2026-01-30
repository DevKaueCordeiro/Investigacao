'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';

export default function JogoClient({ casoInicial }: { casoInicial: any }) {
  // --- ESTADOS DO SISTEMA ---
  const [etapa, setEtapa] = useState<'dossie' | 'cadastro' | 'revelacao'>('dossie');
  const [jogadores, setJogadores] = useState<string[]>([]);
  const [nomeAtual, setNomeAtual] = useState('');

  // --- ESTADOS DO SUPABASE ---
  const [codigoSala, setCodigoSala] = useState('');
  const [salaId, setSalaId] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  // --- 1. REALTIME: Monitorar entrada de novos agentes ---
  useEffect(() => {
    if (!salaId) return;

    // Busca quem já está na sala (caso o Host dê Refresh)
    const sincronizarJogadores = async () => {
      const { data } = await supabase
        .from('jogadores')
        .select('nome')
        .eq('sala_id', salaId);
      
      if (data) setJogadores(data.map(j => j.nome));
    };

    sincronizarJogadores();

    // "Escuta" o banco de dados em busca de novos INSERTS
    const canal = supabase
      .channel(`sala_host_${salaId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'jogadores', filter: `sala_id=eq.${salaId}` },
        (payload) => {
          const novoNome = payload.new.nome;
          setJogadores((prev) => prev.includes(novoNome) ? prev : [...prev, novoNome]);
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(canal); };
  }, [salaId]);

  // --- 2. FUNÇÃO: Limpeza e Criação de Sala ---
  const prepararNovaPartida = async () => {
    setCarregando(true);

    try {
      // LIMPEZA: Apaga salas finalizadas ou criadas há mais de 24h
      const dataLimite = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      await supabase
        .from('salas')
        .delete()
        .or(`status.eq.revelacao,created_at.lt.${dataLimite}`);

      // GERAÇÃO: Cria o novo código de acesso
      const novoCodigo = "SALA-" + Math.floor(1000 + Math.random() * 9000);

      const { data, error } = await supabase
        .from('salas')
        .insert([{ codigo_sala: novoCodigo, status: 'aberta' }])
        .select()
        .single();

      if (error) throw error;

      setSalaId(data.id);
      setCodigoSala(novoCodigo);
      setEtapa('cadastro');
    } catch (err) {
      console.error("Erro ao preparar sala:", err);
      alert("Falha na conexão com o banco de dados.");
    } finally {
      setCarregando(false);
    }
  };

  // --- 3. FUNÇÃO: Adicionar Agente pelo PC ---
  const adicionarAgenteManual = async () => {
    if (nomeAtual.trim() && salaId) {
       await supabase.from('jogadores').insert([{ sala_id: salaId, nome: nomeAtual.trim() }]);
       setNomeAtual('');
    }
  };

  // --- 4. FUNÇÃO: Sorteio e Distribuição de Papéis ---
  const distribuirPapeis = async () => {
    if (!salaId) return;
    setCarregando(true);

    try {
      // Busca a lista oficial de IDs no banco
      const { data: listaNoBanco } = await supabase
        .from('jogadores')
        .select('id')
        .eq('sala_id', salaId);

      if (!listaNoBanco || listaNoBanco.length < 4) {
        alert("O jogo exige no mínimo 4 agentes conectados.");
        setCarregando(false);
        return;
      }

      const totalJogadores = listaNoBanco.length;

      // Monta o baralho (Obrigatórios + Testemunhas do JSON)
      let baralho = [...(casoInicial.papeis_obrigatorios || [])];
      const listaAdicionais = casoInicial.papeis_adicionais || [];
      
      const faltam = totalJogadores - baralho.length;
      for (let i = 0; i < faltam; i++) {
        // Usa modulo para repetir testemunhas se o JSON for curto
        const papelExtra = listaAdicionais[i % listaAdicionais.length] || {
          titulo: "Testemunha Ocular",
          historia: "Você não viu nada de suspeito, mas sente que o clima está pesado."
        };
        baralho.push(papelExtra);
      }

      // Embaralhamento (Fisher-Yates simplificado)
      baralho = baralho.sort(() => Math.random() - 0.5);

      // Envia os papéis para o banco (celulares vão atualizar)
      for (let i = 0; i < totalJogadores; i++) {
        await supabase
          .from('jogadores')
          .update({
            papel: baralho[i].titulo,
            historia_secreta: baralho[i].historia
          })
          .eq('id', listaNoBanco[i].id);
      }

      alert("Papéis distribuídos com sucesso!");
    } catch (err) {
      console.error("Erro na distribuição:", err);
    } finally {
      setCarregando(false);
    }
  };

  // --- 5. FUNÇÃO: Encerrar e Revelar ---
  const encerrarCaso = async () => {
    if (!salaId) return;
    setCarregando(true);
    
    await supabase.from('salas').update({ status: 'revelacao' }).eq('id', salaId);
    setEtapa('revelacao');
    setCarregando(false);
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-8 font-mono">
      <div className="max-w-2xl mx-auto border border-slate-800 p-6 bg-slate-900 shadow-2xl">
        
        {/* TELA 1: DOSSIÊ PÚBLICO */}
        {etapa === 'dossie' && (
          <div className="space-y-6 animate-in fade-in duration-500">
            <h1 className="text-3xl font-bold text-red-600 mb-4 uppercase tracking-tighter">
              📁 CASO: {casoInicial.metadata?.titulo}
            </h1>
            <p className="text-slate-300 leading-relaxed border-l-2 border-slate-700 pl-4">
              {casoInicial.historia_publica || "Aguardando informações do crime..."}
            </p>
            <button 
              onClick={prepararNovaPartida}
              disabled={carregando}
              className="w-full bg-red-700 hover:bg-red-600 disabled:bg-slate-700 text-white font-bold py-3 px-6 rounded transition-all uppercase shadow-lg shadow-red-900/20"
            >
              {carregando ? "Limpando registros..." : "Iniciar Investigação Online"}
            </button>
          </div>
        )}

        {/* TELA 2: LOBBY E CONTROLES */}
        {etapa === 'cadastro' && (
          <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-500">
            <div className="flex justify-between items-center border-b border-slate-800 pb-4">
               <h1 className="text-2xl font-bold text-red-500 uppercase">Sala de Agentes</h1>
               <div className="text-right">
                  <p className="text-[10px] text-slate-500 uppercase tracking-widest">Código da Sala</p>
                  <p className="text-xl font-black text-white tracking-widest bg-slate-800 px-2 rounded">{codigoSala}</p>
               </div>
            </div>

            <div className="flex gap-2">
              <input 
                type="text" 
                value={nomeAtual}
                onChange={(e) => setNomeAtual(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && adicionarAgenteManual()}
                placeholder="Adicionar agente manualmente..."
                className="flex-1 bg-slate-800 border border-slate-700 p-2 rounded text-white focus:outline-none focus:border-red-500 placeholder:text-slate-600"
              />
              <button onClick={adicionarAgenteManual} className="bg-blue-600 px-4 py-2 rounded font-bold hover:bg-blue-500 transition-colors">+</button>
            </div>

            <div className="bg-slate-950 p-4 rounded border border-slate-800">
              <p className="text-xs text-slate-500 mb-3 uppercase tracking-widest border-b border-slate-900 pb-1">Agentes Conectados:</p>
              <ul className="space-y-2 max-h-48 overflow-y-auto">
                {jogadores.map((j, i) => (
                  <li key={i} className="bg-slate-800/50 p-2 rounded border border-slate-800 flex justify-between animate-in fade-in slide-in-from-left-2">
                    <span className="text-sm">{j}</span>
                    <span className="text-[10px] text-green-500 uppercase font-bold self-center">Online</span>
                  </li>
                ))}
                {jogadores.length === 0 && <p className="text-slate-700 italic text-sm text-center py-2">Peça aos jogadores para usarem o código acima...</p>}
              </ul>
            </div>

            <div className="flex flex-col gap-3 pt-4">
                <div className="flex gap-2">
                    <button onClick={() => setEtapa('dossie')} className="px-4 text-slate-400 hover:text-white underline text-sm transition-colors">Voltar</button>
                    {jogadores.length >= 4 && (
                      <button 
                        onClick={distribuirPapeis}
                        disabled={carregando}
                        className="flex-1 bg-green-700 hover:bg-green-600 disabled:bg-slate-700 text-white font-bold py-3 rounded uppercase transition-all"
                      >
                        {carregando ? "Sorteando..." : "Distribuir Papéis"}
                      </button>
                    )}
                </div>
                {jogadores.length >= 4 && (
                  <button onClick={encerrarCaso} className="w-full bg-slate-100 hover:bg-white text-slate-950 font-black py-2 rounded uppercase text-xs tracking-widest transition-all">
                    🏁 Encerrar e Revelar Culpado
                  </button>
                )}
            </div>
          </div>
        )}

        {/* TELA 3: REVELAÇÃO FINAL */}
        {etapa === 'revelacao' && (
          <div className="text-center space-y-6 animate-in zoom-in duration-500">
            <h1 className="text-4xl font-black text-white uppercase italic tracking-tighter border-b-2 border-red-600 pb-2">Investigação Concluída</h1>
            <div className="bg-red-600 p-8 rounded-lg shadow-2xl shadow-red-900/40 border-2 border-red-400">
              <p className="text-xs uppercase font-bold text-red-100 mb-2 tracking-widest">O Culpado Identificado é:</p>
              <h2 className="text-4xl font-black text-white uppercase drop-shadow-md">
                {casoInicial.papeis_obrigatorios.find((p: any) => p.tipo === 'assassino')?.titulo}
              </h2>
            </div>
            <button 
                onClick={() => window.location.reload()} 
                className="bg-slate-700 hover:bg-slate-600 text-white px-10 py-3 rounded-full font-bold uppercase text-xs tracking-widest transition-all"
            >
                Jogar Novo Caso
            </button>
          </div>
        )}
      </div>
    </main>
  );
}