import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { validarIP, validarHostname, filtrar, contarPor, resumo, validarEquipamento, gerarCSV, exemplos } = require('../script.js');

let total = 0;
function ok(cond, msg) { assert.ok(cond, msg); total++; }

const itens = exemplos('2026-12-29T20:00:00.000Z');

// Exemplos íntegros
ok(itens.length === 11, 'onze exemplos');
ok(new Set(itens.map((i) => i.id)).size === itens.length, 'ids únicos');
ok(itens.every((i) => i.historico.length === 1), 'histórico inicial');
ok(itens.every((i) => validarIP(i.ip) && validarHostname(i.hostname)), 'IPs e hostnames dos exemplos válidos');

// Validação de IP e hostname
ok(validarIP('192.168.0.10') && validarIP(''), 'IP válido e vazio');
ok(!validarIP('192.168.0.300') && !validarIP('192.168.0') && !validarIP('abc'), 'IP inválido recusado');
ok(validarHostname('srv-arquivos-01') && validarHostname(''), 'hostname válido e vazio');
ok(!validarHostname('servidor arquivos') && !validarHostname('-srv'), 'hostname inválido recusado');

// Resumo e gráficos
const r = resumo(itens);
ok(r.total === 11 && r.unidades === 3, 'total e unidades');
ok(r.ativos + r.atencao + r.inativos === r.total, 'situações somam o total');
ok(contarPor(itens, 'unidade')[0].nome === 'Matriz', 'matriz concentra mais equipamentos');
ok(contarPor(itens, 'tipo').reduce((s, d) => s + d.total, 0) === 11, 'tipos somam o total');

// Busca e filtros
ok(filtrar(itens, { unidade: 'Filial Centro' }).length === 3, 'filtro por unidade');
ok(filtrar(itens, { tipo: 'Servidor' }).length === 3, 'filtro por tipo');
ok(filtrar(itens, { status: 'Inativo' }).length === 1, 'filtro por situação');
ok(filtrar(itens, { busca: 'srv-arquivos' }).length === 1, 'busca por hostname');
ok(filtrar(itens, { busca: '192.168.20' }).length === 3, 'busca por faixa de IP');
ok(filtrar(itens, { busca: 'infraestrutura matriz' }).length >= 2, 'busca com vários termos');
ok(filtrar(itens, { busca: 'impressora', unidade: 'Matriz' }).length === 0, 'filtros combinados');

// Validação do cadastro
const valido = { nome: 'Switch novo', tipo: 'Switch', unidade: 'Matriz', hostname: 'sw-novo', ip: '192.168.10.50', status: 'Ativo' };
ok(validarEquipamento(valido, itens, null).length === 0, 'cadastro válido passa');
ok(validarEquipamento({ ...valido, nome: ' ' }, itens, null).length === 1, 'nome obrigatório');
ok(validarEquipamento({ ...valido, ip: '999.1.1.1' }, itens, null).some((e) => e.includes('IP inválido')), 'IP inválido barrado');
ok(validarEquipamento({ ...valido, ip: '192.168.10.10' }, itens, null).some((e) => e.includes('já está em uso')), 'IP duplicado barrado');
ok(validarEquipamento({ ...valido, hostname: 'SRV-ARQUIVOS-01' }, itens, null).some((e) => e.includes('hostname')), 'hostname duplicado barrado sem diferenciar caixa');
ok(validarEquipamento({ ...valido, ip: '192.168.10.10', hostname: 'srv-arquivos-01' }, itens, 'ex-1').length === 0, 'editar o próprio item não acusa duplicidade');
const inativo = itens.find((i) => i.status === 'Inativo');
ok(validarEquipamento({ ...valido, hostname: inativo.hostname }, itens, null).length === 0, 'hostname de inativo pode ser reutilizado');

