'use strict';

/* Núcleo de leitura e classificação. Fica separado da interface para poder
   ser testado sem navegador e para a regra de negócio ser fácil de revisar. */

const NIVEIS = {
  CRITICAL: { rotulo: 'Crítico', peso: 5 },
  ERROR: { rotulo: 'Erro', peso: 4 },
  WARN: { rotulo: 'Aviso', peso: 3 },
  INFO: { rotulo: 'Informação', peso: 2 },
  DEBUG: { rotulo: 'Depuração', peso: 1 },
  TRACE: { rotulo: 'Rastreio', peso: 0 },
  UNKNOWN: { rotulo: 'Sem nível', peso: -1 }
};

const CATEGORIAS = [
  { nome: 'Autenticação e acesso', padrao: /\b(auth|login|logout|senha|password|credencial|token|unauthorized|forbidden|acesso negado|permiss[aã]o negada|401|403)\b/i, acao: 'Conferir tentativas repetidas, contas afetadas e se houve mudança recente de senha, token ou permissão.' },
  { nome: 'Banco de dados', padrao: /\b(banco de dados|database|postgres|mysql|mariadb|mongodb|redis|sql|query|deadlock|conex[aã]o com o banco)\b/i, acao: 'Verificar disponibilidade do banco, limite de conexões, consultas lentas e alterações recentes de estrutura.' },
  { nome: 'Rede e conectividade', padrao: /\b(rede|network|dns|conex[aã]o recusada|connection refused|host unreachable|sem rota|socket|tls|ssl|certificado|econnrefused|enotfound)\b/i, acao: 'Testar resolução de nome, rota, porta, firewall e validade de certificado a partir da origem do erro.' },
  { nome: 'Tempo limite', padrao: /\b(timeout|timed out|tempo limite|tempo esgotado|deadline exceeded)\b/i, acao: 'Comparar o tempo limite configurado com a latência do serviço chamado e procurar lentidão no destino.' },
  { nome: 'Disco e armazenamento', padrao: /\b(disco|disk|storage|armazenamento|no space|sem espa[cç]o|filesystem|sistema de arquivos|quota)\b/i, acao: 'Conferir espaço livre, crescimento de logs, permissões da pasta e limites de cota.' },
  { nome: 'Permissão', padrao: /\b(permiss[aã]o|permission denied|acesso negado|not allowed|operation not permitted|eacces|eperm)\b/i, acao: 'Revisar usuário do processo, dono dos arquivos e permissões do caminho citado.' },
  { nome: 'HTTP do cliente (4xx)', padrao: /\bHTTP\/[0-9.]+\s+4\d\d\b|\bstatus[:= ]+4\d\d\b|"(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) [^"]+" 4\d\d\b/i, acao: 'Separar rotas e origens dos 4xx para distinguir erro de uso, rota removida e tentativa indevida.' },
  { nome: 'HTTP do servidor (5xx)', padrao: /\bHTTP\/[0-9.]+\s+5\d\d\b|\bstatus[:= ]+5\d\d\b|"(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) [^"]+" 5\d\d\b/i, acao: 'Correlacionar os 5xx com o serviço e o horário, depois verificar dependências e registros da aplicação.' },
  { nome: 'Aplicação', padrao: /\b(exception|exce[cç][aã]o|stack trace|traceback|nullpointer|undefined|falha interna|erro interno|crash|panic|fatal)\b/i, acao: 'Localizar a primeira ocorrência completa, a versão em uso e a mudança imediatamente anterior ao início.' },
  { nome: 'Sistema operacional', padrao: /\b(kernel|systemd|servi[cç]o|service|processo|process|mem[oó]ria|memory|oom|cpu|reiniciou|restart)\b/i, acao: 'Conferir estado do serviço, consumo de memória e CPU e eventos do sistema no mesmo período.' }
];


const EXTENSOES_LOG = ['log', 'txt', 'json', 'ndjson'];
const LIMITE_ARQUIVO_BYTES = 5 * 1024 * 1024;

function extensaoArquivo(nome) {
  const partes = String(nome || '').trim().toLowerCase().split('.');
  return partes.length > 1 ? partes.pop() : '';
}

