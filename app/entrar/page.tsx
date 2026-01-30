'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';

export default function EntrarNaSala() {
  const [codigo, setCodigo] = useState('');
  const [nome, setNome] = useState('');
  const [jogadorId, setJogadorId] = useState<string | null>(null);
  const [salaId, setSalaId] = useState<string | null>(null);
  const [meuPapel, setMeuPapel] = useState<{ papel: string, historia: string } | null>(null);
  const [status, setStatus] = useState<'form' | 'esperando' | 'votacao' | 'revelacao'>('form');
  const [mensagem, setMensagem] = useState('');
  
  const [listaSuspeitos, setListaSuspeitos] = useState<string[]>([]);
  const [votoEnviado, setVotoEnviado] = useState(false);

  // --- FUNÇÃO: Buscar todos os jogadores para a lista de votos ---
  const buscarSuspeitos = async () => {
    if (!salaId) return;
    const { data } = await supabase
      .from('jogadores')
      .select('nome')
      .eq('sala_id', salaId);
    
    if (data) {
      setListaSuspeitos(data.map(j => j.nome).filter(n => n !== nome));
    }
  };

  // --- ESCUTA 01: Papel atribuído ---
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

  // --- ESCUTA 02: Status da Sala (Votação ou Revelação) ---
  useEffect(() => {
    if (!salaId) return;

    // --- NOVO: Sincronização Inicial de Status ---
    // Isso garante que se o jogador entrar ou der F5 com a votação já aberta, a tela apareça.
    const sincronizarStatusInicial = async () => {
      const { data } = await supabase
        .from('salas')
        .select('status')
        .eq('id', salaId)
        .single();
      
      if (data) {
        if (data.status === 'votacao') {
          setStatus('votacao');
          buscarSuspeitos();
        } else if (data.status === 'revelacao') {
          setStatus('revelacao');
        }
      }
    };

    sincronizarStatusInicial();

    // Mantém a escuta para mudanças em tempo real
    const canalSala = supabase
      .channel(`status_sala_${salaId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'salas', filter: `id=eq.${salaId}` },
        (payload) => {
          const novoStatus = payload.new.status;
          if (novoStatus === 'votacao') {
            setStatus('votacao');
            buscarSuspeitos();
          } else if (novoStatus === 'revelacao') {
            setStatus('revelacao');
          }
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(canalSala); };
  }, [salaId]);

  // --- FUNÇÃO: Enviar o Voto ---
  const enviarVoto = async (nomeVotado: string) => {
    if (!jogadorId) return;
    const { error } = await supabase
      .from('jogadores')
      .update({ voto: nomeVotado })
      .eq('id', jogadorId);

    if (!error) {
      setVotoEnviado(true);
    }
  };

  const entrar = async () => {
    if (!codigo || !nome) return setMensagem("Preencha tudo.");
    setMensagem("Conectando...");
    
    const { data: sala } = await supabase
        .from('salas')
        .select('*')
        .eq('codigo_sala', codigo.toUpperCase().trim())
        .single();

    if (!sala) return setMensagem("Sala não encontrada.");
    setSalaId(sala.id);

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
                <p className="text-[10px] text-center text-slate-600 uppercase italic">O Inspetor dirá quando for a hora de votar.</p>
              </div>
            )}
          </div>
        )}

        {/* 3. TELA DE VOTAÇÃO */}
        {status === 'votacao' && (
          <div className="space-y-6 animate-in slide-in-from-bottom-4">
            <h2 className="text-xl font-bold text-yellow-500 uppercase text-center border-b border-slate-800 pb-2">Quem é o Culpado?</h2>
            
            {!votoEnviado ? (
              <div className="grid gap-3">
                {listaSuspeitos.map((suspeito, i) => (
                  <button
                    key={i}
                    onClick={() => enviarVoto(suspeito)}
                    className="w-full bg-slate-800 border border-slate-700 hover:border-red-600 p-3 rounded font-bold uppercase text-sm transition-all"
                  >
                    {suspeito}
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-center space-y-4 py-8">
                <div className="text-4xl">🗳️</div>
                <p className="text-green-500 font-bold uppercase tracking-widest">Voto Computado!</p>
                <p className="text-xs text-slate-500 italic">Aguarde o veredito final no monitor...</p>
              </div>
            )}
          </div>
        )}

        {/* 4. TELA DE REVELAÇÃO FINAL */}
        {status === 'revelacao' && (
          <div className="text-center space-y-6 animate-in fade-in duration-700">
            <h1 className="text-4xl font-black text-white uppercase italic tracking-tighter border-b-2 border-red-600 pb-2">Veredito</h1>
            <div className="p-4 rounded bg-white/5 border border-slate-700">
                <h2 className="text-2xl font-bold text-red-500 uppercase">FIM DA LINHA</h2>
                <p className="text-xs text-slate-400 mt-2">O caso foi encerrado pelo Inspetor.</p>
            </div>
            <button onClick={() => window.location.reload()} className="w-full bg-slate-100 text-slate-900 py-3 rounded font-bold uppercase text-sm">Sair</button>
          </div>
        )}

      </div>
    </main>
  );
}