// Простая модель кубика: она хранит наклейки и не зависит от DOM или CSS.
export class Cube {
  constructor(size) {
    if (!Number.isInteger(size) || size < 2) {
      throw new RangeError("Размер кубика должен быть целым числом не меньше 2.");
    }

    this.size = size;
    this.pieces = this.createPieces();
    this.stickers = this.createSolvedStickers();
  }

  // Создаёт объёмные элементы, включая внутренние кубики без наклеек.
  createPieces() {
    const pieces = [];
    const edge = this.size - 1;
    for (let x = 0; x < this.size; x += 1) {
      for (let y = 0; y < this.size; y += 1) {
        for (let z = 0; z < this.size; z += 1) {
          const position = [2 * x - edge, 2 * y - edge, 2 * z - edge];
          pieces.push({
            id: position.join(","),
            position,
            // Матрица хранится столбцами; она описывает поворот самого кубика.
            orientation: [1, 0, 0, 0, 1, 0, 0, 0, 1],
          });
        }
      }
    }
    return pieces;
  }

  // Каждая наклейка задаётся координатой кубика и направлением наружу.
  createSolvedStickers() {
    const stickers = [];
    const edge = this.size - 1;
    const colors = {
      "1,0,0": "red",
      "-1,0,0": "orange",
      "0,1,0": "white",
      "0,-1,0": "yellow",
      "0,0,1": "green",
      "0,0,-1": "blue",
    };

    for (let x = 0; x < this.size; x += 1) {
      for (let y = 0; y < this.size; y += 1) {
        for (let z = 0; z < this.size; z += 1) {
          const position = [2 * x - edge, 2 * y - edge, 2 * z - edge];
          const faces = [];

          if (x === edge) faces.push([1, 0, 0]);
          if (x === 0) faces.push([-1, 0, 0]);
          if (y === edge) faces.push([0, 1, 0]);
          if (y === 0) faces.push([0, -1, 0]);
          if (z === edge) faces.push([0, 0, 1]);
          if (z === 0) faces.push([0, 0, -1]);

          for (const normal of faces) {
            stickers.push({
              pieceId: position.join(","),
              id: `${position.join(",")}|${normal.join(",")}`,
              position: [...position],
              localNormal: [...normal],
              normal: [...normal],
              color: colors[normal.join(",")],
            });
          }
        }
      }
    }

    return stickers;
  }

  // Поворачивает один слой. Индекс слоя начинается с 0.
  // Направление clockwise задаётся при взгляде со стороны положительной оси.
  rotateLayer(axis, layerIndex, clockwise = true) {
    const axisNumber = { x: 0, y: 1, z: 2 }[axis];
    if (axisNumber === undefined) throw new RangeError("Ось должна быть x, y или z.");
    if (!Number.isInteger(layerIndex) || layerIndex < 0 || layerIndex >= this.size) {
      throw new RangeError("Индекс слоя находится вне кубика.");
    }

    const targetCoordinate = 2 * layerIndex - (this.size - 1);
    const quarterTurn = clockwise ? -1 : 1;

    for (const piece of this.pieces) {
      if (piece.position[axisNumber] === targetCoordinate) {
        piece.position = rotateVector(piece.position, axis, quarterTurn);
        piece.orientation = rotateOrientation(piece.orientation, axis, quarterTurn);
      }
    }

    for (const sticker of this.stickers) {
      if (sticker.position[axisNumber] !== targetCoordinate) continue;
      sticker.position = rotateVector(sticker.position, axis, quarterTurn);
      sticker.normal = rotateVector(sticker.normal, axis, quarterTurn);
    }
  }

  // Возвращает копию данных, чтобы внешний код не менял модель напрямую.
  getStickers() {
    return this.stickers.map((sticker) => ({
      id: sticker.id,
      pieceId: sticker.pieceId,
      position: [...sticker.position],
      localNormal: [...sticker.localNormal],
      normal: [...sticker.normal],
      color: sticker.color,
    }));
  }

  getPieces() {
    return this.pieces.map((piece) => ({
      id: piece.id,
      position: [...piece.position],
      orientation: [...piece.orientation],
    }));
  }

  reset() {
    this.pieces = this.createPieces();
    this.stickers = this.createSolvedStickers();
  }

  // Кубик собран, если на каждой стороне все наклейки одного цвета.
  isSolved() {
    const solvedColors = {
      "1,0,0": "red", "-1,0,0": "orange",
      "0,1,0": "white", "0,-1,0": "yellow",
      "0,0,1": "green", "0,0,-1": "blue",
    };

    return this.stickers.every((sticker) => (
      sticker.color === solvedColors[sticker.normal.join(",")]
    ));
  }
}

// Поворачивает координату или нормаль на четверть оборота вокруг выбранной оси.
function rotateVector([x, y, z], axis, direction) {
  if (axis === "x") return direction === 1 ? [x, -z, y] : [x, z, -y];
  if (axis === "y") return direction === 1 ? [z, y, -x] : [-z, y, x];
  return direction === 1 ? [-y, x, z] : [y, -x, z];
}

// Поворачивает три локальные оси кубика вместе с его корпусом.
function rotateOrientation(matrix, axis, direction) {
  const result = [];
  for (let column = 0; column < 3; column += 1) {
    const vector = matrix.slice(column * 3, column * 3 + 3);
    result.push(...rotateVector(vector, axis, direction));
  }
  return result;
}
