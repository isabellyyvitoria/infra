# Central de Infraestrutura

![Central de Infraestrutura](assets/previa.svg)

Painel para organizar os servidores e equipamentos de uma empresa — matriz e filiais — sem depender de planilha bagunçada: o que existe, onde fica, qual é o IP, quem responde por ele e em que situação está.

## Demonstração

**[▶ Acessar a Central de Infraestrutura](https://isabellyyvitoria.github.io/logs/)**

Repositório: [github.com/isabellyyvitoria/logs](https://github.com/isabellyyvitoria/logs)

## O problema

Em muita empresa pequena e média, o inventário de TI vive em uma planilha que ninguém atualiza: IP repetido em dois equipamentos, servidor sem responsável definido, filial sem registro do que tem instalado. Quando algo falha, a primeira pergunta — “onde esse equipamento fica e quem cuida dele?” — não tem resposta rápida.

## A solução

A Central de Infraestrutura reúne o cadastro em um painel limpo, com poucas seções e leitura direta:

- **indicadores** de total de equipamentos, ativos, em atenção e inativos;
- **gráficos** por unidade, por tipo e por situação, com contagens e percentuais;
- **indicadores por unidade**: total, ativos, em atenção, inativos, participação no parque e disponibilidade declarada de cada matriz ou filial;
- **detalhes do equipamento**: visualização individual com todas as informações cadastradas, situação e histórico próprio, com atalho para editar ou excluir;
- **busca** por nome, hostname, IP, responsável ou patrimônio, com **filtros** por unidade, tipo e situação;
- **cadastro completo** de cada equipamento: tipo, unidade (matriz ou filial), local/setor, hostname, IP, sistema operacional, responsável, patrimônio/série, situação e observações;
- **validação** de IP e hostname, com bloqueio de IP ou hostname já em uso por outro equipamento ativo;
- **histórico de alterações** detalhado: o que mudou, de qual valor para qual valor e quando, por equipamento e na lista geral — incluindo exclusões e importações;
- **exportação** em planilha CSV e cópia JSON, com importação da cópia para restaurar o cadastro.

O painel abre **zerado**, sem nenhum equipamento cadastrado, com o botão **Adicionar equipamento** em destaque no topo e no estado vazio para cadastrar o primeiro. Equipamentos de exemplo (matriz e duas filiais) são opcionais: dá para carregá-los pelo link discreto do estado vazio ou em **Exportar → Restaurar exemplos**, e depois editá-los ou excluí-los.

## Como usar

1. Clique em **Adicionar equipamento** (no topo ou no estado vazio) e cadastre o primeiro equipamento.
2. Confira os indicadores e gráficos da visão geral.
3. Use a busca e os filtros para encontrar um equipamento; clique no nome ou em **Detalhes** para ver tudo dele, e em **Editar** para atualizar, mudar a situação ou excluir.
4. Em **Exportar**, baixe a planilha CSV ou a cópia JSON do cadastro.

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

Os testes automatizados foram executados com sucesso: **57 verificações aprovadas**, cobrindo o cadastro zerado de abertura, integridade dos exemplos opcionais, validação de IP e hostname, indicadores por unidade, tipo e situação, busca e filtros combinados, bloqueio de IP e hostname duplicados, reutilização de hostname de equipamento inativo, geração do CSV com escape de separador e aspas e o fluxo completo de uso: cadastrar, editar com histórico de antes e depois, excluir com registro na auditoria, persistir e recarregar o cadastro, exportar a cópia JSON e importá-la de volta — incluindo recusas de arquivo inválido, equipamento incompleto e IP duplicado na importação.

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