// CSV
const csv = gerarCSV([{ nome: 'Servidor; teste', tipo: 'Servidor', unidade: 'Matriz', local: '', hostname: 'srv', ip: '10.0.0.1', so: 'Linux', responsavel: 'Equipe', patrimonio: 'P1', status: 'Ativo', obs: 'linha "x"' }]);
ok(csv.startsWith('﻿Nome;Tipo;Unidade'), 'CSV com BOM e cabeçalho');
ok(csv.includes('"Servidor; teste"') && csv.includes('"linha ""x"""'), 'CSV escapa separador e aspas');
ok(gerarCSV(itens).split('\r\n').length === 12, 'CSV com uma linha por equipamento');

// Cadastro zerado (como a central abre)
const vazio = resumo([]);
ok(vazio.total === 0 && vazio.ativos === 0 && vazio.atencao === 0 && vazio.inativos === 0 && vazio.unidades === 0, 'resumo zerado sem equipamentos');
ok(filtrar([], { busca: 'servidor' }).length === 0 && contarPor([], 'unidade').length === 0, 'filtros e gráficos vazios sem equipamentos');
ok(gerarCSV([]).split('\r\n').length === 1, 'CSV zerado só com cabeçalho');

console.log(`Central de Infraestrutura: ${total} verificações aprovadas.`);

// --- Fluxo real: cadastrar, editar, excluir, persistir, exportar e importar ---
const { indicadores, diferencas, criarEquipamento, editarEquipamento, excluirEquipamento,
  normalizarImportacao, exportarJSON, carregarEstado, salvarEstado, CHAVE } = require('../script.js');

const t0 = '2026-12-29T20:30:00.000Z';
const t1 = '2026-12-29T21:00:00.000Z';
const t2 = '2026-12-29T21:30:00.000Z';
let parque = [];
let auditoria = [];

// Cadastro
const novo = criarEquipamento({ nome: 'Servidor de arquivos', tipo: 'Servidor', unidade: 'Matriz', local: 'Sala de servidores', hostname: 'srv-arquivos-01', ip: '192.168.10.10', so: 'Windows Server', responsavel: 'Equipe de infraestrutura', patrimonio: 'PAT-0101', status: 'Ativo', obs: '' }, t0, 'eq-1');
parque.push(novo);
ok(parque.length === 1 && novo.historico[0].acao === 'cadastro' && novo.historico[0].quando === t0, 'cadastro registra ação e quando');

// Edição com antes/depois de todos os campos
const edicao = editarEquipamento(novo, { ...novo, ip: '192.168.10.15', status: 'Em manutenção', responsavel: 'Suporte' }, t1);
parque[0] = edicao.item;
ok(edicao.mudancas.length === 3, 'edição detecta os três campos alterados');
const mudIp = edicao.mudancas.find((m) => m.campo === 'ip');
ok(mudIp.de === '192.168.10.10' && mudIp.para === '192.168.10.15' && mudIp.rotulo === 'IP', 'histórico guarda antes e depois do IP');
ok(edicao.item.historico.length === 2 && edicao.item.historico[1].quando === t1, 'edição entra no histórico com data e hora');
ok(editarEquipamento(edicao.item, { ...edicao.item }, t1).mudancas.length === 0, 'salvar sem mudar não inventa alteração');
ok(diferencas({ nome: 'A', obs: '' }, { nome: 'A', obs: 'nota' })[0].de === '—', 'campo vazio aparece como traço no antes');

// Indicadores por unidade, tipo e situação
parque.push(criarEquipamento({ nome: 'Switch core', tipo: 'Switch', unidade: 'Matriz', local: '', hostname: 'sw-core', ip: '192.168.10.2', so: 'Firmware', responsavel: '', patrimonio: '', status: 'Ativo', obs: '' }, t0, 'eq-2'));
parque.push(criarEquipamento({ nome: 'Roteador filial', tipo: 'Roteador', unidade: 'Filial Centro', local: '', hostname: 'rt-filial', ip: '192.168.20.1', so: 'Firmware', responsavel: '', patrimonio: '', status: 'Inativo', obs: '' }, t0, 'eq-3'));
const ind = indicadores(parque);
ok(ind.total === 3 && ind.porUnidade.length === 2, 'indicadores agrupam por unidade');
const matriz = ind.porUnidade.find((u) => u.nome === 'Matriz');
ok(matriz.total === 2 && matriz.ativos === 1 && matriz.atencao === 1 && matriz.pctAtivos === 50, 'indicador da matriz com disponibilidade');
ok(ind.porTipo.reduce((s, d) => s + d.pct, 0) >= 99, 'percentuais por tipo fecham o total');
ok(ind.porStatus.find((d) => d.nome === 'Inativo').pct === 33, 'percentual por situação');

