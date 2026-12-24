import { assertEquals, assertThrows } from '@std/assert'
import { join } from '@std/path'
import { writeOutput } from './main.ts'

Deno.test('writeOutput', async (t) => {
  const root = await Deno.makeTempDir()
  try {
    await t.step('creates missing parent directories', () => {
      const path = join(root, 'logs', 'nested', 'out.txt')
      writeOutput(path, 'result')
      assertEquals(Deno.readTextFileSync(path), 'result')
    })
    await t.step('overwrites an existing file', () => {
      const path = join(root, 'out.txt')
      writeOutput(path, 'first')
      writeOutput(path, 'second')
      assertEquals(Deno.readTextFileSync(path), 'second')
    })
    await t.step('throws if the path is a directory', () => {
      assertThrows(() => writeOutput(root, 'result'))
    })
  } finally {
    await Deno.remove(root, { recursive: true })
  }
})
