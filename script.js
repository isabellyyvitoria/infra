'use strict';

/* Central de Infraestrutura — cadastro local de servidores e equipamentos.
   O núcleo (validação, filtros, resumo, CSV) fica separado da interface
   para poder ser testado sem navegador. */

const STATUS = ['Ativo', 'Em manutenção', 'Em atenção', 'Inativo', 'Desativado', 'Substituído'];
const FORA_DE_OPERACAO = ['Inativo', 'Desativado', 'Substituído'];
const CATEGORIAS = ['Servidor', 'Computador', 'Notebook', 'Switch', 'Roteador', 'Firewall', 'Access Point', 'Impressora', 'Storage', 'Outro'];
const STATUS_MANUTENCAO = ['Aberta', 'Em atendimento', 'Aguardando peça/terceiro', 'Concluída', 'Cancelada'];
const PRIORIDADES = ['Baixa', 'Média', 'Alta', 'Crítica'];
/* v2: a central abre zerada; o cadastro de exemplos da v1 não é carregado. */
const CHAVE = 'central-infraestrutura-v2';

function validarIP(ip) {
  if (!ip) return true;
  const partes = String(ip).trim().split('.');
  if (partes.length !== 4) return false;
  return partes.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255 && String(Number(p)) === String(Number(p)));
}

function validarHostname(host) {
  if (!host) return true;
  return /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(String(host).trim());
}