// Persistência real (storage simulado, mesmo caminho do navegador)
const memoria = new Map();
const storage = { getItem: (k) => memoria.get(k) ?? null, setItem: (k, v) => memoria.set(k, v) };
ok(carregarEstado(storage).itens.length === 0, 'sem nada salvo, abre zerado');
salvarEstado(storage, { itens: parque, auditoria });
const recarregado = carregarEstado(storage);
ok(recarregado.itens.length === 3 && recarregado.itens[0].ip === '192.168.10.15', 'persistência guarda edição após recarregar');
ok(recarregado.itens[0].historico.length === 2, 'histórico persiste junto do cadastro');
memoria.set(CHAVE, JSON.stringify(parque)); // formato antigo (só a lista)
ok(carregarEstado(storage).itens.length === 3, 'cadastro antigo em lista continua abrindo');
memoria.set(CHAVE, 'não é json');
ok(carregarEstado(storage).itens.length === 0, 'cadastro ilegível abre zerado sem quebrar');

// Exclusão registrada na auditoria
const exclusao = excluirEquipamento(parque, 'eq-3', t2);
parque = exclusao.itens;
auditoria.push(exclusao.registro);
ok(parque.length === 2 && exclusao.registro.acao === 'exclusao' && exclusao.registro.quando === t2, 'exclusão remove e registra quando');
ok(exclusao.registro.texto.includes('Filial Centro') && exclusao.registro.texto.includes('192.168.20.1'), 'registro de exclusão guarda unidade e IP');
ok(excluirEquipamento(parque, 'inexistente', t2).registro === null, 'excluir id inexistente não gera registro falso');

// Exportar e importar de volta (ida e volta completa)
const copia = exportarJSON(parque, auditoria, t2);
const importado = normalizarImportacao(JSON.parse(copia), t2);
ok(importado.itens.length === 2 && importado.itens[0].historico.length === 2, 'importação restaura equipamentos e históricos');
ok(importado.auditoria.length === 1 && importado.auditoria[0].acao === 'exclusao', 'importação restaura a auditoria');
const importadoAntigo = normalizarImportacao(JSON.parse(JSON.stringify(parque)), t2);
ok(importadoAntigo.itens.length === 2, 'cópia antiga em lista também importa');
let erroImportacao = '';
try { normalizarImportacao({ qualquer: 'coisa' }, t2); } catch (e) { erroImportacao = e.message; }
ok(erroImportacao.includes('lista de equipamentos'), 'arquivo inválido é recusado com motivo');
erroImportacao = '';
try { normalizarImportacao([{ nome: 'Sem unidade' }], t2); } catch (e) { erroImportacao = e.message; }
ok(erroImportacao.includes('sem nome ou unidade'), 'equipamento incompleto é recusado');
erroImportacao = '';
try {
  normalizarImportacao([
    { nome: 'A', unidade: 'Matriz', ip: '10.0.0.1', status: 'Ativo' },
    { nome: 'B', unidade: 'Matriz', ip: '10.0.0.1', status: 'Ativo' },
  ], t2);
} catch (e) { erroImportacao = e.message; }
ok(erroImportacao.includes('já está em uso'), 'importação com IP duplicado é recusada');
const idsRepetidos = normalizarImportacao([
  { id: 'x', nome: 'A', unidade: 'Matriz', status: 'Ativo' },
  { id: 'x', nome: 'B', unidade: 'Matriz', status: 'Ativo' },
], t2);
ok(new Set(idsRepetidos.itens.map((i) => i.id)).size === 2, 'ids repetidos na importação são separados');

