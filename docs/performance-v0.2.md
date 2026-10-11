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
