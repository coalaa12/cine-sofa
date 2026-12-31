(() => {
  const svgNS = 'http://www.w3.org/2000/svg';
  let nextClipId = 0;

  function shape(piece, size) {
    const row = Math.floor(piece / size);
    const col = piece % size;
    const tab = (y, x) => (y * 7 + x * 3 + y * x) % 3 === 0 ? -1 : 1;
    const edges = [
      row ? -tab(row - 1, col) : 0,
      col < size - 1 ? tab(row, col + 11) : 0,
      row < size - 1 ? tab(row, col) : 0,
      col ? -tab(row, col + 10) : 0
    ];
    const turn = [
      (x, y) => [x, y], (x, y) => [100 - y, x],
      (x, y) => [100 - x, 100 - y], (x, y) => [y, 100 - x]
    ];
    let path = 'M 0 0';
    edges.forEach((edge, index) => {
      const point = (x, y) => turn[index](x, y * edge).join(' ');
      if (edge) {
        path += ' L ' + point(36, 0) +
          ' C ' + [point(48, 0), point(30, -22), point(50, -22)].join(' ') +
          ' C ' + [point(70, -22), point(52, 0), point(64, 0)].join(' ');
      }
      path += ' L ' + point(100, 0);
    });
    return path + ' Z';
  }

  function draw(piece, size, url, padded = false) {
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', padded ? '-23 -23 146 146' : '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const clipId = 'puzzle-cut-' + ++nextClipId;
    const path = shape(piece, size);
    const x = -(piece % size) * 100;
    const y = -Math.floor(piece / size) * 100;
    svg.innerHTML = `<defs><clipPath id="${clipId}"><path d="${path}"/></clipPath></defs>
      <image href="${url}" x="${x}" y="${y}" width="${size * 100}" height="${size * 100}" preserveAspectRatio="none" clip-path="url(#${clipId})"/>
      <path d="${path}" fill="none" stroke="#000" stroke-opacity="${padded ? .35 : .12}" vector-effect="non-scaling-stroke"/>`;
    return svg;
  }

  window.CinePuzzlePieces = {draw};
})();
