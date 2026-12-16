(() => {
  'use strict';
  document.documentElement.classList.add('js');
  const menuButton = document.querySelector('.menu-toggle');
  const navigation = document.querySelector('#navigation');
  const menuViewport = window.matchMedia('(max-width: 800px)');
  const setMenu = (open) => {
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
    menuButton.querySelector('span').textContent = open ? '−' : '+';
    navigation.classList.toggle('is-open', open);
    navigation.inert = menuViewport.matches && !open;
    navigation.setAttribute('aria-hidden', String(menuViewport.matches && !open));
  };
  menuButton.addEventListener('click', () => setMenu(menuButton.getAttribute('aria-expanded') !== 'true'));
  navigation.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => setMenu(false)));
  document.addEventListener('click', (event) => {
    if (!navigation.contains(event.target) && !menuButton.contains(event.target)) setMenu(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menuButton.getAttribute('aria-expanded') === 'true') {
      setMenu(false);
      menuButton.focus();
    }
  });
  menuViewport.addEventListener('change', () => setMenu(false));
  setMenu(false);
  const header = document.querySelector('.site-header');
  const updateHeader = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
  window.addEventListener('scroll', updateHeader, { passive: true });
  updateHeader();
  const viewer = document.querySelector('.lightbox');
  if (viewer) {
    const photos = Array.from(document.querySelectorAll('[data-gallery]'));
    const viewerImage = viewer.querySelector('.lightbox-image');
    const viewerCaption = viewer.querySelector('#lightbox-caption');
    const viewerCount = viewer.querySelector('.lightbox-count');
    let photoIndex = 0;
    let lastTrigger;
    const showPhoto = (index) => {
      photoIndex = (index + photos.length) % photos.length;
      const source = photos[photoIndex].querySelector('img');
      viewerImage.src = source.getAttribute('src');
      viewerImage.alt = source.alt;
      viewerCaption.textContent = photos[photoIndex].closest('figure').querySelector('figcaption').textContent;
      viewerCount.textContent = `${photoIndex + 1} / ${photos.length}`;
    };
    photos.forEach((button, index) => button.addEventListener('click', () => {
      lastTrigger = button;
      showPhoto(index);
      viewer.showModal();
      document.body.classList.add('viewer-open');
    }));
    viewer.querySelector('.lightbox-close').addEventListener('click', () => viewer.close());
    viewer.querySelector('.lightbox-prev').addEventListener('click', () => showPhoto(photoIndex - 1));
    viewer.querySelector('.lightbox-next').addEventListener('click', () => showPhoto(photoIndex + 1));
    viewer.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        showPhoto(photoIndex + (event.key === 'ArrowRight' ? 1 : -1));
      }
    });
    viewer.addEventListener('click', (event) => {
      const rect = viewer.getBoundingClientRect();
      if (event.target === viewer && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) viewer.close();
    });
    viewer.addEventListener('close', () => {
      document.body.classList.remove('viewer-open');
      lastTrigger?.focus();
    });
  }
  const donationLink = document.querySelector('[data-donation-link]');
  if (donationLink) {
    let donationUrl;
    try {
      const candidate = new URL(window.HOCO_SITE_CONFIG?.donationUrl?.trim() || '');
      if (candidate.protocol === 'https:' && !candidate.username && !candidate.password) donationUrl = candidate;
    } catch { /* Leave the coming-soon state when no valid link is configured. */ }
    if (donationUrl) {
      donationLink.href = donationUrl.href;
      donationLink.hidden = false;
      document.querySelector('[data-donation-unavailable]').hidden = true;
      document.querySelector('[data-donation-status]').textContent = 'Thank you';
      document.querySelector('[data-donation-heading]').textContent = 'Support our tutoring community.';
      document.querySelector('[data-donation-copy]').textContent = 'Continue to our donation page to make your contribution.';
    }
  }

  const copyButton = document.querySelector('[data-copy-email]');
  if (copyButton) {
    const copyStatus = document.querySelector('.copy-status');
    copyButton.addEventListener('click', async () => {
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
        await navigator.clipboard.writeText('Fctofigh@gmail.com');
        copyStatus.textContent = 'Email address copied.';
      } catch {
        copyStatus.textContent = 'Select and copy: Fctofigh@gmail.com';
        const range = document.createRange();
        range.selectNodeContents(document.querySelector('.email-address'));
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
    });
  }
})();
