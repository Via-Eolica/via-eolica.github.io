# Via Eolica project instructions

- Maintain Bulgarian and English versions together. Every new or changed visible string, legend class, popup field, control label, accessibility label, status and error message must have an English translation and a Bulgarian original. Add the translation to `ve-language.js` or to the relevant bilingual module in the same commit, including dynamically generated content.
- Preserve original data attributes, cadastral identifiers, code values, official source names, and the query/filter keys. Transliterate Bulgarian geographic names for the English display when no English source name exists; never translate or alter underlying identifiers.
- Test BG → EN → BG switching, including dynamically added content, without resetting selections.
- Statistics use source measurements and verified geometry, not colours or overview display tiles. Chart colours must come from the corresponding layer legend; use an explicitly marked neutral colour where a category has no unique legend colour.
