# Manual do ConfereFlow

Protótipo web de recebimento e conferência de mercadorias para pequenas e médias empresas. Usa React, TypeScript, Vite e Tailwind CSS. Todos os documentos são fictícios e ficam apenas no navegador.

## Executar

Requer Node.js 20.19+ ou 22.12+ e npm.

```bash
npm ci
npm run dev
```

No ambiente Linux da nuvem, onde o cache padrão do npm não é gravável, use `npm_config_cache=/tmp/confereflow-npm-cache npm ci`. O servidor usa a **porta 5173** e avisa se ela estiver ocupada. Para gerar a versão de produção:

```bash
npm run build
npm run preview
```

## Publicar com GitHub Pages

O código-fonte deve ser enviado ao repositório `Matheusroc/confere-flow`. O workflow em `.github/workflows/deploy.yml` instala as dependências com `npm ci`, compila o app com a base `/confere-flow/` e publica `dist` sempre que houver um novo commit na branch `main`. O build local continua usando `/`.

No GitHub, abra **Settings → Pages → Build and deployment** e selecione **GitHub Actions** como fonte. Deixe o GitHub Actions habilitado para o repositório. Depois de enviar as alterações à `main`, acompanhe **Actions → Deploy ConfereFlow to GitHub Pages** e aguarde os jobs `build` e `deploy` concluírem. O endereço esperado, após a primeira publicação bem-sucedida, é `https://matheusroc.github.io/confere-flow/`.

O aplicativo usa apenas navegação interna por estado e abre sempre na página inicial do projeto. Não há rotas como `/recebimentos` para configurar no servidor; recarregar o endereço publicado volta ao dashboard. O favicon e os arquivos do build usam o caminho correto do repositório.

Para conferir o build de Pages antes de enviar ao GitHub:

```bash
GITHUB_PAGES=true npm run build
```

O repositório contém somente dados fictícios locais. Nenhuma credencial, API paga ou informação real de empresas é necessária. A publicação do código-fonte em um repositório público torna esses dados de demonstração visíveis a todos.

Pull requests para `main` executam testes e build pelo workflow **Verify ConfereFlow changes**. A publicação do site continua vinculada a commits aprovados na `main`.

## Roteiro da demonstração

1. No dashboard, abra **NF-e 004.827** e selecione **Iniciar conferência**.
2. Registre as quantidades manualmente ou digite um SKU/EAN no campo de leitura. Cada leitura adiciona uma unidade. As quantidades esperadas ficam ocultas nesta etapa.
3. Informe, por exemplo, **23** unidades de café, **36** de açúcar e **48** de leite. Conclua para ver a falta de uma unidade e a aprovação bloqueada.
4. Selecione **Recontar produtos**. Informe **24**, **36** e **48**. Conclua e aprove o recebimento.
5. Use a pesquisa e o filtro de status para localizar documentos. O recebimento **NF-e 004.826** demonstra uma divergência entre pedido e nota fiscal, que não pode ser resolvida por recontagem.

As alterações da demonstração são salvas localmente neste navegador. A opção **Restaurar demonstração** no menu lateral repõe os dados iniciais. Não há backend, autenticação, banco remoto ou integração externa.

Se o servidor local não abrir, confirme que `npm run dev` continua em execução na mesma máquina do navegador e que a porta 5173 está livre. Dados locais incompatíveis são restaurados automaticamente para os exemplos iniciais. Se ocorrer outra falha de renderização, a tela de recuperação permite restaurar a demonstração.

## Evolução v0.2

- **Novo recebimento:** importar XML local de NF-e modelo 55, validar uma chave de acesso ou cadastrar nota e itens manualmente.
- **XML:** leitura no navegador, com limite de 10 MB. São extraídos número, série, chave, emitente, destinatário, código, descrição, unidade e quantidade da nota. O pedido de compra não faz parte do XML; para comparar pedido e NF, crie o recebimento manualmente com os dois valores. O protótipo não consulta a SEFAZ nem busca o XML pela chave.
- **Chave:** valida 44 dígitos, modelo e dígito verificador. A leitura por câmera usa `BarcodeDetector`/CODE-128 quando o navegador oferece esse recurso; leitores que digitam no campo também funcionam. A câmera requer permissão e uma origem segura como HTTPS ou `localhost`.
- **Políticas:** escolha conferência cega ou aberta, recontagem obrigatória, aprovação manual para recebimentos sem divergência e solicitação de recebimento parcial. As políticas ficam no navegador e não podem ser alteradas enquanto houver uma contagem em andamento. Divergências sempre bloqueiam aprovação e exigem uma decisão registrada.
- **Contagem:** quantidades aceitam decimais e zero; campo vazio continua significando “não contado”. O progresso é salvo localmente e pode ser retomado ao reabrir o recebimento depois de uma atualização da página.
- **Histórico:** ações, recontagens, quantidades anteriores e decisões ficam vinculadas ao recebimento.

