'use strict';

/* Central de Infraestrutura — cadastro local de servidores e equipamentos.
   O núcleo (validação, filtros, resumo, CSV) fica separado da interface
   para poder ser testado sem navegador. */

const STATUS = ['Ativo', 'Em manutenção', 'Em atenção', 'Inativo'];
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

function filtrar(itens, { busca = '', unidade = '', tipo = '', status = '' } = {}) {
  const termo = normalizarTexto(busca.trim());
  return itens.filter((i) => {
    if (unidade && i.unidade !== unidade) return false;
    if (tipo && i.tipo !== tipo) return false;
    if (status && i.status !== status) return false;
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
    inativos: itens.filter((i) => i.status === 'Inativo').length,
    unidades: new Set(itens.map((i) => i.unidade)).size,
  };
}

function ipDuplicado(itens, ip, ignorarId) {
  if (!ip) return null;
  return itens.find((i) => i.ip === ip.trim() && i.id !== ignorarId && i.status !== 'Inativo') || null;
}

function hostnameDuplicado(itens, host, ignorarId) {
  if (!host) return null;
  const alvo = host.trim().toLowerCase();
  return itens.find((i) => (i.hostname || '').toLowerCase() === alvo && i.id !== ignorarId && i.status !== 'Inativo') || null;
}

function validarEquipamento(dados, itens, ignorarId) {
  const erros = [];
  if (!dados.nome || !dados.nome.trim()) erros.push('Informe o nome do equipamento.');
  if (!dados.unidade || !dados.unidade.trim()) erros.push('Informe a unidade (matriz ou filial).');
  if (dados.ip && !validarIP(dados.ip)) erros.push('IP inválido. Use o formato 192.168.0.10.');
  if (dados.hostname && !validarHostname(dados.hostname)) erros.push('Hostname inválido. Use letras, números e hífen, sem espaços.');
  if (!STATUS.includes(dados.status)) erros.push('Situação inválida.');
  const dupIp = ipDuplicado(itens, dados.ip, ignorarId);
  if (dupIp) erros.push(`O IP ${dados.ip.trim()} já está em uso por “${dupIp.nome}” (${dupIp.unidade}).`);
  const dupHost = hostnameDuplicado(itens, dados.hostname, ignorarId);
  if (dupHost) erros.push(`O hostname ${dados.hostname.trim()} já está em uso por “${dupHost.nome}” (${dupHost.unidade}).`);
  return erros;
}

function escaparCSV(valor) {
  const texto = String(valor ?? '');
  return /[";\n]/.test(texto) ? '"' + texto.replace(/"/g, '""') + '"' : texto;
}

function gerarCSV(itens) {
  const cabecalho = ['Nome', 'Tipo', 'Unidade', 'Local', 'Hostname', 'IP', 'Sistema operacional', 'Responsável', 'Patrimônio', 'Situação', 'Observações'];
  const linhas = itens.map((i) => [i.nome, i.tipo, i.unidade, i.local, i.hostname, i.ip, i.so, i.responsavel, i.patrimonio, i.status, i.obs].map(escaparCSV).join(';'));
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
  return base.map((c, idx) => ({
    id: 'ex-' + (idx + 1),
    nome: c[0], tipo: c[1], unidade: c[2], local: c[3], hostname: c[4], ip: c[5],
    so: c[6], responsavel: c[7], patrimonio: c[8], status: c[9], obs: c[10],
    historico: [{ quando: agora, texto: 'Equipamento cadastrado (exemplo).' }],
  }));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { STATUS, validarIP, validarHostname, filtrar, contarPor, resumo, ipDuplicado, hostnameDuplicado, validarEquipamento, gerarCSV, exemplos };
}

/* ---------------- Interface ---------------- */
if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  let itens = carregar();

  function carregar() {
    try {
      const bruto = localStorage.getItem(CHAVE);
      if (bruto) {
        const dados = JSON.parse(bruto);
        if (Array.isArray(dados)) return dados;
      }
    } catch (e) { /* cadastro ilegível: começa zerado */ }
    salvar([]);
    return [];
  }
  function salvar(lista) {
    try { localStorage.setItem(CHAVE, JSON.stringify(lista ?? itens)); } catch (e) { /* sem espaço: mantém em memória */ }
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
    return { 'Ativo': 'ativo', 'Em manutenção': 'manutencao', 'Em atenção': 'atencao', 'Inativo': 'inativo' }[status] || 'ativo';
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

  function desenharBarras(el, dados, classeDe) {
    if (!dados.length) { el.innerHTML = '<p class="vazio">Sem dados ainda.</p>'; return; }
    const maior = Math.max(...dados.map((d) => d.total));
    el.innerHTML = dados.map((d) => `
      <div class="bar-row">
        <span class="nome" title="${esc(d.nome)}">${esc(d.nome)}</span>
        <span class="valor">${d.total}</span>
        <span class="bar-track"><span class="bar-fill ${classeDe ? classeDe(d.nome) : ''}" style="width:${Math.round(d.total / maior * 100)}%"></span></span>
      </div>`).join('');
  }

  function render() {
    const r = resumo(itens);
    $('kpi-total').textContent = r.total;
    $('kpi-unidades').textContent = r.unidades === 0 ? 'nenhuma unidade ainda'
      : r.unidades === 1 ? 'em 1 unidade' : `em ${r.unidades} unidades`;
    $('kpi-ativos').textContent = r.ativos;
    $('kpi-atencao').textContent = r.atencao;
    $('kpi-inativos').textContent = r.inativos;

    desenharBarras($('grafico-unidades'), contarPor(itens, 'unidade'));
    desenharBarras($('grafico-tipos'), contarPor(itens, 'tipo').slice(0, 6), () => 'info');
    desenharBarras($('grafico-status'),
      STATUS.map((s) => ({ nome: s, total: itens.filter((i) => i.status === s).length })).filter((d) => d.total > 0),
      (nome) => ({ 'Ativo': 'ok', 'Em manutenção': 'warn', 'Em atenção': 'warn', 'Inativo': 'bad' }[nome] || ''));

    preencherFiltro($('filtro-unidade'), [...new Set(itens.map((i) => i.unidade))].sort(), 'Todas as unidades');
    preencherFiltro($('filtro-tipo'), [...new Set(itens.map((i) => i.tipo))].sort(), 'Todos os tipos');
    $('unidades-lista').innerHTML = [...new Set(itens.map((i) => i.unidade))].sort().map((u) => `<option value="${esc(u)}">`).join('');

    const visiveis = filtrar(itens, {
      busca: $('busca').value,
      unidade: $('filtro-unidade').value,
      tipo: $('filtro-tipo').value,
      status: $('filtro-status').value,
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
        <td><span class="nome">${esc(i.nome)}</span><span class="detalhe">${esc(i.tipo)}${i.local ? ' · ' + esc(i.local) : ''}</span></td>
        <td data-rotulo="Unidade">${esc(i.unidade)}</td>
        <td data-rotulo="Hostname / IP">${i.hostname ? `<code>${esc(i.hostname)}</code>` : '—'}${i.ip ? `<span class="detalhe"><code>${esc(i.ip)}</code></span>` : ''}</td>
        <td data-rotulo="Sistema">${esc(i.so || '—')}</td>
        <td data-rotulo="Responsável">${esc(i.responsavel || '—')}</td>
        <td data-rotulo="Situação"><span class="pill ${classeStatus(i.status)}">${esc(i.status)}</span></td>
        <td><button class="row-btn" type="button" data-editar="${esc(i.id)}">Editar</button></td>
      </tr>`).join('');

    const recentes = itens
      .flatMap((i) => (i.historico || []).map((h) => ({ ...h, nome: i.nome })))
      .sort((a, b) => String(b.quando).localeCompare(String(a.quando)))
      .slice(0, 8);
    $('lista-historico').innerHTML = recentes.length
      ? recentes.map((h) => `<li><time>${esc(formatarData(h.quando))}</time><span><span class="quem">${esc(h.nome)}</span> — ${esc(h.texto)}</span></li>`).join('')
      : '<li>Nenhuma alteração registrada ainda.</li>';
  }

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
    $('f-obs').value = item?.obs || '';
    $('btn-excluir').classList.toggle('oculto', !item);
    const hist = $('detalhe-historico');
    if (item && item.historico && item.historico.length) {
      hist.classList.remove('oculto');
      $('lista-historico-item').innerHTML = [...item.historico].reverse()
        .map((h) => `<li><time>${esc(formatarData(h.quando))}</time><span>${esc(h.texto)}</span></li>`).join('');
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
    if (e.key === 'Escape') { fecharModal(); $('overlay-exportar').classList.add('oculto'); }
  });
  $('tbody').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-editar]');
    if (!btn) return;
    const item = itens.find((i) => i.id === btn.dataset.editar);
    if (item) abrirModal(item);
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
      const item = itens.find((i) => i.id === id);
      const mudancas = [];
      if (item.status !== dados.status) mudancas.push(`situação de ${item.status} para ${dados.status}`);
      if (item.unidade !== dados.unidade) mudancas.push(`unidade de ${item.unidade} para ${dados.unidade}`);
      if (item.ip !== dados.ip) mudancas.push(`IP de ${item.ip || '—'} para ${dados.ip || '—'}`);
      if (item.responsavel !== dados.responsavel) mudancas.push(`responsável para ${dados.responsavel || '—'}`);
      Object.assign(item, dados);
      item.historico = item.historico || [];
      item.historico.push({ quando: agora, texto: mudancas.length ? 'Alterado: ' + mudancas.join('; ') + '.' : 'Cadastro atualizado.' });
      toast('Equipamento atualizado.');
    } else {
      itens.push({ id: 'eq-' + Date.now().toString(36), ...dados, historico: [{ quando: agora, texto: 'Equipamento cadastrado.' }] });
      toast('Equipamento cadastrado.');
    }
    salvar();
    fecharModal();
    render();
  });

  $('btn-excluir').addEventListener('click', () => {
    const id = $('f-id').value;
    const item = itens.find((i) => i.id === id);
    if (!item) return;
    if (!confirm(`Excluir “${item.nome}” do cadastro?`)) return;
    itens = itens.filter((i) => i.id !== id);
    salvar();
    fecharModal();
    render();
    toast('Equipamento excluído.');
  });

  for (const id of ['busca', 'filtro-unidade', 'filtro-tipo', 'filtro-status']) {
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
  $('exp-json').addEventListener('click', () => { baixar('central-infraestrutura.json', JSON.stringify(itens, null, 2), 'application/json'); toast('Cópia JSON baixada.'); });
  function restaurarExemplos() {
    if (itens.length && !confirm('Restaurar os equipamentos de exemplo? O cadastro atual será substituído.')) return;
    itens = exemplos(new Date().toISOString());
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
      const dados = JSON.parse(await arquivo.text());
      if (!Array.isArray(dados) || dados.some((d) => !d || typeof d.nome !== 'string' || typeof d.unidade !== 'string')) {
        throw new Error('formato');
      }
      itens = dados.map((d, idx) => ({
        id: String(d.id || 'imp-' + idx), nome: d.nome, tipo: d.tipo || 'Outro', unidade: d.unidade,
        local: d.local || '', hostname: d.hostname || '', ip: d.ip || '', so: d.so || '',
        responsavel: d.responsavel || '', patrimonio: d.patrimonio || '',
        status: STATUS.includes(d.status) ? d.status : 'Ativo', obs: d.obs || '',
        historico: Array.isArray(d.historico) ? d.historico : [{ quando: new Date().toISOString(), texto: 'Importado de cópia JSON.' }],
      }));
      salvar();
      $('overlay-exportar').classList.add('oculto');
      render();
      toast('Cadastro importado.');
    } catch (erro) {
      const caixa = $('exportar-erro');
      caixa.textContent = 'Não consegui importar: o arquivo não é uma cópia válida da Central de Infraestrutura.';
      caixa.classList.remove('oculto');
    }
  });

  render();
}
