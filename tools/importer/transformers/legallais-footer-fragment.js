/* eslint-disable */
/* global WebImporter */

/**
 * Legallais footer fragment transformer.
 * Builds the /footer fragment from the page's footer.o-footer, in the structure read by
 * blocks/footer/footer.js: sections separated by <hr>, each made of headings followed by a list
 * (links, or image links). Section 1: link columns; section 2: certifications band;
 * last section: bottom bar (social networks, mobile apps).
 * Runs once per import (the first page that has a footer).
 */
const clean = (text) => (text || '').replace(/\s+/g, ' ').trim();

function textLink(doc, a) {
  const href = a.getAttribute('href');
  if (!href || href === '#' || href.startsWith('javascript')) return null;
  const link = doc.createElement('a');
  link.href = href;
  link.textContent = clean(a.textContent);
  return link.textContent ? link : null;
}

function imageLink(doc, a, fallbackAlt) {
  const img = a.querySelector('img');
  // lazy-loaded logos keep the real URL in data-original / data-src while src holds a placeholder
  const src = img && [img.getAttribute('data-original'), img.getAttribute('data-src'), img.getAttribute('src')]
    .find((value) => value && !value.startsWith('data:'));
  if (!src) return null;
  const link = doc.createElement('a');
  link.href = a.getAttribute('href');
  const image = doc.createElement('img');
  image.src = src;
  // empty source alt: derive a readable name from the file name (e.g. "afaq iso50001")
  const fileName = clean(decodeURIComponent(src.split('/').pop().split('?')[0])
    .replace(/\.[a-z0-9]+$/i, '').replace(/_[0-9a-f]{8,}$/i, '').replace(/[_-]+/g, ' '));
  image.alt = clean(img.getAttribute('alt')) || clean(a.getAttribute('title')) || fileName || fallbackAlt;
  link.append(image);
  return link;
}

function appendGroup(doc, container, title, items) {
  const entries = items.filter(Boolean);
  if (!title || !entries.length) return;
  const heading = doc.createElement('h2');
  heading.textContent = title;
  const ul = doc.createElement('ul');
  entries.forEach((item) => {
    const li = doc.createElement('li');
    li.append(item);
    ul.append(li);
  });
  container.append(heading, ul);
}

export default function transform(hookName, element, payload) {
  if (hookName !== 'beforeTransform') return;
  const { document: doc, params } = payload;
  if (!params || params.footerFragmentDone) return;
  // Prefer the captured HTML: in the import browser the site's lazy-load script removes logos it
  // can't load (cross-origin), which would drop certifications from the rendered DOM.
  let footer = null;
  if (payload.html && typeof DOMParser !== 'undefined') {
    footer = new DOMParser().parseFromString(payload.html, 'text/html').querySelector('footer.o-footer');
  }
  footer = footer || doc.querySelector('footer.o-footer');
  if (!footer) return;

  const out = doc.createElement('div');
  const titleOf = (container) => clean(container?.querySelector('.footer__title')?.textContent);

  // 1. link columns
  footer.querySelectorAll('.footer__list').forEach((list) => {
    appendGroup(doc, out, titleOf(list), [...list.querySelectorAll('a.footer__link')].map((a) => textLink(doc, a)));
  });

  // 2. certifications band
  const certs = footer.querySelector('.footer-main__certifications-item-container');
  if (certs) {
    out.append(doc.createElement('hr'));
    appendGroup(doc, out, titleOf(certs.parentElement), [...certs.querySelectorAll('a[href]')]
      .map((a, i) => imageLink(doc, a, `Certification Legallais ${i + 1}`)));
  }

  // 3. bottom bar: social networks + mobile apps
  const social = footer.querySelector('.footer-bottom__social');
  const apps = footer.querySelector('.footer-bottom__apps');
  if (social || apps) {
    out.append(doc.createElement('hr'));
    if (social) appendGroup(doc, out, titleOf(social), [...social.querySelectorAll('a[href]')].map((a) => imageLink(doc, a, 'Legallais')));
    if (apps) appendGroup(doc, out, titleOf(apps), [...apps.querySelectorAll('a[href]')].map((a) => imageLink(doc, a, 'Application Legallais')));
  }

  if (!out.children.length) return;
  params.footerFragmentDone = true;
  params.fragments = params.fragments || [];
  params.fragments.push({ element: out, path: '/footer', report: { title: 'Footer', template: 'fragment' } });
}