console.log(`Fluxo completo (cadastro, edição, exclusão, persistência, exportação e importação): ${total} verificações aprovadas no total.`);

// --- Gestão de manutenção, relatórios e auditoria ---
const { STATUS_MANUTENCAO, PRIORIDADES, manutencaoPendente, validarManutencao, criarManutencao,
  atualizarManutencao, resumoManutencoes, filtrarManutencoes, gerarCSVManutencoes,
  gerarRelatorio, exemplosManutencoes } = require('../script.js');

ok(STATUS_MANUTENCAO.includes('Aguardando peça/terceiro') && PRIORIDADES.includes('Crítica'), 'situações e prioridades de manutenção');
ok(validarEquipamento({ ...valido, patrimonio: 'pat-0101' }, itens, null).some((e) => e.includes('patrimônio')), 'patrimônio duplicado barrado sem diferenciar caixa');

const equipamentoManutencao = itens[0];
const dadosManutencao = { equipamentoId: equipamentoManutencao.id, titulo: 'Trocar fonte redundante', descricao: 'Fonte B alarmando.', responsavel: 'Equipe de infraestrutura', prioridade: 'Alta', status: 'Aberta', prazo: '2026-12-30' };
ok(validarManutencao(dadosManutencao, itens).length === 0, 'solicitação válida passa');
ok(validarManutencao({ ...dadosManutencao, responsavel: ' ' }, itens).some((e) => e.includes('responsável')), 'responsável obrigatório');
ok(validarManutencao({ ...dadosManutencao, equipamentoId: 'sumiu' }, itens).some((e) => e.includes('equipamento')), 'equipamento inexistente barrado');

let solicitacoes = [criarManutencao(dadosManutencao, equipamentoManutencao, t0, 'man-1')];
ok(solicitacoes[0].equipamentoNome === equipamentoManutencao.nome && solicitacoes[0].patrimonio === 'PAT-0101', 'solicitação guarda vínculo, unidade e patrimônio');
ok(manutencaoPendente(solicitacoes[0]) && solicitacoes[0].historico[0].acao === 'manutencao-aberta', 'abertura entra na auditoria da solicitação');

const andamento = atualizarManutencao(solicitacoes[0], { ...solicitacoes[0], status: 'Em atendimento', responsavel: 'Suporte' }, t1);
solicitacoes[0] = andamento.manutencao;
ok(andamento.mudancas.length === 2 && andamento.mudancas.some((m) => m.campo === 'status' && m.de === 'Aberta' && m.para === 'Em atendimento'), 'andamento registra antes e depois');
const conclusao = atualizarManutencao(solicitacoes[0], { ...solicitacoes[0], status: 'Concluída' }, t2);
solicitacoes[0] = conclusao.manutencao;
ok(!manutencaoPendente(solicitacoes[0]) && solicitacoes[0].concluidaEm === t2, 'conclusão fecha pendência e registra quando');
ok(solicitacoes[0].historico.at(-1).acao === 'manutencao-concluida', 'conclusão entra na auditoria');

solicitacoes.push(criarManutencao({ ...dadosManutencao, titulo: 'Revisar backup', prioridade: 'Crítica', prazo: '2026-12-28' }, itens[9], t0, 'man-2'));
solicitacoes.push(criarManutencao({ ...dadosManutencao, titulo: 'Atualizar firmware', prioridade: 'Baixa', status: 'Aguardando peça/terceiro', prazo: '' }, itens[3], t0, 'man-3'));
const resumoMan = resumoManutencoes(solicitacoes, '2026-12-29');
ok(resumoMan.pendentes === 2 && resumoMan.concluidas === 1 && resumoMan.vencidas === 1, 'resumo conta pendentes, concluídas e vencidas');
ok(filtrarManutencoes(solicitacoes)[0].id === 'man-2', 'pendente crítica vencida vem primeiro');
ok(filtrarManutencoes(solicitacoes, { busca: 'pat-0106' }).length === 1, 'busca de manutenção por patrimônio');
ok(filtrarManutencoes(solicitacoes, { unidade: 'Matriz', prioridade: 'Baixa' }).length === 1, 'filtros de manutenção combinados');

