(function (root, factory) {
  const catalog = factory();
  if (typeof module === 'object' && module.exports) module.exports = catalog;
  else root.CinePuzzles = catalog;
})(globalThis, () => {
  const sizes = [3, 4, 5, 6, 8];
  const groups = [
    {
      name: 'Cinema e espaço',
      images: [
        ['cinema', 'Cine de bairro'], ['noir', 'Noir'],
        ['retro', 'Drive-in retrô'], ['cosmos', 'Cosmos']
      ].map(([id, title]) => ({id, title, url: '/club-covers/' + id + '.webp'}))
    },
    {
      name: 'Paisagens',
      images: illustrations('paisagens', [
        'Lago alpino', 'Cânion vermelho', 'Cascata na neblina', 'Dunas ao pôr do sol',
        'Ilha tropical', 'Campos de lavanda', 'Terraços de arroz', 'Farol na costa',
        'Vale das cerejeiras', 'Aurora boreal', 'Arco de pedra', 'Garças ao amanhecer',
        'Praia vulcânica', 'Riacho na mata', 'Colinas de girassóis', 'Lagoa de icebergs'
      ])
    },
    {
      name: 'Lugares',
      images: illustrations('lugares', [
        'Bonde em Lisboa', 'Beco de neon', 'Biblioteca iluminada', 'Casas à beira do canal',
        'Mercado de especiarias', 'Vila na neve', 'Estufa tropical', 'Estação art déco',
        'Casas na encosta', 'Mercado de lanternas', 'Castelo na neblina', 'Livraria de esquina',
        'Pátio de azulejos', 'Observatório à noite', 'Parque no píer', 'Padaria da esquina'
      ])
    },
    {
      name: 'Mundos imaginários',
      images: illustrations('imaginarios', [
        'Lago de carpas', 'Polvo no recife', 'Bosque de cogumelos', 'Papagaios na mata',
        'Oficina de robôs', 'Astronauta na cratera', 'Vale dos balões', 'Frutas e cerâmica',
        'Relógios e engrenagens', 'Festival de lanternas', 'Baleia nas nuvens', 'Jardim de borboletas',
        'Dirigível ao pôr do sol', 'Almoço colorido', 'Cidade de brinquedo', 'Raposa no outono'
      ])
    }
  ];

  function illustrations(collection, titles) {
    return titles.map((title, index) => {
      const id = collection + '-' + (index + 1);
      return {id, title, url: '/puzzles/' + id + '.jpg'};
    });
  }

  return {groups, sizes, images: new Map(groups.flatMap(group => group.images.map(image => [image.id, image])))};
});
