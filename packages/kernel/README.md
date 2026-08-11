# @romserve/kernel

Branded primitive Schemas. **Types only** — no services, no IO, no domain logic,
no behaviour. Every module may depend on it; it depends on nothing but `effect`.

## Why this exists, and why it is a risk

A package every module imports is a coupling point, and coupling between modules
is the thing this architecture spends most of its rules avoiding. So the bar for
adding anything here is high.

The case for it is that **the modules were already coupled**. A `Sha1` produced
by `core`'s hasher is stored by `catalog`, filtered by `collections`, and written
by `targets`. Duplicating the definition in each package did not decouple
anything — it hid the coupling and let the definitions drift:

- `Sha1` was declared twice, identically, in `catalog` and `core` — two brands
  that could not be assigned to each other despite being the same concept.
- `SystemSlug` was a **closed enum of six systems** in `catalog` and an **open
  lowercase pattern** in `collections`. The same field, two different rules,
  disagreeing about the domain. That is a latent bug, not decoupling.
- The SHA1 regex was copy-pasted into three files.

This is DDD's Shared Kernel, and it carries that pattern's warning: it must stay
**small and stable**, and changes to it affect every module.

## The bar for membership

Two categories qualify, and nothing else:

1. **Generic value types with no domain ownership** — `AbsolutePath`,
   `RelativePath`, `ByteSize`, `Count`, `Year`, `Rating`, `Weight`, `Seed`.
   These are refinements of `string` and `number`. No module owns them any more
   than a module owns `string`.
2. **Genuinely ubiquitous language** — `Sha1`, `Crc32`, `Md5`, `SystemSlug`,
   `TagString`, `TagOrigin`, `Region`, `RomFormat`, `PathTemplate`. The product
   is hash-addressed ROMs belonging to systems and carrying tags; these words
   mean the same thing everywhere.

**A type used by one module does not belong here.** Two were removed on exactly
that test:

- `Iso8601` had a single consumer (`catalog`) and moved back to it.
- `GameId` was pulled in only because the library entry carried a `gameId` field —
  which nothing ever read. The field is gone and `GameId` returned to `catalog`,
  which owns game identity. Collections does not need to know catalog's ids.

Before adding a type, count its consumers. One means it belongs to that module.
