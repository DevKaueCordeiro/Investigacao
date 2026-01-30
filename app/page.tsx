// app/page.tsx
import fs from 'fs';
import path from 'path';
import JogoClient from './JogoClient';

export default function Page() {
  // 1. Lógica de servidor para ler o seu JSON
  const caminho = path.join(process.cwd(), 'Casos', 'caso-01.json');
  const conteudo = fs.readFileSync(caminho, 'utf8');
  const dadosDoCaso = JSON.parse(conteudo);

  // 2. Passamos os dados para o componente que tem os botões
  return <JogoClient casoInicial={dadosDoCaso} />;
}