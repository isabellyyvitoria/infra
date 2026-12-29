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
