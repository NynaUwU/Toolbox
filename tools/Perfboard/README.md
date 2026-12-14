# Planejador de placa perfurada

Ferramenta web para planejar montagens em **placa perfurada (perfboard)**: você posiciona os componentes nos furos em 2D e confere como a placa vai ficar numa visão 3D. Foi feita para entrar depois no **Toolbox** (ver "Colocar no Toolbox" abaixo), mas também roda sozinha.

## O que faz

- **Edição em 2D, visão em 3D:** a edição é só no 2D; o 3D serve para ver o resultado (girar, aproximar, ver por baixo).
  - Botões **2D / 2D + 3D / 3D** no canto superior direito.
  - 3D: arraste para girar, botão direito (ou Shift) para mover, roda do mouse para zoom. No celular: 1 dedo gira, 2 dedos aproximam e movem.
  - A visão 3D mostra os componentes, os fios (jumpers por cima, fios de solda por baixo), a solda e as ilhas de cobre.
- **Placa:** tamanhos prontos (3×7, 4×6, 5×7, 7×9, 9×15 cm) ou qualquer número de colunas × linhas (4 a 80). Cores: fenólica (marrom), fibra de vidro (verde) ou preta.
- **Biblioteca de componentes comuns:**
  - Passivos: resistores (as faixas de cor seguem o valor digitado), capacitores cerâmico, filme e eletrolíticos, trimpot.
  - Semicondutores: LEDs (cor ajustável), diodos, transistores TO-92 e TO-220, MOSFET, reguladores 7805 e LM317, optoacoplador.
  - Circuitos integrados: DIP-8 a DIP-28 genéricos, NE555, LM358, 74HC595, ULN2003, L293D, ATmega328P (com os nomes dos pinos).
  - Conectores: barras de pinos macho e fêmea, bornes de parafuso.
  - Eletromecânicos: botão tátil, chave deslizante, buzzer, cristal.
  - Módulos: Arduino Nano, Raspberry Pi Pico, display OLED 0,96".
- **Várias formas de montar o mesmo componente** (campo **Forma**, ao colocar e nas propriedades; tecla `M` troca):
  - Resistores e diodos: **deitados** com o vão que couber (3 a 6 furos, conforme o tamanho do corpo) ou **em pé** (corpo sobre o 1º furo e a perna de volta por cima até o 2º).
  - Eletrolíticos e LEDs: **em pé** ou **deitados** (corpo para trás, pernas dobradas). Cerâmico de disco: em pé ou de lado.
  - Transistores TO-92: **pernas retas**, **perna do meio dobrada para frente** (para o lado do lado reto), **para trás** ou **deitado**.
  - TO-220 (MOSFET, TIP120, reguladores): em pé com a aba para trás ou **deitado** (aba para baixo, presa à placa).
  - Barras de pinos macho 1×N: retas ou em **ângulo reto**.
  - A forma aparece no 2D, no 3D e na lista de materiais. Se a forma escolhida faria os pinos saírem da placa, a troca é recusada.
- **Ligações (de → para) e auto-rota** (botão **⇄ Ligações / auto-rota**, tecla `L`): veja a seção abaixo.
- **Componentes personalizados** (botão **+ Novo…**): você escolhe o nome, o prefixo, a disposição dos pinos, o tamanho do corpo, a cor e o **nome de cada pino**.
  - Disposições: uma fileira, duas fileiras em U (como CI), duas fileiras em pares (como barra 2×N) ou grade.
  - Formatos: caixa, cilindro, barra de pinos macho ou fêmea.
  - Tem prévia ao vivo e fica salva no navegador, na categoria "Personalizados" (dá para editar ou excluir).
- **Fios:** ferramenta **Fio** (tecla `W`), com cor e lado (por cima ou pelo lado da solda).
- **Lado da solda (tecla `B`):** mostra a placa espelhada, vista por baixo, com as pastilhas em **laranja de cobre** (para você saber de relance que está olhando o lado da solda), os fios de solda em destaque e um ponto em cada furo a soldar. A visão 3D por baixo ("Embaixo") usa as mesmas pastilhas laranja. É a vista que você usa com o ferro na mão.
- **Lista de materiais** (Arquivo → Lista de materiais), com download em CSV.
- **Sem simulação eletrônica**, de propósito: é só planejamento de posição.

## Ligações e auto-rota

Em vez de desenhar fio por fio, você pode **dizer o que liga a quê** e só colocar os componentes na placa. Há duas maneiras de anotar as ligações, e dá para misturar:

**A) Arrastando sobre a placa — ferramenta "⇢ Ligar pinos" (tecla `K`)**

