// app/page.tsx
import JogoClient from './JogoClient';

// Importe todos os seus casos aqui
import caso01 from '../Casos/caso-01.json';
import caso02 from '../Casos/caso-02.json';
// Se tiver um caso 03 no futuro: import caso03 from '@/data/caso-03.json';

export default function Page() {
  // Criamos uma lista com todos os casos importados
  const listaDeCasos = [caso01, caso02];

  return (
    <main>
      {/* Passamos a lista completa para o JogoClient gerenciar a seleção */}
      <JogoClient casos={listaDeCasos} />
    </main>
  );
}