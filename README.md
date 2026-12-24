# Gerador Permanente de QR Code Estático

Aplicação web progressiva (PWA) em português brasileiro, gratuita, de código aberto e **100% offline**, para gerar QR Codes estáticos permanentes em conformidade com a norma aberta **ISO/IEC 18004**.

O destino é gravado diretamente nos módulos do código — sem links intermediários, sem servidor próprio, sem conta de usuário, sem anúncios, sem rastreamento e sem validade.

> **Escopo:** esta ferramenta gera exclusivamente QR Codes estáticos **não-PIX** (sem funções de pagamento, redirecionamento dinâmico ou geração em lote de etiquetas térmicas por planilha).

---

## Por que um QR Code estático protege materiais impressos

Serviços que criam códigos dinâmicos gravam um endereço intermediário de terceiros no papel em vez do destino real. Se o serviço exibir anúncios, aplicar limite de leituras, encerrar a conta ou sair do ar, todos os cardápios, placas, embalagens e cartões já impressos param de funcionar.

No QR Code estático, o próprio desenho contém o endereço final, o número de WhatsApp, os dados da rede Wi-Fi, o cartão de contato ou o texto. Qualquer câmera compatível com a norma **ISO/IEC 18004** lê o conteúdo diretamente, mesmo décadas depois, sem depender de quem gerou a imagem.

---

## Recursos incluídos

