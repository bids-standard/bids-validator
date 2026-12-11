import { assert, assertEquals, assertStringIncludes } from '@std/assert'
import { fromFileUrl } from '@std/path'
import { parseOptions } from './options.ts'

const decoder = new TextDecoder()

/** Run the CLI with stdout piped, so it is never a terminal */
async function runCLI(args: string[], env: Record<string, string> = {}): Promise<string> {
  const { NO_COLOR: _, FORCE_COLOR: __, ...baseEnv } = Deno.env.toObject()
  const { success, stdout, stderr } = await new Deno.Command(Deno.execPath(), {
    args: [
      'run',
      '-A',
      '--config',
      fromFileUrl(new URL('../../deno.json', import.meta.url)),
      fromFileUrl(new URL('../bids-validator.ts', import.meta.url)),
      ...args,
    ],
    env: { ...baseEnv, ...env },
    clearEnv: true,
    stdout: 'piped',
    stderr: 'piped',
  }).output()
  if (!success) {
    throw new Error(`bids-validator ${args.join(' ')} failed:\n${decoder.decode(stderr)}`)
  }
  return decoder.decode(stdout)
}

Deno.test('CLI output to a non-terminal', async (t) => {
  for (const flag of ['--version', '--help']) {
    await t.step(`${flag} is uncolored`, async () => {
      const output = await runCLI([flag])
      assertStringIncludes(output, 'bids-validator')
      assert(
        !output.includes('\x1b['),
        `ANSI escape in output: ${JSON.stringify(output.slice(0, 80))}`,
      )
    })
  }
  await t.step('--version is colored with FORCE_COLOR', async () => {
    const output = await runCLI(['--version'], { FORCE_COLOR: '1' })
    assertStringIncludes(output, '\x1b[')
  })
})

Deno.test('options parsing', async (t) => {
  await t.step('verify basic arguments work', async () => {
    const options = await parseOptions(['my_dataset', '--json'])
    assertEquals(options, {
      datasetPath: 'my_dataset',
      debug: 'ERROR',
      json: true,
      color: false,
      blacklistModalities: [],
      datasetTypes: [],
      maxRows: 1000,
      format: 'text',
      gitRef: undefined,
    })
  })
})