const csvManutencao = gerarCSVManutencoes(solicitacoes);
ok(csvManutencao.includes('Solicitação;Equipamento;Categoria;Unidade;Patrimônio'), 'CSV de manutenções com vínculo e patrimônio');
ok(csvManutencao.split('\r\n').length === 4, 'CSV de manutenções com uma linha por solicitação');
const relatorio = gerarRelatorio(itens, solicitacoes, '2026-12-29T22:00:00.000Z');
ok(relatorio.includes('## Inventário') && relatorio.includes('Equipamentos por unidade') && relatorio.includes('Manutenções pendentes'), 'relatório cobre inventário, unidades e pendências');
ok(relatorio.includes('Revisar backup') && !relatorio.split('### Manutenções pendentes')[1].includes('Trocar fonte redundante'), 'relatório lista só pendências na seção própria');

const exemplosMan = exemplosManutencoes(itens, t0);
ok(exemplosMan.length === 3 && exemplosMan.every((m) => itens.some((i) => i.id === m.equipamentoId)), 'exemplos opcionais de manutenção vinculados');
ok(resumoManutencoes([]).pendentes === 0 && gerarRelatorio([], [], t0).includes('Nenhuma manutenção pendente'), 'central zerada gera relatório vazio sem quebrar');

const copiaComManutencao = exportarJSON(itens, auditoria, t2, solicitacoes);
const importadoComManutencao = normalizarImportacao(JSON.parse(copiaComManutencao), t2);
ok(importadoComManutencao.manutencoes.length === 3 && importadoComManutencao.manutencoes[0].historico.length === 3, 'cópia JSON restaura manutenções e auditoria delas');
let erroManutencao = '';
try { normalizarImportacao({ itens, manutencoes: [{ titulo: 'Órfã', equipamentoId: 'nao-existe' }] }, t2); } catch (e) { erroManutencao = e.message; }
ok(erroManutencao.includes('não está na cópia'), 'importação recusa manutenção órfã');
salvarEstado(storage, { itens, auditoria, manutencoes: solicitacoes });
ok(carregarEstado(storage).manutencoes.length === 3, 'manutenções persistem no navegador');

console.log(`Gestão de manutenção e relatórios: ${total} verificações aprovadas no total.`);

// --- Ficha completa, garantias, ciclo de vida e relacionamentos ---
const { dataValida, situacaoGarantia, alertasGarantia, resumoGarantias, relacionados, cicloDeVida } = require('../script.js');
const hoje = '2026-12-29';

ok(dataValida('2026-02-28') && !dataValida('2026-02-30') && !dataValida('29/12/2026') && dataValida(''), 'datas de aquisição e garantia validadas');
ok(situacaoGarantia({ garantiaAte: '2028-06-01' }, hoje).estado === 'vigente', 'garantia vigente');
ok(situacaoGarantia({ garantiaAte: '2027-02-12' }, hoje).estado === 'vencendo', 'garantia vencendo em até 90 dias alerta');
ok(situacaoGarantia({ garantiaAte: hoje }, hoje).rotulo === 'Garantia vence hoje', 'garantia vencendo hoje');
const vencida = situacaoGarantia({ garantiaAte: '2026-12-09' }, hoje);
ok(vencida.estado === 'vencida' && vencida.diasRestantes === -20, 'garantia vencida conta os dias');
ok(situacaoGarantia({}, hoje).estado === 'sem-garantia', 'sem garantia registrada não inventa vencimento');
ok(validarEquipamento({ ...valido, aquisicao: '2026-06-01', garantiaAte: '2026-01-01' }, itens, null).some((e) => e.includes('antes da aquisição')), 'garantia antes da aquisição barrada');
ok(validarEquipamento({ ...valido, garantiaAte: '2026-13-01' }, itens, null).some((e) => e.includes('garantia inválida')), 'vencimento inválido barrado');