- **5 modos estáticos independentes:**
  - **Site / Link:** validação básica, alerta quando um endereço encurtado/intermediário é colado e atalho para adicionar `https://`.
  - **WhatsApp:** normalização de DDD + telefone brasileiro (10 ou 11 dígitos) para link oficial `wa.me/55...` com mensagem inicial opcional.
  - **Wi-Fi:** escape automático de caracteres especiais (`;`, `:`, `,`, `\`, `"`) e opção de rede aberta ou oculta.
  - **Cartão de Contato (vCard 3.0):** omissão de campos em branco para reduzir a densidade da matriz e facilitar a leitura.
  - **Texto Simples (UTF-8):** medidor em bytes UTF-8 (incluindo acentos) e sugestão de redução do nível de correção de erro quando o limite da Versão 40 é atingido.
- **Auditoria Estática em tempo real:** exibe literalmente o texto exato gravado nos módulos, versão ISO, grade (`N × N`), nível de correção de erro e total de bytes.
- **Verificação para Impressão:**
  - Cálculo de contraste WCAG e bloqueio automático para polaridade invertida ou contraste inferior a `3,0 : 1` (com botão de restauração em um clique).
  - Correção de erro (`L 7%`, `M 15%`, `Q 25%`, `H 30%`).
  - Zona de silêncio travada em no mínimo **4 módulos** (`4`, `6` ou `8`).
  - Estimativa física do tamanho de cada módulo em milímetros para `2,5 cm`, `4,0 cm` e `10,0 cm`, com alerta quando o módulo fica abaixo de `0,40 mm`.
- **Exportação offline para gráfica e impressora:**
  - **SVG vetorial** (caminhos agrupados por linha, sem perda de qualidade).
  - **PNG** em alta nitidez (`1024 px` ou `2048 px`).
  - **PDF vetorial A4** em escala real `1:1` (folha única centralizada ou grade para recorte com marcas discretas de corte).
- **Privacidade e funcionamento offline:**
  - Política de segurança de conteúdo (CSP) restrita a recursos locais, sem CDNs nem fontes externas.
  - Service Worker com cache local e caminhos relativos (`./`), compatível tanto com raiz de domínio (`/`) quanto com subcaminho de hospedagem estática (como `/qr-estatico-permanente/`).
  - Tema **Claro**, **Escuro** e **Sistema** (a área de pré-visualização preserva sempre o fundo real do papel).

---

## Como executar localmente

**Pré-requisitos:** Node.js 20+ e npm (para os testes ponta a ponta em navegador, um binário Chromium compatível com `playwright-core` e os utilitários `pdfinfo` / `pdftoppm` do pacote Poppler).

```bash
# 1. Instalar dependências
npm install

# 2. Iniciar servidor de desenvolvimento
npm run dev

# 3. Gerar pacote estático de produção em dist/
npm run build

# 4. Visualizar o pacote estático localmente
npm run preview
```

---

## Verificação e testes automatizados

```bash
# Testes unitários, decodificação independente (jsQR), validação PDF e auditoria de URLs em dist/
npm run test:unit

# Testes ponta a ponta no navegador (Service Worker offline, raiz e subcaminho, downloads, XSS e paridade visual)
npm run test:e2e

# Executar toda a suíte
npm test
```

Caso o binário Chromium esteja em um caminho personalizado, defina a variável de ambiente `PLAYWRIGHT_CHROME_PATH` antes de rodar `npm run test:e2e`.

---

## Estrutura do projeto

```text
.
├── index.html                  # Documento principal com CSP restrita e metadados PWA
├── vite.config.js              # Build com caminhos relativos (./) e geração do sw.js offline
├── public/                     # Manifesto web app e ícones locais (SVG/PNG)
├── src/
│   ├── main.js                 # Orquestração da interface, eventos e registro do Service Worker
│   ├── styles.css              # Tokens visuais (claro/escuro) e layout responsivo
│   ├── core/
│   │   ├── payload.js          # Validação e montagem dos 5 formatos estáticos
│   │   ├── contrast.js         # Cálculo de luminância relativa e contraste WCAG
│   │   ├── qr_engine.js        # Camada sobre a biblioteca qrcode (ISO/IEC 18004, modo UTF-8 byte)
│   │   ├── exporters.js        # Geração vetorial SVG (DOM seguro) e raster PNG
│   │   └── pdf_exporter.js     # Geração vetorial PDF A4 via pdf-lib
│   └── ui/
│       ├── bindings.js         # Vinculação de eventos, abas, cores e exportações
│       ├── preview.js          # Pré-visualização, telemetria, contraste e alertas seguros
│       └── theme.js            # Persistência de tema Claro / Escuro / Sistema
├── tests/
│   ├── unit/core.test.js       # Testes unitários, PDF e decodificação independente com jsQR
│   └── e2e/verify_pwa.mjs      # Verificação offline, downloads reais, segurança e fidelidade visual
└── docs/
    ├── problem_anchor.md       # Escopo e propósito permanente do projeto
    └── design_references/      # Protótipo visual aprovado travado em cópia imutável
```

---

## Bibliotecas e licenças

Este projeto é distribuído sob a licença **MIT** — consulte [LICENSE](./LICENSE).

### Dependências incluídas no pacote de produção (offline)
- [`qrcode`](https://github.com/soldair/node-qrcode) — licença **MIT** (codificação ISO/IEC 18004)
- `dijkstrajs` — licença **MIT** (dependência transitiva de `qrcode`)
- [`pdf-lib`](https://github.com/Hopding/pdf-lib) — licença **MIT** (geração vetorial de PDF A4)
- `@pdf-lib/standard-fonts` — licença **MIT** (métricas de fontes padrão, dependência transitiva de `pdf-lib`)
- `pako` — licença **MIT AND Zlib** (dependência transitiva de `pdf-lib`)
- `tslib` — licença **0BSD** (dependência transitiva de `pdf-lib`)

### Dependências apenas de desenvolvimento e teste
- [`vite`](https://vite.dev) — licença **MIT** (empacotamento estático)
- [`jsqr`](https://github.com/cozmo/jsQR) — licença **Apache-2.0** (decodificador QR independente para testes de ida e volta)
- [`playwright-core`](https://playwright.dev) — licença **Apache-2.0** (execução automatizada em Chromium)

---

## Aviso sobre validação física

Os testes automatizados confirmam a integridade matemática da matriz, o contraste digital, a decodificação por leitor independente e a estrutura do PDF A4. Antes de enviar um grande lote à gráfica, **imprima uma folha de teste em escala 100% (tamanho real)** e faça a leitura com diferentes celulares sob a iluminação real do local de uso.
