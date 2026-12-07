(() => {
  'use strict';

  const header = document.querySelector('.site-header');
  const navToggle = document.querySelector('.nav-toggle');
  const navLinks = document.querySelector('#nav-links');

  /* Sticky header state */
  const updateHeader = () => {
    if (!header) return;
    header.classList.toggle('is-scrolled', window.scrollY > 8);
  };

  updateHeader();
  window.addEventListener('scroll', updateHeader, { passive: true });

  /* Mobile navigation */
  const closeNav = () => {
    if (!navToggle || !navLinks) return;
    navToggle.setAttribute('aria-expanded', 'false');
    navToggle.setAttribute('aria-label', 'Open navigation');
    navLinks.classList.remove('is-open');
  };

  const openNav = () => {
    if (!navToggle || !navLinks) return;
    navToggle.setAttribute('aria-expanded', 'true');
    navToggle.setAttribute('aria-label', 'Close navigation');
    navLinks.classList.add('is-open');
  };

  if (navToggle && navLinks) {
    navToggle.addEventListener('click', () => {
      const isOpen = navToggle.getAttribute('aria-expanded') === 'true';
      if (isOpen) closeNav();
      else openNav();
    });

    navLinks.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', closeNav);
    });

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') closeNav();
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth > 860) closeNav();
    });
  }

  /* Copy to clipboard */
  const copyText = async text => {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fall through to the legacy path.
      }
    }

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();

    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }

    textarea.remove();
    return copied;
  };

  document.querySelectorAll('[data-copy]').forEach(button => {
    button.addEventListener('click', async () => {
      const text = button.getAttribute('data-copy');
      if (!text) return;

      const copied = await copyText(text);
      if (!copied) return;

      const label = button.querySelector('.copy-label');
      const previousLabel = label ? label.textContent : null;
      const previousAria = button.getAttribute('aria-label');

      button.classList.add('is-copied');

      if (label) label.textContent = 'Copied';
      button.setAttribute('aria-label', 'Copied to clipboard');

      window.setTimeout(() => {
        button.classList.remove('is-copied');
        if (label && previousLabel) label.textContent = previousLabel;
        if (previousAria) button.setAttribute('aria-label', previousAria);
      }, 1600);
    });
  });

  /* Tabs and the screenshot demo reel */
  document.querySelectorAll('[data-tabs]').forEach(group => {
    const tabs = Array.from(group.querySelectorAll('[role="tab"]'));
    const panels = Array.from(group.querySelectorAll('[role="tabpanel"]'));
    const demoButton = group.querySelector('[data-demo-toggle]');
    const demoLabel = demoButton?.querySelector('[data-demo-label]');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!tabs.length) return;

    let currentIndex = 0;
    let demoTimer = null;
    let userPaused = false;

    const setDemoButton = playing => {
      if (!demoButton) return;
      demoButton.classList.toggle('is-playing', playing);
      demoButton.setAttribute('aria-pressed', String(playing));
      if (demoLabel) demoLabel.textContent = playing ? 'Pause demo' : 'Play demo';
    };

    const activate = (index, focusTab = true) => {
      currentIndex = index;

      tabs.forEach((tab, tabIndex) => {
        const selected = tabIndex === index;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
      });

      panels.forEach((panel, panelIndex) => {
        panel.hidden = panelIndex !== index;
      });

      if (focusTab) {
        tabs[index].focus({ preventScroll: true });
      }
    };

    const stopDemo = () => {
      if (demoTimer !== null) {
        window.clearInterval(demoTimer);
        demoTimer = null;
      }
      setDemoButton(false);
    };

    const startDemo = () => {
      if (demoTimer !== null || tabs.length < 2) return;
      demoTimer = window.setInterval(() => {
        activate((currentIndex + 1) % tabs.length, false);
      }, 5200);
      setDemoButton(true);
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => {
        userPaused = true;
        stopDemo();
        activate(index);
      });

      tab.addEventListener('keydown', event => {
        let nextIndex = null;

        if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
        if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
        if (event.key === 'Home') nextIndex = 0;
        if (event.key === 'End') nextIndex = tabs.length - 1;

        if (nextIndex !== null) {
          event.preventDefault();
          userPaused = true;
          stopDemo();
          activate(nextIndex);
        }
      });
    });

    if (demoButton) {
      demoButton.addEventListener('click', () => {
        if (demoTimer !== null) {
          userPaused = true;
          stopDemo();
        } else {
          userPaused = false;
          startDemo();
        }
      });

      if (reduceMotion) {
        demoButton.hidden = true;
      } else if (group.hasAttribute('data-demo')) {
        window.setTimeout(() => {
          if (!userPaused) startDemo();
        }, 1400);
      }
    }
  });

  /* Footer year */
  document.querySelectorAll('[data-year]').forEach(element => {
    element.textContent = String(new Date().getFullYear());
  });
})();
