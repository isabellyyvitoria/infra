# Analisador de Logs

![Analisador de Logs](assets/previa.svg)

Ferramenta para transformar registros de servidor, aplicação ou rede em uma leitura organizada: o que falhou, quando aconteceu, quantas vezes se repetiu e onde vale olhar primeiro.

A análise acontece inteiramente no navegador. O arquivo ou texto colado não é enviado para nenhum servidor.

## Demonstração

**[▶ Acessar o Analisador de Logs](https://isabellyyvitoria.github.io/logs/)**

Repositório: [github.com/isabellyyvitoria/logs](https://github.com/isabellyyvitoria/logs)

## O problema

Durante um incidente, o log costuma ser a primeira fonte de evidência — e também uma das mais difíceis de ler sob pressão. Centenas de linhas misturam informação, aviso e erro; a mesma falha aparece repetida com IPs e horários diferentes; e encontrar o início do problema vira uma busca manual.

Para quem está começando em infraestrutura ou suporte, falta uma etapa intermediária entre abrir o arquivo bruto e montar uma plataforma completa de observabilidade.

## A solução

O Analisador de Logs apresenta a análise em um dashboard escuro de infraestrutura, com navegação lateral, indicadores, gráficos, filtros e tabela de registros. A entrada pode ser feita por arquivo ou texto colado, e a organização acontece automaticamente:

- reconhece data e hora, nível de gravidade, serviço, código HTTP e endereço IP quando aparecem;
- classifica cada registro em categorias como autenticação, rede, banco de dados, permissão, disco, tempo limite e HTTP;
- resume críticos, erros, avisos, taxa de problemas, período e serviços identificados;
- mostra cards de total, erros e críticos, alertas e taxa de problemas;
- mostra gráficos de volume ao longo do tempo e distribuições por gravidade, categoria e fonte, com contagens, percentuais e pico identificado;
- agrupa mensagens repetidas, substituindo IPs, e-mails e números para revelar o padrão;
- sugere a próxima verificação a partir da categoria mais frequente, sem afirmar uma causa que o log não comprova;
- permite buscar e filtrar por nível, categoria, serviço e texto;
- exporta relatório em Markdown, registros em CSV ou JSON e resumo para copiar;
- mascara IPs e e-mails na exportação por padrão.

## Como usar

1. Ao abrir, confira o dashboard com o exemplo fictício carregado e identificado automaticamente. Também é possível trocar entre os exemplos de vendas, serviços e erros e incidentes.
2. Escolha uma opção: arraste o arquivo para a caixa, toque em **Selecionar arquivo** ou cole o texto. Depois da seleção, a página mostra o nome do arquivo e permite removê-lo ou selecionar outro. Arquivos `.log` são registros de sistema, `.txt` é texto comum e `.json` traz registros organizados em campos.
3. Leia os indicadores, os gráficos e a leitura rápida.
4. Filtre os registros pelo nível, categoria, serviço ou termo procurado.
5. Exporte o relatório com os filtros aplicados.

Limites de leitura: arquivos de até 5 MB e análise das primeiras 50.000 linhas não vazias.

## Formatos reconhecidos

A leitura foi pensada para formatos comuns do dia a dia:

```text
2026-12-29 08:05:37 ERROR [api] Falha ao conectar no banco de dados
29/12/2026 09:10:00 AVISO [auth] Tentativa de login recusada
2026-12-29 08:07:22 ERROR [web] "POST /pedidos HTTP/1.1" 503 10.0.0.18
{"timestamp":"2026-12-29T08:12:00","level":"ERROR","service":"backup","message":"Permission denied ao gravar"}
```

Linhas fora desses padrões não são descartadas: elas entram como “Sem nível” e continuam pesquisáveis.

## Classificação e limites

As categorias são definidas por regras e padrões conhecidos. Isso torna o resultado previsível e explicável, mas também impõe limites honestos:

- um log com vocabulário muito próprio pode cair na categoria **Outro**;
- a ferramenta organiza evidências e sugere onde verificar; ela não determina a causa raiz sem acesso ao sistema;
- registros sem data reconhecível ficam fora do gráfico de tempo, mas entram nos demais resumos;
- logs podem conter dados sensíveis. A análise é local e a exportação mascara IPs e e-mails por padrão, mas a decisão de compartilhar continua sendo de quem usa.

## Tecnologias utilizadas

| Tecnologia | Aplicação |
| --- | --- |
| HTML5 | Estrutura da interface |
| CSS3 | Dashboard escuro, identidade visual própria e responsividade |
| JavaScript | Leitura dos registros, classificação, gráficos, filtros e exportação |
| Git e GitHub | Controle de versão e organização do código |

Sem frameworks e sem etapa de build: `index.html`, `style.css` e `script.js` separados, cada arquivo com sua responsabilidade.

## Estrutura do projeto

| Arquivo | Responsabilidade |
| --- | --- |
| `index.html` | Estrutura e conteúdo da interface |
| `style.css` | Dashboard escuro e adaptação ao celular |
| `script.js` | Núcleo de análise e comportamento da interface |
| `tests/logs.test.mjs` | Testes automatizados do núcleo de análise |
| `assets/previa.svg` | Faixa de apresentação do projeto |
| `README.md` | Documentação do projeto |

## Testes

Os testes automatizados foram executados com sucesso: **21 verificações aprovadas**, cobrindo leitura de data e nível, data brasileira, registro JSON, HTTP e IP, classificação por categoria, linha sem padrão, limite de linhas, resumo, mensagens repetidas, agrupamento por tempo e identificação do pico, leitura rápida, filtros, ordenação, máscara de dados, exportação em CSV e Markdown e validação simples de arquivo, formato e tamanho e filtro por período relativo ao registro mais recente.

```bash
node tests/logs.test.mjs
```

## Minha participação

O projeto foi desenvolvido como parte de uma coleção independente de aplicações voltadas à prática de conhecimentos em tecnologia, conectando Redes de Computadores e infraestrutura a uma necessidade real de suporte: ler evidências com rapidez antes de decidir onde investigar.

Ele complementa os outros projetos do portfólio — configurar a infraestrutura, diagnosticar a conectividade, atender chamados, monitorar serviços e, agora, interpretar os registros que esses sistemas produzem.

## Desenvolvedora

**Isabelly Santos**

Técnica em Redes de Computadores e fundadora do TIABC Vagas, com interesse em infraestrutura, Segurança da Informação, Cloud Computing e Ciência de Dados.

[LinkedIn](https://www.linkedin.com/in/isabellysvantos) · [GitHub](https://github.com/isabellyyvitoria)

---

Projeto independente desenvolvido por Isabelly Santos.
