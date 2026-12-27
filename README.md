<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo.svg">
    <img src="assets/logo-light.svg" alt="Marchado" width="300">
  </picture>
</p>

Marchado lê suas planilhas, descobre como elas se ligam, aponta o que há de relevante e faz previsões. Tudo é calculado no navegador: nenhum dado sai da máquina e nenhum número vem de um modelo de linguagem.

Duas extensões são opcionais e desligadas por padrão: um serviço local em Python, para as contas que exigem bibliotecas científicas e para ler o SQL Server, e o envio de um pacote codificado para uma IA externa, quando você quiser uma segunda leitura.

## Abrir

```bash
cd /home/johan/GoogleDrive/Dev/marchado
python3 -m http.server 8787 --bind 127.0.0.1
```

Depois acesse http://127.0.0.1:8787/index.html. O Python aqui só serve os arquivos; os cálculos são em JavaScript.

Para experimentar, clique em **Abrir exemplo fictício com 4 tabelas**, ou envie o `exemplo.csv`.

## Entrada

- Excel (`.xlsx`, `.xls`, `.xlsm`; cada aba vira uma tabela), CSV, TSV e JSON. Vários arquivos de uma vez.
- Números `1.234,56` e `1,234.56`, `R$`, porcentagem e negativo entre parênteses.
- Datas `31/12/2024`, `2024-12-31`, `12/2024`, `dez/24`. Data que não existe é recusada.
- **SQL Server**: exporte o resultado da consulta em CSV ou Excel, ou ligue o serviço local em Python com `--permitir-sql` e consulte direto pela tela Dados.

## Telas

| Tela | O que faz |
|---|---|
| Dados | Mostra como cada coluna foi entendida. Você corrige o tipo, escolhe somar ou tirar média e desliga colunas. |
| Relações | Liga tabelas por uma ou mais colunas, com diagnóstico de linhas sem par e de duplicação. |
| Achados | Padrões em ordem de importância, cada um com gráfico, recomendação e método usado. |
| Explorar | 10 tipos de gráfico para montar e uma galeria pronta. Cada gráfico vira tabela, SVG ou PNG. |
| Análises | Perfil, correlações, grupos, tempo, anomalias e segmentos. |
| Previsões | Próximos períodos de uma série, ou estimativa de uma coluna a partir das outras, com simulador. |
| Medidas | Razões como soma de resultado dividida por soma de meta, recalculadas dentro de cada agrupamento, com sugestões a partir das colunas. |
| Exportar | Relatório com storytelling (abre pronto para imprimir em PDF), Excel com dicionário de colunas, CSV e JSON. |
| IA | Pacote codificado para levar a uma IA externa, com dicionário das colunas e instruções, e decodificação da resposta aqui dentro. |

## Serviço local em Python (opcional)

```bash
python3 python/machado_servico.py                 # porta 8799
python3 python/machado_servico.py --permitir-sql  # habilita a consulta ao SQL Server
```

Ouve só em `127.0.0.1` e não envia nada para fora. Quando está no ar, aparecem seções extras: SARIMAX em Previsões (precisa de `statsmodels`), ANOVA, Levene e Shapiro-Wilk em Análises > Grupos (precisa de `scipy`) e a leitura do SQL Server em Dados (precisa de `pyodbc` e do driver ODBC). Sem o serviço, o site funciona igual e todo o cálculo continua no navegador.

## Modo apresentação

O botão **Modo apresentação** (na tela Achados) monta uma apresentação em tela cheia, estilo PowerPoint, com no máximo 5 slides: contexto da base (o que tem e o que explica), números importantes, correlações principais e conclusões. Tem navegador de slides na parte inferior, navegação por teclado e animações suaves.

## Levar os dados a uma IA (opcional)

A tela **IA** monta um pacote com três partes: o dicionário das colunas, as instruções do que fazer e os dados. Você escolhe quais colunas saem com o valor original; as outras saem como rótulos (`ID_3_17`). A tabela que liga rótulo e valor nunca entra no pacote: fica na página e pode ser baixada à parte. Quando a resposta volta, o Marchado troca os rótulos pelos nomes de verdade.

Isto é **codificação, não criptografia**: números e datas deixados em claro continuam legíveis, e combinações raras podem identificar alguém. Enviar pela API é opcional; a chave fica guardada apenas neste navegador, e o envio tira os dados da sua máquina.

## Relações entre tabelas

As ligações são sugeridas pelo nome e pelo conteúdo das colunas, e você pode mudar tudo. Se uma coluna não identifica a linha, o Marchado procura uma chave com duas ou mais (por exemplo, `loja` + `mes`).

Duas proteções evitam os erros comuns ao juntar tabelas:

- Quando há várias linhas por chave, elas são **resumidas antes de juntar**. O total da tabela principal não muda.
- Um valor que passa a se repetir (o salário em cada venda da pessoa) usa **média, nunca soma**, e conta **uma vez por pessoa** nos testes.

## Como ler os resultados

- Correlações e diferenças entre grupos passam por correção para vários testes. Associação não prova causa.
- "Quem puxou a mudança" e concentração são contas diretas, não testes.
- Previsões mostram o erro medido em dados que o modelo não viu. Se nada supera repetir o último valor, a tela diz isso.

## Testes

```bash
node tests/testes.js             # leitura, relações, estatística e achados
python3 tests/conferir_scipy.py  # compara as contas com SciPy e NumPy
```

O envio pelas APIs de IA (DeepSeek, ChatGPT, Gemini) não foi testado contra os provedores reais: não havia chave nem acesso de rede no ambiente de desenvolvimento. O caminho local (montar o pacote, baixar, colar a resposta e decodificar) foi testado.

## Mais

- [Arquitetura](docs/ARQUITETURA.md): módulos, regras de cálculo e o plano para SQL Server
- [Roadmap](docs/ROADMAP.md): o que está pronto e o que falta
- [Design](DESIGN.md) e [marca](docs/MARCA.md)
