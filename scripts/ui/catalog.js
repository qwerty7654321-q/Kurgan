const svgNamespace = "http://www.w3.org/2000/svg";

// Отрисовывает карточки каталога, сохраняя их игровой адрес в данных.
export function renderCatalog(container, puzzles) {
  container.replaceChildren();

  for (const puzzle of puzzles) {
    const article = document.createElement("article");
    article.className = "puzzle-card";

    const details = document.createElement("div");
    const size = document.createElement("span");
    size.className = "puzzle-size";
    size.textContent = puzzle.size;

    const title = document.createElement("h3");
    title.textContent = puzzle.name;
    details.append(size, title);

    const icon = createPuzzleIcon(puzzle);
    const link = document.createElement("a");
    link.className = "card-link";
    link.href = puzzle.gameUrl || `#${puzzle.id}`;
    link.textContent = "Подробнее →";
    link.setAttribute("aria-label", `Подробнее: ${puzzle.name}`);

    article.append(details, icon, link);
    container.append(article);
  }
}

// Все карточки используют одинаковую рамку и SVG-стиль значков.
function createPuzzleIcon(puzzle) {
  const frame = document.createElement("div");
  frame.className = "card-icon";
  frame.setAttribute("aria-hidden", "true");

  const svg = makeSvg("svg", {
    viewBox: "0 0 96 96",
    fill: "none",
    focusable: "false",
  });

  if (puzzle.type === "cube") drawCubeIcon(svg, puzzle.dimension);
  else if (puzzle.type === "rushhour") drawRushHourIcon(svg);
  else drawSlidingIcon(svg);

  frame.append(svg);
  return frame;
}

// Строит изометрические грани с сеткой нужного размера.
function drawCubeIcon(svg, size) {
  const faces = [
    {
      corners: [[48, 10], [82, 28], [48, 46], [14, 28]],
      colors: ["#fffdf2", "#f6f0dc", "#fff8e9"],
    },
    {
      corners: [[14, 28], [48, 46], [48, 84], [14, 66]],
      colors: ["#169447", "#20aa54", "#39c76b"],
    },
    {
      corners: [[48, 46], [82, 28], [82, 66], [48, 84]],
      colors: ["#e64545", "#ed5550", "#d9363c"],
    },
  ];

  for (const face of faces) {
    for (let row = 0; row < size; row += 1) {
      for (let column = 0; column < size; column += 1) {
        const points = [
          pointOnQuad(face.corners, column / size, row / size),
          pointOnQuad(face.corners, (column + 1) / size, row / size),
          pointOnQuad(face.corners, (column + 1) / size, (row + 1) / size),
          pointOnQuad(face.corners, column / size, (row + 1) / size),
        ].map((point) => point.join(",")).join(" ");
        const color = face.colors[(row + column) % face.colors.length];
        svg.append(makeSvg("polygon", {
          points,
          fill: color,
          stroke: "#0a1c12",
          "stroke-width": "1.5",
          "stroke-linejoin": "round",
        }));
      }
    }

    svg.append(makeSvg("polygon", {
      points: face.corners.map((point) => point.join(",")).join(" "),
      fill: "none",
    stroke: "#effff0",
    "stroke-opacity": "0.84",
      "stroke-width": "1.1",
      "stroke-linejoin": "round",
    }));
  }
}

function pointOnQuad([topLeft, topRight, bottomRight, bottomLeft], u, v) {
  return [0, 1].map((axis) => (
    topLeft[axis] * (1 - u) * (1 - v)
    + topRight[axis] * u * (1 - v)
    + bottomRight[axis] * u * v
    + bottomLeft[axis] * (1 - u) * v
  ));
}

// Изображает красную машину на поле «Часа пик».
function drawRushHourIcon(svg) {
  drawIconBoard(svg);
  for (let index = 1; index < 6; index += 1) {
    const offset = 20 + index * 9.3;
    svg.append(makeSvg("line", {
      x1: offset, y1: 21, x2: offset, y2: 75,
      stroke: "#326342", "stroke-width": "0.8", "stroke-opacity": "0.7",
    }));
    svg.append(makeSvg("line", {
      x1: 20, y1: offset + 1, x2: 76, y2: offset + 1,
      stroke: "#326342", "stroke-width": "0.8", "stroke-opacity": "0.7",
    }));
  }

  svg.append(makeSvg("path", {
    d: "M27 48l5-2 5-8h23l8 9 4 2v12H27z",
    fill: "#ed4545",
    stroke: "#ffc4bd",
    "stroke-width": "1.7",
    "stroke-linejoin": "round",
  }));
  svg.append(makeSvg("path", {
    d: "M39 40h17l6 8H34z",
    fill: "#8edaf2",
    stroke: "#dff8ff",
    "stroke-width": "1.2",
    "stroke-linejoin": "round",
  }));
  for (const x of [37, 61]) {
    svg.append(makeSvg("circle", {
      cx: String(x), cy: "60", r: "4.2",
      fill: "#101b17", stroke: "#c5ded0", "stroke-width": "1.3",
    }));
  }
  svg.append(makeSvg("path", {
    d: "M71 48h8m-4-4 4 4-4 4",
    stroke: "#ffc64d",
    "stroke-width": "1.8",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  }));
}

// Показывает поле пятнашек в том же аккуратном линейном оформлении.
function drawSlidingIcon(svg) {
  drawIconBoard(svg);
  const colors = ["#3478e5", "#18a879", "#efa92e", "#df5d9c"];
  const start = 17;
  const tileSize = 14;
  const gap = 2;
  let number = 1;

  for (let row = 0; row < 4; row += 1) {
    for (let column = 0; column < 4; column += 1) {
      const isEmpty = row === 3 && column === 3;
      const x = start + column * (tileSize + gap);
      const y = start + row * (tileSize + gap);
      if (!isEmpty) {
        svg.append(makeSvg("rect", {
          x: String(x), y: String(y), width: String(tileSize), height: String(tileSize),
          rx: "3", fill: colors[(row + column) % colors.length],
          stroke: "#0a1c12", "stroke-width": "1.2",
        }));
        svg.append(makeSvg("text", {
          x: String(x + tileSize / 2), y: String(y + tileSize / 2 + 2.7),
          fill: "#ffffff", "font-size": "8", "font-weight": "800",
          "font-family": "Inter, sans-serif", "text-anchor": "middle",
        }, String(number)));
        number += 1;
      } else {
        svg.append(makeSvg("rect", {
          x: String(x), y: String(y), width: String(tileSize), height: String(tileSize),
          rx: "3", fill: "#132238", stroke: "#92a7bd", "stroke-width": "1.2",
          "stroke-dasharray": "2 2",
        }));
      }
    }
  }
}

function drawIconBoard(svg) {
  svg.append(makeSvg("rect", {
    x: "10", y: "10", width: "76", height: "76", rx: "21",
    fill: "#0b2417",
    stroke: "#3a7149",
    "stroke-width": "1.4",
  }));
  svg.append(makeSvg("path", {
    d: "M19 18h20",
    stroke: "#a4eab1",
    "stroke-opacity": "0.65",
    "stroke-width": "1.5",
    "stroke-linecap": "round",
  }));
}

function makeSvg(tag, attributes, text = null) {
  const element = document.createElementNS(svgNamespace, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  if (text !== null) element.textContent = text;
  return element;
}
