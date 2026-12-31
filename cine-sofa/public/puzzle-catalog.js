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
    },
    {
      name: 'Quadros famosos',
      images: [
        ['grande-onda', 'A Grande Onda de Kanagawa', 'Katsushika Hokusai', 45434, 600, 403],
        ['girassois-van-gogh', 'Girassóis', 'Vincent van Gogh', 436524, 599, 423],
        ['autorretrato-van-gogh', 'Autorretrato com chapéu de palha', 'Vincent van Gogh', 436532, 502, 625],
        ['passeio-de-barco', 'Passeio de barco', 'Édouard Manet', 436947, 599, 457],
        ['aula-de-danca', 'A aula de dança', 'Edgar Degas', 438817, 579, 624],
        ['campos-de-trigo', 'Campos de trigo', 'Jacob van Ruisdael', 437549, 599, 464],
        ['travessia-delaware', 'Washington cruzando o Delaware', 'Emanuel Leutze', 11417, 599, 351]
      ].map(([id, title, artist, metId, width, height]) => ({
        id, title, artist, url: '/puzzles/' + id + '.jpg', ratio: width / height,
        source: 'https://www.metmuseum.org/art/collection/search/' + metId
      }))
    },
    {
      name: 'Desenhos',
      images: illustrations('desenhos', [
        'Panda-vermelho carteiro', 'Capivara feiticeira', 'Chá dos fantasmas', 'Ursinho cozinheiro',
        'Pinguim de balão', 'Gato bibliotecário', 'Foguete de papelão', 'Dragão arco-íris'
      ], 1)
    }
  ];

  function illustrations(collection, titles, ratio = 16 / 9) {
    return titles.map((title, index) => {
      const id = collection + '-' + (index + 1);
      return {id, title, url: '/puzzles/' + id + '.jpg', ratio};
    });
  }

  return {groups, sizes, images: new Map(groups.flatMap(group => group.images.map(image => [image.id, image])))};
});
