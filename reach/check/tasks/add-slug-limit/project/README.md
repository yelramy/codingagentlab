# Slug

`slugify(text)` turns a title into a part of a web address.

    slugify('Hello, World!')          // 'hello-world'
    slugify('  Ünïcode  café  ')      // 'unicode-cafe'

## Rules

1. Letters with accents lose them, and everything is lower case.
2. Every run of characters that are not `a` to `z` or `0` to `9` becomes one dash.
3. There is no dash at the start or the end.

## New: a length limit

`slugify(text, { maxLength })` keeps the slug at most `maxLength` characters long.

4. The slug is cut after the last whole word that fits, so no word is cut in two. A word is what stands between two dashes.
5. If even the first word does not fit, the slug is the first `maxLength` characters of that word.
6. The result never ends with a dash.
7. A slug that already fits is not changed.
8. `maxLength` must be a whole number of at least 1. Anything else throws a `RangeError`.
9. Without the option, `slugify` works as before.

## Test

    npm test
