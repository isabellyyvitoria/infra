import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  analisarLinha, analisarLogs, resumir, mensagensRepetidas, agruparPorTempo, encontrarPico,
  gerarInsights, filtrarRegistros, mascararTexto, gerarCsv, gerarRelatorio, EXEMPLO_LOG,
  extensaoArquivo, formatarTamanho, validarArquivoLog, descreverFormatoArquivo
} = require('../script.js');

let total = 0;
function verificar(nome, fn) {
  fn();
  total += 1;
  console.log(`ok ${total} - ${nome}`);
}

verificar('lê data, nível, serviço e mensagem', () => {
  const r = analisarLinha('2026-12-29 08:05:37 ERROR [api] Falha ao conectar no banco de dados', 0);
  assert.equal(r.nivel, 'ERROR');
  assert.equal(r.servico, 'api');
  assert.equal(r.categoria, 'Banco de dados');
  assert.equal(r.data.getHours(), 8);
});

verificar('reconhece nível em português e data brasileira', () => {
  const r = analisarLinha('29/12/2026 09:10:00 AVISO [auth] Tentativa de login recusada', 0);
  assert.equal(r.nivel, 'WARN');
  assert.equal(r.categoria, 'Autenticação e acesso');
  assert.equal(r.data.getDate(), 29);
});

verificar('lê registro JSON estruturado', () => {
  const r = analisarLinha('{"timestamp":"2026-12-29T08:12:00","level":"ERROR","service":"backup","message":"Permission denied ao gravar"}', 0);
  assert.equal(r.nivel, 'ERROR');
  assert.equal(r.servico, 'backup');
  assert.equal(r.categoria, 'Permissão');
});

verificar('extrai HTTP 5xx e IP de log de acesso', () => {
  const r = analisarLinha('2026-12-29 08:07:22 ERROR [web] "POST /pedidos HTTP/1.1" 503 10.0.0.18', 0);
  assert.equal(r.http, 503);
  assert.equal(r.ip, '10.0.0.18');
  assert.equal(r.categoria, 'HTTP do servidor (5xx)');
});

verificar('classifica disco, timeout e rede', () => {
  assert.equal(analisarLinha('CRITICAL [worker] No space left on device', 0).categoria, 'Disco e armazenamento');
  assert.equal(analisarLinha('WARN [api] Timeout ao chamar pagamento', 0).categoria, 'Tempo limite');
  assert.equal(analisarLinha('ERROR [rede] DNS não resolveu o host', 0).categoria, 'Rede e conectividade');
});

verificar('linha sem nível não vira erro inventado', () => {
  const r = analisarLinha('registro solto sem padrao conhecido', 0);
  assert.equal(r.nivel, 'UNKNOWN');
  assert.equal(r.data, null);
});

verificar('ignora linhas vazias e respeita limite', () => {
  const resultado = analisarLogs('INFO um\n\nERROR dois\nWARN tres', 2);
  assert.equal(resultado.totalLinhas, 3);
  assert.equal(resultado.registros.length, 2);
  assert.equal(resultado.truncado, true);
});

verificar('resume níveis, problemas, período e serviços', () => {
  const { registros } = analisarLogs(EXEMPLO_LOG);
  const resumo = resumir(registros);
  assert.equal(resumo.total, 36);
  assert.equal(resumo.porNivel.CRITICAL, 1);
  assert.equal(resumo.porNivel.ERROR, 9);
  assert.equal(resumo.porNivel.WARN, 9);
  assert.equal(resumo.problemas, 19);
  assert.ok(resumo.primeiraData < resumo.ultimaData);
  assert.ok(resumo.servicosUnicos >= 5);
});

verificar('agrupa mensagens repetidas mascarando variáveis', () => {
  const { registros } = analisarLogs([
    'ERROR [auth] Login recusado para a@exemplo.com em 192.168.0.10',
    'ERROR [auth] Login recusado para b@exemplo.com em 192.168.0.11',
    'INFO [api] Serviço iniciado'
  ].join('\n'));
  const repetidas = mensagensRepetidas(registros);
  assert.equal(repetidas[0].total, 2);
  assert.match(repetidas[0].mensagem, /<e-mail>/);
  assert.match(repetidas[0].mensagem, /<ip>/);
});

verificar('agrupa volume por tempo com problemas separados', () => {
  const { registros } = analisarLogs(EXEMPLO_LOG);
  const pontos = agruparPorTempo(registros);
  assert.ok(pontos.length > 1);
  assert.equal(pontos.reduce((soma, p) => soma + p.total, 0), 36);
  assert.equal(pontos.reduce((soma, p) => soma + p.problemas, 0), 19);
});

verificar('gera leitura rápida sem afirmar causa raiz', () => {
  const { registros } = analisarLogs(EXEMPLO_LOG);
  const insights = gerarInsights(registros, resumir(registros)).join(' ');
  assert.match(insights, /categoria mais frequente/i);
  assert.match(insights, /Próxima verificação sugerida/);
  assert.doesNotMatch(insights, /causa raiz foi/i);
});

