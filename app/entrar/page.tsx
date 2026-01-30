'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';

export default function EntrarNaSala() {
  const [codigo, setCodigo] = useState('');
  const [nome, setNome] = useState('');
  const [jogadorId, setJogadorId] = useState<string | null>(null);
  const [salaId, setSalaId] = useState<string | null>(null); // Guardamos o ID da sala para ouvir o fim do jogo
  const [meuPapel, setMeuPapel] = useState<{ papel: string, historia: string } | null>(null);
  const [status, setStatus] = useState<'form' | 'esperando' | 'revelacao'>('form');
  const [mensagem, setMensagem] = useState('');

  // --- ESCUTA 01: Verifica se o papel foi atribuído (Realtime Jogador) ---
  useEffect(() => {
    if (!jogadorId) return;

    const canalJogador = supabase
      .channel(`jogador_${jogadorId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'jogadores', filter: `id=eq.${jogadorId}` },
        (payload) => {
          if (payload.new.papel) {
            setMeuPapel({ 
              papel: payload.new.papel, 
              historia: payload.new.historia_secreta 
            });
          }
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(canalJogador); };
  }, [jogadorId]);

  // --- ESCUTA 02: Verifica se o Inspetor encerrou o jogo (Realtime Sala) ---
  useEffect(() => {
    if (!salaId) return;

    const canalSala = supabase
      .channel(`status_sala_${salaId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'salas', filter: `id=eq.${salaId}` },
        (payload) => {
          if (payload.new.status === 'revelacao') {
            setStatus('revelacao');
          }
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(canalSala); };
  }, [salaId]);

  const entrar = async () => {
    if (!codigo || !nome) return setMensagem("Preencha tudo.");
    setMensagem("Conectando...");
    
    // 1. Busca a sala
    const { data: sala } = await supabase
        .from('salas')
        .select('*')
        .eq('codigo_sala', codigo.toUpperCase().trim())
        .single();

    if (!sala) return setMensagem("Sala não encontrada.");
    setSalaId(sala.id); // Salva o ID da sala para a Escuta 02

    // 2. Entra na sala
    const { data: novoJogador, error } = await supabase
      .from('jogadores')
      .insert([{ sala_id: sala.id, nome: nome.trim() }])
      .select().single();

    if (!error && novoJogador) {
      setJogadorId(novoJogador.id);
      setStatus('esperando');
      setMensagem("");
    } else {
      setMensagem("Erro ao entrar. Tente outro nome.");
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-6 font-mono flex items-center justify-center">
      <div className="w-full max-w-sm border border-slate-800 p-6 bg-slate-900 shadow-2xl rounded-lg">
        
        {/* 1. FORMULÁRIO DE ENTRADA */}
        {status === 'form' && (
          <div className="space-y-4">
            <h1 className="text-xl font-bold text-red-500 uppercase text-center italic border-b border-slate-800 pb-2">Identifique-se, Agente</h1>
            <input type="text" placeholder="CÓDIGO DA SALA" value={codigo} onChange={(e) => setCodigo(e.target.value)} className="w-full bg-slate-800 p-3 rounded text-center font-bold outline-none focus:border-red-500 border border-transparent" />
            <input type="text" placeholder="SEU NOME" value={nome} onChange={(e) => setNome(e.target.value)} className="w-full bg-slate-800 p-3 rounded text-center font-bold outline-none focus:border-red-500 border border-transparent" />
            <button onClick={entrar} className="w-full bg-red-700 hover:bg-red-600 text-white font-bold py-3 rounded uppercase transition-colors">Entrar na Investigação</button>
            {mensagem && <p className="text-center text-xs text-yellow-500">{mensagem}</p>}
          </div>
        )}

        {/* 2. TELA DE ESPERA OU FICHA SECRETA */}
        {status === 'esperando' && (
          <div className="space-y-6">
            {!meuPapel ? (
              <div className="text-center space-y-4">
                <h2 className="text-2xl font-black text-green-500 uppercase">Conectado!</h2>
                <p className="text-slate-400 text-sm italic">Aguardando o Inspetor liberar o dossiê...</p>
                <div className="w-8 h-8 border-4 border-green-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
              </div>
            ) : (
              <div className="space-y-4 animate-in zoom-in duration-500">
                <h2 className="text-center text-xs text-slate-500 uppercase">Sua Identidade Secreta:</h2>
                <div className="bg-red-900/20 border-2 border-red-600 p-4 rounded text-center">
                   <h3 className="text-3xl font-black text-red-500 uppercase tracking-tighter">{meuPapel.papel}</h3>
                </div>
                <div className="bg-slate-950 p-4 rounded border border-slate-800">
                   <p className="text-sm text-slate-300 leading-relaxed italic">"{meuPapel.historia}"</p>
                </div>
                <p className="text-[10px] text-center text-slate-600 uppercase">Mantenha seu dispositivo oculto.</p>
              </div>
            )}
          </div>
        )}

        {/* 3. TELA DE REVELAÇÃO FINAL (FIM DE JOGO) */}
        {status === 'revelacao' && (
          <div className="text-center space-y-6 animate-in fade-in duration-700">
            <h1 className="text-4xl font-black text-white uppercase italic tracking-tighter border-b-2 border-red-600 pb-2">Veredito</h1>
            <div className="p-4 rounded bg-white/5 border border-slate-700">
                {meuPapel?.papel === "Sócio Majoritário" ? (
                    <div className="space-y-2">
                        <h2 className="text-2xl font-bold text-red-500 uppercase">VOCÊ FOI PEGO!</h2>
                        <p className="text-xs text-slate-400">O commit fatal foi rastreado até você.</p>
                    </div>
                ) : (
                    <div className="space-y-2">
                        <h2 className="text-2xl font-bold text-green-500 uppercase">MISSÃO CUMPRIDA!</h2>
                        <p className="text-xs text-slate-400">O assassino foi identificado e o caso encerrado.</p>
                    </div>
                )}
            </div>
            <button onClick={() => window.location.reload()} className="w-full bg-slate-100 text-slate-900 py-3 rounded font-bold uppercase text-sm">Sair</button>
          </div>
        )}

      </div>
    </main>
  );
}