function normalizarTexto(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function filtrar(itens, { busca = '', unidade = '', tipo = '', status = '', setor = '', garantia = '', hoje = '' } = {}) {
  const termo = normalizarTexto(busca.trim());
  return itens.filter((i) => {
    if (unidade && i.unidade !== unidade) return false;
    if (tipo && i.tipo !== tipo) return false;
    if (status && i.status !== status) return false;
    if (setor && i.local !== setor) return false;
    if (garantia && situacaoGarantia(i, hoje || undefined).estado !== garantia) return false;
    if (!termo) return true;
    const texto = normalizarTexto([i.nome, i.tipo, i.unidade, i.local, i.hostname, i.ip, i.so, i.responsavel, i.patrimonio].join(' '));
    return termo.split(/\s+/).every((p) => texto.includes(p));
  });
}

function contarPor(itens, campo) {
  const mapa = new Map();
  for (const i of itens) {
    const chave = i[campo] || 'Não informado';
    mapa.set(chave, (mapa.get(chave) || 0) + 1);
  }
  return [...mapa.entries()].map(([nome, total]) => ({ nome, total })).sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
}

function resumo(itens) {
  return {
    total: itens.length,
    ativos: itens.filter((i) => i.status === 'Ativo').length,
    atencao: itens.filter((i) => i.status === 'Em manutenção' || i.status === 'Em atenção').length,
    inativos: itens.filter((i) => FORA_DE_OPERACAO.includes(i.status)).length,
    desativados: itens.filter((i) => i.status === 'Desativado').length,
    substituidos: itens.filter((i) => i.status === 'Substituído').length,
    unidades: new Set(itens.map((i) => i.unidade)).size,
  };
}

function ipDuplicado(itens, ip, ignorarId) {
  if (!ip) return null;
  return itens.find((i) => i.ip === ip.trim() && i.id !== ignorarId && !FORA_DE_OPERACAO.includes(i.status)) || null;
}

function hostnameDuplicado(itens, host, ignorarId) {
  if (!host) return null;
  const alvo = host.trim().toLowerCase();
  return itens.find((i) => (i.hostname || '').toLowerCase() === alvo && i.id !== ignorarId && !FORA_DE_OPERACAO.includes(i.status)) || null;
}

function dataValida(valor) {
  if (!valor) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const d = new Date(valor + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === valor;
}

function diasEntre(de, ate) {
  return Math.round((new Date(ate + 'T00:00:00Z') - new Date(de + 'T00:00:00Z')) / 86400000);
}

function situacaoGarantia(item, hoje) {
  const dataHoje = hoje || new Date().toISOString().slice(0, 10);
  if (!item.garantiaAte || !dataValida(item.garantiaAte)) {
    return { estado: 'sem-garantia', rotulo: 'Sem garantia registrada', diasRestantes: null };
  }
  const dias = diasEntre(dataHoje, item.garantiaAte);
  if (dias < 0) return { estado: 'vencida', rotulo: `Garantia vencida há ${-dias} dia(s)`, diasRestantes: dias };
  if (dias <= 90) return { estado: 'vencendo', rotulo: dias === 0 ? 'Garantia vence hoje' : `Garantia vence em ${dias} dia(s)`, diasRestantes: dias };
  return { estado: 'vigente', rotulo: `Garantia vigente (${dias} dias restantes)`, diasRestantes: dias };
}

function alertasGarantia(itens, hoje) {
  return itens
    .map((item) => ({ item, garantia: situacaoGarantia(item, hoje) }))
    .filter(({ item, garantia }) => !FORA_DE_OPERACAO.includes(item.status) && (garantia.estado === 'vencida' || garantia.estado === 'vencendo'))
    .sort((a, b) => a.garantia.diasRestantes - b.garantia.diasRestantes || a.item.nome.localeCompare(b.item.nome));
}

function resumoGarantias(itens, hoje) {
  const estados = itens.map((i) => situacaoGarantia(i, hoje).estado);
  return {
    vigentes: estados.filter((e) => e === 'vigente').length,
    vencendo: estados.filter((e) => e === 'vencendo').length,
    vencidas: estados.filter((e) => e === 'vencida').length,
    semGarantia: estados.filter((e) => e === 'sem-garantia').length,
    alertas: alertasGarantia(itens, hoje).length,
  };
}

const TIPOS_REDE = ['Switch', 'Roteador', 'Firewall', 'Access Point'];

function relacionados(item, itens) {
  const outros = itens.filter((i) => i.id !== item.id);
  const mesmoSetor = item.local ? outros.filter((i) => i.unidade === item.unidade && i.local === item.local) : [];
  const mesmaUnidade = outros.filter((i) => i.unidade === item.unidade && !(item.local && i.local === item.local));
  return {
    mesmoSetor,
    mesmaUnidade,
    redeSetor: mesmoSetor.filter((i) => TIPOS_REDE.includes(i.tipo)),
    redeUnidade: mesmaUnidade.filter((i) => TIPOS_REDE.includes(i.tipo)),
    computadoresUnidade: [...mesmoSetor, ...mesmaUnidade].filter((i) => i.tipo === 'Computador' || i.tipo === 'Notebook'),
    substituto: item.substituidoPorId ? itens.find((i) => i.id === item.substituidoPorId) || null : null,
    substitui: outros.filter((i) => i.substituidoPorId === item.id),
  };
}

/* Equipamentos agrupados por unidade e setor, para a visão por setor. */
function agruparPorSetor(itens) {
  const mapa = new Map();
  for (const i of itens) {
    const setor = i.local || 'Sem setor informado';
    const chave = i.unidade + '\u0000' + setor;
    if (!mapa.has(chave)) mapa.set(chave, { unidade: i.unidade, setor, itens: [] });
    mapa.get(chave).itens.push(i);
  }
  return [...mapa.values()]
    .map((g) => ({
      ...g,
      total: g.itens.length,
      ativos: g.itens.filter((i) => i.status === 'Ativo').length,
      atencao: g.itens.filter((i) => i.status === 'Em manutenção' || i.status === 'Em atenção').length,
      inativos: g.itens.filter((i) => FORA_DE_OPERACAO.includes(i.status)).length,
      itens: [...g.itens].sort((a, b) => a.nome.localeCompare(b.nome)),
    }))
    .sort((a, b) => a.unidade.localeCompare(b.unidade) || b.total - a.total || a.setor.localeCompare(b.setor));
}

const ETAPA_POR_STATUS = {
  'Ativo': 'Em operação', 'Em manutenção': 'Manutenção', 'Em atenção': 'Em operação',
  'Inativo': 'Desativação', 'Desativado': 'Desativação', 'Substituído': 'Substituição',
};

function cicloDeVida(item, manutencoes = []) {
  const eventos = [];
  const historico = [...(item.historico || [])].sort((a, b) => String(a.quando).localeCompare(String(b.quando)));
  const cadastro = historico.find((h) => h.acao === 'cadastro') || historico[0];
  if (cadastro) eventos.push({ quando: cadastro.quando, etapa: 'Cadastro', texto: 'Equipamento cadastrado na central.' });
  if (item.aquisicao) eventos.push({ quando: item.aquisicao, etapa: 'Aquisição', texto: 'Data de aquisição registrada.' });
  for (const h of historico) {
    for (const m of h.mudancas || []) {
      if (m.campo !== 'status') continue;
      const etapa = m.para === 'Ativo' && (m.de === 'Em manutenção' || FORA_DE_OPERACAO.includes(m.de))
        ? 'Retorno à operação' : ETAPA_POR_STATUS[m.para];
      if (etapa) eventos.push({ quando: h.quando, etapa, texto: `Situação alterada de ${m.de} para ${m.para}.` });
    }
  }
  for (const m of manutencoes.filter((x) => x.equipamentoId === item.id)) {
    eventos.push({ quando: m.abertaEm, etapa: 'Manutenção', texto: `Solicitação aberta: ${m.titulo}.` });
    if (m.status === 'Concluída' && m.concluidaEm) {
      eventos.push({ quando: m.concluidaEm, etapa: 'Retorno à operação', texto: `Manutenção concluída: ${m.titulo}.` });
    }
  }
  eventos.sort((a, b) => String(a.quando).localeCompare(String(b.quando)));
  return { etapaAtual: ETAPA_POR_STATUS[item.status] || 'Em operação', eventos };
}

function validarEquipamento(dados, itens, ignorarId) {
  const erros = [];
  if (!dados.nome || !dados.nome.trim()) erros.push('Informe o nome do equipamento.');
  if (!dados.unidade || !dados.unidade.trim()) erros.push('Informe a unidade (matriz ou filial).');
  if (dados.ip && !validarIP(dados.ip)) erros.push('IP inválido. Use o formato 192.168.0.10.');
  if (dados.hostname && !validarHostname(dados.hostname)) erros.push('Hostname inválido. Use letras, números e hífen, sem espaços.');
  if (!STATUS.includes(dados.status)) erros.push('Situação inválida.');
  if (dados.aquisicao && !dataValida(dados.aquisicao)) erros.push('Data de aquisição inválida.');
  if (dados.garantiaAte && !dataValida(dados.garantiaAte)) erros.push('Data de vencimento da garantia inválida.');
  if (dataValida(dados.aquisicao) && dataValida(dados.garantiaAte) && dados.aquisicao && dados.garantiaAte && dados.garantiaAte < dados.aquisicao) {
    erros.push('A garantia não pode vencer antes da aquisição.');
  }
  if (dados.substituidoPorId && dados.substituidoPorId === ignorarId) erros.push('Um equipamento não pode ser substituído por ele mesmo.');
  if (dados.status === 'Substituído' && !dados.substituidoPorId) erros.push('Informe qual equipamento substituiu este.');
  const dupIp = ipDuplicado(itens, dados.ip, ignorarId);
  if (dupIp) erros.push(`O IP ${dados.ip.trim()} já está em uso por “${dupIp.nome}” (${dupIp.unidade}).`);
  const dupHost = hostnameDuplicado(itens, dados.hostname, ignorarId);
  if (dupHost) erros.push(`O hostname ${dados.hostname.trim()} já está em uso por “${dupHost.nome}” (${dupHost.unidade}).`);
  const patrimonio = String(dados.patrimonio || '').trim().toLowerCase();
  const dupPatrimonio = patrimonio && itens.find((i) => String(i.patrimonio || '').trim().toLowerCase() === patrimonio && i.id !== ignorarId && !FORA_DE_OPERACAO.includes(i.status));
  if (dupPatrimonio) erros.push(`O patrimônio ${dados.patrimonio.trim()} já está em uso por “${dupPatrimonio.nome}” (${dupPatrimonio.unidade}).`);
  return erros;
}

function escaparCSV(valor) {
  const texto = String(valor ?? '');
  return /[";\n]/.test(texto) ? '"' + texto.replace(/"/g, '""') + '"' : texto;
}

function gerarCSV(itens, hoje) {
  const cabecalho = ['Nome', 'Tipo', 'Unidade', 'Local', 'Hostname', 'IP', 'Sistema operacional', 'Responsável', 'Patrimônio', 'Situação', 'Data de aquisição', 'Garantia até', 'Situação da garantia', 'Substituído por', 'Observações'];
  const linhas = itens.map((i) => [i.nome, i.tipo, i.unidade, i.local, i.hostname, i.ip, i.so, i.responsavel, i.patrimonio, i.status, i.aquisicao || '', i.garantiaAte || '', situacaoGarantia(i, hoje).rotulo, i.substituidoPorNome || '', i.obs].map(escaparCSV).join(';'));
  return '﻿' + [cabecalho.join(';'), ...linhas].join('\r\n');
}

function exemplos(agora) {
  const base = [
    ['Servidor de arquivos', 'Servidor', 'Matriz', 'Sala de servidores', 'srv-arquivos-01', '192.168.10.10', 'Windows Server', 'Equipe de infraestrutura', 'PAT-0101', 'Ativo', 'Compartilhamentos dos setores.'],
    ['Servidor de aplicações', 'Servidor', 'Matriz', 'Sala de servidores', 'srv-apps-01', '192.168.10.11', 'Linux', 'Equipe de infraestrutura', 'PAT-0102', 'Ativo', 'Sistema interno da empresa.'],
    ['Firewall principal', 'Firewall', 'Matriz', 'Rack principal', 'fw-matriz', '192.168.10.1', 'Firmware', 'Equipe de redes', 'PAT-0103', 'Ativo', 'Borda da rede e VPN das filiais.'],
    ['Switch core', 'Switch', 'Matriz', 'Rack principal', 'sw-core-01', '192.168.10.2', 'Firmware', 'Equipe de redes', 'PAT-0104', 'Ativo', 'Distribui a rede dos andares.'],
    ['Access Point recepção', 'Access Point', 'Matriz', 'Recepção', 'ap-recepcao', '192.168.10.30', 'Firmware', 'Suporte', 'PAT-0105', 'Em atenção', 'Sinal fraco no fim do corredor.'],
    ['Servidor da filial', 'Servidor', 'Filial Centro', 'Sala técnica', 'srv-filial-01', '192.168.20.10', 'Windows Server', 'Equipe de infraestrutura', 'PAT-0201', 'Ativo', 'Arquivos e impressão da filial.'],
    ['Roteador da filial', 'Roteador', 'Filial Centro', 'Sala técnica', 'rt-filial', '192.168.20.1', 'Firmware', 'Equipe de redes', 'PAT-0202', 'Ativo', 'Link principal e VPN com a matriz.'],
    ['Impressora do financeiro', 'Impressora', 'Filial Centro', 'Financeiro', 'imp-financeiro', '192.168.20.40', 'Firmware', 'Suporte', 'PAT-0203', 'Em manutenção', 'Troca do kit de fusão agendada.'],
    ['Computador do atendimento', 'Computador', 'Filial Sul', 'Atendimento', 'pc-atend-03', '192.168.30.23', 'Windows', 'Suporte', 'PAT-0301', 'Ativo', 'Posto de atendimento ao cliente.'],
    ['Storage de backup', 'Storage', 'Matriz', 'Sala de servidores', 'nas-backup', '192.168.10.20', 'Sistema próprio', 'Equipe de infraestrutura', 'PAT-0106', 'Ativo', 'Cópia diária dos servidores.'],
    ['Notebook reserva', 'Notebook', 'Filial Sul', 'Almoxarifado', 'nb-reserva-01', '', 'Windows', 'Suporte', 'PAT-0302', 'Inativo', 'Aguardando troca de bateria.'],
  ];
  const somarDias = (dias) => {
    const d = new Date(String(agora).slice(0, 10) + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + dias);
    return d.toISOString().slice(0, 10);
  };
  /* Garantias dos exemplos: uma vencendo, duas vencidas, demais vigentes. */
  const garantiaEmDias = [400, 300, 500, 260, 45, 320, 280, -20, 180, 600, -100];
  return base.map((c, idx) => ({
    id: 'ex-' + (idx + 1),
    nome: c[0], tipo: c[1], unidade: c[2], local: c[3], hostname: c[4], ip: c[5],
    so: c[6], responsavel: c[7], patrimonio: c[8], status: c[9], obs: c[10],
    aquisicao: somarDias(garantiaEmDias[idx] - 1095),
    garantiaAte: somarDias(garantiaEmDias[idx]),
    substituidoPorId: '', substituidoPorNome: '',
    historico: [{ quando: agora, acao: 'cadastro', texto: 'Equipamento cadastrado (exemplo).', mudancas: [] }],
  }));
}


const CAMPOS = [
  ['nome', 'Nome'], ['tipo', 'Tipo'], ['unidade', 'Unidade'], ['local', 'Local / setor'],
  ['hostname', 'Hostname'], ['ip', 'IP'], ['so', 'Sistema operacional'],
  ['responsavel', 'Responsável'], ['patrimonio', 'Patrimônio / série'],
  ['status', 'Situação'], ['aquisicao', 'Data de aquisição'], ['garantiaAte', 'Garantia até'],
  ['substituidoPorNome', 'Substituído por'], ['obs', 'Observações'],
];

function diferencas(antes, depois) {
  return CAMPOS
    .filter(([campo]) => String(antes[campo] ?? '') !== String(depois[campo] ?? ''))
    .map(([campo, rotulo]) => ({ campo, rotulo, de: antes[campo] || '—', para: depois[campo] || '—' }));
}

function criarEquipamento(dados, agora, id) {
  return { id, ...dados, historico: [{ quando: agora, acao: 'cadastro', texto: 'Equipamento cadastrado.', mudancas: [] }] };
}

function editarEquipamento(item, dados, agora) {
  const mudancas = diferencas(item, dados);
  const atualizado = { ...item, ...dados, historico: [...(item.historico || [])] };
  atualizado.historico.push({
    quando: agora, acao: 'edicao',
    texto: mudancas.length ? 'Cadastro editado.' : 'Cadastro salvo sem alterações.',
    mudancas,
  });
  return { item: atualizado, mudancas };
}

function excluirEquipamento(itens, id, agora) {
  const alvo = itens.find((i) => i.id === id);
  if (!alvo) return { itens, registro: null };
  return {
    itens: itens.filter((i) => i.id !== id),
    registro: {
      quando: agora, acao: 'exclusao', nome: alvo.nome,
      texto: `Equipamento excluído (${alvo.tipo} · ${alvo.unidade}${alvo.hostname ? ' · ' + alvo.hostname : ''}${alvo.ip ? ' · ' + alvo.ip : ''}).`,
      mudancas: [],
    },
  };
}

function indicadores(itens, hoje) {
  const total = itens.length;
  const pct = (n) => (total ? Math.round(n / total * 100) : 0);
  const porUnidade = contarPor(itens, 'unidade').map(({ nome, total: t }) => {
    const daUnidade = itens.filter((i) => i.unidade === nome);
    const ativos = daUnidade.filter((i) => i.status === 'Ativo').length;
    return {
      nome, total: t, ativos,
      atencao: daUnidade.filter((i) => i.status === 'Em manutenção' || i.status === 'Em atenção').length,
      inativos: daUnidade.filter((i) => FORA_DE_OPERACAO.includes(i.status)).length,
      pctAtivos: t ? Math.round(ativos / t * 100) : 0,
      participacao: pct(t),
      setores: [...new Set(daUnidade.map((i) => i.local).filter(Boolean))].sort(),
      garantias: resumoGarantias(daUnidade, hoje),
    };
  });
  return {
    ...resumo(itens),
    porUnidade,
    porTipo: contarPor(itens, 'tipo').map((d) => ({ ...d, pct: pct(d.total) })),
    garantias: resumoGarantias(itens, hoje),
    disponibilidade: pct(itens.filter((i) => i.status === 'Ativo').length),
    setores: new Set(itens.map((i) => i.local).filter(Boolean)).size,
    setoresDetalhados: agruparPorSetor(itens),
    porSetor: contarPor(itens.filter((i) => i.local), 'local').map((d) => ({ ...d, pct: pct(d.total) })),
    porStatus: STATUS.map((nome) => {
      const t = itens.filter((i) => i.status === nome).length;
      return { nome, total: t, pct: pct(t) };
    }).filter((d) => d.total > 0),
  };
}


function manutencaoPendente(m) {
  return m.status !== 'Concluída' && m.status !== 'Cancelada';
}

function validarManutencao(dados, itens) {
  const erros = [];
  if (!dados.equipamentoId || !itens.some((i) => i.id === dados.equipamentoId)) erros.push('Escolha um equipamento cadastrado.');
  if (!dados.titulo || !dados.titulo.trim()) erros.push('Informe o que precisa de manutenção.');
  if (!dados.responsavel || !dados.responsavel.trim()) erros.push('Informe quem fica responsável.');
  if (!PRIORIDADES.includes(dados.prioridade)) erros.push('Prioridade inválida.');
  if (!STATUS_MANUTENCAO.includes(dados.status)) erros.push('Situação da manutenção inválida.');
  if (dados.prazo && !/^\d{4}-\d{2}-\d{2}$/.test(dados.prazo)) erros.push('Prazo inválido.');
  return erros;
}

function criarManutencao(dados, equipamento, agora, id) {
  return {
    id, equipamentoId: equipamento.id,
    equipamentoNome: equipamento.nome, equipamentoTipo: equipamento.tipo,
    unidade: equipamento.unidade, patrimonio: equipamento.patrimonio || '',
    titulo: dados.titulo.trim(), descricao: (dados.descricao || '').trim(),
    responsavel: dados.responsavel.trim(), prioridade: dados.prioridade,
    status: dados.status, prazo: dados.prazo || '',
    abertaEm: agora, concluidaEm: dados.status === 'Concluída' ? agora : '',
    comentarios: Array.isArray(dados.comentarios) ? dados.comentarios : [],
    historico: [{ quando: agora, acao: 'manutencao-aberta', texto: `Manutenção aberta: ${dados.titulo.trim()} (responsável: ${dados.responsavel.trim()}).`, mudancas: [] }],
  };
}

const CAMPOS_MANUTENCAO = [
  ['titulo', 'Solicitação'], ['descricao', 'Descrição'], ['responsavel', 'Responsável'],
  ['prioridade', 'Prioridade'], ['status', 'Situação'], ['prazo', 'Prazo'],
];

function atualizarManutencao(manutencao, dados, agora) {
  const mudancas = CAMPOS_MANUTENCAO
    .filter(([campo]) => String(manutencao[campo] ?? '') !== String(dados[campo] ?? ''))
    .map(([campo, rotulo]) => ({ campo, rotulo, de: manutencao[campo] || '—', para: dados[campo] || '—' }));
  const atualizada = { ...manutencao, ...dados, comentarios: dados.comentarios || manutencao.comentarios || [], historico: [...(manutencao.historico || [])] };
  atualizada.concluidaEm = dados.status === 'Concluída' ? (manutencao.concluidaEm || agora) : '';
  atualizada.historico.push({
    quando: agora,
    acao: dados.status === 'Concluída' && manutencao.status !== 'Concluída' ? 'manutencao-concluida' : 'manutencao-atualizada',
    texto: dados.status === 'Concluída' && manutencao.status !== 'Concluída'
      ? `Manutenção concluída: ${atualizada.titulo}.`
      : mudancas.length ? `Manutenção atualizada: ${atualizada.titulo}.` : 'Manutenção salva sem alterações.',
    mudancas,
  });
  return { manutencao: atualizada, mudancas };
}

const ETAPAS_MANUTENCAO = ['Aberta', 'Em atendimento', 'Aguardando peça/terceiro', 'Concluída'];

function proximaEtapaManutencao(status) {
  const idx = ETAPAS_MANUTENCAO.indexOf(status);
  return idx >= 0 && idx < ETAPAS_MANUTENCAO.length - 1 ? ETAPAS_MANUTENCAO[idx + 1] : null;
}

function avancarEtapaManutencao(manutencao, agora) {
  const proxima = proximaEtapaManutencao(manutencao.status);
  if (!proxima) return { manutencao, mudancas: [], etapa: null };
  const resultado = atualizarManutencao(manutencao, { ...manutencao, status: proxima }, agora);
  return { ...resultado, etapa: proxima };
}

function adicionarComentarioManutencao(manutencao, { autor = '', texto = '' } = {}, agora) {
  const limpo = String(texto || '').trim();
  if (!limpo) throw new Error('Escreva o comentário antes de adicionar.');
  const comentario = { autor: String(autor || '').trim() || manutencao.responsavel || 'Equipe', texto: limpo, quando: agora };
  const atualizada = {
    ...manutencao,
    comentarios: [...(manutencao.comentarios || []), comentario],
    historico: [...(manutencao.historico || []), {
      quando: agora, acao: 'manutencao-comentario',
      texto: `Comentário de ${comentario.autor} na manutenção “${manutencao.titulo}”: ${limpo}`,
      mudancas: [],
    }],
  };
  return { manutencao: atualizada, comentario };
}

function resumoManutencoes(manutencoes, hoje) {
  const dataHoje = hoje || new Date().toISOString().slice(0, 10);
  return {
    total: manutencoes.length,
    pendentes: manutencoes.filter(manutencaoPendente).length,
    abertas: manutencoes.filter((m) => m.status === 'Aberta').length,
    emAtendimento: manutencoes.filter((m) => m.status === 'Em atendimento').length,
    aguardando: manutencoes.filter((m) => m.status === 'Aguardando peça/terceiro').length,
    concluidas: manutencoes.filter((m) => m.status === 'Concluída').length,
    canceladas: manutencoes.filter((m) => m.status === 'Cancelada').length,
    vencidas: manutencoes.filter((m) => manutencaoPendente(m) && m.prazo && m.prazo < dataHoje).length,
    comentarios: manutencoes.reduce((soma, m) => soma + (m.comentarios || []).length, 0),
  };
}

function filtrarManutencoes(manutencoes, { busca = '', status = '', prioridade = '', unidade = '' } = {}) {
  const termo = normalizarTexto(busca.trim());
  const peso = { 'Crítica': 0, 'Alta': 1, 'Média': 2, 'Baixa': 3 };
  return manutencoes.filter((m) => {
    if (status && m.status !== status) return false;
    if (prioridade && m.prioridade !== prioridade) return false;
    if (unidade && m.unidade !== unidade) return false;
    if (!termo) return true;
    const texto = normalizarTexto([m.titulo, m.descricao, m.equipamentoNome, m.equipamentoTipo, m.unidade, m.patrimonio, m.responsavel].join(' '));
    return termo.split(/\s+/).every((p) => texto.includes(p));
  }).sort((a, b) =>
    Number(manutencaoPendente(b)) - Number(manutencaoPendente(a)) ||
    (peso[a.prioridade] ?? 9) - (peso[b.prioridade] ?? 9) ||
    String(a.prazo || '9999-12-31').localeCompare(String(b.prazo || '9999-12-31')) ||
    String(b.abertaEm).localeCompare(String(a.abertaEm)));
}

function gerarCSVManutencoes(manutencoes) {
  const cabecalho = ['Solicitação', 'Equipamento', 'Categoria', 'Unidade', 'Patrimônio', 'Responsável', 'Prioridade', 'Situação', 'Prazo', 'Aberta em', 'Concluída em', 'Descrição', 'Comentários', 'Último comentário'];
  const linhas = manutencoes.map((m) => [m.titulo, m.equipamentoNome, m.equipamentoTipo, m.unidade, m.patrimonio, m.responsavel, m.prioridade, m.status, m.prazo, m.abertaEm, m.concluidaEm, m.descricao, (m.comentarios || []).length, (m.comentarios || []).length ? m.comentarios[m.comentarios.length - 1].texto : ''].map(escaparCSV).join(';'));
  return '\ufeff' + [cabecalho.join(';'), ...linhas].join('\r\n');
}

function gerarRelatorio(itens, manutencoes, agora) {
  const ind = indicadores(itens, String(agora).slice(0, 10));
  const man = resumoManutencoes(manutencoes, String(agora).slice(0, 10));
  const linhas = [
    '# Central de Infraestrutura — Relatório', '',
    `Gerado em ${String(agora).slice(0, 10)}.`, '',
    '## Inventário', '',
    `- Total de equipamentos: ${ind.total}`,
    `- Ativos: ${ind.ativos}`,
    `- Em atenção ou manutenção: ${ind.atencao}`,
    `- Inativos: ${ind.inativos}`, '',
    '### Equipamentos por unidade', '',
    '| Unidade | Total | Ativos | Em atenção | Inativos | Disponibilidade declarada |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...(ind.porUnidade.length ? ind.porUnidade.map((u) => `| ${u.nome} | ${u.total} | ${u.ativos} | ${u.atencao} | ${u.inativos} | ${u.pctAtivos}% |`) : ['| — | 0 | 0 | 0 | 0 | 0% |']),
    '', '### Equipamentos por setor', '',
    ...(ind.setoresDetalhados.length ? ind.setoresDetalhados.map((g) => `- ${g.unidade} · ${g.setor}: ${g.total} (${g.ativos} ativo(s), ${g.atencao} em atenção, ${g.inativos} inativo(s))`) : ['- Sem equipamentos cadastrados.']),
    '', '### Equipamentos por categoria', '',
    ...(ind.porTipo.length ? ind.porTipo.map((d) => `- ${d.nome}: ${d.total} (${d.pct}%)`) : ['- Sem equipamentos cadastrados.']),
    '', '## Manutenção', '',
    `- Pendentes: ${man.pendentes} (${man.abertas} abertas, ${man.emAtendimento} em atendimento, ${man.aguardando} aguardando peça/terceiro)`,
    `- Vencidas: ${man.vencidas}`,
    `- Concluídas: ${man.concluidas}`,
    `- Canceladas: ${man.canceladas}`,
    `- Comentários registrados: ${man.comentarios}`, '',
    '### Manutenções pendentes', '',
  ];
  const alertas = alertasGarantia(itens, String(agora).slice(0, 10));
  linhas.push('', '## Garantias', '',
    `- Vigentes: ${ind.garantias.vigentes}`,
    `- Vencendo em até 90 dias: ${ind.garantias.vencendo}`,
    `- Vencidas: ${ind.garantias.vencidas}`,
    `- Sem garantia registrada: ${ind.garantias.semGarantia}`, '',
    '### Alertas de garantia', '');
  if (alertas.length) {
    linhas.push('| Equipamento | Unidade | Garantia até | Situação |', '| --- | --- | --- | --- |');
    for (const { item, garantia } of alertas) linhas.push(`| ${item.nome} | ${item.unidade} | ${item.garantiaAte} | ${garantia.rotulo} |`);
  } else linhas.push('Nenhum alerta de garantia.');
  const etapas = contarPor(itens.map((i) => ({ etapa: cicloDeVida(i, manutencoes).etapaAtual })), 'etapa');
  linhas.push('', '## Ciclo de vida', '',
    ...(etapas.length ? etapas.map((d) => `- ${d.nome}: ${d.total}`) : ['- Sem equipamentos cadastrados.']));
  const pendentes = filtrarManutencoes(manutencoes).filter(manutencaoPendente);
  if (pendentes.length) {
    linhas.push('| Prioridade | Solicitação | Equipamento | Unidade | Patrimônio | Responsável | Situação | Prazo |', '| --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const m of pendentes) linhas.push(`| ${m.prioridade} | ${m.titulo} | ${m.equipamentoNome} | ${m.unidade} | ${m.patrimonio || '—'} | ${m.responsavel} | ${m.status} | ${m.prazo || '—'} |`);
  } else linhas.push('Nenhuma manutenção pendente.');
  return linhas.join('\n') + '\n';
}

function exemplosManutencoes(itens, agora) {
  const porId = Object.fromEntries(itens.map((i) => [i.id, i]));
  const pedidos = [
    ['ex-5', 'Melhorar sinal do Wi-Fi', 'Sinal fraco no fim do corredor; testar posição e canal.', 'Suporte', 'Média', 'Aberta', ''],
    ['ex-8', 'Trocar kit de fusão', 'Troca agendada do kit de fusão da impressora.', 'Suporte', 'Alta', 'Aguardando peça/terceiro', ''],
    ['ex-11', 'Trocar bateria do notebook reserva', 'Notebook aguardando bateria nova para voltar ao uso.', 'Suporte', 'Baixa', 'Em atendimento', ''],
  ];
  const comentariosExemplo = [
    'Testei outro canal e melhorou pouco; vou reposicionar o equipamento.',
    'Peça solicitada; aguardando entrega para concluir a troca.',
    'Bateria nova separada no almoxarifado.',
  ];
  return pedidos.filter(([id]) => porId[id]).map(([id, titulo, descricao, responsavel, prioridade, status, prazo], idx) => {
    const criada = criarManutencao({ equipamentoId: id, titulo, descricao, responsavel, prioridade, status, prazo }, porId[id], agora, 'man-ex-' + (idx + 1));
    return adicionarComentarioManutencao(criada, { autor: responsavel, texto: comentariosExemplo[idx] }, agora).manutencao;
  });
}

function normalizarImportacao(dados, agora) {
  const lista = Array.isArray(dados) ? dados : dados && Array.isArray(dados.itens) ? dados.itens : null;
  if (!lista) throw new Error('o arquivo não contém uma lista de equipamentos.');
  const ids = new Set();
  const itens = lista.map((d, idx) => {
    if (!d || typeof d.nome !== 'string' || !d.nome.trim() || typeof d.unidade !== 'string' || !d.unidade.trim()) {
      throw new Error(`o equipamento ${idx + 1} está sem nome ou unidade.`);
    }
    let id = String(d.id || 'imp-' + (idx + 1));
    if (ids.has(id)) id = 'imp-' + (idx + 1) + '-' + id;
    ids.add(id);
    return {
      id, nome: d.nome.trim(), tipo: d.tipo || 'Outro', unidade: d.unidade.trim(),
      local: d.local || '', hostname: d.hostname || '', ip: d.ip || '', so: d.so || '',
      responsavel: d.responsavel || '', patrimonio: d.patrimonio || '',
      status: STATUS.includes(d.status) ? d.status : 'Ativo', obs: d.obs || '',
      aquisicao: d.aquisicao || '', garantiaAte: d.garantiaAte || '',
      substituidoPorId: d.substituidoPorId || '', substituidoPorNome: d.substituidoPorNome || '',
      historico: Array.isArray(d.historico) && d.historico.length ? d.historico
        : [{ quando: agora, acao: 'importacao', texto: 'Importado de cópia JSON.', mudancas: [] }],
    };
  });
  for (const item of itens) {
    const erros = validarEquipamento(item, itens, item.id);
    if (erros.length) throw new Error(`“${item.nome}”: ${erros.join(' ')}`);
    if (item.substituidoPorId && !itens.some((i) => i.id === item.substituidoPorId)) {
      throw new Error(`“${item.nome}”: o equipamento substituto não está na cópia.`);
    }
  }
  const auditoria = !Array.isArray(dados) && Array.isArray(dados.auditoria) ? dados.auditoria : [];
  const listaManutencoes = !Array.isArray(dados) && Array.isArray(dados.manutencoes) ? dados.manutencoes : [];
  const idsManutencoes = new Set();
  const manutencoes = listaManutencoes.map((m, idx) => {
    if (!m || typeof m.titulo !== 'string' || !m.titulo.trim()) throw new Error(`a manutenção ${idx + 1} está sem solicitação.`);
    const equipamento = itens.find((i) => i.id === m.equipamentoId);
    if (m.equipamentoId && !equipamento) throw new Error(`a manutenção “${m.titulo}” aponta para equipamento que não está na cópia.`);
    let id = String(m.id || 'man-imp-' + (idx + 1));
    if (idsManutencoes.has(id)) id = 'man-imp-' + (idx + 1) + '-' + id;
    idsManutencoes.add(id);
    const status = STATUS_MANUTENCAO.includes(m.status) ? m.status : 'Aberta';
    return {
      id, equipamentoId: equipamento ? equipamento.id : null,
      equipamentoNome: m.equipamentoNome || equipamento?.nome || 'Equipamento excluído',
      equipamentoTipo: m.equipamentoTipo || equipamento?.tipo || '', unidade: m.unidade || equipamento?.unidade || '',
      patrimonio: m.patrimonio || equipamento?.patrimonio || '', titulo: m.titulo.trim(),
      descricao: m.descricao || '', responsavel: m.responsavel || 'Não informado',
      prioridade: PRIORIDADES.includes(m.prioridade) ? m.prioridade : 'Média', status,
      prazo: /^\d{4}-\d{2}-\d{2}$/.test(m.prazo || '') ? m.prazo : '',
      abertaEm: m.abertaEm || agora, concluidaEm: status === 'Concluída' ? (m.concluidaEm || agora) : '',
      comentarios: (Array.isArray(m.comentarios) ? m.comentarios : [])
        .filter((c) => c && typeof c.texto === 'string' && c.texto.trim())
        .map((c) => ({ autor: String(c.autor || 'Equipe'), texto: c.texto.trim(), quando: c.quando || agora })),
      historico: Array.isArray(m.historico) && m.historico.length ? m.historico
        : [{ quando: agora, acao: 'importacao', texto: 'Manutenção importada de cópia JSON.', mudancas: [] }],
    };
  });
  return { itens, auditoria, manutencoes };
}

function exportarJSON(itens, auditoria, agora, manutencoes = []) {
  return JSON.stringify({ versao: 5, exportadoEm: agora, itens, auditoria, manutencoes }, null, 2);
}

function desserializarEstado(bruto) {
  if (!bruto) return { itens: [], auditoria: [], manutencoes: [] };
  try {
    const dados = JSON.parse(bruto);
    if (Array.isArray(dados)) return { itens: dados, auditoria: [], manutencoes: [] };
    if (dados && Array.isArray(dados.itens)) {
      return { itens: dados.itens, auditoria: Array.isArray(dados.auditoria) ? dados.auditoria : [], manutencoes: Array.isArray(dados.manutencoes) ? dados.manutencoes : [] };
    }
  } catch (e) { /* cadastro ilegível: começa zerado */ }
  return { itens: [], auditoria: [], manutencoes: [] };
}

function carregarEstado(storage) {
  return desserializarEstado(storage.getItem(CHAVE));
}

function salvarEstado(storage, estado) {
  storage.setItem(CHAVE, JSON.stringify(estado));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { TIPOS_REDE, agruparPorSetor, ETAPAS_MANUTENCAO, proximaEtapaManutencao, avancarEtapaManutencao, adicionarComentarioManutencao, STATUS, FORA_DE_OPERACAO, CATEGORIAS, dataValida, diasEntre, situacaoGarantia, alertasGarantia, resumoGarantias, relacionados, cicloDeVida, STATUS_MANUTENCAO, PRIORIDADES, CHAVE, CAMPOS, manutencaoPendente, validarManutencao, criarManutencao, atualizarManutencao, resumoManutencoes, filtrarManutencoes, gerarCSVManutencoes, gerarRelatorio, exemplosManutencoes, validarIP, validarHostname, filtrar, contarPor, resumo, indicadores, diferencas, criarEquipamento, editarEquipamento, excluirEquipamento, normalizarImportacao, exportarJSON, desserializarEstado, carregarEstado, salvarEstado, ipDuplicado, hostnameDuplicado, validarEquipamento, gerarCSV, exemplos };
}

/* ---------------- Interface ---------------- */
if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  let estado = carregarEstado(localStorage);
  let itens = estado.itens;
  let auditoria = estado.auditoria;
  let manutencoes = estado.manutencoes || [];
  salvar();

  function salvar() {
    estado = { itens, auditoria, manutencoes };
    try { salvarEstado(localStorage, estado); } catch (e) { /* sem espaço: mantém em memória */ }
  }
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function formatarData(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  function classeStatus(status) {
    return { 'Ativo': 'ativo', 'Em manutenção': 'manutencao', 'Em atenção': 'atencao', 'Inativo': 'inativo', 'Desativado': 'inativo', 'Substituído': 'inativo' }[status] || 'ativo';
  }
  function classeGarantia(estado) {
    return { 'vigente': 'ativo', 'vencendo': 'atencao', 'vencida': 'inativo', 'sem-garantia': 'manutencao' }[estado] || 'manutencao';
  }
  function classeManutencao(status) {
    return { 'Aberta': 'atencao', 'Em atendimento': 'manutencao', 'Aguardando peça/terceiro': 'manutencao', 'Concluída': 'ativo', 'Cancelada': 'inativo' }[status] || 'atencao';
  }
  function classePrioridade(prioridade) {
    return { 'Crítica': 'inativo', 'Alta': 'atencao', 'Média': 'manutencao', 'Baixa': 'ativo' }[prioridade] || 'manutencao';
  }
  function formatarPrazo(prazo) {
    if (!prazo) return '—';
    const [ano, mes, dia] = prazo.split('-');
    return `${dia}/${mes}/${ano}`;
  }
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('oculto');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add('oculto'), 3200);
  }

  function preencherFiltro(select, valores, rotulo) {
    const atual = select.value;
    select.innerHTML = `<option value="">${rotulo}</option>` + valores.map((v) => `<option${v === atual ? ' selected' : ''}>${esc(v)}</option>`).join('');
    if (atual && !valores.includes(atual)) select.value = '';
  }

  function desenharBarras(el, dados, classeDe, acao, ativo) {
    if (!dados.length) { el.innerHTML = '<p class="vazio">Sem dados ainda.</p>'; return; }
    const maior = Math.max(...dados.map((d) => d.total));
    el.innerHTML = dados.map((d) => `
      <button class="bar-row bar-btn${ativo === d.nome ? ' ativo' : ''}" type="button" data-grafico="${esc(acao || '')}" data-valor="${esc(d.nome)}"
        title="Filtrar equipamentos: ${esc(d.nome)} (${d.total})" aria-pressed="${ativo === d.nome}">
        <span class="nome">${esc(d.nome)}</span>
        <span class="valor">${d.total}${d.pct !== undefined ? ` <small>(${d.pct}%)</small>` : ''}</span>
        <span class="bar-track"><span class="bar-fill ${classeDe ? classeDe(d.nome) : ''}" style="width:${Math.round(d.total / maior * 100)}%"></span></span>
      </button>`).join('');
  }

  function render() {
    const r = resumo(itens);
    $('kpi-total').textContent = r.total;
    $('kpi-unidades').textContent = r.unidades === 0 ? 'nenhuma unidade ainda'
      : r.unidades === 1 ? 'em 1 unidade' : `em ${r.unidades} unidades`;
    $('kpi-ativos').textContent = r.ativos;
    $('kpi-atencao').textContent = r.atencao;
    $('kpi-inativos').textContent = r.inativos;
    $('kpi-ativos-detalhe').textContent = r.total ? `${Math.round(r.ativos / r.total * 100)}% do parque em operação` : 'em operação';
    $('kpi-atencao-detalhe').textContent = r.atencao ? 'manutenção ou alerta — clique no gráfico' : 'nenhum em atenção';
    $('kpi-inativos-detalhe').textContent = r.inativos ? `${r.desativados} desativado(s) · ${r.substituidos} substituído(s)` : 'fora de operação';
    const rm = resumoManutencoes(manutencoes);
    $('kpi-manutencoes').textContent = rm.pendentes;
    $('kpi-manutencoes-detalhe').textContent = rm.total === 0 ? 'nenhuma solicitação'
      : rm.vencidas ? `${rm.vencidas} vencida(s) · ${rm.concluidas} concluída(s)`
      : `${rm.abertas} aberta(s) · ${rm.concluidas} concluída(s)`;

    const ind = indicadores(itens);
    $('kpi-garantias').textContent = ind.garantias.alertas;
    $('kpi-garantias-detalhe').textContent = ind.garantias.alertas === 0
      ? (r.total ? `${ind.garantias.vigentes} vigente(s) · ${ind.garantias.semGarantia} sem registro` : 'nenhum alerta')
      : `${ind.garantias.vencidas} vencida(s) · ${ind.garantias.vencendo} vencendo`;
    const alertas = alertasGarantia(itens);
    $('lista-garantias').innerHTML = alertas.length
      ? alertas.map(({ item, garantia }) => `<li><time>${esc(formatarPrazo(item.garantiaAte))}</time><span><button class="nome-btn" type="button" data-detalhe="${esc(item.id)}">${esc(item.nome)}</button> <span class="detalhe-inline">${esc(item.unidade)}${item.local ? ' · ' + esc(item.local) : ''}</span> — <span class="pill ${classeGarantia(garantia.estado)}">${esc(garantia.rotulo)}</span></span></li>`).join('')
      : '<li>Nenhum alerta de garantia. Equipamentos em operação estão com garantia vigente ou sem vencimento próximo.</li>';
    desenharBarras($('grafico-unidades'), ind.porUnidade.map((u) => ({ nome: u.nome, total: u.total, pct: u.participacao })), null, 'unidade', $('filtro-unidade').value);
    desenharBarras($('grafico-tipos'), ind.porTipo.slice(0, 6), () => 'info', 'tipo', $('filtro-tipo').value);
    desenharBarras($('grafico-setores'), ind.porSetor.slice(0, 6), () => '', 'setor', $('filtro-setor').value);
    desenharBarras($('grafico-status'), ind.porStatus,
      (nome) => ({ 'Ativo': 'ok', 'Em manutenção': 'warn', 'Em atenção': 'warn', 'Inativo': 'bad' }[nome] || ''), 'status', $('filtro-status').value);
    $('lista-setores').innerHTML = ind.setoresDetalhados.length
      ? ind.setoresDetalhados.map((g) => `<article class="setor-card">
          <button class="setor-head" type="button" data-setor-unidade="${esc(g.unidade)}" data-setor-nome="${esc(g.setor)}" title="Filtrar por este setor">
            <strong>${esc(g.unidade)} · ${esc(g.setor)}</strong>
            <span>${g.total} equipamento(s) · ${g.ativos} ativo(s)${g.atencao ? ` · ${g.atencao} em atenção` : ''}${g.inativos ? ` · ${g.inativos} inativo(s)` : ''}</span>
          </button>
          <div class="rel-lista">${g.itens.map((i) => `<button class="row-btn" type="button" data-detalhe-setor="${esc(i.id)}"><span class="dot ${classeStatus(i.status)}"></span>${esc(i.nome)} <span class="detalhe-inline">${esc(i.tipo)}</span></button>`).join('')}</div>
        </article>`).join('')
      : '<p class="vazio">Sem setores ainda. Cadastre o primeiro equipamento com local/setor para montar esta visão.</p>';
    $('tbody-unidades').innerHTML = ind.porUnidade.length
      ? ind.porUnidade.map((u) => `<tr>
          <td><span class="nome">${esc(u.nome)}</span></td>
          <td data-rotulo="Setores">${u.setores.length ? esc(u.setores.join(', ')) : '—'}</td>
          <td data-rotulo="Total">${u.total} <span class="detalhe-inline">(${u.participacao}% do parque)</span></td>
          <td data-rotulo="Ativos">${u.ativos}</td>
          <td data-rotulo="Em atenção">${u.atencao}</td>
          <td data-rotulo="Inativos">${u.inativos}</td>
          <td data-rotulo="Disponibilidade"><span class="disp"><span class="bar-track mini"><span class="bar-fill ok" style="width:${u.pctAtivos}%"></span></span>${u.pctAtivos}% ativos</span></td>
        </tr>`).join('')
      : '<tr><td colspan="7" class="vazio">Sem dados ainda. Cadastre o primeiro equipamento para ver os indicadores por unidade.</td></tr>';

    preencherFiltro($('filtro-unidade'), [...new Set(itens.map((i) => i.unidade))].sort(), 'Todas as unidades');
    preencherFiltro($('filtro-tipo'), [...new Set(itens.map((i) => i.tipo))].sort(), 'Todos os tipos');
    preencherFiltro($('filtro-setor'), [...new Set(itens.map((i) => i.local).filter(Boolean))].sort(), 'Todos os setores');
    $('unidades-lista').innerHTML = [...new Set(itens.map((i) => i.unidade))].sort().map((u) => `<option value="${esc(u)}">`).join('');

    const visiveis = filtrar(itens, {
      busca: $('busca').value,
      unidade: $('filtro-unidade').value,
      tipo: $('filtro-tipo').value,
      status: $('filtro-status').value,
      setor: $('filtro-setor').value,
      garantia: $('filtro-garantia').value,
    }).sort((a, b) => a.unidade.localeCompare(b.unidade) || a.nome.localeCompare(b.nome));

    const zerado = itens.length === 0;
    $('contagem').textContent = zerado
      ? 'Nenhum equipamento cadastrado'
      : visiveis.length === itens.length
        ? `${itens.length} equipamento(s) cadastrado(s)`
        : `${visiveis.length} de ${itens.length} equipamento(s)`;
    $('estado-vazio').classList.toggle('oculto', !zerado);
    $('toolbar').classList.toggle('oculto', zerado);
    $('table-wrap').classList.toggle('oculto', zerado);
    $('vazio').classList.toggle('oculto', zerado || visiveis.length > 0);

    $('tbody').innerHTML = visiveis.map((i) => `
      <tr>
        <td><button class="nome-btn" type="button" data-detalhe="${esc(i.id)}">${esc(i.nome)}</button><span class="detalhe">${esc(i.tipo)}${i.local ? ' · ' + esc(i.local) : ''}</span></td>
        <td data-rotulo="Unidade">${esc(i.unidade)}</td>
        <td data-rotulo="Hostname / IP">${i.hostname ? `<code>${esc(i.hostname)}</code>` : '—'}${i.ip ? `<span class="detalhe"><code>${esc(i.ip)}</code></span>` : ''}</td>
        <td data-rotulo="Sistema">${esc(i.so || '—')}</td>
        <td data-rotulo="Responsável">${esc(i.responsavel || '—')}</td>
        <td data-rotulo="Garantia">${i.garantiaAte ? `<span class="pill ${classeGarantia(situacaoGarantia(i).estado)}">${esc(formatarPrazo(i.garantiaAte))}</span>` : '—'}</td>
        <td data-rotulo="Situação"><span class="pill ${classeStatus(i.status)}">${esc(i.status)}</span></td>
        <td><span class="acoes"><button class="row-btn" type="button" data-detalhe="${esc(i.id)}">Detalhes</button><button class="row-btn" type="button" data-editar="${esc(i.id)}">Editar</button></span></td>
      </tr>`).join('');

    preencherFiltro($('filtro-manutencao-unidade'), [...new Set(manutencoes.map((m) => m.unidade).filter(Boolean))].sort(), 'Todas as unidades');
    const manutencoesVisiveis = filtrarManutencoes(manutencoes, {
      busca: $('busca-manutencao').value,
      status: $('filtro-manutencao-status').value,
      prioridade: $('filtro-manutencao-prioridade').value,
      unidade: $('filtro-manutencao-unidade').value,
    });
    const semManutencao = manutencoes.length === 0;
    $('manutencao-contagem').textContent = semManutencao
      ? 'Solicitações vinculadas aos equipamentos, com responsável, prioridade, prazo e conclusão.'
      : `${rm.pendentes} pendente(s) · ${rm.concluidas} concluída(s)${rm.vencidas ? ` · ${rm.vencidas} vencida(s)` : ''}`;
    $('manutencao-vazia').classList.toggle('oculto', !semManutencao);
    $('toolbar-manutencao').classList.toggle('oculto', semManutencao);
    $('table-wrap-manutencao').classList.toggle('oculto', semManutencao);
    $('manutencao-sem-resultado').classList.toggle('oculto', semManutencao || manutencoesVisiveis.length > 0);
    $('btn-nova-manutencao').disabled = itens.length === 0;
    $('btn-nova-manutencao').title = itens.length ? '' : 'Cadastre um equipamento primeiro';
    const hoje = new Date().toISOString().slice(0, 10);
    $('tbody-manutencao').innerHTML = manutencoesVisiveis.map((m) => `
      <tr>
        <td><span class="nome">${esc(m.titulo)}</span>${m.descricao ? `<span class="detalhe">${esc(m.descricao)}</span>` : ''}<span class="detalhe">Aberta em ${esc(formatarData(m.abertaEm))}${m.concluidaEm ? ' · concluída em ' + esc(formatarData(m.concluidaEm)) : ''}${(m.comentarios || []).length ? ` · ${(m.comentarios || []).length} comentário(s)` : ''}</span>${(m.comentarios || []).length ? `<span class="detalhe ultimo-comentario">“${esc(m.comentarios[m.comentarios.length - 1].texto)}” — ${esc(m.comentarios[m.comentarios.length - 1].autor)}</span>` : ''}</td>
        <td data-rotulo="Equipamento">${esc(m.equipamentoNome)}<span class="detalhe">${esc(m.equipamentoTipo)} · ${esc(m.unidade)}${m.patrimonio ? ' · ' + esc(m.patrimonio) : ''}</span></td>
        <td data-rotulo="Responsável">${esc(m.responsavel)}</td>
        <td data-rotulo="Prioridade"><span class="pill ${classePrioridade(m.prioridade)}">${esc(m.prioridade)}</span></td>
        <td data-rotulo="Situação"><span class="pill ${classeManutencao(m.status)}">${esc(m.status)}</span></td>
        <td data-rotulo="Prazo"><span class="${manutencaoPendente(m) && m.prazo && m.prazo < hoje ? 'prazo-vencido' : ''}">${esc(formatarPrazo(m.prazo))}${manutencaoPendente(m) && m.prazo && m.prazo < hoje ? ' · vencido' : ''}</span></td>
        <td><span class="acoes">${proximaEtapaManutencao(m.status) && m.status !== 'Aguardando peça/terceiro' ? `<button class="row-btn" type="button" data-avancar-manutencao="${esc(m.id)}" title="Avançar para ${esc(proximaEtapaManutencao(m.status))}">Avançar etapa</button>` : ''}${manutencaoPendente(m) ? `<button class="row-btn" type="button" data-concluir-manutencao="${esc(m.id)}">Concluir</button>` : ''}<button class="row-btn" type="button" data-editar-manutencao="${esc(m.id)}">Editar</button></span></td>
      </tr>`).join('');

    const recentes = [
      ...itens.flatMap((i) => (i.historico || []).map((h) => ({ ...h, nome: i.nome }))),
      ...auditoria,
      ...manutencoes.flatMap((m) => (m.historico || []).map((h) => ({ ...h, nome: m.equipamentoNome }))),
    ]
      .sort((a, b) => String(b.quando).localeCompare(String(a.quando)))
      .slice(0, 12);
    $('lista-historico').innerHTML = recentes.length
      ? recentes.map((h) => `<li><time>${esc(formatarData(h.quando))}</time><span><span class="quem">${esc(h.nome || '')}</span> — ${esc(h.texto)}${mudancasHTML(h)}</span></li>`).join('')
      : '<li>Nenhuma alteração registrada ainda.</li>';
  }

  function mudancasHTML(h) {
    if (!h.mudancas || !h.mudancas.length) return '';
    return '<span class="mudancas">' + h.mudancas.map((m) =>
      `<span class="mudanca"><strong>${esc(m.rotulo)}:</strong> <span class="de">${esc(m.de)}</span> → <span class="para">${esc(m.para)}</span></span>`).join('') + '</span>';
  }

  let detalheAtual = null;
  function abrirDetalhe(item) {
    detalheAtual = item;
    $('detalhe-titulo').textContent = item.nome;
    $('detalhe-sub').innerHTML = `${esc(item.tipo)} · ${esc(item.unidade)} · <span class="pill ${classeStatus(item.status)}">${esc(item.status)}</span>`;
    const garantia = situacaoGarantia(item);
    const manutDoItem = manutencoes.filter((m) => m.equipamentoId === item.id);
    const relResumo = relacionados(item, itens);
    const totalRel = relResumo.mesmoSetor.length + relResumo.mesmaUnidade.length;
    const ultimaAlteracao = [...(item.historico || [])].sort((a, b) => String(b.quando).localeCompare(String(a.quando)))[0];
    const idade = item.aquisicao && dataValida(item.aquisicao)
      ? (() => { const dias = diasEntre(item.aquisicao, new Date().toISOString().slice(0, 10)); return dias >= 365 ? `${Math.floor(dias / 365)} ano(s) e ${Math.floor(dias % 365 / 30)} mês(es)` : `${Math.max(dias, 0)} dia(s)`; })()
      : 'sem data de aquisição';
    const pctGarantia = item.aquisicao && item.garantiaAte && dataValida(item.aquisicao) && dataValida(item.garantiaAte) && diasEntre(item.aquisicao, item.garantiaAte) > 0
      ? Math.min(100, Math.max(0, Math.round(diasEntre(item.aquisicao, new Date().toISOString().slice(0, 10)) / diasEntre(item.aquisicao, item.garantiaAte) * 100)))
      : null;
    $('detalhe-resumo').innerHTML = `
      <div class="mini-card"><span>Idade do equipamento</span><strong>${esc(idade)}</strong></div>
      <div class="mini-card"><span>Garantia</span><strong>${esc(garantia.rotulo)}</strong>${pctGarantia !== null ? `<span class="bar-track"><span class="bar-fill ${garantia.estado === 'vencida' ? 'bad' : garantia.estado === 'vencendo' ? 'warn' : 'ok'}" style="width:${pctGarantia}%"></span></span><small>${pctGarantia}% do período de garantia</small>` : ''}</div>
      <div class="mini-card"><span>Manutenções</span><strong>${manutDoItem.filter(manutencaoPendente).length} pendente(s)</strong><small>${manutDoItem.filter((m) => m.status === 'Concluída').length} concluída(s) · ${manutDoItem.reduce((soma, m) => soma + (m.comentarios || []).length, 0)} comentário(s)</small></div>
      <div class="mini-card"><span>Relacionados</span><strong>${totalRel} equipamento(s)</strong><small>${relResumo.redeSetor.length + relResumo.redeUnidade.length} de rede na mesma estrutura</small></div>
      <div class="mini-card"><span>Última alteração</span><strong>${ultimaAlteracao ? esc(formatarData(ultimaAlteracao.quando)) : '—'}</strong><small>${ultimaAlteracao ? esc(ultimaAlteracao.texto) : ''}</small></div>`;
    const linhas = [
      ['Unidade', item.unidade], ['Local / setor', item.local], ['Hostname', item.hostname],
      ['IP', item.ip], ['Sistema operacional', item.so], ['Responsável', item.responsavel],
      ['Patrimônio / série', item.patrimonio], ['Situação', item.status],
      ['Data de aquisição', item.aquisicao ? formatarPrazo(item.aquisicao) : ''],
      ['Garantia até', item.garantiaAte ? formatarPrazo(item.garantiaAte) : ''],
      ['Situação da garantia', garantia.rotulo],
      ['Substituído por', item.substituidoPorNome || ''],
      ['Observações', item.obs],
    ];
    $('detalhe-campos').innerHTML = linhas.map(([rotulo, valor]) =>
      `<div><dt>${esc(rotulo)}</dt><dd>${valor ? esc(valor) : '<span class="muted">Não informado</span>'}</dd></div>`).join('');
    const ciclo = cicloDeVida(item, manutencoes);
    $('detalhe-etapa').textContent = 'Etapa atual: ' + ciclo.etapaAtual;
    $('detalhe-ciclo').innerHTML = ciclo.eventos.length
      ? ciclo.eventos.map((ev) => `<li><span class="ciclo-etapa">${esc(ev.etapa)}</span><span class="ciclo-texto">${esc(ev.texto)}</span><time>${esc(formatarData(ev.quando))}</time></li>`).join('')
      : '<li>Sem eventos registrados ainda.</li>';
    const rel = relacionados(item, itens);
    const vistos = new Set();
    const grupoRel = (titulo, lista) => {
      const novos = lista.filter((i) => !vistos.has(i.id));
      novos.forEach((i) => vistos.add(i.id));
      return novos.length
        ? `<p class="rel-titulo">${esc(titulo)}</p><div class="rel-lista">${novos.map((i) => `<button class="row-btn" type="button" data-relacionado="${esc(i.id)}"><span class="dot ${classeStatus(i.status)}"></span>${esc(i.nome)} <span class="detalhe-inline">${esc(i.tipo)} · ${esc(i.status)}${i.local ? ' · ' + esc(i.local) : ''}</span></button>`).join('')}</div>`
        : '';
    };
    $('detalhe-relacionados').innerHTML =
      grupoRel('Substituto deste equipamento', rel.substituto ? [rel.substituto] : []) +
      grupoRel('Este equipamento substitui', rel.substitui) +
      grupoRel('Equipamentos de rede do setor', rel.redeSetor) +
      grupoRel('Equipamentos de rede da unidade', rel.redeUnidade) +
      grupoRel('Computadores vinculados à unidade', rel.computadoresUnidade) +
      grupoRel('Mesmo setor (' + (item.local || '—') + ')', rel.mesmoSetor) +
      grupoRel('Mesma unidade (' + item.unidade + ')', rel.mesmaUnidade) ||
      '<p class="muted">Nenhum equipamento relacionado na mesma unidade ou setor.</p>';
    const doEquipamento = filtrarManutencoes(manutencoes.filter((m) => m.equipamentoId === item.id));
    $('detalhe-manutencoes-lista').innerHTML = doEquipamento.length
      ? doEquipamento.map((m) => `<li><time>${esc(formatarData(m.abertaEm))}</time><span><span class="quem">${esc(m.titulo)}</span> — <span class="pill ${classeManutencao(m.status)}">${esc(m.status)}</span> · ${esc(m.prioridade)} · responsável: ${esc(m.responsavel)}${m.prazo ? ' · prazo ' + esc(formatarPrazo(m.prazo)) : ''}${(m.comentarios || []).length ? `<span class="mudancas"><span class="mudanca">Último comentário: “${esc(m.comentarios[m.comentarios.length - 1].texto)}” — ${esc(m.comentarios[m.comentarios.length - 1].autor)}</span></span>` : ''}</span></li>`).join('')
      : '<li>Nenhuma manutenção solicitada para este equipamento.</li>';
    const hist = [...(item.historico || [])].reverse();
    $('detalhe-historico-lista').innerHTML = hist.length
      ? hist.map((h) => `<li><time>${esc(formatarData(h.quando))}</time><span>${esc(h.texto)}${mudancasHTML(h)}</span></li>`).join('')
      : '<li>Nenhuma alteração registrada.</li>';
    $('overlay-detalhe').classList.remove('oculto');
  }
  function fecharDetalhe() { $('overlay-detalhe').classList.add('oculto'); detalheAtual = null; }

  function abrirModal(item) {
    $('form-erro').classList.add('oculto');
    $('f-id').value = item ? item.id : '';
    $('modal-titulo').textContent = item ? 'Editar equipamento' : 'Novo equipamento';
    $('f-nome').value = item?.nome || '';
    $('f-tipo').value = item?.tipo || 'Servidor';
    $('f-unidade').value = item?.unidade || '';
    $('f-local').value = item?.local || '';
    $('f-hostname').value = item?.hostname || '';
    $('f-ip').value = item?.ip || '';
    $('f-so').value = item?.so || '';
    $('f-responsavel').value = item?.responsavel || '';
    $('f-patrimonio').value = item?.patrimonio || '';
    $('f-status').value = item?.status || 'Ativo';
    $('f-aquisicao').value = item?.aquisicao || '';
    $('f-garantia').value = item?.garantiaAte || '';
    const candidatos = itens.filter((i) => !item || i.id !== item.id)
      .sort((a, b) => a.unidade.localeCompare(b.unidade) || a.nome.localeCompare(b.nome));
    $('f-substituto').innerHTML = '<option value="">— nenhum —</option>' + candidatos.map((i) =>
      `<option value="${esc(i.id)}"${item && i.id === item.substituidoPorId ? ' selected' : ''}>${esc(i.nome)} — ${esc(i.unidade)}</option>`).join('');
    $('f-obs').value = item?.obs || '';
    $('btn-excluir').classList.toggle('oculto', !item);
    const hist = $('detalhe-historico');
    if (item && item.historico && item.historico.length) {
      hist.classList.remove('oculto');
      $('lista-historico-item').innerHTML = [...item.historico].reverse()
        .map((h) => `<li><time>${esc(formatarData(h.quando))}</time><span>${esc(h.texto)}${mudancasHTML(h)}</span></li>`).join('');
    } else {
      hist.classList.add('oculto');
    }
    $('overlay').classList.remove('oculto');
    $('f-nome').focus();
  }
  function fecharModal() { $('overlay').classList.add('oculto'); }

  $('btn-novo').addEventListener('click', () => abrirModal(null));
  $('btn-novo-vazio').addEventListener('click', () => abrirModal(null));
  $('btn-fechar').addEventListener('click', fecharModal);
  $('btn-cancelar').addEventListener('click', fecharModal);
  $('overlay').addEventListener('click', (e) => { if (e.target === $('overlay')) fecharModal(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { fecharModal(); fecharDetalhe(); fecharManutencao(); $('overlay-exportar').classList.add('oculto'); }
  });
  $('tbody').addEventListener('click', (e) => {
    const editar = e.target.closest('[data-editar]');
    const detalhe = e.target.closest('[data-detalhe]');
    const id = editar ? editar.dataset.editar : detalhe ? detalhe.dataset.detalhe : null;
    if (!id) return;
    const item = itens.find((i) => i.id === id);
    if (!item) return;
    if (editar) abrirModal(item); else abrirDetalhe(item);
  });
  $('lista-garantias').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-detalhe]');
    if (!btn) return;
    const item = itens.find((i) => i.id === btn.dataset.detalhe);
    if (item) abrirDetalhe(item);
  });
  $('btn-fechar-detalhe').addEventListener('click', fecharDetalhe);
  $('btn-detalhe-fechar').addEventListener('click', fecharDetalhe);
  $('overlay-detalhe').addEventListener('click', (e) => { if (e.target === $('overlay-detalhe')) fecharDetalhe(); });
  $('detalhe-relacionados').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-relacionado]');
    if (!btn) return;
    const item = itens.find((i) => i.id === btn.dataset.relacionado);
    if (item) abrirDetalhe(item);
  });
  $('btn-detalhe-editar').addEventListener('click', () => { const item = detalheAtual; fecharDetalhe(); if (item) abrirModal(item); });
  $('btn-detalhe-excluir').addEventListener('click', () => { if (detalheAtual) excluir(detalheAtual.id); });


  function sincronizarStatusEquipamento(equipamentoId, agora) {
    const item = itens.find((i) => i.id === equipamentoId);
    if (!item) return;
    const pendente = manutencoes.some((m) => m.equipamentoId === equipamentoId && manutencaoPendente(m));
    if (pendente && item.status === 'Ativo') {
      const { item: atualizado } = editarEquipamento(item, { ...item, status: 'Em manutenção' }, agora);
      itens[itens.indexOf(item)] = atualizado;
    } else if (!pendente && item.status === 'Em manutenção') {
      const { item: atualizado } = editarEquipamento(item, { ...item, status: 'Ativo' }, agora);
      itens[itens.indexOf(item)] = atualizado;
    }
  }

  function preencherEquipamentosManutencao(selecionado) {
    const ordenados = [...itens].sort((a, b) => a.unidade.localeCompare(b.unidade) || a.nome.localeCompare(b.nome));
    $('m-equipamento').innerHTML = ordenados.length
      ? ordenados.map((i) => `<option value="${esc(i.id)}"${i.id === selecionado ? ' selected' : ''}>${esc(i.nome)} — ${esc(i.unidade)}${i.patrimonio ? ' · ' + esc(i.patrimonio) : ''}</option>`).join('')
      : '<option value="">Cadastre um equipamento primeiro</option>';
  }
  let manutencaoAtual = null;
  function desenharEtapasManutencao(status) {
    const idx = ETAPAS_MANUTENCAO.indexOf(status);
    $('manutencao-etapas').innerHTML = status === 'Cancelada'
      ? '<span class="etapa cancelada">Solicitação cancelada</span>'
      : ETAPAS_MANUTENCAO.map((etapa, i) => `<span class="etapa${i < idx ? ' feita' : i === idx ? ' atual' : ''}">${i < idx ? '✓ ' : ''}${esc(etapa)}</span>`).join('<span class="etapa-seta" aria-hidden="true">→</span>');
    const proxima = proximaEtapaManutencao(status);
    $('btn-avancar-etapa').classList.toggle('oculto', !manutencaoAtual || !proxima);
    if (proxima) $('btn-avancar-etapa').textContent = 'Avançar para: ' + proxima;
  }
  function desenharComentariosManutencao() {
    const lista = manutencaoAtual?.comentarios || [];
    $('lista-comentarios-manutencao').innerHTML = lista.length
      ? [...lista].reverse().map((c) => `<li><time>${esc(formatarData(c.quando))}</time><span><span class="quem">${esc(c.autor)}</span> — ${esc(c.texto)}</span></li>`).join('')
      : '<li>Nenhum comentário ainda. Registre o andamento aqui.</li>';
  }
  function abrirManutencao(manutencao, equipamentoId) {
    manutencaoAtual = manutencao || null;
    $('manutencao-erro').classList.add('oculto');
    $('m-id').value = manutencao ? manutencao.id : '';
    $('manutencao-titulo').textContent = manutencao ? 'Editar solicitação de manutenção' : 'Nova solicitação de manutenção';
    preencherEquipamentosManutencao(manutencao?.equipamentoId || equipamentoId || itens[0]?.id);
    $('m-equipamento').disabled = Boolean(manutencao);
    $('m-titulo').value = manutencao?.titulo || '';
    $('m-descricao').value = manutencao?.descricao || '';
    $('m-responsavel').value = manutencao?.responsavel || '';
    $('m-prazo').value = manutencao?.prazo || '';
    $('m-prioridade').value = manutencao?.prioridade || 'Média';
    $('m-status').value = manutencao?.status || 'Aberta';
    desenharEtapasManutencao(manutencao?.status || 'Aberta');
    $('manutencao-comentarios').classList.toggle('oculto', !manutencao);
    $('c-autor').value = manutencao?.responsavel || '';
    $('c-texto').value = '';
    desenharComentariosManutencao();
    const hist = $('manutencao-historico');
    if (manutencao?.historico?.length) {
      hist.classList.remove('oculto');
      $('lista-historico-manutencao').innerHTML = [...manutencao.historico].reverse()
        .map((h) => `<li><time>${esc(formatarData(h.quando))}</time><span>${esc(h.texto)}${mudancasHTML(h)}</span></li>`).join('');
    } else hist.classList.add('oculto');
    $('overlay-manutencao').classList.remove('oculto');
    $('m-titulo').focus();
  }
  function fecharManutencao() { $('overlay-manutencao').classList.add('oculto'); manutencaoAtual = null; }
  function aplicarManutencaoAtualizada(atualizada) {
    manutencoes[manutencoes.indexOf(manutencaoAtual)] = atualizada;
    manutencaoAtual = atualizada;
    sincronizarStatusEquipamento(atualizada.equipamentoId, new Date().toISOString());
    salvar(); render();
    $('m-status').value = atualizada.status;
    desenharEtapasManutencao(atualizada.status);
    desenharComentariosManutencao();
    $('lista-historico-manutencao').innerHTML = [...(atualizada.historico || [])].reverse()
      .map((h) => `<li><time>${esc(formatarData(h.quando))}</time><span>${esc(h.texto)}${mudancasHTML(h)}</span></li>`).join('');
    $('manutencao-historico').classList.remove('oculto');
  }
  $('btn-avancar-etapa').addEventListener('click', () => {
    if (!manutencaoAtual) return;
    const { manutencao: atualizada, etapa } = avancarEtapaManutencao(manutencaoAtual, new Date().toISOString());
    if (!etapa) return;
    aplicarManutencaoAtualizada(atualizada);
    toast('Etapa atualizada: ' + etapa + '.');
  });
  $('btn-comentar').addEventListener('click', () => {
    if (!manutencaoAtual) return;
    try {
      const { manutencao: atualizada } = adicionarComentarioManutencao(manutencaoAtual,
        { autor: $('c-autor').value, texto: $('c-texto').value }, new Date().toISOString());
      $('c-texto').value = '';
      aplicarManutencaoAtualizada(atualizada);
      toast('Comentário registrado.');
    } catch (erro) { toast(erro.message); $('c-texto').focus(); }
  });

  $('btn-nova-manutencao').addEventListener('click', () => abrirManutencao(null));
  $('btn-detalhe-manutencao').addEventListener('click', () => { const item = detalheAtual; fecharDetalhe(); if (item) abrirManutencao(null, item.id); });
  $('btn-fechar-manutencao').addEventListener('click', fecharManutencao);
  $('btn-cancelar-manutencao').addEventListener('click', fecharManutencao);
  $('overlay-manutencao').addEventListener('click', (e) => { if (e.target === $('overlay-manutencao')) fecharManutencao(); });
  $('tbody-manutencao').addEventListener('click', (e) => {
    const concluir = e.target.closest('[data-concluir-manutencao]');
    const avancar = e.target.closest('[data-avancar-manutencao]');
    const editar = e.target.closest('[data-editar-manutencao]');
    const id = concluir ? concluir.dataset.concluirManutencao : avancar ? avancar.dataset.avancarManutencao : editar ? editar.dataset.editarManutencao : null;
    if (!id) return;
    const manutencao = manutencoes.find((m) => m.id === id);
    if (!manutencao) return;
    if (editar) { abrirManutencao(manutencao); return; }
    if (avancar) {
      const agoraAvanco = new Date().toISOString();
      const { manutencao: atualizada, etapa } = avancarEtapaManutencao(manutencao, agoraAvanco);
      if (!etapa) return;
      manutencoes[manutencoes.indexOf(manutencao)] = atualizada;
      sincronizarStatusEquipamento(atualizada.equipamentoId, agoraAvanco);
      salvar(); render(); toast('Etapa atualizada: ' + etapa + '.');
      return;
    }
    if (!confirm(`Concluir a manutenção “${manutencao.titulo}”?`)) return;
    const agora = new Date().toISOString();
    const { manutencao: atualizada } = atualizarManutencao(manutencao, { ...manutencao, status: 'Concluída' }, agora);
    manutencoes[manutencoes.indexOf(manutencao)] = atualizada;
    sincronizarStatusEquipamento(atualizada.equipamentoId, agora);
    salvar(); render(); toast('Manutenção concluída.');
  });
  $('form-manutencao').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = $('m-id').value || null;
    const existente = id ? manutencoes.find((m) => m.id === id) : null;
    const dados = {
      equipamentoId: existente?.equipamentoId || $('m-equipamento').value,
      titulo: $('m-titulo').value.trim(), descricao: $('m-descricao').value.trim(),
      responsavel: $('m-responsavel').value.trim(), prazo: $('m-prazo').value,
      prioridade: $('m-prioridade').value, status: $('m-status').value,
    };
    const erros = validarManutencao(dados, itens);
    if (erros.length) {
      const caixa = $('manutencao-erro');
      caixa.textContent = erros.join(' ');
      caixa.classList.remove('oculto');
      return;
    }
    const agora = new Date().toISOString();
    if (existente) {
      const { manutencao: atualizada, mudancas } = atualizarManutencao(existente, dados, agora);
      manutencoes[manutencoes.indexOf(existente)] = atualizada;
      sincronizarStatusEquipamento(atualizada.equipamentoId, agora);
      toast(mudancas.length ? 'Solicitação de manutenção atualizada.' : 'Nenhuma alteração para salvar.');
    } else {
      const equipamento = itens.find((i) => i.id === dados.equipamentoId);
      const nova = criarManutencao(dados, equipamento, agora, 'man-' + Date.now().toString(36));
      manutencoes.push(nova);
      sincronizarStatusEquipamento(nova.equipamentoId, agora);
      toast('Solicitação de manutenção aberta.');
    }
    salvar(); fecharManutencao(); render();
  });

  $('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = $('f-id').value || null;
    const dados = {
      nome: $('f-nome').value.trim(), tipo: $('f-tipo').value,
      unidade: $('f-unidade').value.trim(), local: $('f-local').value.trim(),
      hostname: $('f-hostname').value.trim(), ip: $('f-ip').value.trim(),
      so: $('f-so').value.trim(), responsavel: $('f-responsavel').value.trim(),
      patrimonio: $('f-patrimonio').value.trim(), status: $('f-status').value,
      aquisicao: $('f-aquisicao').value, garantiaAte: $('f-garantia').value,
      substituidoPorId: $('f-substituto').value,
      substituidoPorNome: $('f-substituto').value
        ? (itens.find((i) => i.id === $('f-substituto').value)?.nome || '') : '',
      obs: $('f-obs').value.trim(),
    };
    const erros = validarEquipamento(dados, itens, id);
    if (erros.length) {
      const caixa = $('form-erro');
      caixa.textContent = erros.join(' ');
      caixa.classList.remove('oculto');
      return;
    }
    const agora = new Date().toISOString();
    if (id) {
      const indice = itens.findIndex((i) => i.id === id);
      const { item, mudancas } = editarEquipamento(itens[indice], dados, agora);
      itens[indice] = item;
      toast(mudancas.length ? `Equipamento atualizado (${mudancas.length} campo(s) alterado(s)).` : 'Nenhuma alteração para salvar.');
    } else {
      itens.push(criarEquipamento(dados, agora, 'eq-' + Date.now().toString(36)));
      toast('Equipamento cadastrado.');
    }
    salvar();
    fecharModal();
    render();
  });

  function excluir(id) {
    const item = itens.find((i) => i.id === id);
    if (!item) return;
    if (!confirm(`Excluir “${item.nome}” do cadastro? A exclusão fica registrada no histórico.`)) return;
    const pendentes = manutencoes.filter((m) => m.equipamentoId === id && manutencaoPendente(m)).length;
    if (pendentes && !confirm(`Este equipamento tem ${pendentes} manutenção(ões) pendente(s). O histórico das solicitações será mantido. Excluir mesmo assim?`)) return;
    const resultado = excluirEquipamento(itens, id, new Date().toISOString());
    itens = resultado.itens;
    manutencoes = manutencoes.map((m) => m.equipamentoId === id ? { ...m, equipamentoId: null } : m);
    itens = itens.map((i) => i.substituidoPorId === id ? { ...i, substituidoPorId: '' } : i);
    if (resultado.registro) auditoria.push(resultado.registro);
    salvar();
    fecharModal();
    fecharDetalhe();
    render();
    toast('Equipamento excluído.');
  }
  $('btn-excluir').addEventListener('click', () => excluir($('f-id').value));

  document.querySelector('.charts').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-grafico]');
    if (!btn || !btn.dataset.grafico) return;
    const select = { unidade: $('filtro-unidade'), tipo: $('filtro-tipo'), setor: $('filtro-setor'), status: $('filtro-status') }[btn.dataset.grafico];
    if (!select) return;
    select.value = select.value === btn.dataset.valor ? '' : btn.dataset.valor;
    render();
    document.getElementById('equipamentos').scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast(select.value ? `Filtrando por ${btn.dataset.valor}. Clique de novo no gráfico para limpar.` : 'Filtro do gráfico limpo.');
  });
  $('lista-setores').addEventListener('click', (e) => {
    const detalhe = e.target.closest('[data-detalhe-setor]');
    if (detalhe) {
      const item = itens.find((i) => i.id === detalhe.dataset.detalheSetor);
      if (item) abrirDetalhe(item);
      return;
    }
    const head = e.target.closest('[data-setor-unidade]');
    if (!head) return;
    const mesma = $('filtro-unidade').value === head.dataset.setorUnidade && $('filtro-setor').value === head.dataset.setorNome;
    $('filtro-unidade').value = mesma ? '' : head.dataset.setorUnidade;
    $('filtro-setor').value = mesma || head.dataset.setorNome === 'Sem setor informado' ? '' : head.dataset.setorNome;
    render();
    document.getElementById('equipamentos').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('btn-limpar-filtros').addEventListener('click', () => {
    for (const id of ['busca', 'filtro-unidade', 'filtro-tipo', 'filtro-setor', 'filtro-status', 'filtro-garantia']) $(id).value = '';
    render(); toast('Filtros limpos.');
  });
  for (const id of ['busca', 'filtro-unidade', 'filtro-tipo', 'filtro-setor', 'filtro-status', 'filtro-garantia', 'busca-manutencao', 'filtro-manutencao-status', 'filtro-manutencao-prioridade', 'filtro-manutencao-unidade']) {
    $(id).addEventListener('input', render);
    $(id).addEventListener('change', render);
  }

  function baixar(nome, conteudo, tipo) {
    const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    const a = document.createElement('a');
    a.href = url; a.download = nome; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  $('btn-exportar').addEventListener('click', () => {
    $('exportar-erro').classList.add('oculto');
    $('overlay-exportar').classList.remove('oculto');
  });
  $('btn-fechar-exportar').addEventListener('click', () => $('overlay-exportar').classList.add('oculto'));
  $('overlay-exportar').addEventListener('click', (e) => { if (e.target === $('overlay-exportar')) $('overlay-exportar').classList.add('oculto'); });
  $('exp-csv').addEventListener('click', () => { baixar('central-infraestrutura.csv', gerarCSV(itens), 'text/csv;charset=utf-8'); toast('Planilha CSV baixada.'); });
  $('exp-relatorio').addEventListener('click', () => { baixar('central-infraestrutura-relatorio.md', gerarRelatorio(itens, manutencoes, new Date().toISOString()), 'text/markdown;charset=utf-8'); toast('Relatório baixado.'); });
  $('exp-csv-manutencao').addEventListener('click', () => { baixar('central-infraestrutura-manutencoes.csv', gerarCSVManutencoes(filtrarManutencoes(manutencoes)), 'text/csv;charset=utf-8'); toast('Planilha de manutenções baixada.'); });
  $('exp-json').addEventListener('click', () => { baixar('central-infraestrutura.json', exportarJSON(itens, auditoria, new Date().toISOString(), manutencoes), 'application/json'); toast('Cópia JSON baixada.'); });
  function restaurarExemplos() {
    if (itens.length && !confirm('Restaurar os equipamentos de exemplo? O cadastro atual será substituído.')) return;
    const agoraExemplos = new Date().toISOString();
    itens = exemplos(agoraExemplos);
    manutencoes = exemplosManutencoes(itens, agoraExemplos);
    auditoria.push({ quando: new Date().toISOString(), acao: 'exemplos', nome: 'Exemplos', texto: 'Equipamentos de exemplo carregados (matriz e filiais).', mudancas: [] });
    salvar();
    $('overlay-exportar').classList.add('oculto');
    render();
    toast('Exemplos restaurados.');
  }
  $('btn-restaurar').addEventListener('click', restaurarExemplos);
  $('btn-exemplos-vazio').addEventListener('click', restaurarExemplos);
  $('imp-json').addEventListener('change', async (e) => {
    const arquivo = e.target.files[0];
    e.target.value = '';
    if (!arquivo) return;
    try {
      const importado = normalizarImportacao(JSON.parse(await arquivo.text()), new Date().toISOString());
      itens = importado.itens;
      manutencoes = importado.manutencoes || [];
      auditoria = [...importado.auditoria, { quando: new Date().toISOString(), acao: 'importacao', nome: 'Importação', texto: `Cadastro importado de cópia JSON (${itens.length} equipamento(s) e ${manutencoes.length} manutenção(ões)).`, mudancas: [] }];
      salvar();
      $('overlay-exportar').classList.add('oculto');
      render();
      toast('Cadastro importado.');
    } catch (erro) {
      const caixa = $('exportar-erro');
      caixa.textContent = 'Não consegui importar: ' + (erro.message || 'o arquivo não é uma cópia válida da Central de Infraestrutura.');
      caixa.classList.remove('oculto');
    }
  });

  render();
}