verificar('filtra por nível, categoria, busca e problemas', () => {
  const { registros } = analisarLogs(EXEMPLO_LOG);
  assert.equal(filtrarRegistros(registros, { nivel: 'ERROR' }).length, 9);
  assert.equal(filtrarRegistros(registros, { categoria: 'Autenticação e acesso' }).length, 4);
  assert.equal(filtrarRegistros(registros, { busca: 'banco de dados' }).length, 4);
  assert.equal(filtrarRegistros(registros, { soProblemas: true }).length, 19);
});

verificar('ordena por gravidade e por data', () => {
  const { registros } = analisarLogs(EXEMPLO_LOG);
  assert.equal(filtrarRegistros(registros, { ordenacao: 'gravidade' })[0].nivel, 'CRITICAL');
  assert.equal(filtrarRegistros(registros, { ordenacao: 'recentes' })[0].servico, 'sistema');
});

verificar('mascara IP e e-mail', () => {
  assert.equal(
    mascararTexto('falha para pessoa@exemplo.com vinda de 10.0.0.18'),
    'falha para <e-mail mascarado> vinda de <ip mascarado>'
  );
});

verificar('exporta CSV com cabeçalho e máscara', () => {
  const { registros } = analisarLogs('ERROR [web] "GET / HTTP/1.1" 500 10.0.0.18 pessoa@exemplo.com');
  const csv = gerarCsv(registros, true);
  assert.match(csv, /^linha;data_hora;nivel/);
  assert.match(csv, /<ip mascarado>/);
  assert.doesNotMatch(csv, /pessoa@exemplo\.com/);
});

verificar('exporta relatório Markdown completo e mascarado', () => {
  const { registros } = analisarLogs(EXEMPLO_LOG);
  const relatorio = gerarRelatorio(registros, registros, true);
  assert.match(relatorio, /# Relatório de análise de logs/);
  assert.match(relatorio, /## Categorias/);
  assert.match(relatorio, /## Mensagens mais repetidas/);
  assert.doesNotMatch(relatorio, /pessoa@exemplo\.com/);
  assert.doesNotMatch(relatorio, /192\.168\.0\.25/);
});

verificar('relatório respeita filtro recebido', () => {
  const { registros } = analisarLogs(EXEMPLO_LOG);
  const erros = filtrarRegistros(registros, { nivel: 'ERROR' });
  const relatorio = gerarRelatorio(erros, registros, true);
  assert.match(relatorio, /Registros no relatório: 9 de 36/);
});

verificar('identifica o pico de volume e seus problemas', () => {
  const { registros } = analisarLogs(EXEMPLO_LOG);
  const pico = encontrarPico(agruparPorTempo(registros, 18));
  assert.equal(pico.total, 8);
  assert.equal(pico.problemas, 8);
  assert.equal(encontrarPico([]), null);
});

verificar('valida arquivo de log de forma simples', () => {
  assert.equal(validarArquivoLog({ name: 'servidor.LOG', size: 2048, type: '' }).ok, true);
  assert.equal(validarArquivoLog({ name: 'registros.json', size: 2048, type: 'application/json' }).ok, true);
  assert.equal(validarArquivoLog({ name: 'foto.png', size: 2048, type: 'image/png' }).ok, false);
  assert.equal(validarArquivoLog({ name: 'vazio.log', size: 0, type: 'text/plain' }).ok, false);
  assert.match(validarArquivoLog({ name: 'grande.log', size: 6 * 1024 * 1024, type: 'text/plain' }).mensagem, /passa do limite de 5 MB/);
});

verificar('descreve formato e tamanho sem complicar', () => {
  assert.equal(extensaoArquivo('Aplicacao.JSON'), 'json');
  assert.equal(descreverFormatoArquivo('aplicacao.json'), 'JSON · registros organizados em campos');
  assert.equal(descreverFormatoArquivo('servidor.log'), 'LOG · arquivo de registro');
  assert.equal(formatarTamanho(512), '512 B');
  assert.equal(formatarTamanho(1536), '1,5 KB');
  assert.equal(formatarTamanho(2 * 1024 * 1024), '2,0 MB');
});

verificar('filtra pelo período relativo ao registro mais recente', () => {
  const { registros } = analisarLogs(EXEMPLO_LOG);
  const ultimos30 = filtrarRegistros(registros, { periodoMinutos: 30 });
  assert.ok(ultimos30.length > 0 && ultimos30.length < registros.length);
  const maisRecente = Math.max(...registros.map((r) => r.data.getTime()));
  assert.ok(ultimos30.every((r) => r.data.getTime() >= maisRecente - 30 * 60000));
  assert.equal(filtrarRegistros(registros, {}).length, registros.length);
});

console.log(`\n${total} verificações aprovadas, sem falhas.`);