const alertasExemplos = alertasGarantia(itens, hoje);
ok(alertasExemplos.length === 2 && alertasExemplos[0].garantia.estado === 'vencida', 'alertas dos exemplos: vencida primeiro, depois vencendo');
ok(!alertasExemplos.some((a) => a.item.status === 'Inativo'), 'equipamento fora de operação não gera alerta de garantia');
const rg = resumoGarantias(itens, hoje);
ok(rg.vigentes + rg.vencendo + rg.vencidas + rg.semGarantia === itens.length && rg.alertas === 2, 'resumo de garantias fecha o parque');
ok(indicadores(itens, hoje).garantias.alertas === 2, 'dashboard recebe alertas de garantia');
ok(indicadores(itens, hoje).porUnidade.find((u) => u.nome === 'Matriz').setores.includes('Sala de servidores'), 'indicadores por unidade listam setores');
ok(filtrar(itens, { setor: 'Sala de servidores' }).length === 3, 'filtro por setor');
ok(gerarCSV(itens, hoje).includes('Situação da garantia') && gerarCSV(itens, hoje).includes('Garantia vencida'), 'CSV traz aquisição, garantia e situação');
const relatorioGarantia = gerarRelatorio(itens, solicitacoes, '2026-12-29T22:00:00.000Z');
ok(relatorioGarantia.includes('## Garantias') && relatorioGarantia.includes('Alertas de garantia') && relatorioGarantia.includes('## Ciclo de vida'), 'relatório cobre garantias e ciclo de vida');

// Ciclo de vida completo: cadastro → operação → manutenção → retorno → substituição
let antigo = criarEquipamento({ nome: 'Servidor antigo', tipo: 'Servidor', unidade: 'Matriz', local: 'Sala de servidores', hostname: 'srv-antigo', ip: '192.168.10.99', so: 'Linux', responsavel: 'Infra', patrimonio: 'PAT-0099', status: 'Ativo', aquisicao: '2023-01-10', garantiaAte: '2026-01-10', substituidoPorId: '', substituidoPorNome: '', obs: '' }, t0, 'eq-antigo');
let novoServidor = criarEquipamento({ nome: 'Servidor novo', tipo: 'Servidor', unidade: 'Matriz', local: 'Sala de servidores', hostname: 'srv-novo-01', ip: '192.168.10.100', so: 'Linux', responsavel: 'Infra', patrimonio: 'PAT-0100', status: 'Ativo', aquisicao: '2026-12-01', garantiaAte: '2029-12-01', substituidoPorId: '', substituidoPorNome: '', obs: '' }, t0, 'eq-novo');
const manutAntigo = criarManutencao({ equipamentoId: 'eq-antigo', titulo: 'Trocar disco', descricao: '', responsavel: 'Suporte', prioridade: 'Alta', status: 'Aberta', prazo: '' }, antigo, t1, 'man-antigo');
const manutAntigoFim = atualizarManutencao(manutAntigo, { ...manutAntigo, status: 'Concluída' }, t2).manutencao;
antigo = editarEquipamento(antigo, { ...antigo, status: 'Substituído', substituidoPorId: 'eq-novo', substituidoPorNome: 'Servidor novo' }, t2).item;
const ciclo = cicloDeVida(antigo, [manutAntigoFim]);
ok(ciclo.etapaAtual === 'Substituição', 'etapa atual do ciclo é substituição');
ok(['Cadastro', 'Aquisição', 'Manutenção', 'Retorno à operação', 'Substituição'].every((e) => ciclo.eventos.some((ev) => ev.etapa === e)), 'ciclo registra cadastro, aquisição, manutenção, retorno e substituição');
ok(ciclo.eventos[0].etapa === 'Aquisição', 'ciclo ordena eventos pela data');
ok(validarEquipamento({ ...antigo }, [antigo, novoServidor], 'eq-antigo').length === 0, 'substituído com substituto válido passa');
ok(validarEquipamento({ ...valido, status: 'Substituído' }, itens, null).some((e) => e.includes('substituiu')), 'substituído sem substituto barrado');
ok(validarEquipamento({ ...valido, substituidoPorId: 'eq-x' }, itens, 'eq-x').some((e) => e.includes('ele mesmo')), 'auto-substituição barrada');
ok(validarEquipamento({ ...valido, hostname: antigo.hostname, ip: antigo.ip, patrimonio: antigo.patrimonio }, [antigo], null).length === 0, 'hostname, IP e patrimônio de substituído podem ser reutilizados');
ok(resumo([antigo, novoServidor]).inativos === 1 && resumo([antigo]).substituidos === 1, 'resumo conta substituído fora de operação');

