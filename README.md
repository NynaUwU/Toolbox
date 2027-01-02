# 🧰 Toolbox

Central pessoal de ferramentas que roda **só no seu computador** (http://localhost:3098), com visual inspirado no Windows 98.

## O que tem

| Ferramenta | O que faz | Usa |
|---|---|---|
| 📻 Rádio SDR (genérico) | Espectro + cascata de 24 MHz–1,7 GHz, FM/AM/SSB, decodificadores APRS, DTMF, OOK e pulsos de hora; grava áudio (WAV) e IQ | RTL-SDR (rtl_tcp portátil) |
| 🛰️ Satélites do tempo | Globo em tempo real com trajetórias, passagens, gravação automática e imagens (Meteor-M LRPT; NOAA APT desligados em 2025) | satellite.js + SatDump portátil |
| 🌐 OrbitView | Globo com milhares de satélites ao vivo (estações, GPS, Starlink, meteorológicos...): busca, trajetória, cobertura, passagens e quem está acima de você | satellite.js + TLEs do CelesTrak (cache 12 h) |
| 🎛️ Controles remotos 433 MHz | Pulsos, códigos (EV1527/PT2262…) e sensores reconhecidos pelo rtl_433 (315/433/868/915 MHz) | rtl_433 portátil (opcional) |
| ✈️ Rádio (FM, aviação…) | FM, aviação AM, marítimo, radioamador, PMR, favoritos; ADS-B 1090 MHz com mapa | — |
| 📺 TV analógica | Imagem P&B de 525/625 linhas, canais VHF/UHF, foto e vídeo (WebM) | — |
| 🕰️ Relógios globais | Hora exata via NTP (NTP.br, pool…), cidades, desvio dos relógios; WWV/CHU/BPM por rádio | — |
| 📟 DitDah | Código Morse: traduz texto ↔ Morse (com som, luz e WAV), chave telegráfica simples ou de duas teclas com árvore do código, treino (Koch ou letras do português) e decodificador de gravações e microfone que aguenta chiado e sinal oscilando | offline |
| 🎨 Editor de imagens | Recorte (com proporções), pincel com 6 pontas (redonda, suave, quadrada, caligrafia, marca-texto, spray) e opacidade, borracha, conta-gotas, borrar/pixelar (pincel ou área), retângulos e círculos (vazados ou cheios), imagem por cima (mover/redimensionar/opacidade), girar, espelhar, redimensionar, desfazer | navegador |
| 🎬 Editor de vídeo | Linha do tempo com trechos (manter ou remover), recorte de área (16:9, 9:16, 1:1…), girar, reduzir, tirar áudio, salvar quadro como imagem; exporta MP4, WEBM, GIF ou MP3 | ffmpeg |
| 📼 YouTube Downloader | Vários links (um por linha) em fila; playlists abrem uma janela para escolher os vídeos → MP3, M4A, WAV, MP4, WEBM | yt-dlp + ffmpeg |
| 🔁 Conversor de arquivos | Word ↔ PDF, vídeo ↔ áudio, GIF ↔ vídeo, PNG/JPG/WEBP/BMP/TIFF/ICO, planilhas, apresentações | ffmpeg + Office ou LibreOffice portátil |
| 📑 PDFKit | Junta PDFs e fotos, reordena arrastando, gira, duplica e apaga páginas, divide (por página, a cada N ou por intervalos), numera, põe marca d'água, reduz o tamanho e exporta em JPG/PNG; os arquivos não saem do aparelho | offline (pdf.js + pdf-lib inclusos em `public/vendor/pdf`) |
| 📏 Conversor de unidades | Peso, comprimento, temperatura, volume, área, velocidade, pressão, energia, potência, tempo, dados, ângulo, torque | — |
| 💱 Conversor de moedas | 160+ moedas, guarda a última cotação para uso offline | open.er-api.com / Frankfurter |
| 🔌 Bitolas de fio | AWG ↔ mm² ↔ diâmetro, corrente (NBR 5410), queda de tensão | — |
| 📘 Guia visual de eletrônica e elétrica | 46 páginas interativas, 72 projetos, 37 calculadoras — abre em nova aba | — |
| ⚙️ MechLab — guia visual de mecânica | 45 páginas animadas e interativas (com câmera lenta): alavancas, polias, atrito, torque; engrenagens, planetário, correias, diferencial, embreagem e câmbio; biela, came, 4 barras, juntas, cardã, catraca/cruz de malta, parafusos/rebites/solda; mola-amortecedor, suspensões, direção Ackermann, freio com ABS, motor 4 tempos; cavaco, cisalhamento, torno/fresa/furadeira, serras, plasma/laser/jato d'água; pressão, Pascal, Bernoulli, bombas, sifão/golpe de aríete; circuito hidráulico 4/3, cilindros, válvulas, macaco; compressor/FRL, válvula 5/2 e lógica, Boyle, vácuo; rolamentos, ensaio de tração, vigas, molas — abre em nova aba | — |
| ⚙️ GearForge | Gerador de engrenagens: pares, coroa interna e cremalheira; dentes retos, helicoidais e espinha de peixe; animação 2D/3D com ponto de contato, aviso de encaixe, medidas para conferir no paquímetro; exporta STL, SVG, DXF e molde em papel 1:1 | offline (three.js incluso) |
| 🔌 Pinagem de conectores | 42 conectores com desenho clicável e cores de fio: USB (A/C/micro/mini), HDMI, DP, VGA, DVI, RJ45/RJ11, áudio, ATX/EPS/PCIe/SATA/Molex, GPIO, ISP, SWD, OBD-II e antigos (serial, paralela, PS/2, AT, MIDI, SCART, IDE, disquete, game port, fonte AT…) | — |
| 🔬 Simulador de circuitos | CircuitJS (Falstad, cópia local em `public/vendor/circuitjs`, em português, 365 exemplos) + calculadoras **com o esquema do circuito desenhado ao vivo**: Ohm, divisor, LED, código de cores, série/paralelo, RC/RL, LC, 555, bobinas | — |
| 🟩 PerfBoard | Planejador de placa perfurada: componentes furo a furo (biblioteca + personalizados), fios/jumpers e trilhas de solda, auto-rota a partir das ligações, lista de materiais (CSV), PNG 2D/3D e visão 3D | three.js (já incluso) |
| 🔌 SerialLab | Monitor serial para Arduino, ESP32 e Pico direto no navegador (Chrome/Edge): texto e HEX, comandos rápidos, gráfico ao vivo de até 8 valores, CSV/PNG, reconexão automática, modo demonstração | offline |
| 📊 Monitor de desempenho | Consumo de hardware em tempo real: CPU (por núcleo), memória, rede e discos | — |
| 🪛 Ferramentas do Windows | Comandos para copiar e arquivos para baixar: WinUtil (Chris Titus) e atualização forçada do Windows (script próprio, baixado pela rede em `/win/update.ps1`). A Toolbox não executa nada | — |
| 📡 Dispositivos na rede | IP, nome, fabricante e MAC dos aparelhos — marca **você** (quem está acessando) e o **servidor** da Toolbox; faixa pela máscara (até /16) | sondagem TCP + tabela ARP do Windows |
| 🔢 Contador de texto | Caracteres, palavras, linhas, tempo de leitura | — |

**Sem internet:** quase tudo funciona offline. Só dependem da rede, por natureza: YouTube Downloader, atualização das cotações e das órbitas (a última versão baixada fica guardada), hora por NTP, atualização da própria Toolbox e o primeiro download dos programas portáteis (yt-dlp, ffmpeg, LibreOffice, rádio).

Em todas as tabelas: **clique numa linha para destacá-la** (Ctrl+clique marca várias, Esc limpa).

Seus arquivos ficam em **`Output\`**, dentro da própria pasta: `YouTube\`, `Convertidos\`, `Imagens\`, `Vídeos\`, `Áudios\`. As ferramentas portáteis e dados internos ficam na raiz do programa: `runtime\` (Node, LibreOffice…), `bin\` (yt-dlp, ffmpeg), `data\` (configurações) e `tmp\`.

## Instalação (Windows) — sem instalar nada

1. No GitHub: **Code → Download ZIP** e extraia onde quiser (ex.: `Documentos\Toolbox`).
2. Dê dois cliques em **`Toolbox.bat`**. Na primeira vez ele baixa, **para dentro da própria pasta**:
   - **Node.js portátil** → `runtime\node` (~30 MB)
   - **yt-dlp** e **ffmpeg** → `bin\` (~150 MB)

Nada vai para o Windows: sem instalador, sem winget, sem admin, sem registro. Para desinstalar, apague a pasta.

**Documentos (Word/PDF/planilhas):**
- Se o PC já tem **Microsoft Office**, ele é usado automaticamente.
- Senão, o Conversor oferece **“Baixar LibreOffice portátil”**: o `.msi` oficial é só *extraído* (com o lessmsi, também portátil) para `runtime\libreoffice`, sem executar instalador.

Para abrir sem a janela preta na frente, use **`Toolbox (minimizado).vbs`**.
Para iniciar junto com o Windows: `Win + R` → `shell:startup` → cole ali um atalho do `.vbs`.

## Rádio (RTL-SDR)

- **Driver (uma vez):** o RTL-SDR precisa do driver WinUSB no Windows — a página de qualquer ferramenta de rádio tem o botão para baixar e abrir o **Zadig** (*Options › List All Devices* → *Bulk-In, Interface (Interface 0)* → *WinUSB* → *Replace Driver*). É a única coisa instalada no sistema.
- **Programas portáteis** (baixados para `runtime\` quando você clica): rtl-sdr (`rtl_tcp`), rtl_433 e SatDump.
- **Linux / Servidor Casa:** `sudo apt install rtl-sdr rtl-433 satdump` (o SatDump só existe do Debian 13 em diante) e o usuário da Toolbox no grupo `plugdev` (no Servidor Casa, `sudo painel-atualizar` faz isso). Zadig e o botão de baixar são só do Windows.
- **Computador fraco (Atom etc.):** o miolo do rádio roda em WebAssembly (`lib/sdr/native/dsp.c`, já compilado; `build.sh` só para quem mudar o C). A página mostra quanto do processador o servidor está usando e o som tem prioridade: primeiro caem os quadros do espectro e, se não bastar, a taxa passa sozinha para 1,024 MS/s (dá para voltar em *Ajustes avançados*).
- **Um dongle, uma faixa por vez** (~2,4 MHz): as ferramentas compartilham o rádio — abrir uma re-sintoniza; todos que estão vendo acompanham.
- **Modo demonstração:** sem dongle, um simulador gera sinais de teste (FM, aviação, APRS, DTMF, controle 433, ADS-B, satélite, TV, WWV).
- Gravações: `Output\Rádio` (áudio), `Output\SDR\IQ`, `Output\SDR\Capturas`, `Output\SDR\Logs`, `Output\Satélites`.

## Modo jogo: NetCyties, BlockVerse, Rogue Bastion e BeigeWorks

- Botão **🎮 Modo jogo** no topo: tema escuro hi-tech e a barra lateral passa a mostrar só os jogos (🧰 volta às ferramentas).
- **NetCyties**: city builder isométrico — cada aparelho da rede (cada IP) é dono de uma cidade e só ele pode construir nela; as outras podem ser visitadas.
  Ruas, zonas residencial/comercial/industrial, parques, usina, demolir, expandir terreno, impostos e demanda RCI; a simulação roda no servidor (1 mês a cada 3 s).
  No **mapa da rede**, o roteador fica no centro e cada cidade se liga a ele por uma avenida (outras sub-redes passam por um nó próprio); ligar as ruas à entrada **AV** dá comércio com a rede.
- **BlockVerse**: mundo 3D de blocos compartilhado por todos da rede (three.js no navegador, simulação no servidor), numa janela no estilo Windows 98 (menus Jogo/Opções/Ajuda, barra de status, diálogos clássicos).
  - **Mundo de todos:** qualquer um constrói em qualquer lugar; todos nascem no mesmo ponto, ou na própria cama (tecla H volta para lá).
  - **Biomas e cavernas:** planícies, florestas (carvalho e bétula), neve (pinheiros, gelo) e deserto (arenito, cactos); cavernas com lava no fundo; minérios de carvão, ferro, ouro, Voltite e Azurite.
  - **Sobrevivência:** vida, fome, dano de queda, lava, cacto e afogamento (bolhas de ar); **modo criativo** opcional (voo, itens infinitos). Para sair da água, ande ou nade contra a beirada.
  - **Criaturas:** Capybara, Chicken (penas) e Sheep (lã) pacíficas; **Shade** (noite, queima de dia) e **Crawler** (noite e cavernas, solta linha). Hostis não nascem perto de tochas e lâmpadas.
  - **Novidades:** baú (27 espaços, compartilhado), cama (renascer e pular a noite quando todos dormem), escada, balde (encher e colocar água), arco e flechas (segure para carregar), maçã e maçã dourada, torta de abóbora, abóbora/lanterna, tijolos de pedra, blocos de ouro e Azurite, ferramentas de Azurite.
  - **Crafting em grade:** 2×2 no inventário (E) e 3×3 na bancada; a receita depende do formato (vale espelhada). Inventário com cursor: esquerdo pega/solta/junta pilhas, direito pega metade/solta 1, Shift+clique move rápido. O 📖 livro de receitas mostra o formato e coloca os ingredientes na grade.
  - Itens iguais empilham até 64 (ferramentas não empilham). Ferramentas de madeira/pedra/ferro, fornalha com espaço de entrada, combustível e saída.
  - **Plantação:** enxada → terra arada; trigo e cenoura em 8 estágios (mais rápido com água por perto); pão; mudas viram árvores.
  - **Energia:** Power Cable (sinal cai 1 por bloco), Power Core, Lever, Button, Lamp, Inverter (inverte o sinal de baixo) e Door automática.
  - Dia/noite de 10 min, luz de tochas/lâmpadas, chat no jogo. Mundo salvo em `data\blockverse`.

- **Rogue Bastion**: tower defense roguelite numa janela estilo Windows 98.
  - **Mapa aleatório** a cada run (estrada sinuosa, obstáculos e 4 temas: Meadow, Dunes, Tundra, Ashlands).
  - **8 armas** (Blaster, Cannon, Frost, Tesla, Sniper, Flamer, Missile, Laser), cada uma com 5 tiers; construir, melhorar e vender a qualquer momento, inclusive durante a wave.
  - **Moedas:** os inimigos soltam moedas que somem em poucos segundos — passe o mouse por cima para coletar.
  - **Loja entre as waves:** armas novas, novos tiers e melhorias da run (dano, cadência, alcance, juros, ímã…), com ofertas aleatórias e troca paga.
  - **11 inimigos**, um novo a cada 5 waves (Grunt e Scout no começo; Swarm na 5, Brute na 10, Flyer na 15, Warden na 20, Mender na 25, Splitter na 30, Juggernaut na 35, Phaser na 40, Wraith na 45) e um chefe a cada 10 waves.
  - **Laboratório:** ao perder, a run recomeça e você ganha ◆ Data para upgrades permanentes — caros de propósito (o 1º nível custa mais ou menos uma run mediana). Salvo no servidor, por aparelho (`data\saves`).
- **BeigeWorks**: automação cooperativa — uma fábrica dos anos 90, do minério ao PC bege.
  - Extratores, esteiras (divisor, separador, cruzamento automático), fornos, montadoras com 20 receitas, energia a carvão ou solar, depósitos e doca. 15 contratos liberam tudo aos poucos; depois, encomendas sem fim, pedidos avulsos e melhorias.
  - **Todos na mesma fábrica:** dinheiro, contratos e construções são de todos, com o cursor de cada um visível. Dá para criar até 12 fábricas; apagar, só no PC da Toolbox. Funciona no celular.
  - A fábrica para quando ninguém está nela. Salva em `data\beigeworks` a cada 30 s e quando o último sai.
  - Técnico: `tools/beigeworks/sim.mjs` roda igual no servidor e em cada navegador (só inteiros e sorteio próprio); pela rede passam só os comandos. Mudou regra, aumente `VER`.

## Bancada

- **🔌 SerialLab:** o navegador só libera a USB para páginas abertas no próprio computador. No PC da Toolbox, abra por `http://localhost:3098`. Em outro PC da rede, clique em **💾 Baixar para usar neste PC**: vem um `SerialLab.html` único, que abre do disco e funciona sem a Toolbox e sem internet.
  - "Porta ocupada" quase sempre é o Monitor Serial do Arduino IDE aberto: feche-o antes.
- **⚙️ GearForge:** no corte a laser, preencha a **largura do corte** (as peças saem maiores para compensar). No molde em papel, imprima em **100% / tamanho real** e confira a linha de 50 mm com a régua.

## Chat

- Botão **💬 Chat** no topo (em qualquer ferramenta): conversa **Geral** com todos os aparelhos conectados e **privada** com cada um.
- Cada aparelho define o próprio nome; a identidade fica salva no navegador (e protegida por uma chave, ninguém se passa por outro).
- Histórico salvo no servidor (últimas 300 mensagens por conversa), contador de não lidas, aviso sonoro e notificação.
- **📁 FileDrop** (aba **Arquivos** da janela do chat): compartilha arquivos entre os aparelhos — para todos ou só para uma pessoa (📎 na conversa ou arrastando o arquivo para a janela).
  - Cada arquivo fica disponível por **5 min** (quem enviou pode dar **+5 min** ou apagar). Aparece um aviso 📎 com botão **Baixar** na conversa.
  - Quem já começou a baixar **termina mesmo depois de expirar**: o arquivo só é apagado quando esse download acaba ou fica parado por 15 min. O link aceita retomada (o **Retomar** do navegador continua de onde parou).
  - Quem enviou vê o progresso de cada pessoa baixando. Limites: 8 GB por arquivo, 20 GB no total, sempre deixando 2 GB livres no disco.
  - Os arquivos ficam em `tmp\share` (apagada ao reiniciar a Toolbox) e são sempre entregues como download — nunca abertos nem executados no PC da Toolbox.

## Acesso pela rede

- Outros PCs/celulares da mesma rede abrem `http://<IP do PC>:3098` (o endereço aparece na janela do servidor e no botão **🌐 Rede**).
- **Pelo nome:** os aparelhos também abrem **`http://toolbox.local`** (sem decorar o IP). A Toolbox anuncia o nome na rede por mDNS/Bonjour (UDP 5353) e também escuta na porta 80 quando ela está livre; se a 80 estiver ocupada, use `http://toolbox.local:3098`.
  - Funciona em Windows 10/11, iPhone/Mac, Linux com Avahi e Android 12 ou mais novo. Em Android antigo, use o IP.
  - O nome pode ser trocado em **🌐 Rede** (ex.: `pc-sala` → `http://pc-sala.local`), útil se houver duas Toolbox na mesma rede.
  - Se não funcionar num PC Windows, confira se a rede está como **Privada** (em rede Pública o Windows bloqueia a descoberta de aparelhos).
- No botão **🌐 Rede** (só no PC da Toolbox): ligar/desligar o acesso pela rede e definir uma senha.
- Pela rede, ficam ocultas/bloqueadas as ações que agiriam no PC da Toolbox (atualizar a Toolbox/yt-dlp, baixar o LibreOffice portátil).
- Todo arquivo gerado tem um botão **⬇ Baixar** — funciona no PC da Toolbox e em qualquer aparelho da rede.
- Na primeira vez, o Firewall do Windows pergunta sobre o `node.exe`: permita em **Redes privadas**.

## Navegadores antigos (TV, projetor, tablet)

- Quem abre com um motor antigo (Chromium 66 a 93, Safari antes do 16) recebe as páginas convertidas na hora pelo Babel (`lib/compat/`). A primeira abertura de cada página demora um pouco; depois fica guardada em `data/compat`.
- Navegador atual não passa por isso. Pode escrever ferramentas com JavaScript moderno normalmente.
- O que a conversão não cobre: funções novas do navegador que não estão em `public/assets/compat.js`.

## Atualizações automáticas (sem git)

- Ao iniciar e a cada 30 min, a Toolbox consulta o GitHub. Se houver commit novo e nenhuma tarefa rodando, baixa o zip, substitui os arquivos e reinicia (a página recarrega sozinha).
- Nunca toca em `Output\`, `runtime\`, `bin\` e `data\`.
- Manual: botão **🔍 Procurar atualizações** no topo (ou clique na versão na barra de status).
- O yt-dlp se atualiza 1x por dia.
- Repositório configurado em `package.json` → `"toolbox": { "repo", "branch" }`.

## Adicionar coisas

- **Ferramenta:** `tools/<nome>/index.html` + `meta.json`
- **Site:** `sites/<nome>/index.html` + `meta.json`
- **Atalho externo:** uma entrada em `links.json`

```json
{ "title": "Nome", "description": "O que faz", "icon": "⚡", "category": "Eletrônica", "order": 10 }
```

Aparecem sozinhos no menu, agrupados pela `category` (Eletrônica, Mídia e arquivos, Conversores, Sistema e rede, Utilitários… ou uma nova) — sem build. Use `"hidden": true` para ocultar e `"window": true` para abrir em uma nova aba.

## Estrutura

```
Toolbox.bat            launcher (baixa Node portátil, inicia, reinicia após atualizar)
server.mjs             servidor local (Express, só 127.0.0.1)
lib/                   yt-dlp, conversões, Office, instalador portátil, atualizador
scripts/               get-node.ps1 (Node portátil), setup.mjs (yt-dlp, ffmpeg)
public/                interface principal
tools/  sites/         conteúdo (cada pasta = um item)
node_modules/          dependências já incluídas (dispensa npm)
Output/                seus arquivos (fora do git)
runtime/ bin/ data/    ferramentas portáteis e dados internos (fora do git)
```