## Evolução consolidada: tela única e offline local

- **Conferência expressa em uma tela:** todos os produtos permanecem na mesma lista, com quantidade, botões grandes de +/−, estado “A conferir”/“Conferido”, busca instantânea e filtro de itens ainda não contados. A tecla Enter avança ao próximo campo visível.
- **Biblioteca local:** notas e políticas são persistidas em IndexedDB. A biblioteca tem índices por chave de acesso, filial e status; a busca por chave consulta o índice sem percorrer todas as notas. Dados da versão anterior no `localStorage` são migrados quando o IndexedDB está disponível.
- **PWA offline:** o build de produção pré-armazena a página, arquivos JavaScript/CSS, manifesto e ícone. Depois da preparação inicial online, é possível reabrir o app sem rede. O progresso e o histórico ficam no mesmo aparelho.
- **Estado de armazenamento:** o cabeçalho indica carregamento, salvamento local ou falha. A estimativa de uso/cota depende do suporte do navegador. Se IndexedDB falhar, o app tenta o `localStorage` legado como compatibilidade; se ambos falharem, mostra estado de erro. “Salvo neste dispositivo” nunca significa sincronizado.
- **Busca pela chave:** uma chave válida pesquisa primeiro a biblioteca local. Se a nota não estiver lá, o app informa que não existe consulta externa nesta versão e que a chave não contém os produtos. Cadastro manual provisório só fica disponível quando a política demonstrativa permitir; a contagem fica pendente de conciliação e não pode ser aprovada.
- **Decisões:** recusa é registrada como recusa operacional (não cancela a NF-e); análise e solicitação parcial ficam como aguardando análise. Não há perfil administrativo para autorizar a solicitação nesta etapa.

O armazenamento do navegador não é backup, não tem criptografia implementada e não é compartilhado entre dispositivos; políticas do navegador ou ações do usuário podem removê-lo. O protótipo não implementa sincronização remota, serviço fiscal, backend, gestão de usuários/permissões, aprovação administrativa de parciais, vinculação posterior de recebimentos provisórios, comprovante PDF nem integração ERP. Não importe XMLs reais em uma demonstração pública compartilhada: não há controle de acesso ou isolamento por empresa/filial.

### Testar a evolução

```bash
npm test
npm run test:e2e
npm run build
GITHUB_PAGES=true npm run build
```

Os testes E2E usam Playwright e executam o build de produção com a base do GitHub Pages. Em uma máquina nova, instale o Chromium do Playwright uma vez com `npx playwright install chromium`.

Os testes automatizados cobrem chave válida/inválida e seu checksum, modelo 55, quantidade zero, decimais, divergências e listas de 1, 2, 10, 50, 70 e 100 itens. Foi validado em Chromium móvel (320 × 740 e 390 × 844) e desktop (1440 × 900): navegação, conferência cega, busca/filtro, retomada após reload, persistência IndexedDB e reabertura offline com o Service Worker preparado. A câmera requer HTTPS e suporte a `BarcodeDetector`; não havia hardware de câmera neste teste, então use uma chave digitada ou leitor conectado como teclado.

Para preparar o offline no navegador, abra a versão publicada uma vez enquanto estiver online e aguarde o indicador “Salvo neste dispositivo”. O PWA e a biblioteca são locais ao navegador e aparelho atuais. Ao voltar a ter internet, nenhuma sincronização é tentada: é necessário um backend autorizado antes de implementar envio e resolução de conflitos.

Uma amostra dos tempos medidos no ambiente de teste está em [performance-v0.2.md](performance-v0.2.md). `npm test` requer Node.js 22.12 ou mais recente; desenvolvimento e build seguem compatíveis com Node.js 20.19+.
