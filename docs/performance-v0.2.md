# Medições de performance — ConfereFlow v0.2

Medições feitas em 11/10/2026 com Chromium headless no ambiente de desenvolvimento do Codex, usando viewport móvel de 390 × 844 e servidor Vite local. Os documentos e produtos são fictícios. As medições da importação vão do início da seleção do arquivo até a tela do recebimento.

| Fluxo | Tempo observado |
| --- | ---: |
| XML com 1 item até o recebimento aparecer | 124,5 ms |
| XML com 100 itens distintos até o recebimento aparecer | 108,5 ms |
| Digitação de quantidade decimal, medida no navegador automatizado | 32,5 ms |
| Preenchimento dos campos de 100 itens pela automação do navegador | 19.029,3 ms |
| Preenchimento de 100 quantidades pela automação do navegador | 4.278,1 ms |

Foi uma amostra de validação, não um benchmark repetido. Os tempos de 100 itens incluem centenas de chamadas de automação para preencher campos e pressionar botões; não representam o tempo de digitação de uma pessoa. Todos os valores variam conforme dispositivo, tamanho e estrutura do XML, navegador e estado do armazenamento. O XML não fez nenhuma requisição externa. O processamento XML usa `DOMParser` no navegador e, por isso, documentos grandes podem levar mais tempo; o protótipo limita o arquivo a 10 MB.

## Verificação offline e abertura local — evolução consolidada

Em nova amostra no mesmo ambiente, com build de produção servido localmente e Chromium headless, a tela inicial apareceu em **396,3 ms** (390 × 844) e **349,6 ms** (1440 × 844). O indicador de salvamento local ficou pronto em **438,1 ms** e **383,5 ms**, respectivamente. É uma única amostra com cache e estado do navegador do teste, não um compromisso de tempo para celulares reais ou rede móvel.

O build local final gerou JavaScript de **91,59 KB gzip** e CSS de **9,78 KB gzip**. A estimativa de uso reportada por `navigator.storage.estimate()` foi aproximadamente **979 KB** para a origem de teste (cota reportada de ~10 GB). Essa medida inclui dados e caches de toda a origem de teste e não mede somente a biblioteca de notas. Navegadores diferentes oferecem estimativas, cotas e políticas de remoção diferentes.

Em Chromium, foram confirmadas a recuperação de uma quantidade após recarregar, consulta da nota pelo índice de chave no IndexedDB, funcionamento de contagem após desligar a rede depois de preparar o Service Worker, estados de cadastro provisório/recusa, ausência de overflow horizontal e ausência de erros de console. A câmera não foi medida porque o ambiente não forneceu hardware de câmera.
