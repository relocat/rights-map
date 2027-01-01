// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2025-2026 Ruslan Zykun and Relocat contributors
//
// The legal notes of the authority card. A note is a plain string or an object `{text, sources}`; the
// object form shows links to the cited sources under its text. Text nodes and https links only.

const STRINGS = Object.freeze({
  notesHeading: 'Legal notes',
  sourcesLead: 'Sources: ',
});
const SOURCE_SEPARATOR = ' · ';
const EXTERNAL_LINK_REL = 'noopener noreferrer';
const EXTERNAL_LINK_TARGET = '_blank';

function buildSourceLinks(deps, rules, sourceIds) {
  const { h, text, isSafeLink } = deps.common;
  const links = sourceIds
    .map((sourceId) => rules.sources[sourceId])
    .filter((source) => source && isSafeLink(source.url))
    .map((source) => h('a', {
      text: source.label,
      attrs: { href: source.url, target: EXTERNAL_LINK_TARGET, rel: EXTERNAL_LINK_REL },
    }));
  if (links.length === 0) return null;
  const separated = links.flatMap((link, index) => (index === 0 ? [link] : [text(SOURCE_SEPARATOR), link]));
  return h('span', { cls: 'rm-note rm-origin-sources' }, [text(STRINGS.sourcesLead), ...separated]);
}

function buildNote(deps, rules, note) {
  const { h, text } = deps.common;
  if (typeof note === 'string') return h('li', { text: note });
  return h('li', {}, [text(note.text), buildSourceLinks(deps, rules, note.sources)]);
}

/**
 * Builds the "Legal notes" section of the authority card.
 * @param {{common: object}} deps shared UI helpers
 * @param {object} rules the parsed rules file; its `sources` resolve the ids a note cites
 * @param {object} topic the authority topic; its `legal_notes` are strings or `{text, sources}` objects
 * @returns {?HTMLElement} the section, or null when the topic has no notes
 */
export function buildLegalNotes(deps, rules, topic) {
  const { h } = deps.common;
  const notes = topic.legal_notes ?? [];
  if (notes.length === 0) return null;
  return h('section', {}, [
    h('h3', { cls: 'rm-section-heading', text: STRINGS.notesHeading }),
    h('ul', { cls: 'rm-detail-list' }, notes.map((note) => buildNote(deps, rules, note))),
  ]);
}