- Clique e segure num pino, **arraste até outro pino** e solte: a ligação é anotada na tabela (`R1.1 → M1.D13`, por exemplo). Também funciona com **dois cliques** (pino de origem, depois o de destino), o que ajuda no celular.
- Na ferramenta, todos os pinos ganham um anel tracejado. Ao passar o mouse, o pino mostra o nome (`R1.2`); enquanto você arrasta, a linha fica **verde** quando o destino é válido.
- Cada ligação aparece na placa como uma **linha tracejada amarela com o número da linha da tabela**. Quando já está ligada por fios, ela some (na ferramenta, fica verde). O botão **Ver ligações** liga/desliga essas linhas.
- Clique numa linha para **selecioná-la**; `Del` (ou o botão **Remover**) apaga a ligação. `Ctrl+Z` desfaz qualquer anotação.
- Pinos com **nome repetido** (os GND do Nano, por exemplo) viram `M1.GND`, e vale o mais próximo (são equivalentes). Pinos sem nome utilizável viram a posição (`U1.#3`).
- Ligações repetidas (mesmo par, em qualquer ordem) são recusadas, e soltar fora de um pino não faz nada.
- A barra que aparece junto da ferramenta tem **Tabela** (abre a lista para editar observações), **Calcular rotas…** (vai direto ao comparativo trilha × jumper) e **Remover**.

**B) Escrevendo na tabela**

1. Clique em **⇄ Ligações / auto-rota** (ou tecla `L`). Preencha a tabela **De → Para** no formato `COMPONENTE.PINO`, por exemplo `R1.2 → D1.A`, `M1.D13 → R1.1`, `Q1.E → M1.GND`.
   - O pino pode ser o **nome** (`M1.D13`, `Q1.B`, `BZ1.+`) ou a **posição** (`U1.#3`, ou só `U1.3`). O campo sugere os pinos dos componentes que estão na placa.
   - **Pinos de mesmo nome são equivalentes** (os dois GND do Nano, por exemplo): vale o mais próximo.
   - Quem aparece ligado a quem forma uma **rede** (todas as ligações de GND juntas, etc.).
   - O botão **Texto** mostra a tabela como texto, uma ligação por linha: `DE -> PARA   # observação`. Dá para colar uma lista pronta. (O `#` de `U1.#3` é a posição do pino; só vira observação quando não vem logo depois de um ponto.)
   - A coluna **Estado** diz se a linha já está ligada pelos fios que existem, ou se o componente/pino não foi encontrado.
2. Clique em **Calcular rotas…**. Para cada ligação que falta, o programa calcula **duas rotas**:
   - **Rota A — trilha de solda:** fio nu pelo lado de baixo, pelos furos livres, em ângulos de 90° (menos curvas é melhor). Ela desvia dos pinos e das trilhas de outras redes.
   - **Rota B — jumper:** um fio reto por cima do que estiver no caminho. O comprimento inclui a **folga das pontas** (padrão 8 mm, ajustável) para dobrar o fio nos furos.
     - **O jumper nunca sai do furo de uma perna:** esse furo já está ocupado pela perna do componente. A ponta do fio entra num **furo livre ao lado** do pino (não pode ser furo de outro pino, nem ficar sob o corpo de um componente, nem repetir um furo já usado por outro fio) e uma **pequena ponte de solda** (até 2 furos, em azul no comparativo) liga esse furo ao pino. O comprimento e o comparativo já contam essa ponte.
     - Se o fio for **por baixo** (fio isolado soldado do lado da solda), ele pode ir direto às pastilhas dos pinos, sem ponte.
     - Se não houver nem trilha nem furo livre para prender o fio, a ligação é **pulada** e o diálogo avisa que precisa ser feita à mão.
3. **Quando o jumper é mais curto** (ou quando não existe trilha possível), a conexão fica como **decidir** e mostra **as duas rotas lado a lado**, cada uma num mini-mapa, com o comprimento e a marca "mais curta". **Nenhum jumper é colocado sem você ver esse comparativo e escolher.** Nos demais casos a trilha é escolhida sozinha (você pode abrir o card e trocar).
4. Escolha trilha, jumper ou **pular** em cada pendência. Atalhos do diálogo: **Usar a mais curta nas pendentes** e **Evitar jumpers** (trilha sempre que existir). O botão **Aplicar** só libera quando não há pendência.
5. **Ver no editor** mostra uma prévia sobre a placa (azul = trilha, laranja = jumper) sem criar nada. **Aplicar** cria os fios de uma vez só: um `Ctrl+Z` desfaz tudo.

Detalhes:

- Os jumpers criados vão **por cima** (ou **por baixo**, na opção "Jumpers vão" da tabela), com cor por rede: preto para GND, vermelho para VCC/5V/3V3/VIN e outras cores nos sinais. Ao aplicar, as pontes de solda do jumper por cima entram como fios de solda (cinza, lado de baixo) e o jumper em si como um fio por cima.
- Uma trilha de solda é considerada **soldada em todos os furos por onde passa**; por isso os pontos de solda aparecem ao longo dela, no 2D (lado da solda) e no 3D.
- Fios que você já colocou à mão contam: o que já estiver ligado não é refeito, e as trilhas existentes são desviadas. Se fios existentes ligarem duas redes diferentes, o diálogo avisa de **curto-circuito**.
- Depois de mexer nos componentes, basta calcular de novo: só o que ainda falta é proposto.
- O roteador é simples de propósito (grade de 2,54 mm, sem simulação). Ele só usa o corpo dos componentes para não prender a ponta de um jumper embaixo deles; **a altura não é considerada**: confira no 3D se um jumper longo não passa por cima de algo alto.
- **Fios que você desenha à mão** também são conferidos: se a ponta de um jumper (por cima) cair no furo de uma perna, sob o corpo de um componente ou no mesmo furo de outro fio, ela ganha um **círculo vermelho tracejado** no 2D, o editor mostra um aviso ao desenhar e o painel do fio explica o problema. É só um aviso (nada é bloqueado). Para corrigir, mude a ponta para um furo livre ao lado e ligue-a ao pino com solda.

