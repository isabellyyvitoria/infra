# Central de Infraestrutura

![Central de Infraestrutura](assets/previa.svg)

Painel para organizar os servidores e equipamentos de uma empresa — matriz e filiais — sem depender de planilha bagunçada: o que existe, onde fica, qual é o IP, quem responde por ele e em que situação está.

## Demonstração

**[▶ Acessar a Central de Infraestrutura](https://isabellyyvitoria.github.io/infra/)**

Repositório: [github.com/isabellyyvitoria/infra](https://github.com/isabellyyvitoria/infra)

## O problema

Em muita empresa pequena e média, o inventário de TI vive em uma planilha que ninguém atualiza: IP repetido em dois equipamentos, servidor sem responsável definido, filial sem registro do que tem instalado. Quando algo falha, a primeira pergunta — “onde esse equipamento fica e quem cuida dele?” — não tem resposta rápida.

## A solução

A Central de Infraestrutura reúne o cadastro em um painel limpo, com poucas seções e leitura direta:

- **indicadores** de total de equipamentos, ativos, em atenção, inativos e manutenções pendentes;
- **gráficos interativos** por unidade, tipo, setor e situação, com contagens e percentuais — clicar em uma barra filtra a lista de equipamentos e clicar de novo limpa;
- **equipamentos por setor**: estrutura de cada unidade agrupada por setor, com situação de cada equipamento e clique para filtrar ou abrir a ficha;
- **indicadores por unidade**: total, ativos, em atenção, inativos, participação no parque e disponibilidade declarada de cada matriz ou filial;
- **ficha completa do equipamento**: uma única tela com todos os dados cadastrados, manutenções, histórico, ciclo de vida e equipamentos relacionados, com atalho para editar, excluir ou abrir manutenção;
- **busca** por nome, hostname, IP, responsável ou patrimônio, com **filtros** por unidade, tipo, setor, situação e **garantia** (vigente, vencendo, vencida ou sem registro), além de botão para limpar os filtros;
- **cadastro completo** de cada equipamento: tipo, unidade (matriz ou filial), local/setor, hostname, IP, sistema operacional, responsável, patrimônio/série, situação e observações;
- **validação** de IP e hostname, com bloqueio de IP, hostname ou patrimônio já em uso por outro equipamento ativo;
- **gestão de manutenção**: solicitações vinculadas ao equipamento (com categoria, unidade e patrimônio), responsável, prioridade, prazo, situação — aberta, em atendimento, aguardando peça/terceiro, concluída ou cancelada —, conclusão rápida, **etapas visuais com avanço** (aberta → em atendimento → aguardando peça/terceiro → concluída), **comentários de andamento** com autor registrados na linha do tempo, busca e filtros; abrir uma solicitação coloca o equipamento em manutenção e concluir a última pendência devolve o equipamento para ativo;
- **controle de garantias**: data de aquisição e vencimento da garantia por equipamento, com situação calculada (vigente, vencendo em até 90 dias, vencida ou sem registro), indicador no painel e seção de alertas clicável para a ficha;
- **ciclo de vida**: trajetória de cada equipamento — aquisição, cadastro, operação, manutenção, retorno à operação, desativação e substituição — montada a partir do histórico e das manutenções, com a etapa atual na ficha e situações próprias para desativado e substituído (com o equipamento substituto vinculado);
- **relacionamentos**: equipamentos de rede do setor e da unidade, computadores vinculados e demais equipamentos do mesmo setor e da mesma unidade na ficha, com resumo de idade, garantia, manutenções, relacionados e última alteração, filtro por setor e setores listados nos indicadores de cada unidade;
- **relatórios exportáveis**: relatório em Markdown com inventário, equipamentos por unidade e categoria, situação, manutenções pendentes, garantias com alertas e ciclo de vida, além de planilhas CSV separadas de inventário (com aquisição e garantia) e de manutenções;
- **histórico em linha do tempo visual**, detalhado: o que mudou, de qual valor para qual valor e quando, por equipamento e na lista geral — incluindo exclusões e importações;
- **exportação** em planilha CSV e cópia JSON, com importação da cópia para restaurar o cadastro.

O painel abre **zerado**, sem nenhum equipamento cadastrado, com o botão **Adicionar equipamento** em destaque no topo e no estado vazio para cadastrar o primeiro. Equipamentos e solicitações de manutenção de exemplo (matriz e duas filiais) são opcionais: dá para carregá-los pelo link discreto do estado vazio ou em **Exportar → Restaurar exemplos**, e depois editá-los ou excluí-los.

## Como usar

1. Clique em **Adicionar equipamento** (no topo ou no estado vazio) e cadastre o primeiro equipamento.
2. Confira os indicadores e gráficos da visão geral.
3. Use a busca e os filtros (unidade, tipo, setor e situação) para encontrar um equipamento; clique no nome ou em **Detalhes** para abrir a ficha completa — dados, garantia, ciclo de vida, relacionados, manutenções e histórico —, e em **Editar** para atualizar, mudar a situação ou excluir. Alertas de garantia no painel também abrem a ficha.
4. Em **Gestão de manutenção**, clique em **Nova solicitação**, escolha o equipamento, descreva o serviço, atribua um responsável, prioridade e prazo; acompanhe as pendências e conclua quando terminar.
5. Em **Exportar**, baixe o relatório, as planilhas CSV ou a cópia JSON completa (equipamentos, manutenções e auditoria).

## Limites honestos

- O cadastro fica salvo **neste navegador** (`localStorage`): trocar de aparelho ou limpar os dados do navegador apaga o registro, por isso a cópia JSON existe.
- Não há login nem sincronização entre pessoas; é uma ferramenta de organização local, não um sistema multiusuário.
- A situação de cada equipamento é **declarada no cadastro** — a ferramenta não monitora os equipamentos em tempo real nem testa se estão respondendo na rede.
- O navegador não varre a rede local: equipamentos entram pelo cadastro manual ou pela importação.

## Tecnologias utilizadas

| Tecnologia | Aplicação |
| --- | --- |
| HTML5 | Estrutura da interface |
| CSS3 | Painel escuro, identidade visual própria e responsividade |
| JavaScript | Cadastro, validação, busca, filtros, gráficos, histórico e exportação |
| Git e GitHub | Controle de versão e organização do código |

Sem frameworks e sem etapa de build: `index.html`, `style.css` e `script.js` separados, cada arquivo com sua responsabilidade.

## Estrutura do projeto

| Arquivo | Responsabilidade |
| --- | --- |
| `index.html` | Estrutura e conteúdo da interface |
| `style.css` | Painel escuro e adaptação ao celular |
| `script.js` | Núcleo do cadastro e comportamento da interface |
| `tests/logs.test.mjs` | Testes automatizados do núcleo |
| `assets/previa.svg` | Faixa de apresentação do projeto |
| `README.md` | Documentação do projeto |

## Testes

Os testes automatizados foram executados com sucesso: **136 verificações aprovadas**, cobrindo o cadastro zerado de abertura, integridade dos exemplos opcionais, validação de IP e hostname, indicadores por unidade, tipo e situação, busca e filtros combinados, bloqueio de IP e hostname duplicados, reutilização de hostname de equipamento inativo, geração do CSV com escape de separador e aspas e o fluxo completo de uso: cadastrar, editar com histórico de antes e depois, excluir com registro na auditoria, persistir e recarregar o cadastro, exportar a cópia JSON e importá-la de volta — incluindo recusas de arquivo inválido, equipamento incompleto e IP duplicado na importação — e a gestão de manutenção completa: abrir solicitação vinculada com patrimônio, atribuir responsável, registrar andamento e conclusão na auditoria, contar pendentes e vencidas, filtrar por unidade/prioridade/patrimônio, gerar CSV e relatório de pendências e restaurar as solicitações pela cópia JSON — e a ficha completa com garantias (vigente, vencendo, vencida, sem registro, alertas ordenados e validação de datas), ciclo de vida completo até a substituição com reuso de IP/hostname/patrimônio, relacionamentos por setor, unidade e substituto, e ida e volta dos novos campos na cópia JSON e na persistência.

```bash
node tests/logs.test.mjs
```

## Minha participação

O projeto foi desenvolvido como parte de uma coleção independente de aplicações voltadas à prática de conhecimentos em tecnologia, conectando Redes de Computadores e infraestrutura corporativa a uma necessidade real: saber o que a empresa tem, onde está e quem responde por cada equipamento.

Ele complementa os outros projetos do portfólio — configurar a rede, diagnosticar a conectividade, atender chamados, monitorar serviços e organizar a infraestrutura que sustenta tudo isso.

## Desenvolvedora

**Isabelly Santos**

Técnica em Redes de Computadores e fundadora do TIABC Vagas, com interesse em infraestrutura, Segurança da Informação, Cloud Computing e Ciência de Dados.

[LinkedIn](https://www.linkedin.com/in/isabellysvantos) · [GitHub](https://github.com/isabellyyvitoria)

---

Projeto independente desenvolvido por Isabelly Santos.