// Relacionamentos por unidade, setor e substituição
const parqueRel = [antigo, novoServidor, ...itens];
const relAntigo = relacionados(antigo, parqueRel);
ok(relAntigo.substituto.id === 'eq-novo', 'ficha aponta o substituto');
ok(relAntigo.mesmoSetor.some((i) => i.id === 'ex-1') && relAntigo.mesmaUnidade.some((i) => i.id === 'ex-3'), 'relacionados por setor e por unidade');
ok(relacionados(novoServidor, parqueRel).substitui.some((i) => i.id === 'eq-antigo'), 'substituto sabe quem ele substitui');
ok(!relAntigo.mesmoSetor.some((i) => i.id === 'eq-antigo'), 'relacionados não incluem o próprio equipamento');

// Ida e volta com os novos campos
const copiaNova = exportarJSON([antigo, novoServidor], [], t2, [manutAntigoFim]);
const voltaNova = normalizarImportacao(JSON.parse(copiaNova), t2);
ok(voltaNova.itens[0].garantiaAte === '2026-01-10' && voltaNova.itens[0].substituidoPorId === 'eq-novo', 'cópia JSON restaura garantia e substituição');
let erroSubstituto = '';
try { normalizarImportacao([{ ...antigo, substituidoPorId: 'sumiu' }], t2); } catch (e) { erroSubstituto = e.message; }
ok(erroSubstituto.includes('substituto não está na cópia'), 'importação recusa substituto órfão');
salvarEstado(storage, { itens: [antigo, novoServidor], auditoria: [], manutencoes: [manutAntigoFim] });
ok(carregarEstado(storage).itens[0].aquisicao === '2023-01-10', 'aquisição e garantia persistem no navegador');
ok(alertasGarantia([], hoje).length === 0 && cicloDeVida(criarEquipamento({ nome: 'X', unidade: 'Matriz', status: 'Ativo' }, t0, 'eq-x')).etapaAtual === 'Em operação', 'central zerada sem alertas e ciclo inicial em operação');

ok(total === 112, 'base da versão 19 preservada');

// Aperfeiçoamento: gráficos/filtros, setores, comentários, etapas e relacionamentos
const { agruparPorSetor, TIPOS_REDE, ETAPAS_MANUTENCAO, proximaEtapaManutencao, avancarEtapaManutencao, adicionarComentarioManutencao } =
  require('../script.js');