## Como usar

1. Escolha o tamanho da placa na barra de cima.
2. Clique num componente da lista à esquerda e clique na placa. O **pino 1** vai para o furo clicado. `R` gira antes de soltar.
3. Selecione um componente para editar a referência (R1, C2…), o valor (ex.: `4k7`) e a cor do LED.
4. Ligue com fios (`W`), escolhendo cor e lado, **ou** preencha a tabela de ligações e deixe a auto-rota propor as trilhas e os jumpers.
5. Confira no 3D e, antes de soldar, no **lado da solda** (`B`).

### Atalhos

| Tecla | Ação |
|---|---|
| `V` / `W` | selecionar / fio |
| `R` | girar (o componente selecionado ou o que está sendo colocado) |
| `Del` | apagar a seleção |
| `Ctrl+D` | duplicar |
| setas | mover a seleção, um furo por vez |
| `Ctrl+Z` / `Ctrl+Y` | desfazer / refazer |
| `Ctrl+A` | selecionar tudo |
| `M` | próxima forma de montagem (do componente selecionado ou do que está sendo colocado) |
| `K` | ferramenta **Ligar pinos** (arrastar de um pino a outro anota a ligação); com ela ativa, `Del` remove a ligação selecionada |
| `L` | abrir a tabela de ligações / auto-rota |
| `N` | mostrar os nomes dos pinos |
| `B` | lado da solda (espelhado) |
| `F` | ajustar à tela |
| `Esc` | cancelar a ferramenta / limpar a seleção |
| Roda do mouse | zoom |
| Botão direito ou Espaço + arrastar | mover a vista |
| Shift/Ctrl + clique, ou arrastar no vazio | selecionar vários |

Furos com **dois componentes** ganham um círculo vermelho (aviso de conflito).

## Salvar

- O projeto é **salvo sozinho no navegador** (e volta quando você reabrir), com a **tabela de ligações** e a forma de cada componente. Projetos antigos continuam abrindo (o "resistor 1/4 W de 5 furos" virou o resistor 1/4 W na forma "Deitado · 5 furos").
- **Arquivo → Salvar como arquivo (.json)** baixa o projeto, com os componentes personalizados usados; **Abrir…** carrega de volta (serve para levar para outro aparelho).
- **Exportar imagem 2D/3D (PNG)** também fica no menu Arquivo.

## Dependências

- Nenhuma para instalar: é **um único `index.html`**, sem build.
- A visão 3D usa o **three.js r160**:
  - dentro do Toolbox, ele já vem junto (`/vendor/three.module.min.js`);
  - fora dele, é baixado do CDN jsdelivr (precisa de internet na primeira vez);
  - se não carregar (sem internet ou sem WebGL), o editor 2D continua funcionando e o painel 3D mostra um aviso.

## Colocar no Toolbox

O Toolbox descobre as ferramentas sozinho: cada uma é uma pasta em `tools/` com `index.html` e `meta.json`.

1. No repositório do Toolbox, crie `tools/perfboard/`.
2. Copie para lá os dois arquivos desta pasta: `index.html` e `meta.json`.
3. Faça o commit. Ela aparece no menu, na categoria **Eletrônica** (o Toolbox se atualiza sozinho pelo GitHub). Não precisa de build nem de mudança no `server.mjs`.

Detalhes que já estão no padrão do Toolbox:

- visual Windows 98 (próprio, sem depender do `98.css`);
- caminhos de recursos só pelo `/vendor/three.module.min.js` que o Toolbox já serve;
- nada de servidor: tudo roda no navegador, então funciona também pelos aparelhos da rede (`servidor.local:8004`), inclusive no celular;
- os dados ficam no `localStorage`, com prefixo `toolbox.perfboard.`.

Para mudar o nome, o ícone ou a ordem no menu, edite o `meta.json`.

## Limitações

- O roteador trabalha na grade da placa e só entende trilhas retas em 90° e jumpers retos; ele não sabe a altura dos componentes nem evita passar jumper sobre algo alto. As pontes de solda do jumper têm no máximo 2 furos e só passam por furos livres.
- Os modelos 3D são simplificados (não são as medidas exatas de cada fabricante).
- Alguns componentes (botão tátil, módulos) têm os pinos ajustados à grade de 2,54 mm. **Confira a pinagem e as medidas do seu componente** antes de soldar, principalmente nos módulos (Nano, Pico, OLED), onde só os nomes dos pinos são conferidos; o lado da placa (esquerdo/direito) pode estar espelhado em relação ao seu modelo.
- Se algum componente seu não existir, crie em **+ Novo…**.
