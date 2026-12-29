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
