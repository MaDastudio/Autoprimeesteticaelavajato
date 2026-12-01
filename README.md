# AutoPrime — Estética Automotiva & Lava Jato

Aplicação web modular dividida em **HTML**, **CSS** e **JavaScript (ES Modules)** com sincronização opcional em tempo real via **Firebase Firestore** (com armazenamento local automático quando desconectado).

## Estrutura de Arquivos

- `index.html` — Estrutura das páginas (`#servicos`, `#veiculos`, `#agendamento`, `#pagamento`, `#confirmacao` e `#admin`), menus e modais.
- `estilos.css` — Estilos visuais, estados de seleção em formato de botões, animações e ajustes de alinhamento.
- `dados.js` — Chaves de armazenamento, dados padrão de serviços, veículos, configurações, credenciais iniciais e utilitários.
- `nuvem.js` — Integração com Firebase Firestore (`onSnapshot`, leitura, envio e desconexão).
- `app.js` — Controle de navegação, cálculo de tempo/valor, emissão de OS, consulta por placa + senha e área restrita com senha por tópico.

## Acesso à Área Interna

- Acesse pelo link **Área Interna** no rodapé, pela hash `#admin` ou pelo atalho `Ctrl + Alt + A` (`Cmd + Alt + A` no Mac).
- Usuário inicial: `admin`
- Senha inicial: `admin123`
- Cada troca de tópico no menu interno exige confirmação de senha e registra o acesso no histórico.

## Como Publicar no GitHub Pages

1. Crie um repositório no GitHub e envie todos os arquivos desta pasta (`index.html`, `estilos.css`, `dados.js`, `nuvem.js`, `app.js` e `README.md`).
2. Vá em **Settings > Pages**, selecione a branch principal (`main`) e a pasta `/ (root)` e salve.
3. Como `app.js` e `nuvem.js` usam ES Modules (`<script type="module">`), abra o site via servidor HTTP / GitHub Pages (não apenas por `file://`).
