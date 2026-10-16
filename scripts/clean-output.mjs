import { rm } from 'node:fs/promises'

// Both deployment targets use dist in separate jobs. A local build must not
// retain root assets from the other target when switching between them.
await rm('dist', { recursive: true, force: true })
