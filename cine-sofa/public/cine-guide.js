(() => {
  const assets = '/vendor/driver-1.14.0/';
  const status = document.getElementById('guideStatus');
  let library, activeTour, opening = false;
  const visible = element => Boolean(element?.getClientRects().length);
  const firstVisible = (...ids) => ids.map(id => document.getElementById(id)).find(visible);
  const step = (element, title, description) => ({
    ...(element ? { element } : {}),
    popover: { title, description, side: 'bottom', align: 'center' },
  });

  function loadAsset(tag, properties) {
    return new Promise((resolve, reject) => {
      const node = Object.assign(document.createElement(tag), properties);
      const timeout = setTimeout(failed, 8000);
      function failed() {
        clearTimeout(timeout);
        node.remove();
        reject(new Error('Não foi possível carregar o guia.'));
      }
      node.addEventListener('load', () => { clearTimeout(timeout); resolve(node); }, { once: true });
      node.addEventListener('error', failed, { once: true });
      document.head.appendChild(node);
    });
  }

  async function loadDriver() {
    if (!library) {
      // Sequencial: em caso de falha, removemos somente o que foi carregado.
      library = (async () => {
        const style = await loadAsset('link', { rel: 'stylesheet', href: assets + 'driver.css' });
        let script;
        try {
          script = await loadAsset('script', { src: assets + 'driver.js.iife.js' });
          const createDriver = window.driver?.js?.driver;
          if (typeof createDriver !== 'function') throw new Error('Driver.js indisponível.');
          return createDriver;
        } catch (error) {
          style.remove();
          script?.remove();
          throw error;
        }
      })().catch(error => {
        library = null;
        throw error;
      });
    }
    return library;
  }

  const roomSteps = () => [
    step(firstVisible('invite'), 'Convide os amigos', 'Use Copiar convite e envie o link a quem vai assistir com você.'),
    step(firstVisible('eLink', 'bLink') || document.querySelector('.stage'), 'Escolha o vídeo', 'Cole um link compatível ou escolha uma das opções de vídeo nos controles da sala.'),
    step(firstVisible('bSync', 'mtTools'), 'Ajuste a sincronia', 'Se alguém ficar fora de sincronia, o anfitrião pode usar Sincronizar todos comigo em Controles → Assistir.'),
  ];
  const lobbySteps = () => [
    step(firstVisible('rdMobileEntry', 'rdEntry'), 'Crie uma sala ou entre com código', 'Crie uma sala para começar uma sessão ou use o código que um amigo te enviou.'),
    step(null, 'Compartilhe o convite', 'Já na sala, clique em Copiar convite e mande o link pros amigos.'),
    step(null, 'Assistam juntos', 'Na sala, cole um link compatível no player. Se precisarem ajustar a reprodução, o anfitrião pode usar a opção de sincronizar.'),
  ];

  function bind(id, makeSteps, fallback) {
    const button = document.getElementById(id);
    button?.addEventListener('click', async () => {
      if (opening || activeTour?.isActive()) return;
      opening = true;
      status.hidden = true;
      status.textContent = '';
      button.setAttribute('aria-busy', 'true');
      try {
        const createDriver = await loadDriver();
        if (!visible(button)) return;
        activeTour = createDriver({
          animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          allowClose: true,
          disableActiveInteraction: true,
          overlayOpacity: 0.64,
          stagePadding: 5,
          popoverClass: 'cine-guide',
          showButtons: ['next', 'previous', 'close'],
          showProgress: true,
          progressText: 'Passo {{current}} de {{total}}',
          nextBtnText: 'Próximo',
          prevBtnText: 'Voltar',
          doneBtnText: 'Entendi',
          onPopoverRender: ({ closeButton }) => closeButton?.setAttribute('aria-label', 'Fechar guia'),
          onDestroyed: () => {
            activeTour = null;
            if (visible(button)) button.focus({ preventScroll: true });
          },
          steps: makeSteps(),
        });
        activeTour.drive();
      } catch (_) {
        status.hidden = false;
        status.textContent = fallback;
      } finally {
        opening = false;
        button.removeAttribute('aria-busy');
      }
    });
  }

  bind('guideLobby', lobbySteps, 'O guia não carregou. Para começar, crie uma sala ou entre com o código de um amigo.');
  bind('guideRoom', roomSteps, 'O guia não carregou. Use Copiar convite para chamar amigos e Colar link para escolher o vídeo.');
})();