ok(filtrar(itens, { garantia: 'vencida', hoje }).length === 2, 'filtro de garantia vencida (inativo também aparece na lista)');
ok(filtrar(itens, { garantia: 'vencendo', hoje }).length === 1, 'filtro de garantia vencendo');
ok(filtrar(itens, { garantia: 'sem-garantia', hoje }).length === 0, 'filtro sem garantia registrada');
ok(filtrar(itens, { garantia: 'vigente', hoje }).length === 8, 'filtro de garantia vigente');
const setores = agruparPorSetor(itens);
ok(setores.reduce((soma, g) => soma + g.total, 0) === itens.length, 'setores somam todo o parque');
ok(setores.find((g) => g.unidade === 'Matriz' && g.setor === 'Sala de servidores').total === 3, 'setor da matriz agrupa servidores e storage');
ok(setores.every((g) => g.ativos + g.atencao + g.inativos === g.total), 'contagens por setor fecham');
ok(agruparPorSetor([]).length === 0, 'central zerada sem setores');
ok(indicadores(itens, hoje).setoresDetalhados.length === setores.length && indicadores(itens, hoje).disponibilidade === Math.round(r.ativos / r.total * 100), 'indicadores trazem setores e disponibilidade geral');
const relRede = relacionados(itens[0], itens);
ok(relRede.redeUnidade.some((i) => i.tipo === 'Switch') && TIPOS_REDE.includes('Firewall'), 'relacionados destacam equipamentos de rede da unidade');
ok(relacionados(itens[5], itens).computadoresUnidade.length === 0 && relacionados(itens[8], itens).mesmaUnidade.length >= 1, 'computadores vinculados à unidade identificados');
ok(ETAPAS_MANUTENCAO.length === 4 && proximaEtapaManutencao('Aberta') === 'Em atendimento', 'etapas da manutenção em ordem');
ok(proximaEtapaManutencao('Aguardando peça/terceiro') === 'Concluída' && proximaEtapaManutencao('Concluída') === null && proximaEtapaManutencao('Cancelada') === null, 'última etapa e cancelada não avançam');
let fluxo = criarManutencao({ equipamentoId: 'ex-1', titulo: 'Revisar compartilhamento', descricao: '', responsavel: 'Infra', prioridade: 'Média', status: 'Aberta', prazo: '' }, itens[0], t0, 'man-fluxo');
fluxo = avancarEtapaManutencao(fluxo, t1).manutencao;
ok(fluxo.status === 'Em atendimento' && fluxo.historico.length === 2, 'avançar etapa registra no histórico');
fluxo = adicionarComentarioManutencao(fluxo, { autor: 'Isabelly', texto: 'Testei o acesso e voltou.' }, t1).manutencao;
ok(fluxo.comentarios.length === 1 && fluxo.comentarios[0].autor === 'Isabelly', 'comentário registrado com autor');
ok(fluxo.historico.at(-1).acao === 'manutencao-comentario', 'comentário entra na linha do tempo');
let erroComentario = '';
try { adicionarComentarioManutencao(fluxo, { autor: 'X', texto: '   ' }, t1); } catch (e) { erroComentario = e.message; }
ok(erroComentario.includes('Escreva o comentário'), 'comentário vazio recusado');
fluxo = avancarEtapaManutencao(avancarEtapaManutencao(fluxo, t2).manutencao, t2).manutencao;
ok(fluxo.status === 'Concluída' && fluxo.concluidaEm === t2 && fluxo.comentarios.length === 1, 'fluxo completo até concluir preserva comentários');
const copiaComentarios = normalizarImportacao(JSON.parse(exportarJSON(itens, [], t2, [fluxo])), t2);
ok(copiaComentarios.manutencoes[0].comentarios[0].texto.includes('Testei o acesso'), 'cópia JSON restaura comentários');
ok(gerarCSVManutencoes([fluxo]).includes('Último comentário') && gerarCSVManutencoes([fluxo]).includes('Testei o acesso'), 'CSV de manutenções traz comentários');
ok(exemplosManutencoes(itens, t0).every((m) => (m.comentarios || []).length === 1), 'exemplos de manutenção têm comentário de andamento');
ok(gerarRelatorio(itens, [fluxo], '2026-12-29T22:00:00.000Z').includes('Equipamentos por setor'), 'relatório traz equipamentos por setor');
ok(resumoManutencoes([fluxo], hoje).comentarios === 1, 'resumo conta comentários');

console.log(`Aperfeiçoamento (gráficos interativos, setores, ficha, comentários, etapas e linha do tempo): ${total} verificações aprovadas no total.`);
