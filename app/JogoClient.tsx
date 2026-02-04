'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';

export default function JogoClient({ casos }: { casos: any[] }) {
  // --- ESTADOS DO SISTEMA ---
  const [etapa, setEtapa] = useState<'selecao' | 'dossie' | 'cadastro' | 'votacao' | 'revelacao'>('selecao');
  const [casoAtual, setCasoAtual] = useState<any>(null);
  const [jogadores, setJogadores] = useState<string[]>([]);
  const [nomeAtual, setNomeAtual] = useState('');

  // --- ESTADOS DO SUPABASE ---
  const [codigoSala, setCodigoSala] = useState('');
  const [salaId, setSalaId] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [apuracaoVotos, setApuracaoVotos] = useState<{ [key: string]: number }>({});

  // --- 1. FUNÇÃO: Selecionar o Caso ---
  const escolherCaso = (caso: any) => {
    setCasoAtual(caso);
    setEtapa('dossie');
  };

  // --- 2. REALTIME: Monitorar Agentes e Votos ---
  useEffect(() => {
    if (!salaId) return;

    const sincronizarDados = async () => {
      const { data } = await supabase
        .from('jogadores')
        .select('nome, voto')
        .eq('sala_id', salaId);
      
      if (data) {
        setJogadores(data.map(j => j.nome));
        
        const contagem: { [key: string]: number } = {};
        data.forEach(j => {
          if (j.voto) contagem[j.voto] = (contagem[j.voto] || 0) + 1;
        });
        setApuracaoVotos(contagem);
      }
    };

    sincronizarDados();

    const canal = supabase
      .channel(`sala_host_${salaId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'jogadores', filter: `sala_id=eq.${salaId}` },
        () => {
          sincronizarDados(); 
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(canal); };
  }, [salaId]);

  // --- 3. FUNÇÕES DE CONTROLE ---
  const prepararNovaPartida = async () => {
    setCarregando(true);
    try {
      const dataLimite = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      await supabase.from('salas').delete().or(`status.eq.revelacao,created_at.lt.${dataLimite}`);

      const novoCodigo = "SALA-" + Math.floor(1000 + Math.random() * 9000);
      const { data, error } = await supabase.from('salas').insert([{ codigo_sala: novoCodigo, status: 'aberta' }]).select().single();

      if (error) throw error;
      setSalaId(data.id);
      setCodigoSala(novoCodigo);
      setEtapa('cadastro');
    } catch (err) {
      alert("Erro ao criar sala.");
    } finally {
      setCarregando(false);
    }
  };

  // --- NOVA LÓGICA DE DISTRIBUIÇÃO ---
  const distribuirPapeis = async () => {
    if (!salaId || !casoAtual) return;
    setCarregando(true);
    try {
      const { data: listaNoBanco } = await supabase.from('jogadores').select('id').eq('sala_id', salaId);
      
      if (!listaNoBanco || listaNoBanco.length < 4) {
        alert("Mínimo 4 jogadores.");
        setCarregando(false);
        return;
      }

      const totalJogadores = listaNoBanco.length;
      let baralho = [];

      // 1. Se tiver até o número de obrigatórios (6), pega apenas os X primeiros obrigatórios
      if (totalJogadores <= casoAtual.papeis_obrigatorios.length) {
        baralho = [...casoAtual.papeis_obrigatorios.slice(0, totalJogadores)];
      } 
      // 2. Se tiver mais de 6, pega todos os obrigatórios e completa com os adicionais
      else {
        const extrasNecessarios = totalJogadores - casoAtual.papeis_obrigatorios.length;
        const extras = casoAtual.papeis_adicionais.slice(0, extrasNecessarios);
        baralho = [...casoAtual.papeis_obrigatorios, ...extras];
      }

      // 3. Embaralha para ninguém saber quem é quem
      baralho = baralho.sort(() => Math.random() - 0.5);

      // 4. Salva no Supabase
      for (let i = 0; i < totalJogadores; i++) {
        await supabase.from('jogadores').update({ 
          papel: baralho[i].titulo, 
          historia_secreta: baralho[i].historia 
        }).eq('id', listaNoBanco[i].id);
      }

      alert(`Sucesso! ${totalJogadores} papéis distribuídos sem repetições.`);
    } catch (err) {
      alert("Erro ao distribuir papéis.");
    } finally {
      setCarregando(false);
    }
  };

  // --- 4. FLUXO DE FINALIZAÇÃO ---
  const abrirVotacao = async () => {
    if (!salaId) return;
    await supabase.from('salas').update({ status: 'votacao' }).eq('id', salaId);
    setEtapa('votacao');
  };

  const encerrarCaso = async () => {
    if (!salaId) return;
    await supabase.from('salas').update({ status: 'revelacao' }).eq('id', salaId);
    setEtapa('revelacao');
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-8 font-mono">
      <div className="max-w-2xl mx-auto border border-slate-800 p-6 bg-slate-900 shadow-2xl rounded-xl">
        
        {/* TELA 0: SELEÇÃO */}
        {etapa === 'selecao' && (
          <div className="space-y-6 animate-in fade-in">
            <h1 className="text-2xl font-bold text-red-500 uppercase tracking-tighter border-b border-slate-800 pb-2">Selecione o Caso</h1>
            <div className="grid gap-4">
              {casos.map((caso) => (
                <button key={caso.metadata.id} onClick={() => escolherCaso(caso)} className="border border-slate-700 p-4 bg-slate-800/50 hover:border-red-600 transition-all text-left rounded-lg group">
                  <h2 className="text-xl font-black uppercase group-hover:text-red-500">{caso.metadata.titulo}</h2>
                  <p className="text-xs text-slate-400 mt-2 line-clamp-2 italic">{caso.historia_publica}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* TELA 1: DOSSIÊ */}
        {etapa === 'dossie' && casoAtual && (
          <div className="space-y-6 animate-in fade-in">
            <h1 className="text-3xl font-bold text-red-600 uppercase italic underline decoration-wavy">Dossiê: {casoAtual.metadata.titulo}</h1>
            <p className="text-slate-300 leading-relaxed border-l-2 border-slate-700 pl-4 italic">{casoAtual.historia_publica}</p>
            <button onClick={prepararNovaPartida} disabled={carregando} className="w-full bg-red-700 py-3 rounded font-bold uppercase hover:bg-red-600 transition-colors disabled:opacity-50">
              {carregando ? "Iniciando..." : "Abrir Sala de Investigação"}
            </button>
          </div>
        )}

        {/* TELA 2: LOBBY */}
        {etapa === 'cadastro' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center border-b border-slate-800 pb-4">
               <div>
                 <h1 className="text-2xl font-bold text-red-500 uppercase">Aguardando Agentes</h1>
                 <p className="text-[10px] text-slate-500">TOTAL: {jogadores.length} JOGADORES</p>
               </div>
               <div className="bg-slate-800 px-3 py-1 rounded text-xl font-black tracking-widest border border-slate-700">{codigoSala}</div>
            </div>
            
            <div className="bg-black/30 p-4 rounded border border-slate-800 min-h-[100px]">
              <ul className="grid grid-cols-2 gap-2">
                {jogadores.map((j, i) => (
                  <li key={i} className="text-sm bg-slate-800 p-2 rounded border border-slate-700 animate-in zoom-in">👤 {j}</li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col gap-3">
              <button onClick={distribuirPapeis} disabled={carregando} className="bg-green-700 py-3 rounded font-bold uppercase hover:bg-green-600 transition-all disabled:opacity-50">
                {carregando ? "Sorteando..." : "Distribuir Papéis (Celulares)"}
              </button>
              <button onClick={abrirVotacao} className="bg-yellow-600 py-2 rounded font-bold uppercase text-xs text-black hover:bg-yellow-500 transition-all">Ir para Votação Final</button>
            </div>
          </div>
        )}

        {/* TELA 3: APURAÇÃO DE VOTOS */}
        {etapa === 'votacao' && (
          <div className="space-y-6 animate-in zoom-in">
            <h1 className="text-2xl font-bold text-yellow-500 uppercase tracking-widest text-center border-b border-slate-800 pb-2">Votação em Curso</h1>
            <div className="grid gap-3">
              {jogadores.map((j) => (
                <div key={j} className="bg-slate-800 p-4 rounded flex justify-between items-center border-l-4 border-yellow-600">
                  <span className="font-bold uppercase">{j}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500 uppercase">Votos:</span>
                    <span className="text-3xl font-black text-yellow-500">{apuracaoVotos[j] || 0}</span>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-center text-[10px] text-slate-500 uppercase animate-pulse">Aguardando todos os agentes votarem pelo dispositivo móvel...</p>
            <button onClick={encerrarCaso} className="w-full bg-red-700 py-4 rounded font-black uppercase text-xl border-4 border-red-900 shadow-2xl hover:bg-red-600 transition-all">Revelar Assassino</button>
          </div>
        )}

        {/* TELA 4: REVELAÇÃO */}
        {etapa === 'revelacao' && casoAtual && (
          <div className="text-center space-y-8 animate-in zoom-in">
            <h1 className="text-4xl font-black text-white uppercase italic tracking-tighter">Caso Encerrado</h1>
            <div className="bg-red-600 p-10 rounded-lg shadow-2xl border-4 border-white">
              <p className="text-xs uppercase font-bold text-red-100 mb-2">O Culpado é:</p>
              <h2 className="text-5xl font-black text-white uppercase underline">
                {casoAtual.papeis_obrigatorios.find((p: any) => p.tipo === 'assassino')?.titulo}
              </h2>
            </div>
            <button onClick={() => window.location.reload()} className="bg-slate-700 px-10 py-3 rounded-full font-bold uppercase text-xs tracking-widest hover:bg-slate-600 transition-all">Novo Jogo</button>
          </div>
        )}
      </div>
    </main>
  );
}