function formatarTamanho(bytes) {
  const valor = Number(bytes) || 0;
  if (valor < 1024) return `${valor} B`;
  if (valor < 1024 * 1024) return `${(valor / 1024).toFixed(valor < 10 * 1024 ? 1 : 0).replace('.', ',')} KB`;
  return `${(valor / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

function validarArquivoLog(arquivo) {
  if (!arquivo || !arquivo.name) return { ok: false, mensagem: 'Nenhum arquivo foi selecionado.' };
  if (!arquivo.size) return { ok: false, mensagem: 'Esse arquivo está vazio. Escolha outro arquivo ou cole o texto do log.' };
  if (arquivo.size > LIMITE_ARQUIVO_BYTES) {
    return { ok: false, mensagem: `Esse arquivo tem ${formatarTamanho(arquivo.size)} e passa do limite de 5 MB. Divida o log ou cole apenas o trecho do período investigado.` };
  }
  const extensao = extensaoArquivo(arquivo.name);
  const tipoTexto = !arquivo.type || arquivo.type.startsWith('text/') || ['application/json', 'application/x-ndjson'].includes(arquivo.type);
  if (!EXTENSOES_LOG.includes(extensao) && !tipoTexto) {
    return { ok: false, mensagem: 'Esse tipo de arquivo não serve para esta análise. Escolha um arquivo .log, .txt ou .json, ou cole o texto do log.' };
  }
  return { ok: true, extensao: extensao || 'texto', mensagem: '' };
}

function descreverFormatoArquivo(nome) {
  const extensao = extensaoArquivo(nome);
  if (extensao === 'json' || extensao === 'ndjson') return 'JSON · registros organizados em campos';
  if (extensao === 'txt') return 'TXT · texto comum';
  if (extensao === 'log') return 'LOG · arquivo de registro';
  return 'Texto do log';
}

function normalizarNivel(valor) {
  if (!valor) return 'UNKNOWN';
  const texto = String(valor).trim().toUpperCase();
  if (['CRITICAL', 'CRIT', 'FATAL', 'EMERGENCY', 'ALERT', 'CRÍTICO', 'CRITICO'].includes(texto)) return 'CRITICAL';
  if (['ERROR', 'ERR', 'ERRO', 'SEVERE'].includes(texto)) return 'ERROR';
  if (['WARN', 'WARNING', 'AVISO', 'ALERTA'].includes(texto)) return 'WARN';
  if (['INFO', 'INFORMATION', 'INFORMAÇÃO', 'INFORMACAO', 'NOTICE'].includes(texto)) return 'INFO';
  if (['DEBUG', 'DEPURAÇÃO', 'DEPURACAO'].includes(texto)) return 'DEBUG';
  if (['TRACE', 'RASTREIO'].includes(texto)) return 'TRACE';
  return 'UNKNOWN';
}

function detectarNivel(linha) {
  const encontrado = linha.match(/\b(CRITICAL|CRIT|FATAL|EMERGENCY|ALERT|ERROR|ERR|ERRO|SEVERE|WARN|WARNING|AVISO|ALERTA|INFO|INFORMATION|NOTICE|DEBUG|TRACE)\b/i);
  return encontrado ? normalizarNivel(encontrado[1]) : 'UNKNOWN';
}

function analisarData(valor) {
  if (!valor) return null;
  if (typeof valor === 'number') {
    const ms = valor < 100000000000 ? valor * 1000 : valor;
    const dataNumero = new Date(ms);
    return Number.isNaN(dataNumero.getTime()) ? null : dataNumero;
  }
  const texto = String(valor).trim();
  const brasileiro = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (brasileiro) {
    const [, dia, mes, ano, hora = '0', minuto = '0', segundo = '0'] = brasileiro;
    const data = new Date(Number(ano), Number(mes) - 1, Number(dia), Number(hora), Number(minuto), Number(segundo));
    return Number.isNaN(data.getTime()) ? null : data;
  }
  const isoSemFuso = texto.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,3}))?)?$/);
  if (isoSemFuso) {
    const [, ano, mes, dia, hora, minuto, segundo = '0', ms = '0'] = isoSemFuso;
    const data = new Date(Number(ano), Number(mes) - 1, Number(dia), Number(hora), Number(minuto), Number(segundo), Number(ms.padEnd(3, '0')));
    return Number.isNaN(data.getTime()) ? null : data;
  }
  const data = new Date(texto);
  return Number.isNaN(data.getTime()) ? null : data;
}

function extrairData(linha) {
  const padroes = [
    /\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:[.,]\d{1,6})?)?(?:Z|[+-]\d{2}:?\d{2})?\b/,
    /\b\d{2}\/\d{2}\/\d{4}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?\b/,
    /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}\b/,
    /\b\d{4}-\d{2}-\d{2}\b/
  ];
  for (const padrao of padroes) {
    const achado = linha.match(padrao);
    if (achado) {
      let texto = achado[0];
      if (/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/.test(texto)) {
        texto = `${texto} ${new Date().getFullYear()}`;
      }
      const data = analisarData(texto);
      if (data) return data;
    }
  }
  return null;
}

function extrairServico(linha, objeto) {
  if (objeto) {
    const valor = objeto.service || objeto.servico || objeto.app || objeto.application || objeto.logger || objeto.component || objeto.componente;
    if (valor) return String(valor).slice(0, 60);
  }
  const colchetes = [...linha.matchAll(/\[([^\]\n]{1,60})\]/g)]
    .map((item) => item[1].trim())
    .filter((item) => item && !/^\d{4}-\d{2}-\d{2}/.test(item) && normalizarNivel(item) === 'UNKNOWN');
  if (colchetes.length) return colchetes[0];
  const chaveValor = linha.match(/\b(?:service|servico|app|component|componente)=([^\s,;]+)/i);
  return chaveValor ? chaveValor[1].replace(/^"|"$/g, '') : 'Não identificado';
}

function extrairHttp(linha, objeto) {
  const candidatos = [];
  if (objeto) candidatos.push(objeto.status, objeto.statusCode, objeto.httpStatus, objeto.code);
  for (const candidato of candidatos) {
    const numero = Number(candidato);
    if (numero >= 100 && numero <= 599) return numero;
  }
  const achado = linha.match(/\bHTTP\/[0-9.]+\s+([1-5]\d\d)\b/i)
    || linha.match(/"(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+[^"]+"\s+([1-5]\d\d)\b/i)
    || linha.match(/\bstatus(?:Code)?[:= ]+([1-5]\d\d)\b/i);
  return achado ? Number(achado[1]) : null;
}

function extrairIp(linha) {
  const achado = linha.match(/\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/);
  return achado ? achado[0] : null;
}

function classificarCategoria(linha, http) {
  if (http >= 500) return 'HTTP do servidor (5xx)';
  if (http >= 400) {
    const autenticacao = CATEGORIAS[0];
    if ((http === 401 || http === 403) && autenticacao.padrao.test(linha)) return autenticacao.nome;
    return 'HTTP do cliente (4xx)';
  }
  for (const categoria of CATEGORIAS) {
    if (categoria.nome.startsWith('HTTP')) continue;
    if (categoria.padrao.test(linha)) return categoria.nome;
  }
  return 'Outro';
}

function limparMensagem(linha, objeto) {
  if (objeto) {
    const mensagem = objeto.message || objeto.mensagem || objeto.msg || objeto.event || objeto.error || objeto.erro;
    if (mensagem) return String(mensagem).trim();
  }
  return linha
    .replace(/^\s*\[[^\]]+\]\s*/, '')
    .replace(/^\s*\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?\s*/, '')
    .replace(/^\s*\d{2}\/\d{2}\/\d{4}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?\s*/, '')
    .replace(/^\s*(CRITICAL|CRIT|FATAL|ERROR|ERR|ERRO|WARN|WARNING|AVISO|INFO|DEBUG|TRACE)\b[:\s-]*/i, '')
    .trim() || linha.trim();
}

function analisarLinha(linhaOriginal, indice) {
  const linha = String(linhaOriginal).trim();
  let objeto = null;
  if (linha.startsWith('{') && linha.endsWith('}')) {
    try { objeto = JSON.parse(linha); } catch { objeto = null; }
  }
  const nivel = objeto
    ? normalizarNivel(objeto.level || objeto.nivel || objeto.severity || objeto.severidade)
    : detectarNivel(linha);
  const data = objeto
    ? analisarData(objeto.timestamp || objeto.time || objeto.datetime || objeto.data || objeto['@timestamp'])
    : extrairData(linha);
  const http = extrairHttp(linha, objeto);
  return {
    id: indice + 1,
    linhaOriginal,
    mensagem: limparMensagem(linha, objeto),
    nivel,
    data,
    servico: extrairServico(linha, objeto),
    categoria: classificarCategoria(linha, http),
    http,
    ip: extrairIp(linha)
  };
}

function analisarLogs(texto, limite = 50000) {
  const todas = String(texto || '').split(/\r?\n/);
  const naoVazias = todas.filter((linha) => linha.trim());
  const usadas = naoVazias.slice(0, limite);
  return {
    registros: usadas.map((linha, indice) => analisarLinha(linha, indice)),
    totalLinhas: naoVazias.length,
    truncado: naoVazias.length > limite
  };
}

function contarPor(registros, campo) {
  const mapa = new Map();
  for (const registro of registros) {
    const chave = registro[campo] ?? 'Não identificado';
    mapa.set(chave, (mapa.get(chave) || 0) + 1);
  }
  return [...mapa.entries()]
    .map(([nome, total]) => ({ nome: String(nome), total }))
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
}

function resumir(registros) {
  const porNivel = Object.fromEntries(Object.keys(NIVEIS).map((nivel) => [nivel, 0]));
  let primeiraData = null;
  let ultimaData = null;
  const ips = new Set();
  const servicos = new Set();
  for (const registro of registros) {
    porNivel[registro.nivel] = (porNivel[registro.nivel] || 0) + 1;
    if (registro.data) {
      if (!primeiraData || registro.data < primeiraData) primeiraData = registro.data;
      if (!ultimaData || registro.data > ultimaData) ultimaData = registro.data;
    }
    if (registro.ip) ips.add(registro.ip);
    if (registro.servico !== 'Não identificado') servicos.add(registro.servico);
  }
  const problemas = porNivel.CRITICAL + porNivel.ERROR + porNivel.WARN;
  return {
    total: registros.length,
    porNivel,
    problemas,
    taxaProblemas: registros.length ? (problemas / registros.length) * 100 : 0,
    primeiraData,
    ultimaData,
    ipsUnicos: ips.size,
    servicosUnicos: servicos.size,
    categorias: contarPor(registros, 'categoria'),
    servicos: contarPor(registros, 'servico'),
    codigosHttp: contarPor(registros.filter((r) => r.http), 'http')
  };
}

function normalizarMensagem(mensagem) {
  return String(mensagem)
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '<e-mail>')
    .replace(/\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g, '<ip>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi, '<id>')
    .replace(/\b\d+(?:[.,]\d+)?\s*(ms|s|segundos?|minutos?|mb|gb|kb|%)\b/gi, '<valor>')
    .replace(/\b\d{4,}\b/g, '<numero>')
    .replace(/\s+/g, ' ')
    .trim();
}

function mensagensRepetidas(registros, limite = 8) {
  const mapa = new Map();
  for (const registro of registros) {
    const chave = normalizarMensagem(registro.mensagem);
    const atual = mapa.get(chave) || { mensagem: chave, total: 0, nivel: registro.nivel };
    atual.total += 1;
    if (NIVEIS[registro.nivel].peso > NIVEIS[atual.nivel].peso) atual.nivel = registro.nivel;
    mapa.set(chave, atual);
  }
  return [...mapa.values()]
    .sort((a, b) => b.total - a.total || NIVEIS[b.nivel].peso - NIVEIS[a.nivel].peso)
    .slice(0, limite);
}

function agruparPorTempo(registros, maximoPontos = 24) {
  const comData = registros.filter((r) => r.data).sort((a, b) => a.data - b.data);
  if (!comData.length) return [];
  const inicio = comData[0].data.getTime();
  const fim = comData[comData.length - 1].data.getTime();
  if (inicio === fim) {
    return [{ inicio: new Date(inicio), total: comData.length, problemas: comData.filter((r) => NIVEIS[r.nivel].peso >= 3).length }];
  }
  const largura = Math.max(1000, Math.ceil((fim - inicio + 1) / maximoPontos));
  const pontos = [];
  for (let tempo = inicio; tempo <= fim; tempo += largura) {
    pontos.push({ inicio: new Date(tempo), total: 0, problemas: 0 });
  }
  for (const registro of comData) {
    const indice = Math.min(pontos.length - 1, Math.floor((registro.data.getTime() - inicio) / largura));
    pontos[indice].total += 1;
    if (NIVEIS[registro.nivel].peso >= 3) pontos[indice].problemas += 1;
  }
  return pontos;
}

function encontrarPico(pontos) {
  if (!pontos.length) return null;
  return pontos.reduce((maior, ponto) => (
    ponto.total > maior.total || (ponto.total === maior.total && ponto.problemas > maior.problemas) ? ponto : maior
  ));
}

function gerarInsights(registros, resumo) {
  const insights = [];
  if (!registros.length) return insights;
  const categoriaPrincipal = resumo.categorias.find((item) => item.nome !== 'Outro') || resumo.categorias[0];
  if (categoriaPrincipal) {
    const percentual = ((categoriaPrincipal.total / resumo.total) * 100).toFixed(1).replace('.', ',');
    insights.push(`A categoria mais frequente é ${categoriaPrincipal.nome}, com ${categoriaPrincipal.total} registro(s) (${percentual}% do total).`);
    const regra = CATEGORIAS.find((item) => item.nome === categoriaPrincipal.nome);
    if (regra) insights.push(`Próxima verificação sugerida: ${regra.acao}`);
  }
  insights.push(`${resumo.problemas} de ${resumo.total} registros são aviso, erro ou crítico (${resumo.taxaProblemas.toFixed(1).replace('.', ',')}%).`);
  const primeiroProblema = registros
    .filter((r) => r.data && NIVEIS[r.nivel].peso >= 3)
    .sort((a, b) => a.data - b.data)[0];
  if (primeiroProblema) {
    insights.push(`O primeiro problema com horário identificado ocorreu em ${formatarData(primeiroProblema.data)}, no serviço ${primeiroProblema.servico}.`);
  }
  const repetida = mensagensRepetidas(registros, 1)[0];
  if (repetida && repetida.total > 1) {
    insights.push(`A mensagem padronizada mais repetida apareceu ${repetida.total} vezes: “${repetida.mensagem}”.`);
  }
  const semData = registros.filter((r) => !r.data).length;
  if (semData) insights.push(`${semData} registro(s) não tinham data reconhecível e ficaram fora do gráfico de tempo.`);
  return insights;
}

function filtrarRegistros(registros, filtros = {}) {
  const busca = String(filtros.busca || '').trim().toLocaleLowerCase('pt-BR');
  const periodoMinutos = Number(filtros.periodoMinutos) || 0;
  const maisRecente = registros.reduce((maior, r) => Math.max(maior, r.data ? r.data.getTime() : 0), 0);
  const limitePeriodo = periodoMinutos && maisRecente ? maisRecente - periodoMinutos * 60000 : 0;
  const filtrados = registros.filter((registro) => {
    if (limitePeriodo && (!registro.data || registro.data.getTime() < limitePeriodo)) return false;
    if (filtros.nivel && registro.nivel !== filtros.nivel) return false;
    if (filtros.categoria && registro.categoria !== filtros.categoria) return false;
    if (filtros.servico && registro.servico !== filtros.servico) return false;
    if (filtros.soProblemas && NIVEIS[registro.nivel].peso < 3) return false;
    if (busca && !registro.linhaOriginal.toLocaleLowerCase('pt-BR').includes(busca)) return false;
    return true;
  });
  const ordenacao = filtros.ordenacao || 'original';
  if (ordenacao === 'recentes') filtrados.sort((a, b) => (b.data?.getTime() || 0) - (a.data?.getTime() || 0) || b.id - a.id);
  if (ordenacao === 'antigos') filtrados.sort((a, b) => (a.data?.getTime() || Number.MAX_SAFE_INTEGER) - (b.data?.getTime() || Number.MAX_SAFE_INTEGER) || a.id - b.id);
  if (ordenacao === 'gravidade') filtrados.sort((a, b) => NIVEIS[b.nivel].peso - NIVEIS[a.nivel].peso || a.id - b.id);
  return filtrados;
}

function mascararTexto(texto) {
  return String(texto)
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '<e-mail mascarado>')
    .replace(/\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g, '<ip mascarado>');
}

function formatarData(data) {
  if (!data) return 'Sem data';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).format(data);
}

function escaparCsv(valor) {
  const texto = String(valor ?? '');
  return /[;"\n\r]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

function gerarCsv(registros, mascarar = true) {
  const cabecalho = ['linha', 'data_hora', 'nivel', 'categoria', 'servico', 'http', 'ip', 'mensagem'];
  const linhas = registros.map((r) => [
    r.id,
    r.data ? r.data.toISOString() : '',
    NIVEIS[r.nivel].rotulo,
    r.categoria,
    r.servico,
    r.http || '',
    mascarar && r.ip ? '<ip mascarado>' : (r.ip || ''),
    mascarar ? mascararTexto(r.mensagem) : r.mensagem
  ].map(escaparCsv).join(';'));
  return [cabecalho.join(';'), ...linhas].join('\n');
}

function gerarRelatorio(registros, todos, mascarar = true) {
  const resumo = resumir(registros);
  const repetidas = mensagensRepetidas(registros);
  const insights = gerarInsights(registros, resumo);
  const tratar = (texto) => mascarar ? mascararTexto(texto) : String(texto);
  const linhas = [
    '# Relatório de análise de logs',
    '',
    `Gerado em ${formatarData(new Date())}.`,
    '',
    '## Resumo',
    '',
    `- Registros no relatório: ${resumo.total} de ${todos.length} analisados`,
    `- Críticos: ${resumo.porNivel.CRITICAL}`,
    `- Erros: ${resumo.porNivel.ERROR}`,
    `- Avisos: ${resumo.porNivel.WARN}`,
    `- Informações: ${resumo.porNivel.INFO}`,
    `- Taxa de problemas: ${resumo.taxaProblemas.toFixed(1).replace('.', ',')}%`,
    `- Período identificado: ${resumo.primeiraData ? `${formatarData(resumo.primeiraData)} a ${formatarData(resumo.ultimaData)}` : 'sem datas reconhecíveis'}`,
    `- Serviços identificados: ${resumo.servicosUnicos}`,
    `- IPs distintos: ${resumo.ipsUnicos}`,
    '',
    '## Leitura rápida',
    '',
    ...(insights.length ? insights.map((item) => `- ${tratar(item)}`) : ['- Sem registros para interpretar.']),
    '',
    '## Categorias',
    '',
    '| Categoria | Registros |',
    '| --- | ---: |',
    ...resumo.categorias.map((item) => `| ${item.nome} | ${item.total} |`),
    '',
    '## Mensagens mais repetidas',
    '',
    ...(repetidas.length ? repetidas.map((item) => `- **${item.total}x** (${NIVEIS[item.nivel].rotulo}) ${tratar(item.mensagem)}`) : ['- Nenhuma mensagem.']),
    '',
    '## Registros',
    ''
  ];
  for (const registro of registros.slice(0, 500)) {
    linhas.push(`- **${formatarData(registro.data)} · ${NIVEIS[registro.nivel].rotulo} · ${registro.categoria} · ${registro.servico}** — ${tratar(registro.mensagem)}`);
  }
  if (registros.length > 500) linhas.push('', `> O relatório mostra os primeiros 500 registros filtrados. Total filtrado: ${registros.length}.`);
  linhas.push('', '---', '', 'Relatório gerado localmente pelo Analisador de Logs. A classificação organiza evidências e não substitui a investigação no sistema de origem.');
  return linhas.join('\n');
}

const EXEMPLO_LOG = [
  '2026-12-29 07:55:04 INFO [api] Serviço iniciado na porta 3000',
  '2026-12-29 07:57:18 INFO [web] "GET /inicio HTTP/1.1" 200 192.168.0.25',
  '2026-12-29 07:59:41 INFO [cache] Cache aquecido com dados frequentes',
  '2026-12-29 08:00:12 INFO [api] Verificação de saúde concluída',
  '2026-12-29 08:01:26 INFO [web] "GET /vagas HTTP/1.1" 200 192.168.0.31',
  '2026-12-29 08:02:41 WARN [auth] Tentativa de login recusada para pessoa@exemplo.com',
  '2026-12-29 08:03:02 WARN [auth] Tentativa de login recusada para outra@exemplo.com',
  '2026-12-29 08:04:15 WARN [rede] DNS demorou para responder ao nome interno',
  '2026-12-29 08:05:37 ERROR [api] Falha ao conectar no banco de dados: connection refused',
  '2026-12-29 08:05:39 ERROR [api] Falha ao conectar no banco de dados: connection refused',
  '2026-12-29 08:06:10 ERROR [api] Falha ao conectar no banco de dados: connection refused',
  '2026-12-29 08:06:32 CRITICAL [worker] Sem espaço em disco para gravar arquivo temporário',
  '2026-12-29 08:07:22 ERROR [web] "POST /pedidos HTTP/1.1" 503 10.0.0.18',
  '2026-12-29 08:07:45 WARN [api] Timeout ao chamar serviço de pagamento após 5000 ms',
  '2026-12-29 08:08:03 ERROR [pagamento] Timeout aguardando confirmação do provedor',
  '2026-12-29 08:08:29 ERROR [web] "GET /relatorio HTTP/1.1" 502 10.0.0.19',
  '2026-12-29 08:09:14 WARN [auth] Tentativa de login recusada para terceira@exemplo.com',
  '2026-12-29 08:10:03 INFO [api] Conexão com o banco de dados restabelecida',
  '2026-12-29 08:11:26 DEBUG [cache] Chave de sessão renovada',
  '{"timestamp":"2026-12-29T08:12:00","level":"ERROR","service":"backup","message":"Permission denied ao gravar em /var/backups"}',
  '2026-12-29 08:14:18 INFO [web] "GET /inicio HTTP/1.1" 200 192.168.0.25',
  '2026-12-29 08:16:44 WARN [api] Timeout ao consultar relatório externo após 3000 ms',
  '2026-12-29 08:18:09 INFO [api] Fila de tarefas voltou ao tamanho normal',
  '2026-12-29 08:20:31 ERROR [rede] Connection refused ao acessar o servidor de arquivos',
  '2026-12-29 08:22:57 INFO [worker] Arquivos temporários antigos removidos',
  '2026-12-29 08:25:13 WARN [auth] Tentativa de login recusada para quarta@exemplo.com',
  '2026-12-29 08:28:40 INFO [web] "GET /vagas HTTP/1.1" 200 192.168.0.44',
  '2026-12-29 08:31:06 ERROR [api] Exception ao processar solicitação de relatório',
  '2026-12-29 08:35:22 INFO [api] Processamento de relatórios concluído',
  '2026-12-29 08:40:48 WARN [worker] Disco de dados com 82% de uso',
  '2026-12-29 08:45:10 INFO [backup] Cópia de segurança concluída',
  '2026-12-29 08:50:36 INFO [web] "GET /inicio HTTP/1.1" 200 192.168.0.52',
  '2026-12-29 09:00:05 DEBUG [cache] Limpeza de chaves expiradas concluída',
  '2026-12-29 09:05:19 INFO [api] Verificação de saúde concluída',
  '2026-12-29 09:12:47 WARN [rede] Certificado TLS vence em 15 dias',
  '2026-12-29 09:20:03 INFO [sistema] Serviço de monitoramento reiniciou e voltou a responder'
].join('\n');


const EXEMPLO_VENDAS = [
  '2026-12-29 08:02:11 INFO [site] Pedido 1041 aprovado R$ 189,90 cartão',
  '2026-12-29 08:05:40 INFO [app] Pedido 1042 aprovado R$ 74,50 Pix',
  '2026-12-29 08:09:03 WARN [site] Pagamento recusado pedido 1043 cartão sem limite',
  '2026-12-29 08:12:27 INFO [loja] Venda balcão R$ 320,00 débito',
  '2026-12-29 08:15:51 INFO [site] Pedido 1044 aprovado R$ 459,00 Pix',
  '2026-12-29 08:18:19 WARN [app] Carrinho abandonado após cálculo do frete',
  '2026-12-29 08:21:44 INFO [app] Pedido 1045 aprovado R$ 129,90 cartão',
  '2026-12-29 08:24:08 ERROR [pagamento] Falha ao confirmar Pix pedido 1046 timeout',
  '2026-12-29 08:26:33 INFO [site] Pedido 1047 aprovado R$ 89,90 boleto',
  '2026-12-29 08:29:57 INFO [loja] Venda balcão R$ 210,00 Pix',
  '2026-12-29 08:33:12 WARN [site] Pagamento recusado pedido 1048 dados inválidos',
  '2026-12-29 08:36:48 INFO [app] Pedido 1049 aprovado R$ 549,00 cartão',
  '2026-12-29 08:40:21 INFO [site] Pedido 1050 aprovado R$ 64,90 Pix',
  '2026-12-29 08:44:05 ERROR [estoque] Produto sem saldo para pedido 1051',
  '2026-12-29 08:47:39 INFO [loja] Venda balcão R$ 145,00 crédito',
  '2026-12-29 08:51:16 INFO [site] Pedido 1052 aprovado R$ 279,90 Pix',
  '2026-12-29 08:55:02 WARN [app] Cupom expirado aplicado no carrinho',
  '2026-12-29 08:58:44 INFO [app] Pedido 1053 aprovado R$ 99,90 cartão',
  '2026-12-29 09:02:18 INFO [site] Pedido 1054 aprovado R$ 719,00 Pix',
  '2026-12-29 09:06:51 WARN [pagamento] Confirmação lenta do provedor 4200 ms',
  '2026-12-29 09:10:27 INFO [loja] Venda balcão R$ 388,00 Pix',
  '2026-12-29 09:14:09 INFO [site] Pedido 1055 aprovado R$ 154,90 cartão'
].join('\n');

const EXEMPLO_SERVICOS = [
  '2026-12-29 08:00:05 INFO [api] Serviço respondeu em 120 ms',
  '2026-12-29 08:03:18 INFO [web] Página inicial carregada em 340 ms',
  '2026-12-29 08:06:42 INFO [banco] Consulta principal em 45 ms',
  '2026-12-29 08:09:27 WARN [api] Resposta lenta 1800 ms na rota de relatórios',
  '2026-12-29 08:12:51 INFO [cache] Cache aquecido com dados frequentes',
  '2026-12-29 08:15:14 INFO [web] "GET /vagas HTTP/1.1" 200 192.168.0.31',
  '2026-12-29 08:18:39 WARN [banco] Fila de conexões acima do normal',
  '2026-12-29 08:21:02 ERROR [api] Falha ao conectar no banco de dados',
  '2026-12-29 08:23:47 ERROR [web] "POST /pedidos HTTP/1.1" 503 10.0.0.18',
  '2026-12-29 08:26:20 WARN [api] Timeout ao chamar serviço de pagamento',
  '2026-12-29 08:29:55 INFO [api] Conexão com o banco de dados restabelecida',
  '2026-12-29 08:33:11 INFO [web] "GET /inicio HTTP/1.1" 200 192.168.0.25',
  '2026-12-29 08:36:48 INFO [backup] Cópia de segurança concluída',
  '2026-12-29 08:40:22 WARN [worker] Disco de dados com 82% de uso',
  '2026-12-29 08:44:09 INFO [api] Verificação de saúde concluída',
  '2026-12-29 08:48:37 INFO [cache] Limpeza de chaves expiradas concluída',
  '2026-12-29 08:52:15 WARN [rede] Certificado TLS vence em 15 dias',
  '2026-12-29 08:56:40 INFO [sistema] Monitoramento respondeu normalmente'
].join('\n');

/* Interface do navegador. */
if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  let todosRegistros = [];
  let registrosFiltrados = [];
  let quantidadeVisivel = 100;
  let arquivoAtual = null;
  let origemAnalise = '';
  let filtroNivel = '';
  let filtroFonte = '';
  let filtroCategoria = '';


  function avisar(mensagem, erro = false) {
    const aviso = $('aviso-entrada');
    aviso.textContent = mensagem;
    aviso.classList.toggle('erro', erro);
  }

  function analisarTexto(texto, origem, opcoes = {}) {
    if (!String(texto).trim()) {
      avisar('Cole um log, escolha um arquivo ou carregue o exemplo antes de analisar.', true);
      return;
    }
    const resultado = analisarLogs(texto);
    origemAnalise = origem;
    todosRegistros = resultado.registros;
    quantidadeVisivel = 100;
    filtroNivel = '';
    filtroFonte = '';
    filtroCategoria = '';
    $('filtro-busca').value = '';
    $('filtro-periodo').value = '';
    atualizarTudo();
    avisar(opcoes.aviso || (resultado.truncado
      ? 'Análise concluída com as primeiras 50.000 linhas. O arquivo era maior que o limite de leitura.'
      : `Análise concluída: ${todosRegistros.length} registro(s) classificado(s).`));
  }


  function mostrarArquivoSelecionado(arquivo) {
    arquivoAtual = arquivo;
    $('nome-arquivo').textContent = arquivo.name;
    $('arquivo-selecionado').classList.remove('oculto');
    $('botao-arquivo').textContent = 'Trocar arquivo';
  }

  function limparArquivoSelecionado() {
    arquivoAtual = null;
    $('arquivo-log').value = '';
    $('nome-arquivo').textContent = '';
    $('arquivo-selecionado').classList.add('oculto');
    $('botao-arquivo').textContent = 'Selecionar arquivo';
  }

  function limparAnalise(mensagem) {
    todosRegistros = [];
    registrosFiltrados = [];
    origemAnalise = '';
    filtroNivel = '';
    filtroFonte = '';
    filtroCategoria = '';
    $('filtro-busca').value = '';
    $('filtro-periodo').value = '';
    $('texto-log').value = '';
    limparArquivoSelecionado();
    $('painel').classList.add('oculto');
    $('explorador').classList.add('oculto');
    $('resumo-info').classList.add('oculto');
    $('exportacao').classList.add('oculto');
    $('filtros-dinamicos').classList.add('oculto');
    $('contexto-analise').textContent = 'Importe um arquivo ou cole registros para iniciar uma nova análise.';
    $('estado-filtros').textContent = 'Sem filtros adicionais';
    document.querySelectorAll('.exemplo-item').forEach((item) => item.classList.remove('ativo'));
    avisar(mensagem);
  }

  document.querySelectorAll('.nav-item').forEach((item) => {
    item.addEventListener('click', () => {
      document.querySelectorAll('.nav-item').forEach((outro) => outro.classList.toggle('ativo', outro === item));
    });
  });

  $('botao-analisar').addEventListener('click', () => {
    limparArquivoSelecionado();
    analisarTexto($('texto-log').value, 'Texto colado');
  });
  $('botao-exemplo').addEventListener('click', () => {
    limparArquivoSelecionado();
    $('texto-log').value = EXEMPLO_LOG;
    analisarTexto(EXEMPLO_LOG, 'Exemplo fictício');
  });
  $('botao-limpar').addEventListener('click', () => {
    limparAnalise('Análise limpa. Nenhum dado ficou salvo no navegador.');
  });
  $('botao-remover-arquivo').addEventListener('click', () => {
    const nome = arquivoAtual?.name;
    if (nome && origemAnalise === nome) {
      limparAnalise(`Arquivo “${nome}” removido. Você pode selecionar outro ou colar o texto.`);
    } else {
      limparArquivoSelecionado();
      avisar('Arquivo removido da seleção. A análise atual foi mantida.');
    }
  });

  document.addEventListener('paste', (evento) => {
    const alvo = evento.target;
    if (alvo?.matches?.('textarea, input, select, [contenteditable="true"]')) return;
    const texto = evento.clipboardData?.getData('text') || '';
    if (!texto.trim()) return;
    evento.preventDefault();
    limparArquivoSelecionado();
    $('texto-log').value = texto;
    analisarTexto(texto, 'Texto colado');
  });

  async function lerArquivo(arquivo) {
    if (!arquivo) return;
    const validacao = validarArquivoLog(arquivo);
    if (!validacao.ok) {
      $('arquivo-log').value = '';
      avisar(validacao.mensagem, true);
      return;
    }
    mostrarArquivoSelecionado(arquivo);
    avisar(`Lendo “${arquivo.name}” no seu aparelho...`);
    try {
      const texto = await arquivo.text();
      if (!texto.trim()) {
        avisar('Esse arquivo não tem texto para analisar. Escolha outro arquivo ou cole o log.', true);
        return;
      }
      if (texto.includes('\u0000')) {
        avisar('Esse arquivo parece ser binário, não um log em texto. Escolha um .log, .txt ou .json.', true);
        return;
      }
      $('texto-log').value = texto.length > 200000 ? '' : texto;
      analisarTexto(texto, arquivo.name);
    } catch {
      avisar('Não foi possível ler esse arquivo. Tente outro .log, .txt ou .json, ou cole o texto do log.', true);
    }
  }

  $('arquivo-log').addEventListener('change', (evento) => lerArquivo(evento.target.files[0]));
  const area = $('area-soltar');
  let profundidadeArrasto = 0;
  function atualizarArrasto(ativo) {
    area.classList.toggle('arrastando', ativo);
  }
  area.addEventListener('dragenter', (e) => { e.preventDefault(); profundidadeArrasto += 1; atualizarArrasto(true); });
  area.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; atualizarArrasto(true); });
  area.addEventListener('dragleave', (e) => {
    e.preventDefault();
    profundidadeArrasto = Math.max(0, profundidadeArrasto - 1);
    if (!profundidadeArrasto) atualizarArrasto(false);
  });
  area.addEventListener('drop', (e) => {
    e.preventDefault();
    profundidadeArrasto = 0;
    atualizarArrasto(false);
    const arquivos = [...(e.dataTransfer.files || [])];
    if (!arquivos.length) {
      avisar('Nenhum arquivo foi solto aqui. Arraste um .log, .txt ou .json, ou use o botão Selecionar arquivo.', true);
      return;
    }
    if (arquivos.length > 1) avisar('Você soltou mais de um arquivo. Vou analisar o primeiro; depois, troque pelo próximo se precisar.');
    lerArquivo(arquivos[0]);
  });
  for (const evento of ['dragenter', 'dragover', 'dragleave', 'drop']) {
    document.addEventListener(evento, (e) => e.preventDefault());
  }

  function filtrosAtuais() {
    return {
      busca: $('filtro-busca').value,
      nivel: filtroNivel,
      servico: filtroFonte,
      categoria: filtroCategoria,
      periodoMinutos: Number($('filtro-periodo').value) || 0,
    };
  }

  $('filtro-busca').addEventListener('input', () => { quantidadeVisivel = 100; atualizarExplorador(); });

  $('filtro-periodo').addEventListener('change', () => {
    quantidadeVisivel = 100;
    desenharGraficoTempo();
    atualizarExplorador();
  });

  $('botao-atualizar').addEventListener('click', () => {
    if (!todosRegistros.length) return;
    desenharGraficoTempo();
    atualizarExplorador();
  });

  // no celular, exemplos e filtros ficam recolhidos até a pessoa pedir
  const painelFiltros = $('painel-filtros');
  const botaoFiltros = $('botao-filtros');
  function definirFiltrosAbertos(aberto) {
    painelFiltros.classList.toggle('aberto', aberto);
    botaoFiltros.setAttribute('aria-expanded', String(aberto));
  }
  botaoFiltros.addEventListener('click', () => {
    definirFiltrosAbertos(!painelFiltros.classList.contains('aberto'));
  });

  // contagens da lateral: tocar num nível ou fonte aplica o filtro correspondente
  $('contagem-niveis').addEventListener('click', (evento) => {
    const botao = evento.target.closest('[data-nivel]');
    if (!botao) return;
    filtroNivel = filtroNivel === botao.dataset.nivel ? '' : botao.dataset.nivel;
    quantidadeVisivel = 100;
    atualizarExplorador();
  });
  $('lista-fontes').addEventListener('click', (evento) => {
    const botao = evento.target.closest('[data-fonte]');
    if (!botao) return;
    filtroFonte = filtroFonte === botao.dataset.fonte ? '' : botao.dataset.fonte;
    quantidadeVisivel = 100;
    atualizarExplorador();
  });
  $('lista-categorias').addEventListener('click', (evento) => {
    const botao = evento.target.closest('[data-categoria]');
    if (!botao) return;
    filtroCategoria = filtroCategoria === botao.dataset.categoria ? '' : botao.dataset.categoria;
    quantidadeVisivel = 100;
    atualizarExplorador();
  });

  function desenharContagens(resumo) {
    $('contagem-niveis').innerHTML = Object.entries(resumo.porNivel)
      .filter(([, total]) => total > 0)
      .map(([nivel, total]) => `
        <button type="button" class="contagem-item${filtroNivel === nivel ? ' ativo' : ''}" data-nivel="${nivel}" aria-pressed="${filtroNivel === nivel}" title="Filtrar por ${NIVEIS[nivel].rotulo}">
          <span class="contagem-nome">${NIVEIS[nivel].rotulo}</span>
          <span class="contagem-total">${total}</span>
        </button>`).join('');
    $('lista-fontes').innerHTML = resumo.servicos.slice(0, 6)
      .map((item) => `
        <button type="button" class="contagem-item${filtroFonte === item.nome ? ' ativo' : ''}" data-fonte="${escaparHtml(item.nome)}" aria-pressed="${filtroFonte === item.nome}" title="Filtrar pela fonte ${escaparHtml(item.nome)}">
          <span class="contagem-nome">${escaparHtml(item.nome)}</span>
          <span class="contagem-total">${item.total}</span>
        </button>`).join('');
    $('lista-categorias').innerHTML = resumo.categorias.slice(0, 6)
      .map((item) => `
        <button type="button" class="contagem-item${filtroCategoria === item.nome ? ' ativo' : ''}" data-categoria="${escaparHtml(item.nome)}" aria-pressed="${filtroCategoria === item.nome}" title="Filtrar pela categoria ${escaparHtml(item.nome)}">
          <span class="contagem-nome">${escaparHtml(item.nome)}</span>
          <span class="contagem-total">${item.total}</span>
        </button>`).join('');
  }

  function atualizarTudo() {
    $('painel').classList.remove('oculto');
    desenharContagens(resumir(todosRegistros));
    $('explorador').classList.remove('oculto');
    $('exportacao').classList.remove('oculto');
    $('filtros-dinamicos').classList.remove('oculto');
    $('resumo-info').classList.remove('oculto');
    desenharGraficoTempo();
    atualizarExplorador();
  }

  function formatarPercentual(valor) {
    return `${valor.toFixed(1).replace('.', ',')}%`;
  }

  function desenharDistribuicao(elemento, itens, total, classeBarra = () => '') {
    if (!itens.length || !total) {
      elemento.innerHTML = '<p class="distribution-empty">Sem registros nesta seleção.</p>';
      return;
    }
    const maior = Math.max(...itens.map((item) => item.total), 1);
    elemento.innerHTML = itens.map((item) => `
      <div class="distribution-row">
        <span class="distribution-label">${escaparHtml(item.rotulo || item.nome)}</span>
        <span class="distribution-track" aria-hidden="true"><span class="distribution-bar ${classeBarra(item)}" style="width:${Math.max(3, (item.total / maior) * 100)}%"></span></span>
        <span class="distribution-value">${item.total}<small>${formatarPercentual((item.total / total) * 100)}</small></span>
      </div>`).join('');
  }

  function atualizarIndicadores(resumo) {
    const errosCriticos = resumo.porNivel.ERROR + resumo.porNivel.CRITICAL;
    $('kpi-total').textContent = resumo.total.toLocaleString('pt-BR');
    $('kpi-total-detalhe').textContent = `de ${todosRegistros.length.toLocaleString('pt-BR')} registros analisados`;
    $('kpi-erros').textContent = errosCriticos.toLocaleString('pt-BR');
    $('kpi-erros-detalhe').textContent = `${resumo.porNivel.CRITICAL} crítico(s) · ${resumo.porNivel.ERROR} erro(s)`;
    $('kpi-alertas').textContent = resumo.porNivel.WARN.toLocaleString('pt-BR');
    $('kpi-taxa').textContent = formatarPercentual(resumo.taxaProblemas);
    $('kpi-taxa-detalhe').textContent = `${resumo.problemas} de ${resumo.total} registros`;

    const niveis = Object.entries(resumo.porNivel)
      .filter(([, total]) => total > 0)
      .sort((a, b) => NIVEIS[b[0]].peso - NIVEIS[a[0]].peso)
      .map(([nivel, total]) => ({ nome: nivel, rotulo: NIVEIS[nivel].rotulo, total }));
    desenharDistribuicao($('distribuicao-niveis'), niveis, resumo.total, (item) => `bar-${item.nome}`);
    desenharDistribuicao($('distribuicao-categorias'), resumo.categorias.slice(0, 6), resumo.total);
    desenharDistribuicao($('distribuicao-fontes'), resumo.servicos.slice(0, 6), resumo.total);

    const insights = gerarInsights(registrosFiltrados, resumo);
    $('lista-insights').innerHTML = insights.length
      ? `<ul class="insights-list">${insights.map((item) => `<li>${escaparHtml(item)}</li>`).join('')}</ul>`
      : '<p class="distribution-empty">Nenhum registro combina com os filtros atuais.</p>';
  }

  function descreverFiltros() {
    const partes = [];
    const busca = $('filtro-busca').value.trim();
    const periodo = $('filtro-periodo').selectedOptions[0]?.textContent;
    if (busca) partes.push(`busca “${busca}”`);
    if ($('filtro-periodo').value) partes.push(periodo.toLocaleLowerCase('pt-BR'));
    if (filtroNivel) partes.push(NIVEIS[filtroNivel].rotulo.toLocaleLowerCase('pt-BR'));
    if (filtroFonte) partes.push(`fonte ${filtroFonte}`);
    if (filtroCategoria) partes.push(filtroCategoria.toLocaleLowerCase('pt-BR'));
    return partes.length ? `Filtrando por ${partes.join(' · ')}` : 'Sem filtros adicionais';
  }

  function desenharGraficoTempo() {
    const canvas = $('grafico-tempo');
    const pontos = agruparPorTempo(filtrarRegistros(todosRegistros, { periodoMinutos: Number($('filtro-periodo').value) || 0 }), 18);
    const contexto = canvas.getContext('2d');
    const larguraCss = canvas.clientWidth || 600;
    const alturaCss = larguraCss < 520 ? 212 : 246;
    const escala = window.devicePixelRatio || 1;
    canvas.width = larguraCss * escala;
    canvas.height = alturaCss * escala;
    canvas.style.height = `${alturaCss}px`;
    contexto.setTransform(escala, 0, 0, escala, 0, 0);
    contexto.clearRect(0, 0, larguraCss, alturaCss);
    const estilos = getComputedStyle(document.body);
    const corTexto = estilos.getPropertyValue('--texto').trim();
    const corSuave = estilos.getPropertyValue('--texto-suave').trim();
    const corBorda = estilos.getPropertyValue('--borda').trim();
    const corPrimaria = estilos.getPropertyValue('--primaria').trim();
    const corErro = estilos.getPropertyValue('--erro').trim();
    if (!pontos.length) {
      $('resumo-pico').textContent = 'Sem datas reconhecíveis';
      contexto.fillStyle = corSuave;
      contexto.font = '14px Inter, system-ui, sans-serif';
      contexto.fillText('Sem datas reconhecíveis para montar o gráfico.', 14, 38);
      return;
    }

    const margem = { esquerda: 30, direita: 8, topo: 16, baixo: 24 };
    const largura = Math.max(120, larguraCss - margem.esquerda - margem.direita);
    const altura = alturaCss - margem.topo - margem.baixo;
    const base = margem.topo + altura;
    const maior = Math.max(...pontos.map((p) => p.total), 1);
    const pico = encontrarPico(pontos);
    $('resumo-pico').textContent = pico
      ? `Pico de ${pico.total} registro(s) às ${new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(pico.inicio)}`
      : '';

    // eixo de volume: grade horizontal, valores à esquerda e título do eixo
    contexto.font = `${larguraCss < 520 ? 12 : 11}px Inter, system-ui, sans-serif`;
    contexto.fillStyle = corSuave;
    for (let i = 0; i <= 4; i += 1) {
      const valor = Math.round(maior * i / 4);
      const y = base - (altura * i / 4);
      contexto.strokeStyle = corBorda;
      contexto.globalAlpha = i === 0 ? 0.95 : 0.45;
      contexto.lineWidth = 1;
      contexto.beginPath();
      contexto.moveTo(margem.esquerda, y);
      contexto.lineTo(margem.esquerda + largura, y);
      contexto.stroke();
      contexto.globalAlpha = 1;
      contexto.fillStyle = corSuave;
      contexto.textAlign = 'right';
      contexto.fillText(String(valor), margem.esquerda - 8, y + 4);
    }
    // eixo vertical
    contexto.strokeStyle = corBorda;
    contexto.beginPath();
    contexto.moveTo(margem.esquerda, margem.topo);
    contexto.lineTo(margem.esquerda, base);
    contexto.stroke();

    // coordenadas da linha de volume ao longo do tempo
    const coordenadas = pontos.map((ponto, i) => ({
      ponto,
      x: pontos.length === 1
        ? margem.esquerda + largura / 2
        : margem.esquerda + (largura * i) / (pontos.length - 1),
      y: base - (ponto.total / maior) * altura
    }));

    // área azul sob a linha, como nos exploradores de logs
    const gradiente = contexto.createLinearGradient(0, margem.topo, 0, base);
    gradiente.addColorStop(0, corPrimaria);
    gradiente.addColorStop(1, corPrimaria);
    contexto.beginPath();
    coordenadas.forEach(({ x, y }, i) => {
      if (i === 0) contexto.moveTo(x, y); else contexto.lineTo(x, y);
    });
    contexto.lineTo(coordenadas[coordenadas.length - 1].x, base);
    contexto.lineTo(coordenadas[0].x, base);
    contexto.closePath();
    contexto.globalAlpha = 0.38;
    contexto.fillStyle = gradiente;
    contexto.fill();
    contexto.globalAlpha = 1;

    // linha do volume
    contexto.beginPath();
    coordenadas.forEach(({ x, y }, i) => {
      if (i === 0) contexto.moveTo(x, y); else contexto.lineTo(x, y);
    });
    contexto.strokeStyle = corPrimaria;
    contexto.lineWidth = 2.5;
    contexto.lineJoin = 'round';
    contexto.lineCap = 'round';
    contexto.stroke();

    // eixo de tempo: horários espaçados, sem amontoar no celular
    const duracaoHoras = (pontos[pontos.length - 1].inicio - pontos[0].inicio) / 3600000;
    const formatoHora = new Intl.DateTimeFormat('pt-BR', duracaoHoras <= 48
      ? { hour: '2-digit', minute: '2-digit' }
      : { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const quantidadeRotulos = Math.min(pontos.length, larguraCss < 520 ? 3 : 5);
    const indicesRotulo = [...new Set(Array.from({ length: quantidadeRotulos }, (_, i) => (
      quantidadeRotulos === 1 ? 0 : Math.round((i * (pontos.length - 1)) / (quantidadeRotulos - 1))
    )))];
    contexto.fillStyle = corSuave;
    indicesRotulo.forEach((i, posicao) => {
      const { x } = coordenadas[i];
      contexto.strokeStyle = corBorda;
      contexto.beginPath();
      contexto.moveTo(x, base);
      contexto.lineTo(x, base + 5);
      contexto.stroke();
      contexto.textAlign = posicao === 0 ? 'left' : (posicao === indicesRotulo.length - 1 ? 'right' : 'center');
      const xRotulo = posicao === 0 ? margem.esquerda : (posicao === indicesRotulo.length - 1 ? larguraCss - margem.direita : x);
      contexto.fillText(formatoHora.format(pontos[i].inicio), xRotulo, alturaCss - 10);
    });
    contexto.textAlign = 'left';

  }

  let temporizadorRedimensionar;
  window.addEventListener('resize', () => {
    clearTimeout(temporizadorRedimensionar);
    temporizadorRedimensionar = setTimeout(() => { if (todosRegistros.length) desenharGraficoTempo(); }, 120);
  });

  function atualizarExplorador() {
    registrosFiltrados = filtrarRegistros(todosRegistros, filtrosAtuais());
    const visiveis = registrosFiltrados.slice(0, quantidadeVisivel);
    $('lista-registros').innerHTML = visiveis.length ? `
      <table class="tabela-registros">
        <thead><tr><th>Data e hora</th><th>Fonte</th><th>Categoria</th><th>Mensagem</th></tr></thead>
        <tbody>${visiveis.map((registro) => `
          <tr>
            <td class="hora" data-rotulo="Data e hora">${formatarData(registro.data)}</td>
            <td class="fonte" data-rotulo="Fonte">${escaparHtml(registro.servico)}</td>
            <td class="categoria" data-rotulo="Categoria">${escaparHtml(registro.categoria)}</td>
            <td class="mensagem" data-rotulo="Mensagem"><span class="nivel nivel-${registro.nivel}">${NIVEIS[registro.nivel].rotulo}</span>${escaparHtml(registro.mensagem)}</td>
          </tr>`).join('')}
        </tbody>
      </table>`
      : '<p class="nota">Nenhum registro combina com os filtros atuais.</p>';

    const resumo = resumir(registrosFiltrados);
    atualizarIndicadores(resumo);
    desenharContagens(resumir(todosRegistros));
    $('contagem-registros').textContent = `${registrosFiltrados.length.toLocaleString('pt-BR')} de ${todosRegistros.length.toLocaleString('pt-BR')} registros`;
    $('estado-filtros').textContent = descreverFiltros();
    const periodo = resumo.primeiraData
      ? ` · ${formatarData(resumo.primeiraData)} a ${formatarData(resumo.ultimaData)}`
      : '';
    $('contexto-analise').textContent = origemAnalise
      ? `${origemAnalise} · ${todosRegistros.length.toLocaleString('pt-BR')} registros analisados localmente${periodo}`
      : 'Importe um arquivo ou cole registros para iniciar uma nova análise.';
    $('botao-mais').classList.toggle('oculto', registrosFiltrados.length <= quantidadeVisivel);
  }

  $('lista-exemplos').addEventListener('click', (evento) => {
    const botao = evento.target.closest('[data-exemplo]');
    if (!botao) return;
    const dados = { vendas: EXEMPLO_VENDAS, servicos: EXEMPLO_SERVICOS, erros: EXEMPLO_LOG }[botao.dataset.exemplo];
    document.querySelectorAll('.exemplo-item').forEach((item) => item.classList.toggle('ativo', item === botao));
    filtroNivel = ''; filtroFonte = ''; filtroCategoria = ''; $('filtro-busca').value = ''; $('filtro-periodo').value = '';
    limparArquivoSelecionado();
    $('texto-log').value = dados;
    analisarTexto(dados, 'Exemplo fictício', { aviso: '' });
    if (window.matchMedia('(max-width: 980px)').matches) definirFiltrosAbertos(false);
  });

  $('botao-mais').addEventListener('click', () => {
    quantidadeVisivel += 100;
    atualizarExplorador();
  });

  function escaparHtml(texto) {
    return String(texto).replace(/[&<>"']/g, (caractere) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[caractere]));
  }

  function baixar(nome, conteudo, tipo) {
    const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    const link = document.createElement('a');
    link.href = url;
    link.download = nome;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function avisarExportacao(mensagem) {
    $('aviso-exportacao').textContent = mensagem;
  }

  $('exportar-md').addEventListener('click', () => {
    baixar('relatorio-logs.md', gerarRelatorio(registrosFiltrados, todosRegistros, $('mascarar-dados').checked), 'text/markdown;charset=utf-8');
    avisarExportacao('Relatório em Markdown baixado com os filtros atuais.');
  });
  $('exportar-csv').addEventListener('click', () => {
    baixar('registros-logs.csv', `\uFEFF${gerarCsv(registrosFiltrados, $('mascarar-dados').checked)}`, 'text/csv;charset=utf-8');
    avisarExportacao('CSV baixado com os registros filtrados.');
  });
  $('exportar-json').addEventListener('click', () => {
    const mascarar = $('mascarar-dados').checked;
    const dados = registrosFiltrados.map((r) => ({
      linha: r.id,
      dataHora: r.data ? r.data.toISOString() : null,
      nivel: r.nivel,
      categoria: r.categoria,
      servico: r.servico,
      http: r.http,
      ip: mascarar && r.ip ? '<ip mascarado>' : r.ip,
      mensagem: mascarar ? mascararTexto(r.mensagem) : r.mensagem
    }));
    baixar('registros-logs.json', JSON.stringify(dados, null, 2), 'application/json;charset=utf-8');
    avisarExportacao('JSON baixado com os registros filtrados.');
  });
  $('copiar-resumo').addEventListener('click', async () => {
    const resumo = resumir(registrosFiltrados);
    const texto = `Análise de logs: ${resumo.total} registros, ${resumo.porNivel.CRITICAL} críticos, ${resumo.porNivel.ERROR} erros e ${resumo.porNivel.WARN} avisos. Categoria principal: ${resumo.categorias[0]?.nome || 'nenhuma'}.`;
    try {
      await navigator.clipboard.writeText(texto);
      avisarExportacao('Resumo copiado.');
    } catch {
      avisarExportacao(texto);
    }
  });
  // Exemplo fictício inicial: mostra os gráficos sem fingir que são dados reais.
  $('texto-log').value = EXEMPLO_LOG;
  analisarTexto(EXEMPLO_LOG, 'Exemplo fictício', {
    rolar: false,
    aviso: ''
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    NIVEIS, analisarLinha, analisarLogs, resumir, contarPor, normalizarMensagem,
    mensagensRepetidas, agruparPorTempo, encontrarPico, gerarInsights, filtrarRegistros,
    mascararTexto, gerarCsv, gerarRelatorio, EXEMPLO_LOG, EXEMPLO_VENDAS, EXEMPLO_SERVICOS,
    extensaoArquivo, formatarTamanho, validarArquivoLog, descreverFormatoArquivo
  };
}
